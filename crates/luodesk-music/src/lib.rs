//! LRC/YRC lyrics and a real Windows system-media transport bridge.
use luodesk_core::StateStore;
use luodesk_protocol::*;
use luodesk_storage::Storage;
use serde_json::Value;
use sha2::{Digest, Sha256};
mod elog;
#[cfg(any(windows, test))]
mod orpheus;
fn now() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64
}
fn error(e: impl std::fmt::Display) -> ApiError {
    ApiError::new(ErrorCode::AgentUnavailable, e.to_string())
}
fn timestamp(s: &str) -> Option<i64> {
    let (m, sec) = s.split_once(':')?;
    let minutes = m.parse::<i64>().ok()?;
    let seconds = sec.parse::<f64>().ok()?;
    if minutes < 0 || !seconds.is_finite() || !(0.0..60.0).contains(&seconds) {
        return None;
    }
    minutes
        .checked_mul(60000)?
        .checked_add((seconds * 1000.0).round() as i64)
}
pub fn parse_lrc(raw: &str) -> Vec<LyricLine> {
    let offset = raw
        .lines()
        .find_map(|l| {
            l.trim()
                .strip_prefix("[offset:")?
                .strip_suffix(']')?
                .parse::<i64>()
                .ok()
        })
        .unwrap_or(0);
    let mut lines = Vec::new();
    for line in raw.lines() {
        let mut rest = line.trim();
        let mut times = Vec::new();
        while let Some(after) = rest.strip_prefix('[') {
            let Some((tag, tail)) = after.split_once(']') else {
                break;
            };
            if let Some(time) = timestamp(tag) {
                times.push(time.saturating_add(offset).max(0));
            }
            rest = tail;
        }
        for start in times {
            lines.push(LyricLine {
                start_ms: start,
                end_ms: None,
                text: rest.into(),
                translated_text: None,
                romanized_text: None,
                words: None,
                is_background: None,
            });
        }
    }
    lines.sort_by_key(|l| l.start_ms);
    for i in 0..lines.len().saturating_sub(1) {
        lines[i].end_ms = Some(lines[i + 1].start_ms);
    }
    lines
}
pub fn parse_yrc(raw: &str) -> Vec<LyricLine> {
    let mut lines = Vec::new();
    for line in raw.lines() {
        let Some(after) = line.trim().strip_prefix('[') else {
            continue;
        };
        let Some((timing, mut rest)) = after.split_once(']') else {
            continue;
        };
        let Some((start, dur)) = timing.split_once(',') else {
            continue;
        };
        let (Ok(start), Ok(dur)) = (start.parse::<i64>(), dur.parse::<i64>()) else {
            continue;
        };
        if start < 0 || dur < 0 {
            continue;
        }
        let mut words = Vec::new();
        while let Some(after) = rest.strip_prefix('(') {
            let Some((timing, tail)) = after.split_once(')') else {
                break;
            };
            let values: Vec<_> = timing.split(',').collect();
            if values.len() < 2 {
                break;
            }
            let (Ok(ws), Ok(wd)) = (values[0].parse::<i64>(), values[1].parse::<i64>()) else {
                break;
            };
            let next = tail.find('(').unwrap_or(tail.len());
            let text = &tail[..next];
            if ws >= 0 && wd >= 0 {
                words.push(LyricWord {
                    start_ms: ws,
                    end_ms: ws.saturating_add(wd),
                    text: text.into(),
                });
            }
            rest = &tail[next..];
        }
        if !words.is_empty() {
            lines.push(LyricLine {
                start_ms: start,
                end_ms: Some(start.saturating_add(dur)),
                text: words.iter().map(|w| w.text.as_str()).collect(),
                translated_text: None,
                romanized_text: None,
                words: Some(words),
                is_background: None,
            });
        }
    }
    lines.sort_by_key(|l| l.start_ms);
    lines
}
pub fn parse_lyrics(track: &str, lrc: &str, yrc: &str, translated: &str) -> MusicLyrics {
    let mut lines = parse_yrc(yrc);
    let has_word_timings = !lines.is_empty();
    if !has_word_timings {
        lines = parse_lrc(lrc);
    }
    let translation = parse_lrc(translated);
    for l in &mut lines {
        if let Some(t) = translation.iter().find(|t| t.start_ms == l.start_ms) {
            l.translated_text = Some(t.text.clone());
        }
    }
    let has_translation = lines.iter().any(|l| l.translated_text.is_some());
    MusicLyrics {
        track_key: track.into(),
        source: if has_word_timings {
            LyricsSource::NeteaseYrc
        } else if !lines.is_empty() {
            LyricsSource::NeteaseLrc
        } else {
            LyricsSource::None
        },
        has_word_timings,
        has_translation,
        lines,
        raw_lrc: Some(lrc.into()),
        raw_yrc: if yrc.is_empty() {
            None
        } else {
            Some(yrc.into())
        },
        raw_translated_lrc: if translated.is_empty() {
            None
        } else {
            Some(translated.into())
        },
    }
}
fn artist(v: &Value) -> String {
    if let Some(s) = v.as_str() {
        s.into()
    } else {
        v.as_array()
            .into_iter()
            .flatten()
            .filter_map(|a| a["name"].as_str())
            .collect::<Vec<_>>()
            .join(" / ")
    }
}
pub fn match_song_id(value: &Value, title: &str, artist_name: &str, album: &str) -> Option<u64> {
    fn collect<'a>(v: &'a Value, out: &mut Vec<&'a Value>) {
        match v {
            Value::Object(o) => {
                if o.contains_key("id") || o.contains_key("song_id") {
                    out.push(v);
                }
                for x in o.values() {
                    collect(x, out);
                }
            }
            Value::Array(a) => {
                for x in a {
                    collect(x, out);
                }
            }
            _ => {}
        }
    }
    let mut candidates = Vec::new();
    collect(value, &mut candidates);
    let mut ids = std::collections::BTreeSet::new();
    for v in candidates {
        let name = v["name"]
            .as_str()
            .or(v["title"].as_str())
            .unwrap_or_default();
        let ar = artist(
            v.get("artists")
                .or(v.get("ar"))
                .or(v.get("artist"))
                .unwrap_or(&Value::Null),
        );
        let al = v["album"]["name"]
            .as_str()
            .or(v["al"]["name"].as_str())
            .or(v["album"].as_str())
            .unwrap_or_default();
        let album_matches = album.is_empty() || al == album;
        if name == title
            && ar == artist_name
            && album_matches
            && let Some(id) = v["song_id"].as_u64().or(v["id"].as_u64())
        {
            ids.insert(id);
        }
    }
    if ids.len() == 1 {
        ids.first().copied()
    } else {
        None
    }
}
pub fn playing_list_song_id(title: &str, artist: &str, album: &str) -> Option<u64> {
    let path = std::path::PathBuf::from(std::env::var_os("LOCALAPPDATA")?)
        .join("NetEase/CloudMusic/webdata/file/playingList");
    let file = std::fs::File::open(path).ok()?;
    if file.metadata().ok()?.len() > 16 * 1024 * 1024 {
        return None;
    }
    let value: Value = serde_json::from_reader(file).ok()?;
    match_song_id(&value, title, artist, album)
}
#[derive(Clone)]
pub struct LyricsService {
    storage: Storage,
    client: reqwest::Client,
}
impl LyricsService {
    pub fn new(storage: Storage) -> Self {
        Self {
            storage,
            client: reqwest::Client::new(),
        }
    }
    pub async fn search_song_id(&self, title: &str, artist_name: &str) -> Option<(u64, i64)> {
        if title.trim().is_empty() {
            return None;
        }
        let query = if artist_name.trim().is_empty() {
            title.trim().to_string()
        } else {
            format!("{} {}", title.trim(), artist_name.trim())
        };
        let v: Value = self
            .client
            .get("https://music.163.com/api/search/get/web")
            .header("Referer", "https://music.163.com/")
            .query(&[("s", query), ("type", "1".into()), ("limit", "5".into())])
            .timeout(std::time::Duration::from_secs(6))
            .send()
            .await
            .ok()?
            .error_for_status()
            .ok()?
            .json()
            .await
            .ok()?;
        let songs = v["result"]["songs"].as_array()?;
        for song in songs {
            let name = song["name"].as_str().unwrap_or_default();
            let ar = artist(song.get("artists").unwrap_or(&Value::Null));
            if name.eq_ignore_ascii_case(title)
                && (artist_name.is_empty()
                    || ar.to_lowercase().contains(&artist_name.to_lowercase()))
                && let Some(id) = song["id"].as_u64()
            {
                let dur = song["duration"].as_i64().unwrap_or(0);
                return Some((id, dur));
            }
        }
        songs
            .first()
            .and_then(|song| Some((song["id"].as_u64()?, song["duration"].as_i64().unwrap_or(0))))
    }
    pub async fn get(&self, track: &str, song_id: u64) -> ApiResult<MusicLyrics> {
        if let Some(mut cached) = self.storage.lyrics(track.into()).await.map_err(error)? {
            cached.source = LyricsSource::Cache;
            return Ok(cached);
        }
        let v: Value = self
            .client
            .get("https://music.163.com/api/song/lyric")
            .query(&[
                ("id", song_id.to_string()),
                ("lv", "-1".into()),
                ("kv", "-1".into()),
                ("tv", "-1".into()),
                ("yv", "-1".into()),
            ])
            .timeout(std::time::Duration::from_secs(8))
            .send()
            .await
            .map_err(error)?
            .error_for_status()
            .map_err(error)?
            .json()
            .await
            .map_err(error)?;
        let lyrics = parse_lyrics(
            track,
            v["lrc"]["lyric"].as_str().unwrap_or_default(),
            v["yrc"]["lyric"].as_str().unwrap_or_default(),
            v["tlyric"]["lyric"].as_str().unwrap_or_default(),
        );
        self.storage
            .cache_lyrics(lyrics.clone(), Some(song_id), now())
            .await
            .map_err(error)?;
        Ok(lyrics)
    }
}
pub fn music_event(previous: &MusicState, current: &MusicState) -> Option<DomainEvent> {
    if previous.track_key != current.track_key
        || previous.connected != current.connected
        || previous.title != current.title
        || previous.artist != current.artist
        || previous.album != current.album
        || previous.song_id != current.song_id
        || previous.duration_ms != current.duration_ms
        || previous.lyrics.is_some() != current.lyrics.is_some()
    {
        return Some(DomainEvent::MusicChanged {
            music: current.clone(),
        });
    }
    if previous.playback_state != current.playback_state {
        if current.playback_state == PlaybackState::Paused {
            return Some(DomainEvent::MusicPaused {
                track_key: current.track_key.clone(),
                position_ms: current.position_ms,
                server_timestamp_ms: current.server_timestamp_ms,
            });
        }
        return Some(DomainEvent::MusicChanged {
            music: current.clone(),
        });
    }
    let elapsed = (current.server_timestamp_ms - previous.server_timestamp_ms).max(0) as f64;
    let expected = previous
        .position_ms
        .saturating_add((elapsed * previous.playback_rate) as i64)
        .min(previous.duration_ms.max(0));
    if current.position_ms.abs_diff(expected) > 400 {
        current
            .track_key
            .as_ref()
            .map(|track| DomainEvent::MusicProgressUpdated {
                track_key: track.clone(),
                position_ms: current.position_ms,
                duration_ms: current.duration_ms,
                playback_rate: current.playback_rate,
                server_timestamp_ms: current.server_timestamp_ms,
            })
    } else {
        None
    }
}
#[derive(Default)]
struct PlaybackClock {
    track_key: Option<String>,
    last_raw_smtc_pos_ms: i64,
    estimated_pos_ms: i64,
    last_tick_ms: i64,
}

