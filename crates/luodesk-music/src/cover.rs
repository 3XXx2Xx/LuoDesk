//! Reconcile SMTC's delayed thumbnail with the active track and its queue artwork.
use crate::playlist::Playlist;
use luodesk_core::StateStore;
use luodesk_protocol::MusicState;
use reqwest::{Client, Url, header::CONTENT_TYPE};
use sha2::{Digest, Sha256};
use std::{
    sync::Arc,
    time::{Duration, Instant},
};
use tokio::task::JoinHandle;

const MAX_BYTES: usize = 4 * 1024 * 1024;
const RECHECK: Duration = Duration::from_secs(2);
type Hash = [u8; 32];

pub struct Image {
    mime: String,
    bytes: Vec<u8>,
    hash: Hash,
}

impl Image {
    pub fn new(mime: String, bytes: Vec<u8>) -> Self {
        let hash = Sha256::digest(&bytes).into();
        Self { mime, bytes, hash }
    }
}

struct Fetch {
    id: u64,
    task: JoinHandle<Option<Image>>,
}

impl Drop for Fetch {
    fn drop(&mut self) {
        self.task.abort();
    }
}

#[derive(Default)]
pub struct Monitor {
    key: Option<String>,
    album: String,
    hash: Option<Hash>,
    stale: Option<Hash>,
    last_thumbnail: Option<(String, Hash)>,
    last_check: Option<Instant>,
    retry_at: Option<Instant>,
    fetch: Option<Fetch>,
}

impl Monitor {
    /// Read thumbnails immediately on track changes, even between periodic checks.
    #[cfg(windows)]
    pub fn skip_key(&mut self) -> Option<String> {
        if self.hash.is_some() && self.last_check.is_some_and(|at| at.elapsed() < RECHECK) {
            self.key.clone()
        } else {
            self.last_check = Some(Instant::now());
            None
        }
    }

    fn accept(&mut self, store: &StateStore, key: &str, image: Image) {
        if self.hash != Some(image.hash) {
            self.hash = Some(image.hash);
            store.put_cover(key.to_owned(), image.mime, image.bytes);
        }
    }

    pub async fn update(
        &mut self,
        store: &StateStore,
        playlist: &Arc<Playlist>,
        music: &mut MusicState,
        thumbnail: Option<Image>,
    ) {
        let Some(key) = music.track_key.as_deref().filter(|_| music.connected) else {
            self.fetch = None;
            self.last_check = None;
            return;
        };
        if self.key.as_deref() != Some(key) {
            self.last_check = Some(Instant::now());
            self.stale = self
                .hash
                .take()
                .filter(|_| !self.album.is_empty() && self.album != music.album);
            self.key = Some(key.to_owned());
            self.retry_at = None;
            self.fetch = None;
        }
        self.album.clone_from(&music.album);
        // Keep rejecting the old SMTC bytes even after a fallback arrives, including
        // rapid skips over a track whose own thumbnail never became available.
        if let Some(image) = thumbnail
            && Some(image.hash) != self.stale
            && !self.last_thumbnail.as_ref().is_some_and(|(album, hash)| {
                !album.is_empty() && album != &music.album && hash == &image.hash
            })
        {
            self.last_thumbnail = Some((music.album.clone(), image.hash));
            self.accept(store, key, image);
        }

        if self.hash.is_some()
            || self
                .fetch
                .as_ref()
                .is_some_and(|f| Some(f.id) != music.song_id)
        {
            self.fetch = None;
        }
        if self.fetch.as_ref().is_some_and(|f| f.task.is_finished())
            && let Some(mut fetch) = self.fetch.take()
        {
            if let Ok(Some(image)) = (&mut fetch.task).await {
                self.accept(store, key, image);
            } else {
                self.retry_at = Some(Instant::now() + RECHECK);
            }
        }
        if self.hash.is_none()
            && self.fetch.is_none()
            && let Some(id) = music.song_id
            && self.retry_at.is_none_or(|at| Instant::now() >= at)
        {
            let playlist = playlist.clone();
            self.fetch = Some(Fetch {
                id,
                task: tokio::spawn(async move {
                    // Even a cold queue parse must not delay playback progress.
                    let url = tokio::task::spawn_blocking(move || {
                        let queue = playlist.read()?;
                        let track = queue.iter().find(|track| track.song_id == id)?;
                        artwork_url(track.cover_url.as_deref()?)
                    })
                    .await
                    .ok()??;
                    download(url).await
                }),
            });
        }
        music.cover_url = self
            .hash
            .map(|hash| format!("/api/v1/music/cover/{key}?v={}", hex::encode(&hash[..8])));
    }
}

