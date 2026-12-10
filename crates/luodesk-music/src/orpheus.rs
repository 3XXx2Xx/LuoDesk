//! Native CloudMusic webcmd transport, with an owned, bounded window guard.

fn base64(bytes: &[u8]) -> String {
    const ALPHABET: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let a = chunk[0] as usize;
        let b = chunk.get(1).copied().unwrap_or(0) as usize;
        let c = chunk.get(2).copied().unwrap_or(0) as usize;
        out.push(ALPHABET[a >> 2] as char);
        out.push(ALPHABET[((a & 3) << 4) | (b >> 4)] as char);
        out.push(if chunk.len() > 1 {
            ALPHABET[((b & 15) << 2) | (c >> 6)] as char
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            ALPHABET[c & 63] as char
        } else {
            '='
        });
    }
    out
}

pub fn build_seek_uri(position_ms: u64) -> String {
    let json = format!(
        "{{\"cmd\":\"seek\",\"value\":{}.{:03}}}",
        position_ms / 1000,
        position_ms % 1000
    );
    format!("orpheus://{}", base64(json.as_bytes()))
}

#[cfg(windows)]
pub use native::seek;

#[cfg(windows)]
mod native {
    use super::build_seek_uri;
    use crate::error;
    use luodesk_protocol::ApiResult;
    use std::{
        os::windows::{ffi::OsStringExt, process::CommandExt},
        path::PathBuf,
        sync::{
            Mutex,
            atomic::{AtomicU64, Ordering},
        },
        time::{Duration, Instant},
    };
    use windows::{
        Win32::{
            Foundation::{BOOL, COLORREF, CloseHandle, HANDLE, HWND, LPARAM, POINT, RECT},
            System::{
                Diagnostics::ToolHelp::{
                    CreateToolhelp32Snapshot, PROCESSENTRY32W, Process32FirstW, Process32NextW,
                    TH32CS_SNAPPROCESS,
                },
                SystemInformation::GetTickCount,
                Threading::{
                    AttachThreadInput, GetCurrentThreadId, OpenProcess, PROCESS_NAME_WIN32,
                    PROCESS_QUERY_LIMITED_INFORMATION, QueryFullProcessImageNameW,
                },
            },
            UI::{
                Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO},
                Shell::ShellExecuteW,
                WindowsAndMessaging::*,
            },
        },
        core::{PCWSTR, PWSTR, w},
    };

    static GUARD_GEN: AtomicU64 = AtomicU64::new(0);
    static GUARD: Mutex<Option<Guard>> = Mutex::new(None);

    struct Handle(HANDLE);
    impl Drop for Handle {
        fn drop(&mut self) {
            unsafe {
                let _ = CloseHandle(self.0);
            }
        }
    }
    #[derive(Clone)]
    struct Window {
        hwnd: usize,
        pid: u32,
        class: String,
        visible: bool,
        area: i64,
    }
    impl Window {
        fn handle(&self) -> HWND {
            HWND(self.hwnd as *mut _)
        }
        fn rank(&self) -> (u8, bool, i64) {
            (
                if self.class == "OrpheusBrowserHost" {
                    2
                } else {
                    1
                },
                self.visible,
                self.area,
            )
        }
    }
    unsafe extern "system" fn collect_window(hwnd: HWND, param: LPARAM) -> BOOL {
        let windows = unsafe { &mut *(param.0 as *mut Vec<Window>) };
        let mut class = [0; 256];
        let mut pid = 0;
        let mut rect = RECT::default();
        unsafe {
            GetWindowThreadProcessId(hwnd, Some(&mut pid));
            let len = GetClassNameW(hwnd, &mut class);
            let _ = GetWindowRect(hwnd, &mut rect);
            windows.push(Window {
                hwnd: hwnd.0 as usize,
                pid,
                class: String::from_utf16_lossy(&class[..len.max(0) as usize]),
                visible: IsWindowVisible(hwnd).as_bool(),
                area: (rect.right as i64 - rect.left as i64).max(0)
                    * (rect.bottom as i64 - rect.top as i64).max(0),
            });
        }
        BOOL(1)
    }

    struct Located {
        pid: u32,
        main: Option<Window>,
        shadows: Vec<Window>,
        exe: Option<PathBuf>,
    }

    fn locate() -> ApiResult<Located> {
        let snapshot =
            Handle(unsafe { CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) }.map_err(error)?);
        let mut entry = PROCESSENTRY32W {
            dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
            ..Default::default()
        };
        let mut processes = Vec::new();
        let mut next = unsafe { Process32FirstW(snapshot.0, &mut entry) };
        while next.is_ok() {
            let len = entry
                .szExeFile
                .iter()
                .position(|&c| c == 0)
                .unwrap_or(entry.szExeFile.len());
            if String::from_utf16_lossy(&entry.szExeFile[..len])
                .eq_ignore_ascii_case("cloudmusic.exe")
            {
                processes.push((entry.th32ProcessID, entry.th32ParentProcessID));
            }
            next = unsafe { Process32NextW(snapshot.0, &mut entry) };
        }
        if processes.is_empty() {
            return Err(error("CloudMusic is not running; seek was not sent"));
        }
        let root_pid = processes
            .iter()
            .find(|&&(_, parent)| !processes.iter().any(|&(p, _)| p == parent))
            .map(|&(pid, _)| pid)
            .unwrap_or(processes[0].0);
        let mut windows = Vec::<Window>::new();
        let _ = unsafe {
            EnumWindows(
                Some(collect_window),
                LPARAM(&mut windows as *mut _ as isize),
            )
        };
        let main = windows
            .iter()
            .filter(|w| {
                processes.iter().any(|&(pid, _)| pid == w.pid)
                    && w.class != "OrpheusShadow"
                    && (w.class.starts_with("Orpheus") || w.class.starts_with("Chrome_WidgetWin"))
            })
            .max_by_key(|w| {
                (
                    w.rank(),
                    processes.iter().any(|&(pid, parent)| {
                        pid == w.pid && !processes.iter().any(|&(p, _)| p == parent)
                    }),
                )
            })
            .cloned();
        let main_pid = main.as_ref().map_or(root_pid, |w| w.pid);
        let shadows = windows
            .into_iter()
            .filter(|w| w.pid == main_pid && w.class == "OrpheusShadow")
            .collect();
        let exe = (|| {
            let process = Handle(
                unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, main_pid) }.ok()?,
            );
            let mut path = vec![0; 32768];
            let mut len = path.len() as u32;
            unsafe {
                QueryFullProcessImageNameW(
                    process.0,
                    PROCESS_NAME_WIN32,
                    PWSTR(path.as_mut_ptr()),
                    &mut len,
                )
            }
            .ok()?;
            Some(PathBuf::from(std::ffi::OsString::from_wide(
                &path[..len as usize],
            )))
        })()
        .or_else(|| {
            let fallback = PathBuf::from(r"C:\Program Files\NetEase\CloudMusic\cloudmusic.exe");
            fallback.is_file().then_some(fallback)
        });
        Ok(Located {
            pid: main_pid,
            main,
            shadows,
            exe,
        })
    }

    struct Layer {
        hwnd: usize,
        exstyle: i32,
    }
    impl Layer {
        fn restore(&self) {
            let hwnd = HWND(self.hwnd as *mut _);
            unsafe {
                if IsWindow(hwnd).as_bool() {
                    let _ = SetLayeredWindowAttributes(hwnd, COLORREF(0), 255, LWA_ALPHA);
                    SetWindowLongW(hwnd, GWL_EXSTYLE, self.exstyle);
                }
            }
        }
    }
    struct Guard {
        generation: u64,
        pid: u32,
        main: usize,
        shadows: Vec<usize>,
        layers: Vec<Layer>,
        was_hidden: bool,
        was_iconic: bool,
        was_front: bool,
        fg_before: usize,
        z_anchor: usize,
        user_took_over: bool,
    }
    impl Drop for Guard {
        fn drop(&mut self) {
            let main = HWND(self.main as *mut _);
            unsafe {
                if IsWindow(main).as_bool() {
                    stop_flash(main);
                    if !self.user_took_over && (self.was_hidden || self.was_iconic) {
                        let _ = ShowWindow(main, SW_HIDE);
                    }
                }
            }
            for layer in &self.layers {
                layer.restore();
            }
            unsafe {
                if IsWindow(main).as_bool() {
                    if !self.user_took_over && self.was_iconic {
                        let _ = ShowWindow(main, SW_SHOWMINNOACTIVE);
                    }
                    stop_flash(main);
                }
            }
        }
    }

    unsafe fn stop_flash(hwnd: HWND) {
        if hwnd.0.is_null() {
            return;
        }
        let info = FLASHWINFO {
            cbSize: std::mem::size_of::<FLASHWINFO>() as u32,
            hwnd,
            dwFlags: FLASHW_STOP,
            uCount: 0,
            dwTimeout: 0,
        };
        unsafe {
            let _ = FlashWindowEx(&info);
        }
    }

    /// True if `hwnd` currently sits above `other` in Z-order.
    unsafe fn is_above_in_z_order(hwnd: HWND, other: HWND) -> bool {
        if hwnd.0.is_null() || other.0.is_null() || hwnd == other {
            return false;
        }
        let mut cur = unsafe { GetWindow(hwnd, GW_HWNDNEXT) }.ok();
        let mut hops = 0;
        while let Some(next) = cur.filter(|h| !h.0.is_null()) {
            if next == other {
                return true;
            }
            hops += 1;
            if hops > 64 {
                break;
            }
            cur = unsafe { GetWindow(next, GW_HWNDNEXT) }.ok();
        }
        false
    }

    unsafe fn window_class(hwnd: HWND) -> String {
        let mut class = [0u16; 128];
        let len = unsafe { GetClassNameW(hwnd, &mut class) };
        String::from_utf16_lossy(&class[..len.max(0) as usize])
    }

    /// Distinguish a real user click on CloudMusic/taskbar from normal typing/mouse use in another app.
    unsafe fn user_clicked_cloudmusic_or_taskbar(cm_pid: u32) -> bool {
        let mut input = LASTINPUTINFO {
            cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32,
            ..Default::default()
        };
        let recent_input = unsafe {
            GetLastInputInfo(&mut input).as_bool()
                && GetTickCount().wrapping_sub(input.dwTime) <= 250
        };
        if !recent_input {
            return false;
        }
        let mut pt = POINT::default();
        if unsafe { GetCursorPos(&mut pt) }.is_err() {
            return false;
        }
        let under = unsafe { WindowFromPoint(pt) };
        if under.0.is_null() {
            return false;
        }
        let root = unsafe { GetAncestor(under, GA_ROOT) };
        let target = if root.0.is_null() { under } else { root };
        let mut pid = 0u32;
        unsafe {
            GetWindowThreadProcessId(target, Some(&mut pid));
        }
        if pid == cm_pid {
            return true;
        }
        let cls = unsafe { window_class(target) };
        matches!(
            cls.as_str(),
            "Shell_TrayWnd" | "Shell_SecondaryTrayWnd" | "NotifyIconOverflowWindow"
        )
    }

    /// Find the closest non-CloudMusic visible window directly above `hwnd` in Z-order.
    unsafe fn capture_z_anchor(hwnd: HWND, cm_pid: u32) -> usize {
        let mut cur = unsafe { GetWindow(hwnd, GW_HWNDPREV) }.ok();
        let mut hops = 0;
        while let Some(prev) = cur.filter(|h| !h.0.is_null()) {
            hops += 1;
            if hops > 64 {
                break;
            }
            let mut pid = 0u32;
            unsafe {
                GetWindowThreadProcessId(prev, Some(&mut pid));
            }
            if pid != cm_pid && unsafe { IsWindowVisible(prev).as_bool() } {
                return prev.0 as usize;
            }
            cur = unsafe { GetWindow(prev, GW_HWNDPREV) }.ok();
        }
        0
    }

    /// Reliably return focus to the user's previous foreground window across Windows foreground lock.
    unsafe fn restore_foreground(target: HWND) {
        if target.0.is_null() || unsafe { !IsWindow(target).as_bool() } {
            return;
        }
        let current_fg = unsafe { GetForegroundWindow() };
        if current_fg == target {
            return;
        }
        let our_tid = unsafe { GetCurrentThreadId() };
        let fg_tid = if !current_fg.0.is_null() {
            unsafe { GetWindowThreadProcessId(current_fg, None) }
        } else {
            0
        };
        let target_tid = unsafe { GetWindowThreadProcessId(target, None) };
        let attached_fg = fg_tid != 0
            && fg_tid != our_tid
            && unsafe { AttachThreadInput(our_tid, fg_tid, true).as_bool() };
        let attached_target = target_tid != 0
            && target_tid != our_tid
            && target_tid != fg_tid
            && unsafe { AttachThreadInput(our_tid, target_tid, true).as_bool() };
        unsafe {
            let _ = BringWindowToTop(target);
            let _ = SetForegroundWindow(target);
        }
        if attached_target {
            unsafe {
                let _ = AttachThreadInput(our_tid, target_tid, false);
            }
        }
        if attached_fg {
            unsafe {
                let _ = AttachThreadInput(our_tid, fg_tid, false);
            }
        }
    }

    // Ownership changes and restoration share the same lock. An old thread can
    // never restore a new owner's transparency, including on thread-spawn failure.
    fn finish(generation: u64) {
        let mut slot = GUARD.lock().unwrap_or_else(|e| e.into_inner());
        if slot.as_ref().is_some_and(|g| g.generation == generation) {
            *slot = None;
        }
    }
    struct Lease(u64);
    impl Drop for Lease {
        fn drop(&mut self) {
            finish(self.0);
        }
    }

    fn begin_guard(main: &Window, shadows: &[Window]) -> ApiResult<Option<u64>> {
        let mut slot = GUARD.lock().unwrap_or_else(|e| e.into_inner());
        let hwnd = main.handle();
        let hidden = unsafe { !IsWindowVisible(hwnd).as_bool() };
        let iconic = unsafe { IsIconic(hwnd).as_bool() };
        let foreground = unsafe { GetForegroundWindow() };
        let was_front = foreground == hwnd;
        let inherited = slot.as_ref().is_some_and(|g| g.main == main.hwnd);
        // Only skip guarding if CloudMusic is already visible and active in the foreground.
        if !hidden && !iconic && was_front && !inherited {
            return Ok(None);
        }
        let generation = GUARD_GEN.fetch_add(1, Ordering::SeqCst) + 1;
        if inherited {
            // Preserve the *original* styles and visibility across rapid seeks.
            slot.as_mut().expect("guard owner").generation = generation;
        } else {
            *slot = None;
            let z_anchor = if !hidden && !iconic {
                unsafe { capture_z_anchor(hwnd, main.pid) }
            } else {
                0
            };
            let mut guard = Guard {
                generation,
                pid: main.pid,
                main: main.hwnd,
                shadows: shadows.iter().map(|s| s.hwnd).collect(),
                layers: Vec::new(),
                was_hidden: hidden,
                was_iconic: iconic,
                was_front,
                fg_before: foreground.0 as usize,
                z_anchor,
                user_took_over: false,
            };
            // When CloudMusic was hidden in tray or minimized, detach its taskbar button
            // (WS_EX_TOOLWINDOW, no WS_EX_APPWINDOW) and make it alpha=0 before sending
            // orpheus:// so Windows Shell never fires FLASHW_TRAY or wakes an auto-hide taskbar.
            if hidden || iconic {
                unsafe {
                    if iconic {
                        let _ = ShowWindow(hwnd, SW_HIDE);
                    }
                    stop_flash(hwnd);
                }
                for window in std::iter::once(main).chain(shadows) {
                    unsafe {
                        let exstyle = GetWindowLongW(window.handle(), GWL_EXSTYLE);
                        guard.layers.push(Layer {
                            hwnd: window.hwnd,
                            exstyle,
                        });
                        let suppressed =
                            (exstyle | WS_EX_LAYERED.0 as i32 | WS_EX_TOOLWINDOW.0 as i32)
                                & !(WS_EX_APPWINDOW.0 as i32);
                        SetWindowLongW(window.handle(), GWL_EXSTYLE, suppressed);
                        SetLayeredWindowAttributes(window.handle(), COLORREF(0), 0, LWA_ALPHA)
                            .map_err(error)?;
                    }
                }
            }
            *slot = Some(guard);
        }
        drop(slot);
        if let Err(e) = std::thread::Builder::new()
            .name("orpheus-seek-guard".into())
            .spawn(move || {
                let _lease = Lease(generation);
                let start = Instant::now();
                let mut quiet = start;
                let mut saw_popup = false;
                loop {
                    {
                        let mut slot = GUARD.lock().unwrap_or_else(|e| e.into_inner());
                        let Some(g) = slot.as_mut().filter(|g| {
                            g.generation == generation
                                && GUARD_GEN.load(Ordering::SeqCst) == generation
                        }) else {
                            break;
                        };
                        let hwnd = HWND(g.main as *mut _);
                        unsafe {
                            if !IsWindow(hwnd).as_bool() {
                                break;
                            }
                            let visible = IsWindowVisible(hwnd).as_bool();
                            let fg_now = GetForegroundWindow();
                            let stole_fg = !g.was_front
                                && (fg_now == hwnd || g.shadows.contains(&(fg_now.0 as usize)));
                            let z_climbed = !g.was_hidden
                                && !g.was_iconic
                                && !g.was_front
                                && ((g.z_anchor != 0
                                    && is_above_in_z_order(hwnd, HWND(g.z_anchor as *mut _)))
                                    || (g.fg_before != 0
                                        && is_above_in_z_order(hwnd, HWND(g.fg_before as *mut _))));
                            let popped_up = ((g.was_hidden || g.was_iconic) && visible)
                                || stole_fg
                                || z_climbed;
                            // Continuously extinguish any FLASHW_TRAY attention bar so Windows 11
                            // auto-hide taskbar never stays stuck open.
                            if !g.was_front && start.elapsed() < Duration::from_millis(3000) {
                                stop_flash(hwnd);
                            }
                            if popped_up {
                                if user_clicked_cloudmusic_or_taskbar(g.pid) {
                                    g.user_took_over = true;
                                    break;
                                }
                                if g.was_hidden || g.was_iconic {
                                    let _ = ShowWindow(hwnd, SW_HIDE);
                                    for &sh in &g.shadows {
                                        let _ = ShowWindow(HWND(sh as *mut _), SW_HIDE);
                                    }
                                } else {
                                    let insert_after = if g.z_anchor != 0
                                        && IsWindow(HWND(g.z_anchor as *mut _)).as_bool()
                                    {
                                        HWND(g.z_anchor as *mut _)
                                    } else {
                                        HWND_BOTTOM
                                    };
                                    let _ = SetWindowPos(
                                        hwnd,
                                        insert_after,
                                        0,
                                        0,
                                        0,
                                        0,
                                        SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
                                    );
                                    for &sh in &g.shadows {
                                        let _ = SetWindowPos(
                                            HWND(sh as *mut _),
                                            hwnd,
                                            0,
                                            0,
                                            0,
                                            0,
                                            SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
                                        );
                                    }
                                }
                                stop_flash(hwnd);
                                if !g.was_front && g.fg_before != 0 {
                                    restore_foreground(HWND(g.fg_before as *mut _));
                                }
                                saw_popup = true;
                                quiet = Instant::now();
                            }
                        }
                        if start.elapsed() >= Duration::from_millis(8000)
                            || (saw_popup && quiet.elapsed() >= Duration::from_millis(1500))
                            || (!saw_popup && start.elapsed() >= Duration::from_millis(3500))
                        {
                            break;
                        }
                    }
                    let sleep_ms = if start.elapsed() < Duration::from_millis(3500) {
                        5
                    } else {
                        25
                    };
                    std::thread::sleep(Duration::from_millis(sleep_ms));
                }
            })
        {
            finish(generation);
            return Err(error(e));
        }
        Ok(Some(generation))
    }

    fn spawn_tray_guard(pid: u32) {
        let fg_before = unsafe { GetForegroundWindow() }.0 as usize;
        let generation = GUARD_GEN.fetch_add(1, Ordering::SeqCst) + 1;
        let _ = std::thread::Builder::new()
            .name("orpheus-tray-guard".into())
            .spawn(move || {
                let start = Instant::now();
                let mut quiet = start;
                let mut saw_popup = false;
                while GUARD_GEN.load(Ordering::SeqCst) == generation {
                    let mut windows = Vec::<Window>::new();
                    let _ = unsafe {
                        EnumWindows(
                            Some(collect_window),
                            LPARAM(&mut windows as *mut _ as isize),
                        )
                    };
                    let visible_cm: Vec<_> = windows
                        .into_iter()
                        .filter(|w| {
                            w.pid == pid
                                && w.visible
                                && (w.class.starts_with("Orpheus")
                                    || w.class.starts_with("Chrome_WidgetWin"))
                        })
                        .collect();
                    if !visible_cm.is_empty() {
                        if unsafe { user_clicked_cloudmusic_or_taskbar(pid) } {
                            break;
                        }
                        for w in visible_cm {
                            unsafe {
                                stop_flash(w.handle());
                                let _ = ShowWindow(w.handle(), SW_HIDE);
                                stop_flash(w.handle());
                            }
                        }
                        if fg_before != 0 {
                            unsafe {
                                restore_foreground(HWND(fg_before as *mut _));
                            }
                        }
                        saw_popup = true;
                        quiet = Instant::now();
                    }
                    if start.elapsed() >= Duration::from_millis(8000)
                        || (saw_popup && quiet.elapsed() >= Duration::from_millis(1500))
                        || (!saw_popup && start.elapsed() >= Duration::from_millis(3500))
                    {
                        break;
                    }
                    let sleep_ms = if start.elapsed() < Duration::from_millis(3500) {
                        5
                    } else {
                        25
                    };
                    std::thread::sleep(Duration::from_millis(sleep_ms));
                }
            });
    }

    pub fn seek(position_ms: u64) -> ApiResult<()> {
        let located = locate()?;
        let generation = if let Some(main) = &located.main {
            begin_guard(main, &located.shadows)?
        } else {
            spawn_tray_guard(located.pid);
            None
        };
        let uri = build_seek_uri(position_ms);
        let result = if let Some(exe) = located.exe {
            std::process::Command::new(exe)
                .arg(format!("--webcmd={uri}"))
                .creation_flags(0x0800_0000)
                .spawn()
                .map(|_| ())
                .map_err(error)
        } else {
            let uri: Vec<u16> = uri.encode_utf16().chain(Some(0)).collect();
            let result = unsafe {
                ShellExecuteW(None, w!("open"), PCWSTR(uri.as_ptr()), None, None, SW_HIDE)
            };
            if result.0 as isize <= 32 {
                Err(error(format!(
                    "Orpheus ShellExecuteW failed: {}",
                    result.0 as isize
                )))
            } else {
                Ok(())
            }
        };
        if result.is_err()
            && let Some(generation) = generation
        {
            finish(generation);
        }
        result
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn unbase64(s: &str) -> Vec<u8> {
        let alphabet = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
        let mut acc = 0u32;
        let mut bits = 0;
        let mut result = Vec::new();
        for b in s.bytes().take_while(|&b| b != b'=') {
            acc = (acc << 6) | alphabet.iter().position(|&x| x == b).unwrap() as u32;
            bits += 6;
            if bits >= 8 {
                bits -= 8;
                result.push((acc >> bits) as u8);
            }
        }
        result
    }
    #[test]
    fn seek_uri_contains_exact_json_and_standard_base64() {
        assert_eq!(base64(b""), "");
        assert_eq!(base64(b"f"), "Zg==");
        assert_eq!(base64(b"fo"), "Zm8=");
        assert_eq!(base64(b"foo"), "Zm9v");
        for ms in [0, 1, 999, 1000, 42500, 123456789] {
            let uri = build_seek_uri(ms);
            let bytes = unbase64(uri.strip_prefix("orpheus://").unwrap());
            assert_eq!(
                String::from_utf8(bytes.clone()).unwrap(),
                format!(
                    "{{\"cmd\":\"seek\",\"value\":{}.{:03}}}",
                    ms / 1000,
                    ms % 1000
                )
            );
            let json: serde_json::Value = serde_json::from_slice(&bytes).unwrap();
            assert_eq!(json["cmd"], "seek");
            assert_eq!(json["value"].as_f64().unwrap(), ms as f64 / 1000.0);
        }
    }
}
