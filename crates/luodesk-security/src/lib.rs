//! One-time pairing, hashed device credentials and bounded replay protection.
use luodesk_protocol::*;
use luodesk_storage::Storage;
use rand::{Rng, RngCore};
use sha2::{Digest, Sha256};
use std::{
    collections::HashMap,
    sync::Mutex,
    time::{SystemTime, UNIX_EPOCH},
};

pub fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis()
        .min(i64::MAX as u128) as i64
}
pub fn internal(error: impl std::fmt::Display) -> ApiError {
    ApiError::new(ErrorCode::InternalError, error.to_string())
}
fn secret() -> String {
    let mut bytes = [0u8; 32];
    rand::rngs::OsRng.fill_bytes(&mut bytes);
    hex::encode(bytes)
}
pub fn token_hash(token: &str) -> String {
    hex::encode(Sha256::digest(token.as_bytes()))
}
#[derive(Default)]
pub struct PairingManager {
    current: Mutex<Option<PairingSessionInfo>>,
}
impl PairingManager {
    pub fn create(&self, endpoints: Vec<TransportEndpoint>, now: i64) -> PairingSessionInfo {
        let code = format!("{:06}", rand::rngs::OsRng.gen_range(0..1_000_000u32));
        let token = secret();
        let urls: Vec<_> = endpoints
            .iter()
            .filter(|e| e.available)
            .map(|e| e.url.clone())
            .collect();
        let info = PairingSessionInfo { pairing_code: code, pairing_token: token.clone(), expires_at_ms: now.saturating_add(180_000), preferred_transport: endpoints.iter().find(|e|e.available).map(|e|e.transport).unwrap_or(ConnectionTransport::LanWifi), endpoints, lan_urls: urls.clone(), qr_payload: serde_json::json!({"protocolVersion":PROTOCOL_VERSION,"pairingToken":token,"endpoints":urls}).to_string() };
        *self.current.lock().expect("pairing lock") = Some(info.clone());
        info
    }
    pub fn consume(&self, code: Option<&str>, token: Option<&str>, now: i64) -> ApiResult<()> {
        let mut guard = self.current.lock().map_err(internal)?;
        let info = guard
            .as_ref()
            .ok_or_else(|| ApiError::new(ErrorCode::PairingInvalid, "no active pairing session"))?;
        if now >= info.expires_at_ms {
            *guard = None;
            return Err(ApiError::new(ErrorCode::PairingExpired, "pairing expired"));
        }
        // If both credentials are supplied, both must match.
        if (code.is_none() && token.is_none())
            || code.is_some_and(|v| v != info.pairing_code)
            || token.is_some_and(|v| v != info.pairing_token)
        {
            return Err(ApiError::new(
                ErrorCode::PairingInvalid,
                "invalid pairing credentials",
            ));
        }
        *guard = None;
        Ok(())
    }
}
#[derive(Clone)]
pub struct TokenManager {
    storage: Storage,
}
impl TokenManager {
    pub fn new(storage: Storage) -> Self {
        Self { storage }
    }
    pub async fn issue(&self, name: String, platform: String) -> ApiResult<(PairedDevice, String)> {
        if name.trim().is_empty() || platform.trim().is_empty() {
            return Err(ApiError::new(
                ErrorCode::InvalidArgument,
                "deviceName and platform are required",
            ));
        }
        let token = secret();
        let now = now_ms();
        let device = PairedDevice {
            device_id: uuid::Uuid::new_v4().to_string(),
            device_name: name,
            platform,
            created_at_ms: now,
            last_seen_at_ms: now,
            revoked: false,
        };
        self.storage
            .insert_device(device.clone(), token_hash(&token))
            .await
            .map_err(internal)?;
        Ok((device, token))
    }
    pub async fn authenticate(&self, token: &str) -> ApiResult<PairedDevice> {
        self.storage
            .authenticate(token_hash(token), now_ms())
            .await
            .map_err(internal)?
            .ok_or_else(|| {
                ApiError::new(ErrorCode::Unauthorized, "invalid or revoked device token")
            })
    }
    pub async fn revoke(&self, id: &str) -> ApiResult<bool> {
        self.storage
            .revoke_device(id.into())
            .await
            .map_err(internal)
    }
}
#[derive(Default)]
pub struct ReplayGuard {
    seen: Mutex<HashMap<(String, String), i64>>,
}
impl ReplayGuard {
    pub fn check(
        &self,
        device: &str,
        request: Option<&str>,
        timestamp: Option<&str>,
        now: i64,
    ) -> ApiResult<()> {
        if request.is_none() && timestamp.is_none() {
            return Ok(());
        }
        let invalid = || {
            ApiError::new(
                ErrorCode::ReplayDetected,
                "invalid, expired or repeated request",
            )
        };
        let id = request
            .filter(|v| !v.trim().is_empty() && v.len() <= 256)
            .ok_or_else(invalid)?;
        let time = timestamp
            .and_then(|v| v.parse::<i64>().ok())
            .ok_or_else(invalid)?;
        if now.abs_diff(time) > 300_000 {
            return Err(invalid());
        }
        let mut seen = self.seen.lock().map_err(internal)?;
        seen.retain(|_, expiry| *expiry >= now);
        let key = (device.to_owned(), id.to_owned());
        if seen.contains_key(&key) {
            return Err(invalid());
        }
        // Retain until the supplied timestamp itself can no longer pass the window.
        seen.insert(key, time.saturating_add(300_000));
        Ok(())
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn pairing_one_time_expiry_and_credentials() {
        let p = PairingManager::default();
        let a = p.create(vec![], 0);
        assert_eq!(a.pairing_code.len(), 6);
        assert_eq!(a.expires_at_ms, 180000);
        assert!(p.consume(Some("bad"), None, 0).is_err());
        p.consume(None, Some(&a.pairing_token), 1).unwrap();
        assert!(p.consume(Some(&a.pairing_code), None, 1).is_err());
        let a = p.create(vec![], 0);
        assert_eq!(
            p.consume(Some(&a.pairing_code), None, 180000)
                .unwrap_err()
                .code,
            ErrorCode::PairingExpired
        );
    }
    #[test]
    fn replay_window_is_strict() {
        let r = ReplayGuard::default();
        assert!(r.check("d", None, None, 1).is_ok());
        assert!(r.check("d", Some("x"), None, 1).is_err());
        assert!(r.check("d", None, Some("1"), 1).is_err());
        r.check("d", Some("x"), Some("1"), 1).unwrap();
        assert!(r.check("d", Some("x"), Some("1"), 2).is_err());
        assert!(r.check("d", Some("y"), Some("bad"), 2).is_err());
        assert!(r.check("d", Some("y"), Some("1"), 300002).is_err());
        r.check("other", Some("x"), Some("1"), 1).unwrap();
    }
    #[tokio::test]
    async fn hashed_tokens_revoke_immediately() {
        let db = Storage::open(":memory:").await.unwrap();
        let t = TokenManager::new(db);
        let (d, token) = t.issue("tablet".into(), "android".into()).await.unwrap();
        assert_ne!(token_hash(&token), token);
        assert_eq!(t.authenticate(&token).await.unwrap().device_id, d.device_id);
        t.revoke(&d.device_id).await.unwrap();
        assert!(t.authenticate(&token).await.is_err());
    }
}