impl PlaybackClock {
    fn sync_authoritative(
        &mut self,
        track_key: Option<&str>,
        position_ms: i64,
        now_ms: i64,
    ) -> i64 {
        if self.track_key.as_deref() == track_key && now_ms < self.last_tick_ms {
            // An SMTC sample taken before a concurrent tablet seek must not
            // overwrite the optimistic position published by control().
            return self.estimated_pos_ms;
        }
        self.track_key = track_key.map(str::to_owned);
        self.last_raw_smtc_pos_ms = position_ms.max(0);
        self.seek(position_ms, now_ms);
        self.estimated_pos_ms
    }

    fn sync(
        &mut self,
        track_key: Option<&str>,
        raw_pos_ms: i64,
        duration_ms: i64,
        state: PlaybackState,
        now_ms: i64,
    ) -> i64 {
        let same_track = self.track_key.as_deref() == track_key && track_key.is_some();
        if !same_track {
            self.track_key = track_key.map(str::to_owned);
            self.last_raw_smtc_pos_ms = raw_pos_ms.max(0);
            self.estimated_pos_ms = raw_pos_ms.max(0);
            self.last_tick_ms = now_ms;
            return self.estimated_pos_ms;
        }
        if raw_pos_ms > 0 && raw_pos_ms != self.last_raw_smtc_pos_ms {
            self.last_raw_smtc_pos_ms = raw_pos_ms;
            self.estimated_pos_ms = raw_pos_ms;
            self.last_tick_ms = now_ms;
            return self.estimated_pos_ms;
        }
        if state == PlaybackState::Playing {
            let delta = (now_ms - self.last_tick_ms).clamp(0, 10_000);
            self.estimated_pos_ms = self.estimated_pos_ms.saturating_add(delta);
            if duration_ms > 0 && self.estimated_pos_ms > duration_ms {
                self.estimated_pos_ms = duration_ms;
            }
        }
        self.last_tick_ms = now_ms;
        self.estimated_pos_ms
    }

