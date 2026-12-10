//! Local Antigravity session discovery with mandatory self-recursion protection.
use async_trait::async_trait;
use luodesk_agent::AgentAdapter;
use luodesk_core::StateStore;
use luodesk_protocol::*;
use serde_json::{Value, json};
use std::{
    collections::{HashMap, HashSet},
    io::{BufRead, BufReader, Read, Seek, SeekFrom},
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
};
use tokio::{io::AsyncBufReadExt, process::Command};
const TAIL_LIMIT: u64 = 1024 * 1024;
fn now() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64
}
fn error(e: impl std::fmt::Display) -> ApiError {
    ApiError::new(ErrorCode::AgentUnavailable, e.to_string())
}
#[derive(Clone, Default)]
pub struct Protection {
    ids: HashSet<String>,
}
impl Protection {
    pub fn from_environment() -> Self {
        let mut ids = HashSet::new();
        if let Ok(id) = std::env::var("ANTIGRAVITY_CONVERSATION_ID") {
            ids.insert(id);
        }
        if let Ok(value) = std::env::var("LUODESK_PROTECTED_CONVERSATIONS") {
            ids.extend(
                value
                    .split([',', ';', ' ', '\n'])
                    .filter(|v| !v.is_empty())
                    .map(str::to_owned),
            );
        }
        Self { ids }
    }
    pub fn new(ids: impl IntoIterator<Item = String>) -> Self {
        Self {
            ids: ids.into_iter().collect(),
        }
    }
    pub fn contains(&self, id: &str) -> bool {
        self.ids.contains(id)
    }
    pub fn check(&self, id: &str) -> ApiResult<()> {
        if self.contains(id) {
            Err(ApiError::new(
                ErrorCode::ProtectedSession,
                "Antigravity conversation is protected",
            ))
        } else {
            Ok(())
        }
    }
}
pub fn read_transcript_tail(path: &Path) -> std::io::Result<Vec<Value>> {
    let mut file = std::fs::File::open(path)?;
    let length = file.metadata()?.len();
    let start = length.saturating_sub(TAIL_LIMIT);
    file.seek(SeekFrom::Start(start))?;
    let mut reader = BufReader::new(file.take(TAIL_LIMIT));
    if start > 0 {
        let mut discard = Vec::new();
        reader.read_until(b'\n', &mut discard)?;
    }
    let mut result = Vec::new();
    let mut line = Vec::new();
    while reader.read_until(b'\n', &mut line)? > 0 {
        if let Ok(v) = serde_json::from_slice(&line) {
            result.push(v);
        }
        line.clear();
    }
    Ok(result)
}
pub struct AntigravityAdapter {
    root: PathBuf,
    protection: Protection,
    state: StateStore,
    status: Mutex<AgentSummary>,
    running: Arc<Mutex<HashMap<String, tokio::task::AbortHandle>>>,
    cli: Option<PathBuf>,
}
impl AntigravityAdapter {
    pub fn new(state: StateStore) -> Self {
        let root = std::env::var_os("USERPROFILE")
            .map(PathBuf::from)
            .unwrap_or_default()
            .join(".gemini/antigravity/brain");
        Self::with_root(state, root, Protection::from_environment())
    }
    pub fn with_root(state: StateStore, root: PathBuf, protection: Protection) -> Self {
        let cli = std::env::var_os("PATH")
            .into_iter()
            .flat_map(|p| std::env::split_paths(&p).collect::<Vec<_>>())
            .flat_map(|p| [p.join("agy.exe"), p.join("agy.cmd"), p.join("agy")])
            .find(|p| p.is_file());
        let exists = root.is_dir();
        let writable = cli.is_some();
        Self{root,protection,state,status:Mutex::new(AgentSummary{id:"antigravity".into(),kind:AgentKind::Antigravity,display_name:"Antigravity".into(),version:None,connection_state:if exists{AgentConnectionState::Connected}else{AgentConnectionState::Unavailable},work_state:AgentWorkState::Idle,active_session_count:0,pending_approval_count:0,capabilities:AgentCapabilities{list_sessions:true,send_message:writable,abort_turn:writable,stream_messages:true,attach_existing_sessions:true,notes:Some("Native cross-process approval interception is unavailable; protected conversations are read only".into()),..Default::default()},last_error:if exists{None}else{Some("Antigravity brain directory not found".into())},updated_at_ms:now()}),running:Arc::default(),cli}
    }
    pub async fn probe_conversation_service(&self) -> ApiResult<Value> {
        let address = std::env::var("ANTIGRAVITY_LS_ADDRESS").map_err(error)?;
        let csrf = std::env::var("ANTIGRAVITY_CSRF_TOKEN").map_err(error)?;
        let address = if address.starts_with("http://") || address.starts_with("https://") {
            address
        } else {
            format!("http://{address}")
        };
        let url = reqwest::Url::parse(&address).map_err(error)?;
        if !matches!(
            url.host_str(),
            Some("127.0.0.1" | "localhost" | "[::1]" | "::1")
        ) {
            return Err(ApiError::new(
                ErrorCode::Forbidden,
                "ConversationService must be local",
            ));
        }
        reqwest::Client::new()
            .post(format!(
                "{}/product.v1.ConversationService/ListConversations",
                address.trim_end_matches('/')
            ))
            .header("Connect-Protocol-Version", "1")
            .header("x-antigravity-csrf-token", csrf)
            .timeout(std::time::Duration::from_secs(3))
            .json(&json!({"pageSize": 50, "includeArchived": false}))
            .send()
            .await
            .map_err(error)?
            .error_for_status()
            .map_err(error)?
            .json()
            .await
            .map_err(error)
    }
    fn verify(&self, id: &str) -> ApiResult<()> {
        self.protection.check(id)?;
        let detail = self.state.detail(id)?;
        if detail.session.agent_id != "antigravity" {
            return Err(ApiError::new(
                ErrorCode::InvalidArgument,
                "agent/session mismatch",
            ));
        }
        if detail.session.protected_self || detail.session.read_only {
            return Err(ApiError::new(
                ErrorCode::ProtectedSession,
                "read only conversation",
            ));
        }
        Ok(())
    }
    fn scan(&self) -> ApiResult<Vec<SessionSummary>> {
        let entries = std::fs::read_dir(&self.root).map_err(error)?;
        let mut sessions = Vec::new();
        for entry in entries.flatten() {
            if !entry.file_type().map(|t| t.is_dir()).unwrap_or(false) {
                continue;
            }
            let id = entry.file_name().to_string_lossy().into_owned();
            let protected = self.protection.contains(&id);
            let modified = entry
                .metadata()
                .ok()
                .and_then(|m| m.modified().ok())
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as i64)
                .unwrap_or(0);
            let records =
                read_transcript_tail(&entry.path().join(".system_generated/logs/transcript.jsonl"))
                    .unwrap_or_default();
            let title = records
                .iter()
                .find_map(|v| v["title"].as_str())
                .unwrap_or(&id)
                .to_owned();
            let summary = SessionSummary {
                id: id.clone(),
                agent_id: "antigravity".into(),
                title,
                project_path: None,
                project_name: None,
                work_state: if self.running.lock().expect("running lock").contains_key(&id) {
                    AgentWorkState::Working
                } else {
                    AgentWorkState::Idle
                },
                read_only: protected || self.cli.is_none(),
                protected_self: protected,
                pending_approval_count: 0,
                last_message_preview: records
                    .last()
                    .and_then(|v| v["content"].as_str())
                    .map(|s| s.chars().take(160).collect()),
                created_at_ms: modified,
                updated_at_ms: modified,
            };
            self.state.upsert_session(summary.clone());
            for (i, v) in records.iter().enumerate() {
                let content = v["content"]
                    .as_str()
                    .or(v["text"].as_str())
                    .unwrap_or_default();
                let mid = v["id"]
                    .as_str()
                    .map(str::to_owned)
                    .unwrap_or_else(|| format!("{id}:{i}:{}", v["timestamp"]));
                if !content.is_empty()
                    && !self.state.detail(&id)?.messages.iter().any(|m| m.id == mid)
                {
                    self.state.message_delta(
                        &id,
                        &mid,
                        if v["role"] == "user" {
                            MessageRole::User
                        } else {
                            MessageRole::Assistant
                        },
                        content,
                        None,
                        true,
                    );
                }
            }
            sessions.push(summary);
        }
        Ok(sessions)
    }
}
#[async_trait]
impl AgentAdapter for AntigravityAdapter {
    fn summary(&self) -> AgentSummary {
        self.status.lock().expect("status lock").clone()
    }
    async fn list_sessions(&self) -> ApiResult<Vec<SessionSummary>> {
        let scanned = self.scan();
        let probe = if std::env::var_os("ANTIGRAVITY_LS_ADDRESS").is_some()
            && std::env::var_os("ANTIGRAVITY_CSRF_TOKEN").is_some()
        {
            Some(self.probe_conversation_service().await)
        } else {
            None
        };
        let mut summary = self.status.lock().expect("status lock");
        summary.updated_at_ms = now();
        match (&scanned, probe) {
            (Err(e), _) => {
                summary.connection_state = AgentConnectionState::Unavailable;
                summary.last_error = Some(e.message.clone());
            }
            (Ok(_), Some(Err(e))) => {
                summary.connection_state = AgentConnectionState::Degraded;
                summary.last_error = Some(e.message);
            }
            _ => {
                summary.connection_state = AgentConnectionState::Connected;
                summary.last_error = None;
            }
        }
        scanned
    }
    async fn create_session(&self, _: CreateSessionRequest) -> ApiResult<SessionSummary> {
        Err(ApiError::new(
            ErrorCode::CapabilityUnsupported,
            "create Antigravity sessions in its desktop app",
        ))
    }
    async fn send_message(&self, id: &str, content: &str) -> ApiResult<()> {
        self.verify(id)?;
        let cli = self
            .cli
            .as_ref()
            .ok_or_else(|| error("agy executable not found"))?;
        if self.running.lock().expect("running lock").contains_key(id) {
            return Err(ApiError::new(
                ErrorCode::InvalidArgument,
                "conversation already running",
            ));
        }
        let mut cmd = Command::new(cli);
        cmd.args([
            "--output-format",
            "stream-json",
            "--conversation",
            id,
            "--print",
            content,
        ])
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::null())
        .kill_on_drop(true);
        #[cfg(windows)]
        cmd.creation_flags(0x0800_0000);
        let mut child = cmd.spawn().map_err(error)?;
        let stdout = child
            .stdout
            .take()
            .ok_or_else(|| error("missing agy stdout"))?;
        let state = self.state.clone();
        let sid = id.to_owned();
        let running = self.running.clone();
        let (start_tx, start_rx) = tokio::sync::oneshot::channel::<()>();
        let task = tokio::spawn(async move {
            let _ = start_rx.await;
            let mut reader = tokio::io::BufReader::new(stdout);
            let mid = uuid::Uuid::new_v4().to_string();
            let mut failed = false;
            loop {
                let mut line = Vec::new();
                let read = tokio::io::AsyncReadExt::take(&mut reader, TAIL_LIMIT + 1)
                    .read_until(b'\n', &mut line)
                    .await;
                match read {
                    Ok(0) => break,
                    Ok(_) if line.len() <= TAIL_LIMIT as usize => {
                        if let Ok(v) = serde_json::from_slice::<Value>(&line) {
                            let content = v["delta"]
                                .as_str()
                                .or(v["text"].as_str())
                                .or(v["content"].as_str())
                                .or(v["message"]["content"].as_str());
                            if let Some(delta) = content {
                                state.message_delta(
                                    &sid,
                                    &mid,
                                    MessageRole::Assistant,
                                    delta,
                                    None,
                                    false,
                                );
                            }
                        }
                    }
                    _ => {
                        failed = true;
                        break;
                    }
                }
            }
            let success = !failed && child.wait().await.is_ok_and(|s| s.success());
            state.message_delta(&sid, &mid, MessageRole::Assistant, "", None, true);
            state.set_work(
                &sid,
                if success {
                    AgentWorkState::Completed
                } else {
                    AgentWorkState::Failed
                },
            );
            running.lock().expect("running lock").remove(&sid);
        });
        self.running
            .lock()
            .expect("running lock")
            .insert(id.into(), task.abort_handle());
        let _ = start_tx.send(());
        self.state.set_work(id, AgentWorkState::Working);
        Ok(())
    }
    async fn abort(&self, id: &str) -> ApiResult<()> {
        self.verify(id)?;
        if let Some(task) = self.running.lock().expect("running lock").remove(id) {
            task.abort();
            self.state.set_work(id, AgentWorkState::Idle);
            Ok(())
        } else {
            Err(ApiError::new(
                ErrorCode::InvalidArgument,
                "no active agy process",
            ))
        }
    }
    async fn resolve_approval(
        &self,
        a: &ApprovalRequestItem,
        _: &ResolveApprovalPayload,
    ) -> ApiResult<()> {
        self.protection.check(&a.session_id)?;
        Err(ApiError::new(
            ErrorCode::CapabilityUnsupported,
            "Antigravity native approvals cannot be intercepted",
        ))
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn protected_guard() {
        let p = Protection::new(["self".into()]);
        assert_eq!(
            p.check("self").unwrap_err().code,
            ErrorCode::ProtectedSession
        );
        p.check("other").unwrap();
    }
    #[test]
    fn bounded_tail_handles_large_incomplete_line() {
        let dir = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        std::fs::create_dir(&dir).unwrap();
        let path = dir.join("transcript.jsonl");
        let mut bytes = vec![b'x'; TAIL_LIMIT as usize * 2];
        bytes.extend_from_slice(b"\n{\"role\":\"assistant\",\"content\":\"hello\"}\npartial");
        std::fs::write(&path, bytes).unwrap();
        let tail = read_transcript_tail(&path).unwrap();
        assert_eq!(tail.len(), 1);
        assert_eq!(tail[0]["content"], "hello");
        std::fs::remove_file(path).unwrap();
        std::fs::remove_dir(dir).unwrap();
    }
}
