//! Like API for a session explicitly supplied to LuoDesk by its operator.
use super::{error, playlist};
use luodesk_protocol::ApiResult;
use reqwest::header::{COOKIE, HeaderValue, REFERER};
use serde_json::Value;
use std::{
    collections::HashMap,
    time::{Duration, Instant},
};

const LOGIN: &str = "网易云音乐未授权或登录已过期，请为 LuoDesk 配置有效的 LUODESK_NETEASE_COOKIE";
const TTL: Duration = Duration::from_secs(60);

fn session(raw: &str) -> Option<(HeaderValue, String)> {
    let mut pairs = Vec::new();
    let mut csrf = None;
    let mut authenticated = false;
    for pair in raw.split(';').map(str::trim).filter(|s| !s.is_empty()) {
        let (key, value) = pair.split_once('=')?;
        if value.is_empty() {
            continue;
        }
        match key {
            "MUSIC_U" | "MUSIC_A_T" => authenticated = true,
            "__csrf" => csrf = Some(value.to_owned()),
            "MUSIC_R_U" | "MUSIC_R_T" => {}
            _ => continue,
        }
        pairs.push(pair);
    }
    if !authenticated {
        return None;
    }
    let mut header = HeaderValue::from_str(&pairs.join("; ")).ok()?;
    header.set_sensitive(true);
    Some((header, csrf?))
}

pub struct Client {
    http: reqwest::Client,
    cookie: HeaderValue,
    csrf: String,
}
impl Client {
    pub fn configured() -> Option<Self> {
        let (cookie, csrf) = session(&std::env::var("LUODESK_NETEASE_COOKIE").ok()?)?;
        let http = reqwest::Client::builder()
            .redirect(reqwest::redirect::Policy::none())
            .timeout(Duration::from_secs(8))
            .user_agent("NeteaseMusicDesktop/3.1.44.205670")
            .build()
            .ok()?;
        Some(Self { http, cookie, csrf })
    }

    async fn request(&self, id: u64, want: Option<bool>) -> ApiResult<Value> {
        let (url, mut form) = if let Some(want) = want {
            (
                "https://music.163.com/api/song/like",
                vec![("songid", id.to_string()), ("like", want.to_string())],
            )
        } else {
            (
                "https://music.163.com/api/song/like/get",
                vec![("ids", format!("[{id}]"))],
            )
        };
        form.push(("csrf_token", self.csrf.clone()));
        let response = self
            .http
            .post(url)
            .header(REFERER, "https://music.163.com/")
            .header(COOKIE, self.cookie.clone())
            .form(&form)
            .send()
            .await
            .map_err(|_| error("网易云音乐网络请求失败"))?;
        if !response.status().is_success() {
            return Err(error(LOGIN));
        }
        let body: Value = response
            .json()
            .await
            .map_err(|_| error("网易云音乐返回格式异常"))?;
        match body["code"].as_i64() {
            Some(200) => Ok(body),
            Some(301 | 302 | 401 | 403) => Err(error(LOGIN)),
            _ => Err(error("网易云音乐未能完成喜欢操作，请检查登录状态")),
        }
    }

    pub async fn get(&self, id: u64) -> Option<bool> {
        normalize(&self.request(id, None).await.ok()?, id)
    }

    pub async fn set(&self, id: u64, want: bool) -> ApiResult<()> {
        self.request(id, Some(want)).await.map(|_| ())
    }
}

pub fn login_error() -> luodesk_protocol::ApiError {
    error(LOGIN)
}

fn flag(value: &Value) -> Option<bool> {
    match value {
        Value::Bool(v) => Some(*v),
        Value::Number(n) => match n.as_u64()? {
            0 => Some(false),
            1 => Some(true),
            _ => None,
        },
        Value::String(s) => match s.as_str() {
            "true" | "1" => Some(true),
            "false" | "0" => Some(false),
            _ => None,
        },
        Value::Object(_) => ["liked", "starred", "fav", "value"]
            .iter()
            .find_map(|key| flag(value.get(key)?)),
        _ => None,
    }
}

