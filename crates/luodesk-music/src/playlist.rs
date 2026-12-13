//! Local queue shared by SMTC matching, the playback sampler and the REST endpoint.
use luodesk_protocol::{MusicPlaylistResponse, MusicPlaylistTrack};
use serde_json::Value;
use std::{
    fs::File,
    io::Read,
    path::PathBuf,
    sync::{Arc, Mutex, OnceLock},
    time::SystemTime,
};

const MAX_BYTES: u64 = 32 * 1024 * 1024;

struct Entry {
    len: u64,
    modified: SystemTime,
    tracks: Arc<Vec<MusicPlaylistTrack>>,
}

#[derive(Default)]
pub(crate) struct Playlist {
    path: Option<PathBuf>,
    cache: Mutex<Option<Entry>>,
}

impl Playlist {
    pub fn local() -> Arc<Self> {
        static LOCAL: OnceLock<Arc<Playlist>> = OnceLock::new();
        LOCAL
            .get_or_init(|| {
                Arc::new(Self {
                    path: std::env::var_os("LOCALAPPDATA").map(|dir| {
                        PathBuf::from(dir).join("NetEase/CloudMusic/webdata/file/playingList")
                    }),
                    ..Self::default()
                })
            })
            .clone()
    }

    pub fn read(&self) -> Option<Arc<Vec<MusicPlaylistTrack>>> {
        let path = self.path.as_ref()?;
        let mut cache = self.cache.lock().expect("playlist cache");
        let metadata = std::fs::metadata(path).ok()?;
        let len = metadata.len();
        let modified = metadata.modified().ok()?;
        if len > MAX_BYTES {
            return None;
        }
        if let Some(entry) = cache.as_ref()
            && (entry.len, entry.modified) == (len, modified)
        {
            return Some(entry.tracks.clone());
        }
        let mut bytes = Vec::with_capacity(len as usize);
        File::open(path)
            .ok()?
            .take(MAX_BYTES + 1)
            .read_to_end(&mut bytes)
            .ok()?;
        if bytes.len() as u64 != len {
            return None;
        }
        let tracks = Arc::new(parse(&bytes)?);
        *cache = Some(Entry {
            len,
            modified,
            tracks: tracks.clone(),
        });
        Some(tracks)
    }

    pub fn response(&self, current_song_id: Option<u64>) -> MusicPlaylistResponse {
        let tracks = self.read().unwrap_or_default();
        let active = tracks.iter().find(|t| Some(t.song_id) == current_song_id);
        let source_name = active
            .and_then(|t| t.source_name.clone())
            .or_else(|| tracks.first()?.source_name.clone());
        MusicPlaylistResponse {
            source_name,
            current_song_id,
            total: tracks.len(),
            tracks: (*tracks).clone(),
        }
    }
}

pub fn match_id(
    tracks: &[MusicPlaylistTrack],
    title: &str,
    artist: &str,
    album: &str,
) -> Option<u64> {
    let mut ids = tracks
        .iter()
        .filter(|t| {
            t.title == title && t.artist == artist && (album.is_empty() || t.album == album)
        })
        .map(|t| t.song_id);
    let first = ids.next()?;
    ids.all(|id| id == first).then_some(first)
}

pub fn normalized(text: &str) -> String {
    text.chars()
        .filter(|c| c.is_alphanumeric())
        .flat_map(char::to_lowercase)
        .collect()
}

/// Prefer the actual ID. SMTC may format artist separators differently and
/// the album can lag behind the title, so tolerate both on a unique match.
pub fn lookup<'a>(
    tracks: &'a [MusicPlaylistTrack],
    song_id: Option<u64>,
    title: &str,
    artist: &str,
    album: &str,
) -> Option<&'a MusicPlaylistTrack> {
    if let Some(id) = song_id.or_else(|| match_id(tracks, title, artist, album)) {
        return tracks.iter().find(|t| t.song_id == id);
    }
    let title = normalized(title);
    let artist = normalized(artist);
    if title.is_empty() || artist.is_empty() {
        return None;
    }
    let mut matches = tracks
        .iter()
        .filter(|track| normalized(&track.title) == title && normalized(&track.artist) == artist);
    let first = matches.next()?;
    matches
        .all(|track| track.song_id == first.song_id)
        .then_some(first)
}

pub fn id(value: &Value) -> Option<u64> {
    value
        .as_u64()
        .or_else(|| value.as_str()?.parse().ok())
        .filter(|&id| id != 0)
}