fn artwork_url(raw: &str) -> Option<Url> {
    let mut url = Url::parse(raw).ok()?;
    let host = url.host_str()?;
    // playingList is a local file. Do not let arbitrary URLs trigger server requests.
    if !matches!(url.scheme(), "https" | "http")
        || !(host.ends_with(".music.126.net")
            || host.ends_with(".music.163.com")
            || host == "music.163.com")
        || !url.username().is_empty()
        || url.password().is_some()
        || url.port().is_some()
    {
        return None;
    }
    url.set_scheme("https").ok()?;
    if url.query().is_none() {
        url.set_query(Some("param=512y512"));
    }
    Some(url)
}

async fn download(url: Url) -> Option<Image> {
    let client = Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(8))
        .build()
        .ok()?;
    let mut response = client.get(url).send().await.ok()?;
    if !response.status().is_success()
        || response
            .content_length()
            .is_some_and(|n| n > MAX_BYTES as u64)
    {
        return None;
    }
    let mime = response
        .headers()
        .get(CONTENT_TYPE)?
        .to_str()
        .ok()?
        .split(';')
        .next()?
        .trim()
        .to_ascii_lowercase();
    let mime = match mime.as_str() {
        // NetEase's image CDN also serves JPEGs as image/jpg.
        "image/jpg" => "image/jpeg".to_owned(),
        "image/jpeg" | "image/png" | "image/webp" | "image/gif" | "image/avif" => mime,
        _ => return None,
    };
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.ok()? {
        if chunk.len() > MAX_BYTES - bytes.len() {
            return None;
        }
        bytes.extend_from_slice(&chunk);
    }
    if bytes.is_empty() {
        return None;
    }
    Some(Image::new(mime, bytes))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn song(key: &str, album: &str) -> MusicState {
        MusicState {
            connected: true,
            track_key: Some(key.into()),
            album: album.into(),
            ..Default::default()
        }
    }

    fn image(data: &[u8]) -> Image {
        Image::new("image/jpeg".into(), data.to_vec())
    }

    #[tokio::test]
    async fn cover_sticks_on_missing_samples_and_rejects_cross_album_stale_bytes() {
        let store = StateStore::new("test".into());
        let queue = Arc::default();
        let mut monitor = Monitor::default();
        let mut a = song("a", "album 1");
        monitor
            .update(&store, &queue, &mut a, Some(image(b"abc")))
            .await;
        assert_eq!(
            a.cover_url.as_deref(),
            Some("/api/v1/music/cover/a?v=ba7816bf8f01cfea")
        );
        let mut missing = song("a", "album 1");
        monitor.update(&store, &queue, &mut missing, None).await;
        assert_eq!(missing.cover_url, a.cover_url);
        let mut b = song("b", "album 1");
        monitor
            .update(&store, &queue, &mut b, Some(image(b"abc")))
            .await;
        assert_eq!(
            b.cover_url.as_deref(),
            Some("/api/v1/music/cover/b?v=ba7816bf8f01cfea")
        );
        let mut c = song("c", "album 2");
        for sample in [None, Some(image(b"abc")), Some(image(b"abc"))] {
            monitor.update(&store, &queue, &mut c, sample).await;
            assert!(c.cover_url.is_none() && store.cover("c").is_none());
        }
        monitor
            .update(&store, &queue, &mut c, Some(image(b"second")))
            .await;
        let first = c.cover_url.clone().unwrap();
        assert_eq!(store.cover("c").unwrap().1, b"second");
        monitor
            .update(&store, &queue, &mut c, Some(image(b"later")))
            .await;
        assert_ne!(c.cover_url.as_ref(), Some(&first));
        assert_eq!(store.cover("c").unwrap().1, b"later");
        #[cfg(windows)]
        {
            assert_eq!(monitor.skip_key().as_deref(), Some("c"));
            monitor.last_check = Some(Instant::now() - RECHECK);
            assert!(monitor.skip_key().is_none());
        }
    }

    #[tokio::test]
    async fn queue_fallback_is_bound_to_track_and_yields_to_fresh_thumbnail() {
        let store = StateStore::new("test".into());
        let queue = Arc::default();
        let mut monitor = Monitor::default();
        let mut a = song("a", "first");
        monitor
            .update(&store, &queue, &mut a, Some(image(b"old")))
            .await;
        let mut b = song("b", "second");
        monitor.update(&store, &queue, &mut b, None).await;
        b.song_id = Some(2);
        monitor.fetch = Some(Fetch {
            id: 2,
            task: tokio::spawn(async { Some(image(b"queue")) }),
        });
        while !monitor.fetch.as_ref().unwrap().task.is_finished() {
            tokio::task::yield_now().await;
        }
        monitor
            .update(&store, &queue, &mut b, Some(image(b"old")))
            .await;
        assert_eq!(store.cover("b").unwrap().1, b"queue");
        let fallback = b.cover_url.clone().unwrap();
        monitor
            .update(&store, &queue, &mut b, Some(image(b"old")))
            .await;
        assert_eq!(b.cover_url.as_ref(), Some(&fallback));
        monitor
            .update(&store, &queue, &mut b, Some(image(b"fresh")))
            .await;
        assert_eq!(store.cover("b").unwrap().1, b"fresh");
        assert_ne!(b.cover_url.as_ref(), Some(&fallback));
        monitor.fetch = Some(Fetch {
            id: 2,
            task: tokio::spawn(async { Some(image(b"late")) }),
        });
        let mut c = song("c", "third");
        monitor.update(&store, &queue, &mut c, None).await;
        assert!(c.cover_url.is_none() && monitor.fetch.is_none());
    }

    #[test]
    fn queue_artwork_uses_https_and_preserves_existing_query() {
        assert_eq!(
            artwork_url("http://p3.music.126.net/x.jpg")
                .unwrap()
                .as_str(),
            "https://p3.music.126.net/x.jpg?param=512y512"
        );
        let url = "https://p4.music.126.net/x.jpg?param=600y600";
        assert_eq!(artwork_url(url).unwrap().as_str(), url);
        assert!(artwork_url("http://localhost/cover").is_none());
        assert!(artwork_url("https://p4.music.126.net.example.org/x").is_none());
    }

    #[tokio::test]
    async fn download_limits_chunked_responses_even_without_content_length() {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = Url::parse(&format!("http://{}/image", listener.local_addr().unwrap())).unwrap();
        let server = tokio::spawn(async move {
            for len in [32, MAX_BYTES + 1] {
                let (mut socket, _) = listener.accept().await.unwrap();
                assert!(socket.read(&mut [0; 1024]).await.unwrap() > 0);
                let headers = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: image/jpg\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n{len:x}\r\n"
                );
                socket.write_all(headers.as_bytes()).await.unwrap();
                socket.write_all(&vec![1; len]).await.unwrap();
                let _ = socket.write_all(b"\r\n0\r\n\r\n").await;
            }
        });
        let small = download(url.clone()).await.unwrap();
        assert_eq!(small.bytes.len(), 32);
        assert_eq!(small.mime, "image/jpeg");
        assert!(download(url).await.is_none());
        server.await.unwrap();
    }
}