fn normalize(body: &Value, song_id: u64) -> Option<bool> {
    let key = song_id.to_string();
    for src in [&body["songs"], &body["data"], &body["likedMap"], body] {
        let found = if let Some(items) = src.as_array() {
            items.iter().find_map(|item| {
                let id = playlist::id(&item["id"]).or_else(|| playlist::id(&item["songId"]))?;
                if id == song_id { flag(item) } else { None }
            })
        } else {
            let id = playlist::id(&src["id"]).or_else(|| playlist::id(&src["songId"]));
            flag(&src[&key]).or_else(|| {
                if id.is_none_or(|id| id == song_id) {
                    flag(src)
                } else {
                    None
                }
            })
        };
        if found.is_some() {
            return found;
        }
    }
    None
}

/// An API read begun before a tablet write or desktop change must not overwrite it.
#[derive(Default)]
pub struct Cache {
    entries: HashMap<u64, (Instant, Option<bool>)>,
    menu: Option<(u64, bool)>,
    revision: u64,
}
impl Cache {
    pub fn observe(&mut self, id: u64, liked: Option<bool>) {
        let menu = liked.map(|liked| (id, liked));
        if self.menu != menu {
            if let Some((id, _)) = menu {
                // A sticky icon carried over from another song must not evict a
                // cached API verdict or tablet write for the newly selected song.
                if self.menu.is_some_and(|(song, _)| song == id) {
                    self.entries.remove(&id);
                }
                self.revision = self.revision.wrapping_add(1);
            }
            self.menu = menu;
        }
    }

    pub fn record(&mut self, id: u64, liked: Option<bool>) {
        self.entries.retain(|_, (at, _)| at.elapsed() < TTL);
        self.entries.insert(id, (Instant::now(), liked));
        self.revision = self.revision.wrapping_add(1);
    }

    pub fn complete(&mut self, id: u64, revision: u64, liked: Option<bool>) {
        if self.revision == revision {
            self.record(id, liked);
        }
    }

    pub fn lookup(&self, id: u64) -> (Option<bool>, Option<u64>) {
        let entry = self.entries.get(&id).filter(|(at, _)| at.elapsed() < TTL);
        let liked = entry.and_then(|(_, liked)| *liked).or_else(|| {
            self.menu
                .filter(|&(song, _)| song == id)
                .map(|(_, liked)| liked)
        });
        (liked, entry.is_none().then_some(self.revision))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn normalizes_like_envelopes_without_crossing_song_ids() {
        for (body, expected) in [
            (
                json!({"songs":[{"id":"4","liked":false},{"songId":7,"liked":true}]}),
                Some(true),
            ),
            (json!({"data":{"7":0}}), Some(false)),
            (json!({"likedMap":{"7":{"starred":"1"}}}), Some(true)),
            (json!({"data":[{"songId":"7","fav":"false"}]}), Some(false)),
            (json!({"liked":true}), Some(true)),
            (json!({"data":false}), Some(false)),
            (json!({"songs":[{"id":8,"value":true}]}), None),
            (json!({"code":200}), None),
        ] {
            assert_eq!(normalize(&body, 7), expected);
        }
    }

    #[test]
    fn session_filters_names_and_rejects_missing_or_unsafe_headers() {
        let (header, csrf) = session("extra=x; MUSIC_U=test==; __csrf=abc").unwrap();
        assert_eq!(csrf, "abc");
        assert_eq!(header, "MUSIC_U=test==; __csrf=abc");
        assert!(header.is_sensitive());
        assert!(session("__csrf=abc").is_none());
        assert!(session("MUSIC_U=x").is_none());
        assert!(session("MUSIC_U=x\r\nother: y; __csrf=abc").is_none());
    }

    #[test]
    fn menu_and_tablet_changes_win_over_inflight_reads() {
        let mut cache = Cache::default();
        let rev = cache.lookup(7).1.unwrap();
        cache.observe(7, Some(true));
        cache.complete(7, rev, Some(false));
        assert_eq!(cache.lookup(7).0, Some(true));
        let rev = cache.lookup(7).1.unwrap();
        cache.record(7, Some(false));
        cache.complete(7, rev, Some(true));
        cache.observe(7, Some(true));
        assert_eq!(cache.lookup(7), (Some(false), None));
        cache.observe(7, Some(false));
        assert!(cache.lookup(7).1.is_some());
        assert_eq!(cache.lookup(8).0, None);
        cache.record(7, Some(true));
        cache.entries.get_mut(&7).unwrap().0 -= TTL;
        assert!(cache.lookup(7).1.is_some());
    }
}