fn parse(bytes: &[u8]) -> Option<Vec<MusicPlaylistTrack>> {
    let root: Value = serde_json::from_slice(bytes).ok()?;
    let list = root["list"].as_array()?;
    let mut tracks = Vec::with_capacity(list.len());
    for (index, item) in list.iter().enumerate() {
        let song = item.get("track").filter(|v| v.is_object()).unwrap_or(item);
        let Some(song_id) = [&song["songId"], &song["id"], &item["songId"], &item["id"]]
            .into_iter()
            .find_map(id)
        else {
            continue;
        };
        let album = song.get("album").unwrap_or(&song["al"]);
        let artists = song
            .get("artists")
            .or_else(|| song.get("ar"))
            .unwrap_or(&song["artist"]);
        let cover_url = album["picUrl"]
            .as_str()
            .or_else(|| song["picUrl"].as_str())
            .filter(|s| s.starts_with("https://") || s.starts_with("http://"))
            .map(str::to_owned);
        tracks.push(MusicPlaylistTrack {
            song_id,
            title: song["name"]
                .as_str()
                .or_else(|| song["title"].as_str())
                .unwrap_or_default()
                .into(),
            artist: super::artist(artists),
            album: album["name"]
                .as_str()
                .or_else(|| album.as_str())
                .unwrap_or_default()
                .into(),
            duration_ms: song["duration"]
                .as_i64()
                .or_else(|| song["dt"].as_i64())
                .unwrap_or_default()
                .max(0),
            cover_url,
            source_name: item["text"]
                .as_str()
                .filter(|s| !s.is_empty())
                .map(str::to_owned),
            display_order: item["displayOrder"].as_i64().unwrap_or(index as i64),
        });
    }
    tracks.sort_by_key(|t| t.display_order);
    Some(tracks)
}

#[cfg(test)]
mod tests {
    use super::*;
    const SAMPLE: &str = r#"{"list":[
        {"songId":42,"displayOrder":2,"text":"乙","track":{"name":"B"}},
        {"id":"1","text":"甲","displayOrder":0,"track":{"id":"1","name":"A","duration":999,"artists":[{"name":"歌手"},{"name":"乙"}],"album":{"name":"CD","picUrl":"https://example.org/1"}}},
        {"id":"invalid","track":{"songId":"5","name":"C"},"displayOrder":1},
        {"id":"bad"}
    ]}"#;
    #[test]
    fn parses_orders_and_matches_queue() {
        let tracks = parse(SAMPLE.as_bytes()).unwrap();
        assert_eq!(
            tracks.iter().map(|t| t.song_id).collect::<Vec<_>>(),
            [1, 5, 42]
        );
        assert_eq!(tracks[0].duration_ms, 999);
        assert_eq!(
            tracks[0].cover_url.as_deref(),
            Some("https://example.org/1")
        );
        assert_eq!(match_id(&tracks, "A", "歌手 / 乙", "CD"), Some(1));
        assert_eq!(match_id(&tracks, "A", "歌手 / 乙", "Other"), None);
        assert!(parse(b"{}").is_none());
    }

    #[test]
    fn lookup_prefers_ids_and_rejects_ambiguous_normalized_pairs() {
        let mut tracks = parse(SAMPLE.as_bytes()).unwrap();
        let by_name = lookup(&tracks, None, " a! ", "歌手、乙", "old album").unwrap();
        assert_eq!((by_name.song_id, by_name.duration_ms), (1, 999));
        assert_eq!(
            lookup(&tracks, Some(5), "A", "歌手 / 乙", "CD")
                .unwrap()
                .song_id,
            5
        );
        assert!(lookup(&tracks, Some(99), "A", "歌手 / 乙", "CD").is_none());
        tracks.push(MusicPlaylistTrack {
            song_id: 88,
            ..tracks[0].clone()
        });
        assert!(lookup(&tracks, None, "a", "歌手 & 乙", "").is_none());
    }

    #[test]
    fn caches_by_metadata_and_selects_active_source() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("playingList");
        let queue = Playlist {
            path: Some(path.clone()),
            ..Default::default()
        };
        assert!(queue.read().is_none());
        std::fs::write(&path, SAMPLE).unwrap();
        let first = queue.read().unwrap();
        assert!(Arc::ptr_eq(&first, &queue.read().unwrap()));
        assert_eq!(queue.response(Some(42)).source_name.as_deref(), Some("乙"));
        assert_eq!(queue.response(Some(5)).source_name.as_deref(), Some("甲"));
        std::fs::write(&path, r#"{"list":[]}"#).unwrap();
        assert!(queue.read().unwrap().is_empty());
        File::create(&path).unwrap().set_len(MAX_BYTES + 1).unwrap();
        assert!(queue.read().is_none());
    }
}