    fn seek(&mut self, pos_ms: i64, now_ms: i64) {
        self.estimated_pos_ms = pos_ms.max(0);
        self.last_tick_ms = now_ms;
    }
}

#[derive(Clone)]
pub struct MusicService {
    state: StateStore,
    lyrics: LyricsService,
    controller: std::sync::Arc<dyn MediaController>,
    clock: std::sync::Arc<std::sync::Mutex<PlaybackClock>>,
    elog: std::sync::Arc<std::sync::Mutex<elog::ElogWatcher>>,
}
pub trait MediaController: Send + Sync {
    fn control(&self, payload: MusicControlPayload) -> ApiResult<()>;
}
struct NativeController;
impl MediaController for NativeController {
    fn control(&self, payload: MusicControlPayload) -> ApiResult<()> {
        #[cfg(windows)]
        {
            if payload.action == MusicAction::Seek {
                let position_ms = payload.position_ms.ok_or_else(|| {
                    ApiError::new(ErrorCode::InvalidArgument, "seek requires positionMs")
                })?;
                smtc::control(payload).or_else(|_| orpheus::seek(position_ms))
            } else {
                smtc::control(payload)
            }
        }
        #[cfg(not(windows))]
        {
            let _ = payload;
            Err(error("Windows SMTC is unavailable on this OS"))
        }
    }
}
impl MusicService {
    pub fn new(state: StateStore, storage: Storage) -> Self {
        let service = Self::with_controller(state, storage, std::sync::Arc::new(NativeController));
        #[cfg(windows)]
        {
            *service.elog.lock().expect("elog lock") = elog::ElogWatcher::open_default();
        }
        service
    }
    pub fn with_controller(
        state: StateStore,
        storage: Storage,
        controller: std::sync::Arc<dyn MediaController>,
    ) -> Self {
        Self {
            state,
            lyrics: LyricsService::new(storage),
            controller,
            clock: std::sync::Arc::default(),
            // Injected controllers never read the user's real CloudMusic log.
            elog: std::sync::Arc::default(),
        }
    }
    pub async fn control(&self, p: MusicControlPayload) -> ApiResult<()> {
        if p.action == MusicAction::Seek {
            let Some(pos) = p.position_ms else {
                return Err(ApiError::new(
                    ErrorCode::InvalidArgument,
                    "seek requires positionMs",
                ));
            };
            let ts = now();
            let position = i64::try_from(pos).map_err(|_| {
                ApiError::new(ErrorCode::InvalidArgument, "positionMs out of range")
            })?;
            self.elog.lock().expect("elog lock").note_seek(position, ts);
            self.clock
                .lock()
                .expect("music clock lock")
                .seek(position, ts);
            let mut cur = self.state.snapshot().music;
            cur.position_ms = position;
            cur.server_timestamp_ms = ts;
            let event = cur
                .track_key
                .as_ref()
                .map(|track| DomainEvent::MusicProgressUpdated {
                    track_key: track.clone(),
                    position_ms: cur.position_ms,
                    duration_ms: cur.duration_ms,
                    playback_rate: cur.playback_rate,
                    server_timestamp_ms: ts,
                });
            self.state.set_music(cur, event);
            let controller = self.controller.clone();
            return tokio::task::spawn_blocking(move || controller.control(p))
                .await
                .map_err(error)?;
        }
        let controller = self.controller.clone();
        tokio::task::spawn_blocking(move || controller.control(p))
            .await
            .map_err(error)?
    }
    pub async fn run(self) {
        let mut interval = tokio::time::interval(std::time::Duration::from_millis(500));
        let mut previous = MusicState::default();
        let mut attempted = None;
        let mut lyrics_task: Option<tokio::task::JoinHandle<_>> = None;
        #[cfg(windows)]
        let watcher = smtc::Watcher::new();
        loop {
            #[cfg(windows)]
            tokio::select! { _ = interval.tick() => {}, _ = watcher.changed.notified() => {} }
            #[cfg(not(windows))]
            interval.tick().await;
            #[cfg(windows)]
            let sampled = tokio::task::spawn_blocking(smtc::sample)
                .await
                .ok()
                .and_then(Result::ok);
            #[cfg(not(windows))]
            let sampled: Option<(MusicState, Option<(String, Vec<u8>)>)> = None;
            let (mut current, cover) = sampled.unwrap_or((
                MusicState {
                    server_timestamp_ms: now(),
                    ..MusicState::default()
                },
                None,
            ));
            if previous.track_key == current.track_key && current.song_id.is_none() {
                current.song_id = previous.song_id;
            }
            let authoritative = self
                .elog
                .lock()
                .expect("elog lock")
                .poll()
                .ok()
                .flatten()
                .filter(|snapshot| elog_matches(&current, snapshot));
            if let Some(snapshot) = &authoritative {
                current.song_id = snapshot.song_id.or(current.song_id);
                if snapshot.duration_ms > 0 {
                    current.duration_ms = snapshot.duration_ms;
                }
                if current.artist.is_empty() {
                    current.artist = snapshot.artist.clone();
                }
                if current.album.is_empty() {
                    current.album = snapshot.album.clone();
                }
                current.position_ms = snapshot.position_ms;
                current.playback_state = if snapshot.ended {
                    PlaybackState::Stopped
                } else if snapshot.pausing {
                    PlaybackState::Paused
                } else {
                    PlaybackState::Playing
                };
                current.playback_rate = if snapshot.pausing || snapshot.ended {
                    0.0
                } else {
                    1.0
                };
            }
            if let Some(key) = current.track_key.clone() {
                if let Some((mime, bytes)) = cover {
                    self.state.put_cover(key.clone(), mime, bytes);
                    current.cover_url = Some(format!("/api/v1/music/cover/{key}"));
                }
                if previous.track_key == current.track_key {
                    current.lyrics = previous.lyrics.clone();
                }
                if attempted.as_ref() != Some(&key) {
                    attempted = Some(key.clone());
                    if let Some(task) = lyrics_task.take() {
                        task.abort();
                    }
                    let lyrics = self.lyrics.clone();
                    let song = current.clone();
                    // Network latency must not stall the 500ms playback sampler.
                    lyrics_task = Some(tokio::spawn(async move {
                        let resolved = if let Some(id) = song.song_id {
                            Some((id, song.duration_ms))
                        } else {
                            lyrics.search_song_id(&song.title, &song.artist).await
                        };
                        let result = if let Some((id, duration)) = resolved {
                            Some((id, duration, lyrics.get(&key, id).await.ok()))
                        } else {
                            None
                        };
                        (key, result)
                    }));
                } else if current.duration_ms <= 0 && previous.duration_ms > 0 {
                    current.duration_ms = previous.duration_ms;
                }
                if lyrics_task.as_ref().is_some_and(|task| task.is_finished())
                    && let Some(task) = lyrics_task.take()
                    && let Ok((key, Some((id, duration, lyrics)))) = task.await
                    && current.track_key.as_ref() == Some(&key)
                {
                    if current.song_id.is_none() {
                        current.song_id = Some(id);
                    }
                    if current.duration_ms <= 0 {
                        current.duration_ms = duration;
                    }
                    current.lyrics = lyrics;
                }
            }
            let ts = current.server_timestamp_ms;
            let mut clock = self.clock.lock().expect("music clock lock");
            let tracked_pos = if authoritative.is_some() {
                clock.sync_authoritative(current.track_key.as_deref(), current.position_ms, ts)
            } else {
                clock.sync(
                    current.track_key.as_deref(),
                    current.position_ms,
                    current.duration_ms,
                    current.playback_state,
                    ts,
                )
            };
            current.position_ms = tracked_pos;
            let event = music_event(&previous, &current);
            self.state.set_music(current.clone(), event);
            previous = current;
        }
    }
}
fn elog_matches(current: &MusicState, snapshot: &elog::ElogSnapshot) -> bool {
    if !current.connected {
        return false;
    }
    if let Some(id) = current.song_id {
        return snapshot.song_id == Some(id);
    }
    if snapshot.title.is_empty()
        && snapshot.song_id.is_some()
        && current
            .source_app
            .as_deref()
            .is_some_and(|app| app.to_ascii_lowercase().contains("cloudmusic"))
    {
        return true;
    }
    fn normalized(s: &str) -> String {
        s.chars()
            .filter(|c| c.is_alphanumeric())
            .flat_map(char::to_lowercase)
            .collect()
    }
    let title = normalized(&current.title);
    let logged = normalized(&snapshot.title);
    !title.is_empty()
        && !logged.is_empty()
        && (title == logged
            || (title.chars().count().min(logged.chars().count()) >= 3
                && (title.contains(&logged) || logged.contains(&title))))
}
#[cfg(windows)]
mod smtc {
    use super::*;
    use windows::{
        Foundation::{EventRegistrationToken, TypedEventHandler},
        Media::Control::{
            GlobalSystemMediaTransportControlsSession as Session,
            GlobalSystemMediaTransportControlsSessionManager as Manager,
            GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
        },
        Storage::Streams::DataReader,
        Win32::System::WinRT::{RO_INIT_MULTITHREADED, RoInitialize, RoUninitialize},
    };
    struct Apartment;
    impl Apartment {
        fn enter() -> ApiResult<Self> {
            unsafe { RoInitialize(RO_INIT_MULTITHREADED) }.map_err(error)?;
            Ok(Self)
        }
    }
    impl Drop for Apartment {
        fn drop(&mut self) {
            unsafe { RoUninitialize() }
        }
    }
    pub struct Watcher {
        pub changed: std::sync::Arc<tokio::sync::Notify>,
        stop: std::sync::Arc<std::sync::atomic::AtomicBool>,
    }
    struct SessionEvents {
        session: Session,
        media: Option<EventRegistrationToken>,
        playback: Option<EventRegistrationToken>,
        timeline: Option<EventRegistrationToken>,
    }
    impl Drop for SessionEvents {
        fn drop(&mut self) {
            if let Some(token) = self.media {
                let _ = self.session.RemoveMediaPropertiesChanged(token);
            }
            if let Some(token) = self.playback {
                let _ = self.session.RemovePlaybackInfoChanged(token);
            }
            if let Some(token) = self.timeline {
                let _ = self.session.RemoveTimelinePropertiesChanged(token);
            }
        }
    }
    impl Watcher {
        pub fn new() -> Self {
            use std::sync::{
                Arc,
                atomic::{AtomicBool, Ordering},
            };
            let changed = Arc::new(tokio::sync::Notify::new());
            let stop = Arc::new(AtomicBool::new(false));
            let signal = changed.clone();
            let cancelled = stop.clone();
            std::thread::spawn(move || {
                let Ok(_apartment) = Apartment::enter() else {
                    return;
                };
                let Ok(manager) = Manager::RequestAsync().and_then(|op| op.get()) else {
                    return;
                };
                let refresh = Arc::new(AtomicBool::new(true));
                let refresh_signal = refresh.clone();
                let manager_signal = signal.clone();
                let token = manager
                    .SessionsChanged(&TypedEventHandler::new(move |_, _| {
                        refresh_signal.store(true, Ordering::Release);
                        manager_signal.notify_one();
                        Ok(())
                    }))
                    .ok();
                let mut subscriptions = None;
                while !cancelled.load(Ordering::Acquire) {
                    if refresh.swap(false, Ordering::AcqRel) {
                        subscriptions = None;
                        if let Ok(session) = session() {
                            let media_signal = signal.clone();
                            let media = session
                                .MediaPropertiesChanged(&TypedEventHandler::new(move |_, _| {
                                    media_signal.notify_one();
                                    Ok(())
                                }))
                                .ok();
                            let playback_signal = signal.clone();
                            let playback = session
                                .PlaybackInfoChanged(&TypedEventHandler::new(move |_, _| {
                                    playback_signal.notify_one();
                                    Ok(())
                                }))
                                .ok();
                            let timeline_signal = signal.clone();
                            let timeline = session
                                .TimelinePropertiesChanged(&TypedEventHandler::new(move |_, _| {
                                    timeline_signal.notify_one();
                                    Ok(())
                                }))
                                .ok();
                            subscriptions = Some(SessionEvents {
                                session,
                                media,
                                playback,
                                timeline,
                            });
                        }
                    }
                    std::thread::sleep(std::time::Duration::from_millis(100));
                }
                drop(subscriptions);
                if let Some(token) = token {
                    let _ = manager.RemoveSessionsChanged(token);
                }
            });
            Self { changed, stop }
        }
    }
    impl Drop for Watcher {
        fn drop(&mut self) {
            self.stop.store(true, std::sync::atomic::Ordering::Release);
        }
    }
    fn session() -> ApiResult<Session> {
        let manager = Manager::RequestAsync()
            .map_err(error)?
            .get()
            .map_err(error)?;
        let sessions = manager.GetSessions().map_err(error)?;
        for s in sessions {
            let name = s
                .SourceAppUserModelId()
                .map_err(error)?
                .to_string()
                .to_lowercase();
            if name.contains("cloudmusic") || name.contains("netease") {
                return Ok(s);
            }
        }
        Err(error("NetEase CloudMusic SMTC session not found"))
    }
    pub fn control(p: MusicControlPayload) -> ApiResult<()> {
        let _apartment = Apartment::enter()?;
        let session = session()?;
        let operation = match p.action {
            MusicAction::Play => session.TryPlayAsync(),
            MusicAction::Pause => session.TryPauseAsync(),
            MusicAction::Toggle => session.TryTogglePlayPauseAsync(),
            MusicAction::Next => session.TrySkipNextAsync(),
            MusicAction::Previous => session.TrySkipPreviousAsync(),
            MusicAction::Seek => {
                let can_seek = session
                    .GetPlaybackInfo()
                    .and_then(|p| p.Controls())
                    .and_then(|c| c.IsPlaybackPositionEnabled())
                    .unwrap_or(false);
                if !can_seek {
                    return Err(error("SMTC session does not support playback seek"));
                }
                let pos = p
                    .position_ms
                    .and_then(|p| p.checked_mul(10000))
                    .and_then(|p| i64::try_from(p).ok())
                    .ok_or_else(|| {
                        ApiError::new(ErrorCode::InvalidArgument, "positionMs out of range")
                    })?;
                session.TryChangePlaybackPositionAsync(pos)
            }
        }
        .map_err(error)?;
        if operation.get().map_err(error)? {
            Ok(())
        } else {
            Err(error("SMTC rejected media control"))
        }
    }
    type Sample = (MusicState, Option<(String, Vec<u8>)>);
    pub fn sample() -> ApiResult<Sample> {
        let _apartment = Apartment::enter()?;
        let session = session()?;
        let props = session
            .TryGetMediaPropertiesAsync()
            .map_err(error)?
            .get()
            .map_err(error)?;
        let title = props.Title().map_err(error)?.to_string();
        let artist = props.Artist().map_err(error)?.to_string();
        let album = props.AlbumTitle().map_err(error)?.to_string();
        let track = hex::encode(Sha256::digest(format!("{title}\0{artist}\0{album}")));
        let playback = session.GetPlaybackInfo().map_err(error)?;
        let state = match playback.PlaybackStatus().map_err(error)? {
            Status::Playing => PlaybackState::Playing,
            Status::Paused => PlaybackState::Paused,
            _ => PlaybackState::Stopped,
        };
        let timeline = session.GetTimelineProperties().map_err(error)?;
        let start = timeline.StartTime().map_err(error)?.Duration / 10000;
        let duration = (timeline.EndTime().map_err(error)?.Duration / 10000 - start).max(0);
        let rate = if state == PlaybackState::Playing {
            playback
                .PlaybackRate()
                .and_then(|r| r.Value())
                .unwrap_or(1.0)
        } else {
            0.0
        };
        let stamp = now();
        let updated =
            timeline.LastUpdatedTime().map_err(error)?.UniversalTime / 10000 - 11644473600000;
        let position = (timeline.Position().map_err(error)?.Duration / 10000 - start)
            .saturating_add(((stamp - updated).max(0) as f64 * rate) as i64)
            .clamp(0, duration);
        let cover = (|| {
            let stream = props.Thumbnail().ok()?.OpenReadAsync().ok()?.get().ok()?;
            let size = stream.Size().ok()?;
            if size == 0 || size > 8 * 1024 * 1024 {
                return None;
            }
            let mime = stream.ContentType().ok()?.to_string();
            if !mime.starts_with("image/") {
                return None;
            }
            let reader = DataReader::CreateDataReader(&stream).ok()?;
            let loaded = reader.LoadAsync(size as u32).ok()?.get().ok()?;
            let mut bytes = vec![0; loaded as usize];
            reader.ReadBytes(&mut bytes).ok()?;
            Some((mime, bytes))
        })();
        Ok((
            MusicState {
                connected: true,
                source_app: Some(session.SourceAppUserModelId().map_err(error)?.to_string()),
                track_key: Some(track),
                song_id: playing_list_song_id(&title, &artist, &album),
                title,
                artist,
                album,
                cover_url: None,
                playback_state: state,
                duration_ms: duration,
                position_ms: position,
                playback_rate: rate,
                server_timestamp_ms: stamp,
                lyrics: None,
            },
            cover,
        ))
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn authoritative_clock_accepts_forward_backward_zero_and_paused_positions() {
        let mut clock = PlaybackClock::default();
        for (position, time) in [
            (10000, 1000),
            (50000, 2000),
            (2000, 3000),
            (0, 4000),
            (0, 4500),
        ] {
            assert_eq!(
                clock.sync_authoritative(Some("track"), position, time),
                position
            );
        }
        assert_eq!(
            clock.sync(Some("track"), 0, 60000, PlaybackState::Paused, 5000),
            0
        );
        assert_eq!(
            clock.sync(Some("track"), 0, 60000, PlaybackState::Playing, 5500),
            500
        );
        assert_eq!(clock.sync_authoritative(Some("next"), 0, 6000), 0);
        clock.seek(30000, 7000);
        assert_eq!(clock.sync_authoritative(Some("next"), 0, 6500), 30000);
    }

    #[test]
    fn elog_matching_requires_connected_track_and_rejects_conflicting_id() {
        let mut current = MusicState {
            connected: true,
            title: "Example Song (Live)".into(),
            ..Default::default()
        };
        let mut snapshot = elog::ElogSnapshot {
            song_id: Some(42),
            title: "example song".into(),
            artist: String::new(),
            album: String::new(),
            duration_ms: 100000,
            position_ms: 0,
            pausing: false,
            ended: false,
        };
        assert!(elog_matches(&current, &snapshot));
        current.song_id = Some(43);
        assert!(!elog_matches(&current, &snapshot));
        current.song_id = Some(42);
        snapshot.title = "different".into();
        assert!(elog_matches(&current, &snapshot));
        current.connected = false;
        assert!(!elog_matches(&current, &snapshot));
        current.connected = true;
        current.song_id = None;
        snapshot.title.clear();
        assert!(!elog_matches(&current, &snapshot));
    }

    struct RejectControl;
    impl MediaController for RejectControl {
        fn control(&self, _: MusicControlPayload) -> ApiResult<()> {
            Err(error("test controller rejected seek"))
        }
    }
    #[tokio::test]
    async fn seek_publishes_immediately_and_propagates_controller_failure() {
        let storage = Storage::open(":memory:").await.unwrap();
        let state = StateStore::new("test".into());
        state.set_music(
            MusicState {
                track_key: Some("test-track".into()),
                duration_ms: 100000,
                ..Default::default()
            },
            None,
        );
        let service = MusicService::with_controller(
            state.clone(),
            storage,
            std::sync::Arc::new(RejectControl),
        );
        assert!(service.elog.lock().unwrap().snapshot(now()).is_none());
        let mut events = state.events.subscribe();
        let result = service
            .control(MusicControlPayload {
                action: MusicAction::Seek,
                position_ms: Some(42500),
            })
            .await;
        assert_eq!(result.unwrap_err().message, "test controller rejected seek");
        assert_eq!(state.snapshot().music.position_ms, 42500);
        assert_eq!(service.clock.lock().unwrap().estimated_pos_ms, 42500);
        let event = events.try_recv().unwrap();
        assert!(matches!(
            event.event,
            DomainEvent::MusicProgressUpdated {
                position_ms: 42500,
                ..
            }
        ));
        assert!(
            service
                .control(MusicControlPayload {
                    action: MusicAction::Seek,
                    position_ms: None
                })
                .await
                .is_err()
        );
        assert!(
            service
                .control(MusicControlPayload {
                    action: MusicAction::Seek,
                    position_ms: Some(u64::MAX)
                })
                .await
                .is_err()
        );
    }
    #[test]
    fn lrc_offsets_multiple_timestamps_and_translation() {
        let l = parse_lrc("[offset:10]\n[00:01.25][00:02.500]hello\n[00:03]world");
        assert_eq!(l.len(), 3);
        assert_eq!(l[0].start_ms, 1260);
        assert_eq!(l[1].text, "hello");
        assert_eq!(l[0].end_ms, Some(2510));
        let m = parse_lyrics("t", "[00:01]hello", "", "[00:01]你好");
        assert!(m.has_translation);
    }
    #[test]
    fn yrc_unicode_words() {
        let m = parse_lyrics(
            "t",
            "",
            "[1000,600](1000,200,0)你(1200,400,0)好",
            "[00:01]Hello",
        );
        assert_eq!(m.lines[0].text, "你好");
        assert_eq!(m.lines[0].words.as_ref().unwrap()[1].end_ms, 1600);
        assert!(m.has_translation && m.has_word_timings);
    }
    #[test]
    fn exact_song_match_rejects_ambiguity() {
        let v =
            serde_json::json!([{"id":1,"name":"a","artists":[{"name":"b"}],"album":{"name":"c"}}]);
        assert_eq!(match_song_id(&v, "a", "b", "c"), Some(1));
        assert_eq!(match_song_id(&v, "a", "wrong", "c"), None);
    }
    #[test]
    fn progress_is_only_sent_for_drift() {
        let a = MusicState {
            track_key: Some("t".into()),
            playback_state: PlaybackState::Playing,
            playback_rate: 1.0,
            duration_ms: 10000,
            ..Default::default()
        };
        let mut b = a.clone();
        b.server_timestamp_ms = 1000;
        b.position_ms = 1400;
        assert!(music_event(&a, &b).is_none());
        b.position_ms = 1401;
        assert!(matches!(
            music_event(&a, &b),
            Some(DomainEvent::MusicProgressUpdated { .. })
        ));
    }
}
