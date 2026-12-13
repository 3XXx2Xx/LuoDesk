use luodesk_protocol::*;
use serde::{Serialize, de::DeserializeOwned};
use serde_json::{Value, json};
fn roundtrip<T: Serialize + DeserializeOwned>(v: Value) {
    let decoded: T = serde_json::from_value(v.clone()).unwrap();
    assert_eq!(serde_json::to_value(decoded).unwrap(), v);
}
#[test]
fn music_extensions_are_additive_and_lossless() {
    for mode in ["order", "list_loop", "single_loop", "shuffle"] {
        roundtrip::<MusicPlayMode>(json!(mode));
        roundtrip::<MusicControlPayload>(json!({"action":"set_play_mode","playMode":mode}));
    }
    for action in ["toggle_like", "set_play_mode", "play_track"] {
        roundtrip::<MusicAction>(json!(action));
    }
    roundtrip::<MusicControlPayload>(json!({"action":"toggle_like","liked":false,"songId":17}));
    roundtrip::<MusicControlPayload>(json!({"action":"play_track","songId":u64::MAX}));
    roundtrip::<MusicControlPayload>(json!({"action":"play"}));
    let mut old = serde_json::to_value(MusicState::default()).unwrap();
    for key in ["liked", "playMode", "playlistCount"] {
        assert!(old.get(key).is_none());
    }
    roundtrip::<MusicState>(old.clone());
    old["liked"] = json!(false);
    old["playMode"] = json!("list_loop");
    old["playlistCount"] = json!(0);
    roundtrip::<MusicState>(old);
    roundtrip::<MusicPlaylistResponse>(json!({"total":0,"tracks":[]}));
    roundtrip::<MusicPlaylistResponse>(json!({
        "total":1, "sourceName":"收藏", "currentSongId":17,
        "tracks":[{"songId":17,"title":"歌","artist":"甲 / 乙","album":"唱片",
                   "durationMs":30000,"displayOrder":2,"coverUrl":"https://example.org/17.jpg",
                   "sourceName":"收藏"}]
    }));
}
#[test]
fn rest_dtos_are_camel_case_and_lossless() {
    roundtrip::<HealthResponse>(
        json!({"status":"ok","protocolVersion":"1.0.0","uptimeSeconds":u64::MAX,"hostName":"主机"}),
    );
    roundtrip::<PairingCompleteRequest>(
        json!({"pairingCode":"000123","pairingToken":"token","deviceName":"平板","platform":"android"}),
    );
    roundtrip::<PairingServerInfo>(json!({"hostName":"host","protocolVersion":"1.0.0"}));
    roundtrip::<PairingCompleteResponse>(
        json!({"deviceId":"d","deviceToken":"t","serverInfo":{"hostName":"host","protocolVersion":"1.0.0"}}),
    );
    roundtrip::<CreateSessionRequest>(
        json!({"agentId":"codex","projectPath":"D:\\project","title":"测试"}),
    );
    roundtrip::<SendMessageRequest>(json!({"agentId":"codex","content":"你好"}));
    roundtrip::<AbortSessionRequest>(json!({"agentId":"codex"}));
    roundtrip::<MusicControlPayload>(json!({"action":"seek","positionMs":u64::MAX}));
    roundtrip::<ApprovalAuditEntry>(
        json!({"id":"a","approvalId":"a1","requestId":"r","agentId":"codex","sessionId":"s","kind":"command_execution","riskLevel":"high","decision":"deny","resolvedByDeviceId":"d","note":null,"idempotencyKey":"k","createdAtMs":10}),
    );
    let session = json!({"id":"s","agentId":"codex","title":"x","workState":"idle","readOnly":false,"protectedSelf":false,"pendingApprovalCount":0,"createdAtMs":0,"updatedAtMs":0});
    roundtrip::<SessionSummary>(session.clone());
    roundtrip::<SessionDetailResponse>(
        json!({"session":session,"messages":[],"tools":[],"diffs":[],"approvals":[]}),
    );
    let missing: CreateSessionRequest = serde_json::from_value(json!({"agentId":"codex"})).unwrap();
    assert!(missing.title.is_none() && missing.project_path.is_none());
    assert!(
        serde_json::from_value::<MusicControlPayload>(json!({"action":"seek","positionMs":-1}))
            .is_err()
    );
}
#[test]
fn websocket_frames_roundtrip() {
    roundtrip::<WsClientFrame>(
        json!({"type":"hello","protocolVersion":"1.0.0","token":"t","lastSeq":null}),
    );
    roundtrip::<WsClientFrame>(json!({"type":"ping","clientTimeMs":-10}));
    roundtrip::<WsServerFrame>(json!({"type":"pong","clientTimeMs":10,"serverTimeMs":11}));
    roundtrip::<WsServerFrame>(
        json!({"type":"error","code":"UNAUTHORIZED","message":"invalid token"}),
    );
    roundtrip::<WsServerFrame>(
        json!({"type":"event","envelope":{"seq":u64::MAX,"eventId":"e","timestampMs":5,"event":{"type":"ConnectionRestored","recoveredFromSeq":0}}}),
    );
    let snap = StateSnapshot {
        protocol_version: PROTOCOL_VERSION.into(),
        seq: 0,
        server_time_ms: 0,
        host_name: "h".into(),
        agents: vec![],
        sessions: vec![],
        pending_approvals: vec![],
        music: MusicState::default(),
        system: SystemMetrics::default(),
    };
    roundtrip::<WsServerFrame>(json!({"type":"snapshot","snapshot":snap}));
}
#[test]
fn transport_and_pairing_roundtrip() {
    let endpoint = TransportEndpoint {
        transport: ConnectionTransport::UsbAdb,
        label: "USB".into(),
        url: "http://127.0.0.1:17890".into(),
        interface_name: None,
        available: true,
        recommended: true,
        secure_context: true,
        detail: None,
    };
    roundtrip::<TransportStatus>(
        serde_json::to_value(TransportStatus {
            adb_available: true,
            adb_devices: vec!["device".into()],
            adb_reverse_active: true,
            usb_tether_detected: false,
            bluetooth_pan_detected: false,
            bind_address: "0.0.0.0".into(),
            port: 17890,
            endpoints: vec![endpoint.clone()],
        })
        .unwrap(),
    );
    roundtrip::<PairingSessionInfo>(
        json!({"pairingCode":"012345","pairingToken":"t","expiresAtMs":180000,"preferredTransport":"usb_adb","endpoints":[endpoint],"lanUrls":["http://127.0.0.1:17890"],"qrPayload":"{}"}),
    );
}
