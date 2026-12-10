//! SQLite persistence; all database work runs on Tokio's blocking pool.
use luodesk_protocol::*;
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use std::sync::{Arc, Mutex};

#[derive(Debug, thiserror::Error)]
pub enum StorageError {
    #[error("{0}")]
    Sqlite(#[from] rusqlite::Error),
    #[error("{0}")]
    Json(#[from] serde_json::Error),
    #[error("database worker failed: {0}")]
    Worker(String),
}
pub type Result<T> = std::result::Result<T, StorageError>;
#[derive(Clone)]
pub struct Storage {
    connection: Arc<Mutex<Connection>>,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApprovalAudit {
    pub id: String,
    pub approval_id: String,
    pub request_id: String,
    pub agent_id: String,
    pub session_id: String,
    pub kind: ApprovalKind,
    pub risk_level: RiskLevel,
    pub decision: ApprovalDecision,
    pub resolved_by_device_id: String,
    pub note: Option<String>,
    pub idempotency_key: String,
    pub created_at_ms: i64,
}
impl Storage {
    pub async fn open(path: impl Into<String>) -> Result<Self> {
        let path = path.into();
        tokio::task::spawn_blocking(move || {
            let connection = Connection::open(path)?;
            connection.busy_timeout(std::time::Duration::from_secs(5))?;
            connection.execute_batch("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
                CREATE TABLE IF NOT EXISTS paired_devices(device_id TEXT PRIMARY KEY,device_name TEXT NOT NULL,platform TEXT NOT NULL,token_hash TEXT NOT NULL UNIQUE,created_at_ms INTEGER NOT NULL,last_seen_at_ms INTEGER NOT NULL,revoked INTEGER NOT NULL DEFAULT 0);
                CREATE TABLE IF NOT EXISTS approval_audit(id TEXT PRIMARY KEY,approval_id TEXT NOT NULL UNIQUE,request_id TEXT NOT NULL,agent_id TEXT NOT NULL,session_id TEXT NOT NULL,kind TEXT NOT NULL,risk_level TEXT NOT NULL,decision TEXT NOT NULL,resolved_by_device_id TEXT NOT NULL,note TEXT,idempotency_key TEXT NOT NULL,created_at_ms INTEGER NOT NULL);
                CREATE TABLE IF NOT EXISTS lyrics_cache(track_key TEXT PRIMARY KEY,song_id INTEGER,payload_json TEXT NOT NULL,updated_at_ms INTEGER NOT NULL);
                CREATE TABLE IF NOT EXISTS kv_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);")?;
            Ok(Self { connection: Arc::new(Mutex::new(connection)) })
        }).await.map_err(|e| StorageError::Worker(e.to_string()))?
    }
    async fn run<T: Send + 'static>(
        &self,
        f: impl FnOnce(&mut Connection) -> Result<T> + Send + 'static,
    ) -> Result<T> {
        let conn = self.connection.clone();
        tokio::task::spawn_blocking(move || {
            let mut guard = conn
                .lock()
                .map_err(|_| StorageError::Worker("database lock poisoned".into()))?;
            f(&mut guard)
        })
        .await
        .map_err(|e| StorageError::Worker(e.to_string()))?
    }
    pub async fn insert_device(&self, device: PairedDevice, token_hash: String) -> Result<()> {
        self.run(move |db| {
            db.execute(
                "INSERT INTO paired_devices VALUES(?1,?2,?3,?4,?5,?6,?7)",
                params![
                    device.device_id,
                    device.device_name,
                    device.platform,
                    token_hash,
                    device.created_at_ms,
                    device.last_seen_at_ms,
                    device.revoked
                ],
            )?;
            Ok(())
        })
        .await
    }
    pub async fn authenticate(&self, hash: String, now: i64) -> Result<Option<PairedDevice>> {
        self.run(move |db| {
            let transaction = db.transaction()?;
            let device = transaction.query_row("SELECT device_id,device_name,platform,created_at_ms,last_seen_at_ms,revoked FROM paired_devices WHERE token_hash=?1 AND revoked=0", [&hash], device_row).optional()?;
            if device.is_some() { transaction.execute("UPDATE paired_devices SET last_seen_at_ms=?1 WHERE token_hash=?2", params![now,hash])?; }
            transaction.commit()?;
            Ok(device.map(|mut d| { d.last_seen_at_ms = now; d }))
        }).await
    }
    pub async fn list_devices(&self) -> Result<Vec<PairedDevice>> {
        self.run(|db| Ok(db.prepare("SELECT device_id,device_name,platform,created_at_ms,last_seen_at_ms,revoked FROM paired_devices ORDER BY created_at_ms")?.query_map([], device_row)?.collect::<std::result::Result<Vec<_>,_>>()?)).await
    }
    pub async fn revoke_device(&self, id: String) -> Result<bool> {
        self.run(move |db| {
            Ok(db.execute(
                "UPDATE paired_devices SET revoked=1 WHERE device_id=?1 AND revoked=0",
                [id],
            )? > 0)
        })
        .await
    }
    pub async fn append_audit(&self, audit: ApprovalAudit) -> Result<()> {
        self.run(move |db| {
            db.execute(
                "INSERT INTO approval_audit VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12)",
                params![
                    audit.id,
                    audit.approval_id,
                    audit.request_id,
                    audit.agent_id,
                    audit.session_id,
                    serde_json::to_string(&audit.kind)?,
                    serde_json::to_string(&audit.risk_level)?,
                    serde_json::to_string(&audit.decision)?,
                    audit.resolved_by_device_id,
                    audit.note,
                    audit.idempotency_key,
                    audit.created_at_ms
                ],
            )?;
            Ok(())
        })
        .await
    }
    pub async fn list_audits(&self) -> Result<Vec<ApprovalAudit>> {
        self.run(|db| {
            let mut statement =
                db.prepare("SELECT * FROM approval_audit ORDER BY created_at_ms")?;
            let mut rows = statement.query([])?;
            let mut audits = Vec::new();
            while let Some(row) = rows.next()? {
                audits.push(ApprovalAudit {
                    id: row.get(0)?,
                    approval_id: row.get(1)?,
                    request_id: row.get(2)?,
                    agent_id: row.get(3)?,
                    session_id: row.get(4)?,
                    kind: serde_json::from_str(&row.get::<_, String>(5)?)?,
                    risk_level: serde_json::from_str(&row.get::<_, String>(6)?)?,
                    decision: serde_json::from_str(&row.get::<_, String>(7)?)?,
                    resolved_by_device_id: row.get(8)?,
                    note: row.get(9)?,
                    idempotency_key: row.get(10)?,
                    created_at_ms: row.get(11)?,
                });
            }
            Ok(audits)
        })
        .await
    }
    pub async fn cache_lyrics(
        &self,
        lyrics: MusicLyrics,
        song_id: Option<u64>,
        now: i64,
    ) -> Result<()> {
        self.run(move |db| { db.execute("INSERT INTO lyrics_cache VALUES(?1,?2,?3,?4) ON CONFLICT(track_key) DO UPDATE SET song_id=excluded.song_id,payload_json=excluded.payload_json,updated_at_ms=excluded.updated_at_ms", params![lyrics.track_key,song_id,serde_json::to_string(&lyrics)?,now])?; Ok(()) }).await
    }
    pub async fn lyrics(&self, track: String) -> Result<Option<MusicLyrics>> {
        self.run(move |db| {
            let json: Option<String> = db
                .query_row(
                    "SELECT payload_json FROM lyrics_cache WHERE track_key=?1",
                    [track],
                    |r| r.get(0),
                )
                .optional()?;
            Ok(json.map(|s| serde_json::from_str(&s)).transpose()?)
        })
        .await
    }
    pub async fn set(&self, key: String, value: String) -> Result<()> {
        self.run(move |db| { db.execute("INSERT INTO kv_settings VALUES(?1,?2) ON CONFLICT(key) DO UPDATE SET value=excluded.value", params![key,value])?; Ok(()) }).await
    }
    pub async fn get(&self, key: String) -> Result<Option<String>> {
        self.run(move |db| {
            Ok(db
                .query_row("SELECT value FROM kv_settings WHERE key=?1", [key], |r| {
                    r.get(0)
                })
                .optional()?)
        })
        .await
    }
}
fn device_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<PairedDevice> {
    Ok(PairedDevice {
        device_id: row.get(0)?,
        device_name: row.get(1)?,
        platform: row.get(2)?,
        created_at_ms: row.get(3)?,
        last_seen_at_ms: row.get(4)?,
        revoked: row.get(5)?,
    })
}
#[cfg(test)]
mod tests {
    use super::*;
    #[tokio::test]
    async fn bundled_sqlite_memory_smoke() {
        let db = Storage::open(":memory:").await.unwrap();
        db.set("test".into(), "ok".into()).await.unwrap();
        assert_eq!(db.get("test".into()).await.unwrap().as_deref(), Some("ok"));
    }
}

#[cfg(test)]
mod persistence_tests {
    use super::*;
    #[tokio::test]
    async fn device_audit_lyrics_settings_crud() {
        let db = Storage::open(":memory:").await.unwrap();
        let device = PairedDevice {
            device_id: "d".into(),
            device_name: "tablet".into(),
            platform: "android".into(),
            created_at_ms: 1,
            last_seen_at_ms: 1,
            revoked: false,
        };
        db.insert_device(device, "hash".into()).await.unwrap();
        assert!(db.authenticate("wrong".into(), 2).await.unwrap().is_none());
        assert_eq!(
            db.authenticate("hash".into(), 3)
                .await
                .unwrap()
                .unwrap()
                .last_seen_at_ms,
            3
        );
        assert_eq!(db.list_devices().await.unwrap().len(), 1);
        assert!(db.revoke_device("d".into()).await.unwrap());
        assert!(!db.revoke_device("d".into()).await.unwrap());
        assert!(db.authenticate("hash".into(), 4).await.unwrap().is_none());
        assert!(db.list_devices().await.unwrap()[0].revoked);
        let a = ApprovalAudit {
            id: "1".into(),
            approval_id: "a".into(),
            request_id: "r".into(),
            agent_id: "codex".into(),
            session_id: "s".into(),
            kind: ApprovalKind::CommandExecution,
            risk_level: RiskLevel::High,
            decision: ApprovalDecision::Deny,
            resolved_by_device_id: "d".into(),
            note: Some("no".into()),
            idempotency_key: "k".into(),
            created_at_ms: 5,
        };
        db.append_audit(a.clone()).await.unwrap();
        assert!(db.append_audit(a).await.is_err());
        let audits = db.list_audits().await.unwrap();
        assert_eq!(audits.len(), 1);
        assert_eq!(audits[0].decision, ApprovalDecision::Deny);
        let lyrics = MusicLyrics {
            track_key: "t".into(),
            source: LyricsSource::None,
            has_word_timings: false,
            has_translation: false,
            lines: vec![],
            raw_lrc: None,
            raw_yrc: None,
            raw_translated_lrc: None,
        };
        db.cache_lyrics(lyrics.clone(), Some(1), 6).await.unwrap();
        db.cache_lyrics(lyrics, Some(1), 7).await.unwrap();
        assert_eq!(db.lyrics("t".into()).await.unwrap().unwrap().track_key, "t");
        assert!(db.lyrics("missing".into()).await.unwrap().is_none());
        db.set("key".into(), "a".into()).await.unwrap();
        db.set("key".into(), "b".into()).await.unwrap();
        assert_eq!(db.get("key".into()).await.unwrap().as_deref(), Some("b"));
        assert!(db.get("missing".into()).await.unwrap().is_none());
    }
}
