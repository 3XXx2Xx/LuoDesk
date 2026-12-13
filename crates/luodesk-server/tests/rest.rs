use async_trait::async_trait;
use axum::{
    Router,
    body::Body,
    extract::ConnectInfo,
    http::{Request, StatusCode},
};
use http_body_util::BodyExt;
use luodesk_agent::AgentAdapter;
use luodesk_protocol::*;
use luodesk_security::now_ms;
use luodesk_server::*;
use serde_json::{Value, json};
use std::{
    net::SocketAddr,
    sync::{
        Arc,
        atomic::{AtomicUsize, Ordering},
    },
};
use tower::ServiceExt;
fn session(id: &str) -> SessionSummary {
    SessionSummary {
        id: id.into(),
        agent_id: "test".into(),
        title: "Test session".into(),
        project_path: None,
        project_name: None,
        work_state: AgentWorkState::Idle,
        read_only: false,
        protected_self: false,
        pending_approval_count: 0,
        last_message_preview: None,
        created_at_ms: 1,
        updated_at_ms: 1,
    }
}
fn approval() -> ApprovalRequestItem {
    ApprovalRequestItem {
        id: "approval".into(),
        request_id: "rpc-1".into(),
        agent_id: "test".into(),
        session_id: "session".into(),
        kind: ApprovalKind::CommandExecution,
        title: "Command".into(),
        description: "Approval".into(),
        command: Some("echo hello".into()),
        file_paths: vec![],
        diff_preview: None,
        risk_level: RiskLevel::High,
        choices: None,
        status: ApprovalStatus::Pending,
        created_at_ms: 1,
        resolved_at_ms: None,
        resolved_by_device_id: None,
        resolution_note: None,
    }
}
struct Adapter {
    state: luodesk_core::StateStore,
    resolutions: Arc<AtomicUsize>,
}
#[async_trait]
impl AgentAdapter for Adapter {
    fn summary(&self) -> AgentSummary {
        AgentSummary {
            id: "test".into(),
            kind: AgentKind::Codex,
            display_name: "Test adapter".into(),
            version: None,
            connection_state: AgentConnectionState::Connected,
            work_state: AgentWorkState::Idle,
            active_session_count: 0,
            pending_approval_count: 0,
            capabilities: AgentCapabilities {
                create_session: true,
                list_sessions: true,
                send_message: true,
                abort_turn: true,
                approvals: true,
                ..Default::default()
            },
            last_error: None,
            updated_at_ms: 1,
        }
    }
    async fn list_sessions(&self) -> ApiResult<Vec<SessionSummary>> {
        Ok(vec![session("session")])
    }
    async fn create_session(&self, _: CreateSessionRequest) -> ApiResult<SessionSummary> {
        Ok(session("session"))
    }
    async fn send_message(&self, id: &str, content: &str) -> ApiResult<()> {
        self.state
            .message_delta(id, "user", MessageRole::User, content, None, true);
        Ok(())
    }
    async fn abort(&self, _: &str) -> ApiResult<()> {
        Ok(())
    }
    async fn resolve_approval(
        &self,
        _: &ApprovalRequestItem,
        _: &ResolveApprovalPayload,
    ) -> ApiResult<()> {
        self.resolutions.fetch_add(1, Ordering::SeqCst);
        tokio::time::sleep(std::time::Duration::from_millis(10)).await;
        Ok(())
    }
}
struct Media;
impl luodesk_music::MediaController for Media {
    fn control(&self, _: MusicControlPayload) -> ApiResult<()> {
        Ok(())
    }
}
async fn setup() -> (AppState, Router, String, Arc<AtomicUsize>) {
    let mut state = AppState::new(&ServerConfig {
        db_path: ":memory:".into(),
        no_adapters: true,
        ..Default::default()
    })
    .await
    .unwrap();
    state.music = luodesk_music::MusicService::with_controller(
        state.store.clone(),
        state.storage.clone(),
        Arc::new(Media),
    );
    let resolutions = Arc::new(AtomicUsize::new(0));
    state.registry.register(Arc::new(Adapter {
        state: state.store.clone(),
        resolutions: resolutions.clone(),
    }));
    let (_, token) = state
        .tokens
        .issue("tablet".into(), "android".into())
        .await
        .unwrap();
    let app = build_router(state.clone(), None);
    (state, app, token, resolutions)
}
async fn request(
    app: &Router,
    method: &str,
    path: &str,
    token: Option<&str>,
    body: Option<Value>,
    local: bool,
    headers: &[(&str, String)],
) -> (StatusCode, Vec<u8>) {
    let mut builder = Request::builder().method(method).uri(path);
    if let Some(token) = token {
        builder = builder.header("Authorization", format!("Bearer {token}"));
    }
    for (k, v) in headers {
        builder = builder.header(*k, v);
    }
    let mut req = if let Some(v) = body {
        builder
            .header("Content-Type", "application/json")
            .body(Body::from(v.to_string()))
            .unwrap()
    } else {
        builder.body(Body::empty()).unwrap()
    };
    req.extensions_mut().insert(ConnectInfo(
        if local {
            "127.0.0.1:1234"
        } else {
            "192.0.2.1:1234"
        }
        .parse::<SocketAddr>()
        .unwrap(),
    ));
    let response = app.clone().oneshot(req).await.unwrap();
    let code = response.status();
    let bytes = response
        .into_body()
        .collect()
        .await
        .unwrap()
        .to_bytes()
        .to_vec();
    (code, bytes)
}
fn value(bytes: &[u8]) -> Value {
    serde_json::from_slice(bytes).unwrap()
}
#[tokio::test]
async fn music_playlist_and_control_extensions_are_authenticated() {
    let (state, app, token, _) = setup().await;
    let path = "/api/v1/music/playlist";
    assert_eq!(
        request(&app, "GET", path, None, None, false, &[]).await.0,
        401
    );
    let control = "/api/v1/music/control";
    for action in ["set_play_mode", "play_track", "toggle_like"] {
        let body = json!({"action":action});
        assert_eq!(
            request(&app, "POST", control, None, Some(body.clone()), false, &[])
                .await
                .0,
            401
        );
        assert_eq!(
            request(&app, "POST", control, Some(&token), Some(body), false, &[])
                .await
                .0,
            400
        );
    }
    state.store.set_music(
        MusicState {
            connected: true,
            song_id: Some(17),
            ..Default::default()
        },
        None,
    );
    let (status, body) = request(&app, "GET", path, Some(&token), None, false, &[]).await;
    assert_eq!(status, 200);
    assert_eq!(
        value(&body),
        json!({"currentSongId":17,"total":0,"tracks":[]})
    );
    for payload in [
        json!({"action":"set_play_mode","playMode":"single_loop"}),
        json!({"action":"play_track","songId":17}),
        json!({"action":"toggle_like","liked":false,"songId":17}),
        json!({"action":"toggle_like"}),
    ] {
        let (status, body) = request(
            &app,
            "POST",
            control,
            Some(&token),
            Some(payload),
            false,
            &[],
        )
        .await;
        assert_eq!(status, 204);
        assert!(body.is_empty());
    }
    let music = state.store.snapshot().music;
    assert_eq!(music.liked, Some(true));
    assert_eq!(music.play_mode, Some(MusicPlayMode::SingleLoop));
}
#[tokio::test]
async fn frozen_rest_contract_and_access_control() {
    let (state, app, token, _) = setup().await;
    let (code, b) = request(&app, "GET", "/api/v1/health", None, None, false, &[]).await;
    assert_eq!(code, 200);
    let h = value(&b);
    assert_eq!(h["status"], "ok");
    assert_eq!(h["protocolVersion"], "1.0.0");
    assert!(h["hostName"].is_string() && h["uptimeSeconds"].is_u64());
    assert_eq!(
        request(&app, "GET", "/api/v1/snapshot", None, None, true, &[])
            .await
            .0,
        401
    );
    assert_eq!(
        request(
            &app,
            "POST",
            "/api/v1/pairing/session",
            None,
            None,
            false,
            &[]
        )
        .await
        .0,
        401
    );
    let (code, b) = request(
        &app,
        "POST",
        "/api/v1/pairing/session",
        None,
        None,
        true,
        &[],
    )
    .await;
    assert_eq!(code, 200);
    let pair = value(&b);
    assert_eq!(pair["pairingCode"].as_str().unwrap().len(), 6);
    let payload =
        json!({"pairingToken":pair["pairingToken"],"deviceName":"tablet2","platform":"android"});
    let (code, b) = request(
        &app,
        "POST",
        "/api/v1/pairing/complete",
        None,
        Some(payload.clone()),
        false,
        &[],
    )
    .await;
    assert_eq!(code, 200);
    let complete = value(&b);
    assert!(complete["deviceToken"].is_string());
    assert_eq!(complete["serverInfo"]["protocolVersion"], "1.0.0");
    assert_eq!(
        request(
            &app,
            "POST",
            "/api/v1/pairing/complete",
            None,
            Some(payload),
            false,
            &[]
        )
        .await
        .0,
        400
    );
    for path in [
        "/api/v1/devices",
        "/api/v1/agents",
        "/api/v1/sessions",
        "/api/v1/approvals",
        "/api/v1/audit/approvals",
    ] {
        let (code, b) = request(&app, "GET", path, Some(&token), None, false, &[]).await;
        assert_eq!(code, 200, "{path}");
        assert!(value(&b).is_array(), "{path}");
    }
    let (code, b) = request(
        &app,
        "POST",
        "/api/v1/sessions",
        Some(&token),
        Some(json!({"agentId":"test","title":"a"})),
        false,
        &[],
    )
    .await;
    assert_eq!(code, 201);
    assert_eq!(value(&b)["id"], "session");
    for (path, body) in [
        ("messages", json!({"agentId":"test","content":"hello"})),
        ("abort", json!({"agentId":"test"})),
    ] {
        let (code, b) = request(
            &app,
            "POST",
            &format!("/api/v1/sessions/session/{path}"),
            Some(&token),
            Some(body),
            false,
            &[],
        )
        .await;
        assert_eq!(code, 204);
        assert!(b.is_empty());
    }
    let (code, b) = request(
        &app,
        "GET",
        "/api/v1/sessions/session",
        Some(&token),
        None,
        false,
        &[],
    )
    .await;
    assert_eq!(code, 200);
    let detail = value(&b);
    assert_eq!(detail["messages"][0]["content"], "hello");
    for k in ["messages", "tools", "diffs", "approvals"] {
        assert!(detail[k].is_array());
    }
    let (code, b) = request(
        &app,
        "GET",
        "/api/v1/sessions?agentId=missing",
        Some(&token),
        None,
        false,
        &[],
    )
    .await;
    assert_eq!(code, 200);
    assert_eq!(value(&b), json!([]));
    state
        .store
        .put_cover("track".into(), "image/png".into(), vec![137, 80, 78, 71]);
    let req = Request::builder()
        .uri("/api/v1/music/cover/track?v=1234567890abcdef")
        .body(Body::empty())
        .unwrap();
    let response = app.clone().oneshot(req).await.unwrap();
    assert_eq!(response.headers()["Content-Type"], "image/png");
    assert_eq!(response.headers()["Cache-Control"], "no-cache");
    assert_eq!(
        response
            .into_body()
            .collect()
            .await
            .unwrap()
            .to_bytes()
            .as_ref(),
        [137, 80, 78, 71]
    );
    assert_eq!(
        request(
            &app,
            "GET",
            "/api/v1/music/cover/missing",
            None,
            None,
            false,
            &[]
        )
        .await
        .0,
        404
    );
    for path in [
        "/api/v1/music/state",
        "/api/v1/system/metrics",
        "/api/v1/snapshot",
        "/api/v1/transports",
    ] {
        assert_eq!(
            request(&app, "GET", path, Some(&token), None, false, &[])
                .await
                .0,
            200
        );
    }
    assert_eq!(
        request(
            &app,
            "POST",
            "/api/v1/music/control",
            Some(&token),
            Some(json!({"action":"seek"})),
            false,
            &[]
        )
        .await
        .0,
        400
    );
    let id = complete["deviceId"].as_str().unwrap();
    for action in ["play", "pause", "toggle", "next", "previous", "seek"] {
        let (status, body) = request(
            &app,
            "POST",
            "/api/v1/music/control",
            Some(&token),
            Some(json!({"action":action,"positionMs":500})),
            false,
            &[],
        )
        .await;
        assert_eq!(status, 204);
        assert!(body.is_empty());
    }
    let (code, b) = request(
        &app,
        "DELETE",
        &format!("/api/v1/devices/{id}"),
        None,
        None,
        true,
        &[],
    )
    .await;
    assert_eq!(code, 204);
    assert!(b.is_empty());
    assert_eq!(
        request(
            &app,
            "GET",
            "/api/v1/snapshot",
            complete["deviceToken"].as_str(),
            None,
            false,
            &[]
        )
        .await
        .0,
        401
    );
}
#[tokio::test]
async fn replay_and_protected_session_are_enforced() {
    let (state, app, token, _) = setup().await;
    let mut protected = session("self");
    protected.protected_self = true;
    protected.read_only = true;
    state.store.upsert_session(protected);
    for action in ["messages", "abort"] {
        let (code, b) = request(
            &app,
            "POST",
            &format!("/api/v1/sessions/self/{action}"),
            Some(&token),
            Some(json!({"agentId":"test","content":"x"})),
            false,
            &[],
        )
        .await;
        assert_eq!(code, 403);
        assert_eq!(value(&b)["error"]["code"], "PROTECTED_SESSION");
    }
    state.store.upsert_session(session("session"));
    let headers = [
        ("X-Request-Id", "nonce".into()),
        ("X-Timestamp-Ms", now_ms().to_string()),
    ];
    let p = json!({"agentId":"test"});
    assert_eq!(
        request(
            &app,
            "POST",
            "/api/v1/sessions/session/abort",
            Some(&token),
            Some(p.clone()),
            false,
            &headers
        )
        .await
        .0,
        204
    );
    assert_eq!(
        request(
            &app,
            "POST",
            "/api/v1/sessions/session/abort",
            Some(&token),
            Some(p.clone()),
            false,
            &headers
        )
        .await
        .0,
        409
    );
    assert_eq!(
        request(
            &app,
            "POST",
            "/api/v1/sessions/session/abort",
            Some(&token),
            Some(p.clone()),
            false,
            &[("X-Request-Id", "partial".into())]
        )
        .await
        .0,
        409
    );
    assert_eq!(
        request(
            &app,
            "POST",
            "/api/v1/sessions/session/abort",
            Some(&token),
            Some(p),
            false,
            &[
                ("X-Request-Id", "stale".into()),
                ("X-Timestamp-Ms", "0".into())
            ]
        )
        .await
        .0,
        409
    );
}
#[tokio::test]
async fn approval_identity_concurrency_and_audit() {
    let (state, app, token, resolutions) = setup().await;
    state.store.upsert_session(session("session"));
    state.store.add_approval(approval());
    let p = json!({"agentId":"test","sessionId":"session","requestId":"rpc-1","decision":"deny","idempotencyKey":"key"});
    let mut bad = p.clone();
    bad["sessionId"] = json!("other");
    let (code, b) = request(
        &app,
        "POST",
        "/api/v1/approvals/approval/resolve",
        Some(&token),
        Some(bad),
        false,
        &[],
    )
    .await;
    assert_eq!(code, 409);
    assert_eq!(value(&b)["error"]["code"], "APPROVAL_SESSION_MISMATCH");
    let (a, b) = tokio::join!(
        request(
            &app,
            "POST",
            "/api/v1/approvals/approval/resolve",
            Some(&token),
            Some(p.clone()),
            false,
            &[]
        ),
        request(
            &app,
            "POST",
            "/api/v1/approvals/approval/resolve",
            Some(&token),
            Some(p.clone()),
            false,
            &[]
        )
    );
    assert_eq!(a.0, 200);
    assert_eq!(b.0, 200);
    assert_eq!(value(&a.1), value(&b.1));
    assert_eq!(resolutions.load(Ordering::SeqCst), 1);
    assert_eq!(state.storage.list_audits().await.unwrap().len(), 1);
    let mut different = p;
    different["idempotencyKey"] = json!("different");
    let (code, b) = request(
        &app,
        "POST",
        "/api/v1/approvals/approval/resolve",
        Some(&token),
        Some(different),
        false,
        &[],
    )
    .await;
    assert_eq!(code, 409);
    assert_eq!(value(&b)["error"]["code"], "APPROVAL_ALREADY_RESOLVED");
    assert_eq!(
        request(
            &app,
            "GET",
            "/api/v1/approvals?status=pending",
            Some(&token),
            None,
            false,
            &[]
        )
        .await
        .1,
        b"[]"
    );
}
