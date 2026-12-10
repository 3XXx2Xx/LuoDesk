use futures_util::{SinkExt, StreamExt};
use luodesk_protocol::*;
use luodesk_server::*;
use serde_json::{Value, json};
use tokio_tungstenite::{connect_async, tungstenite::Message};
async fn frame<S>(socket: &mut tokio_tungstenite::WebSocketStream<S>) -> Value
where
    S: tokio::io::AsyncRead + tokio::io::AsyncWrite + Unpin,
{
    loop {
        let m = tokio::time::timeout(std::time::Duration::from_secs(5), socket.next())
            .await
            .unwrap()
            .unwrap()
            .unwrap();
        if let Message::Text(t) = m {
            return serde_json::from_str(&t).unwrap();
        }
    }
}
#[tokio::test]
async fn websocket_hello_ping_replay_precedence_and_revocation() {
    let server = start_server(ServerConfig {
        bind: "127.0.0.1".into(),
        port: 0,
        db_path: ":memory:".into(),
        no_adapters: true,
        static_dir: None,
    })
    .await
    .unwrap();
    let (device, token) = server
        .state
        .tokens
        .issue("tablet".into(), "android".into())
        .await
        .unwrap();
    let url = format!("ws://{}/ws/v1", server.address);
    let (mut bad, _) = connect_async(format!("{url}?token={token}")).await.unwrap();
    bad.send(Message::Text(
        json!({"type":"hello","protocolVersion":"1.0.0","token":"bad","lastSeq":null})
            .to_string()
            .into(),
    ))
    .await
    .unwrap();
    assert_eq!(frame(&mut bad).await["code"], "UNAUTHORIZED");
    let close = bad.next().await.unwrap().unwrap();
    assert!(matches!(close,Message::Close(Some(ref c)) if u16::from(c.code)==4001));
    drop(bad);
    let (mut socket, _) = connect_async(&url).await.unwrap();
    socket
        .send(Message::Text(
            json!({"type":"hello","protocolVersion":"1.0.0","token":token,"lastSeq":null})
                .to_string()
                .into(),
        ))
        .await
        .unwrap();
    let snapshot = frame(&mut socket).await;
    assert_eq!(snapshot["type"], "snapshot");
    socket
        .send(Message::Text(
            json!({"type":"ping","clientTimeMs":123}).to_string().into(),
        ))
        .await
        .unwrap();
    loop {
        let f = frame(&mut socket).await;
        if f["type"] == "pong" {
            assert_eq!(f["clientTimeMs"], 123);
            break;
        }
    }
    let seq = server.state.store.events.seq();
    let event = server
        .state
        .store
        .events
        .publish(DomainEvent::ConnectionRestored {
            recovered_from_seq: Some(seq),
        });
    let (mut resumed, _) = connect_async(&url).await.unwrap();
    resumed
        .send(Message::Text(
            json!({"type":"hello","protocolVersion":"1.0.0","token":token,"lastSeq":seq})
                .to_string()
                .into(),
        ))
        .await
        .unwrap();
    let f = frame(&mut resumed).await;
    assert_eq!(f["type"], "event");
    assert_eq!(f["envelope"]["seq"], event.seq);
    resumed.close(None).await.unwrap();
    drop(resumed);
    let response = reqwest::Client::new()
        .delete(format!(
            "http://{}/api/v1/devices/{}",
            server.address, device.device_id
        ))
        .send()
        .await
        .unwrap();
    assert_eq!(response.status(), 204);
    loop {
        let f = frame(&mut socket).await;
        if f["type"] == "error" {
            assert_eq!(f["code"], "UNAUTHORIZED");
            break;
        }
    }
    assert!(
        matches!(socket.next().await.unwrap().unwrap(),Message::Close(Some(ref c)) if u16::from(c.code)==4001)
    );
    drop(socket);
    server.shutdown().await.unwrap();
}
#[tokio::test]
async fn query_token_fallback_and_spa() {
    let dir = tempfile::tempdir().unwrap();
    std::fs::write(dir.path().join("index.html"), "<html>LuoDesk</html>").unwrap();
    let server = start_server(ServerConfig {
        bind: "127.0.0.1".into(),
        port: 0,
        db_path: ":memory:".into(),
        no_adapters: true,
        static_dir: Some(dir.path().to_owned()),
    })
    .await
    .unwrap();
    let (_, token) = server
        .state
        .tokens
        .issue("t".into(), "a".into())
        .await
        .unwrap();
    let (mut socket, _) = connect_async(format!("ws://{}/ws/v1?token={token}", server.address))
        .await
        .unwrap();
    socket
        .send(Message::Text(
            json!({"type":"ping","clientTimeMs":10}).to_string().into(),
        ))
        .await
        .unwrap();
    assert_eq!(frame(&mut socket).await["type"], "snapshot");
    assert_eq!(frame(&mut socket).await["type"], "pong");
    socket.close(None).await.unwrap();
    drop(socket);
    let response = reqwest::get(format!("http://{}/sessions/view", server.address))
        .await
        .unwrap();
    assert_eq!(response.status(), 200);
    assert!(response.text().await.unwrap().contains("LuoDesk"));
    server.shutdown().await.unwrap();
}
