// Generic bridges used by the mobile-parity JS layer: SQLite access on the
// mobile schema (src/utils/database.ts), API v2 requests (the app secret stays
// here, never in the webview), and log export.

use rusqlite::{types::ValueRef, Connection};
use serde::Serialize;
use serde_json::{Map, Value};
use std::sync::{Mutex, OnceLock};

const DATABASE_NAME: &str = "app_database.db";

static CONN: OnceLock<Mutex<Connection>> = OnceLock::new();

fn conn() -> Result<std::sync::MutexGuard<'static, Connection>, String> {
    if CONN.get().is_none() {
        let mut path = dirs::data_dir().ok_or("Could not get application data directory")?;
        path.push("com.osiris.app");
        std::fs::create_dir_all(&path).map_err(|e| e.to_string())?;
        path.push(DATABASE_NAME);
        let c = Connection::open(path).map_err(|e| e.to_string())?;
        let _ = CONN.set(Mutex::new(c));
    }
    CONN.get().unwrap().lock().map_err(|e| e.to_string())
}

fn to_sql(v: &Value) -> rusqlite::types::Value {
    use rusqlite::types::Value as V;
    match v {
        Value::Null => V::Null,
        Value::Bool(b) => V::Integer(*b as i64),
        Value::Number(n) => n.as_i64().map(V::Integer).unwrap_or_else(|| V::Real(n.as_f64().unwrap_or(0.0))),
        Value::String(s) => V::Text(s.clone()),
        other => V::Text(other.to_string()),
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RunResult {
    changes: usize,
    last_insert_row_id: i64,
}

#[tauri::command]
pub fn db_exec(sql: String) -> Result<(), String> {
    conn()?.execute_batch(&sql).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn db_run(sql: String, params: Vec<Value>) -> Result<RunResult, String> {
    let c = conn()?;
    let params: Vec<_> = params.iter().map(to_sql).collect();
    let changes = c.execute(&sql, rusqlite::params_from_iter(params)).map_err(|e| e.to_string())?;
    Ok(RunResult { changes, last_insert_row_id: c.last_insert_rowid() })
}

#[tauri::command]
pub fn db_select(sql: String, params: Vec<Value>) -> Result<Vec<Map<String, Value>>, String> {
    let c = conn()?;
    let mut stmt = c.prepare(&sql).map_err(|e| e.to_string())?;
    let names: Vec<String> = stmt.column_names().iter().map(|s| s.to_string()).collect();
    let params: Vec<_> = params.iter().map(to_sql).collect();
    let mut rows = stmt.query(rusqlite::params_from_iter(params)).map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    while let Some(row) = rows.next().map_err(|e| e.to_string())? {
        let mut m = Map::new();
        for (i, name) in names.iter().enumerate() {
            let v = match row.get_ref(i).map_err(|e| e.to_string())? {
                ValueRef::Null | ValueRef::Blob(_) => Value::Null,
                ValueRef::Integer(n) => Value::from(n),
                ValueRef::Real(f) => Value::from(f),
                ValueRef::Text(t) => Value::from(String::from_utf8_lossy(t).to_string()),
            };
            m.insert(name.clone(), v);
        }
        out.push(m);
    }
    Ok(out)
}

#[tauri::command]
pub fn db_delete() -> Result<bool, String> {
    let mut path = dirs::data_dir().ok_or("Could not get application data directory")?;
    path.push("com.osiris.app");
    path.push(DATABASE_NAME);
    if let Some(m) = CONN.get() {
        // Wipe in place: the static connection can't be dropped, so empty every table.
        let c = m.lock().map_err(|e| e.to_string())?;
        let tables: Vec<String> = c
            .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
            .and_then(|mut s| s.query_map([], |r| r.get(0))?.collect())
            .map_err(|e| e.to_string())?;
        for t in tables {
            c.execute_batch(&format!("DROP TABLE IF EXISTS \"{}\"", t)).map_err(|e| e.to_string())?;
        }
        return Ok(true);
    }
    Ok(path.exists() && std::fs::remove_file(path).is_ok())
}

#[derive(Serialize)]
pub struct ApiResult {
    status: u16,
    body: Value,
}

/// One API v2 call. `x-app-secret` is added here; the caller passes the other
/// device headers. HTTP error statuses are returned, not raised, so the JS layer
/// can read the `{ code, message }` body exactly like axios' error.response.
#[tauri::command]
pub async fn api_request(
    method: String,
    path: String,
    params: Option<Map<String, Value>>,
    data: Option<Value>,
    headers: Option<Map<String, Value>>,
    multipart: Option<Vec<Map<String, Value>>>,
    timeout_ms: Option<u64>,
) -> Result<ApiResult, String> {
    let base = option_env!("OSIRIS_API_BASE_URL").unwrap_or("http://iactiveapi.lattech.in/api/v2");
    let url = format!("{}{}", base.trim_end_matches('/'), path);
    let method = reqwest::Method::from_bytes(method.to_uppercase().as_bytes()).map_err(|e| e.to_string())?;
    let mut req = reqwest::Client::builder()
        .timeout(std::time::Duration::from_millis(timeout_ms.unwrap_or(15_000)))
        .build()
        .map_err(|e| e.to_string())?
        .request(method, url);
    let headers = headers.unwrap_or_default();
    if !headers.keys().any(|k| k.eq_ignore_ascii_case("accept")) {
        req = req.header("Accept", "application/json");
    }
    if let Some(secret) = option_env!("OSIRIS_APP_SECRET") {
        req = req.header("x-app-secret", secret);
    }
    for (k, v) in headers {
        if let Some(s) = v.as_str() {
            req = req.header(k, s);
        }
    }
    if let Some(p) = params {
        let q: Vec<(String, String)> = p
            .into_iter()
            .filter(|(_, v)| !v.is_null())
            .map(|(k, v)| (k, v.as_str().map(str::to_string).unwrap_or_else(|| v.to_string())))
            .collect();
        req = req.query(&q);
    }
    if let Some(parts) = multipart {
        // Each part: { name, value } for text, or { name, path, filename, type } for a local file.
        let mut form = reqwest::multipart::Form::new();
        for part in parts {
            let name = part.get("name").and_then(Value::as_str).unwrap_or_default().to_string();
            if let Some(file) = part.get("path").and_then(Value::as_str) {
                let bytes = std::fs::read(file).map_err(|e| e.to_string())?;
                let filename = part.get("filename").and_then(Value::as_str).unwrap_or("upload").to_string();
                let mut p = reqwest::multipart::Part::bytes(bytes).file_name(filename);
                if let Some(t) = part.get("type").and_then(Value::as_str) {
                    p = p.mime_str(t).map_err(|e| e.to_string())?;
                }
                form = form.part(name, p);
            } else {
                let value = part.get("value").map(|v| v.as_str().map(str::to_string).unwrap_or_else(|| v.to_string())).unwrap_or_default();
                form = form.text(name, value);
            }
        }
        req = req.multipart(form);
    } else if let Some(d) = data {
        req = req.json(&d);
    }
    let res = req.send().await.map_err(|e| e.to_string())?;
    let status = res.status().as_u16();
    let text = res.text().await.map_err(|e| e.to_string())?;
    let body = serde_json::from_str(&text).unwrap_or(Value::String(text));
    Ok(ApiResult { status, body })
}

/// Log export budget, matching mobile's 2 MB log file.
const MAX_LOG_BYTES: u64 = 2 * 1024 * 1024;

/// This app's log files (tauri-plugin-log output) oldest first, as one string.
/// Files that fall outside the newest 2 MB (e.g. left by the old KeepAll rotation) are deleted.
#[tauri::command]
pub fn read_app_logs(app: tauri::AppHandle) -> Result<String, String> {
    use tauri::Manager;
    let dir = app.path().app_log_dir().map_err(|e| e.to_string())?;
    let mut files: Vec<_> = std::fs::read_dir(&dir)
        .map_err(|e| e.to_string())?
        .filter_map(|e| e.ok())
        .filter_map(|e| { let m = e.metadata().ok().filter(|m| m.is_file())?; Some((m.modified().ok()?, m.len(), e.path())) })
        .collect();
    files.sort(); // by modified time
    let mut budget = MAX_LOG_BYTES;
    let mut keep = Vec::new();
    for (_, len, path) in files.into_iter().rev() {
        if budget == 0 || (len > budget && !keep.is_empty()) {
            budget = 0; // keep the export contiguous: everything older goes too
            let _ = std::fs::remove_file(path);
            continue;
        }
        budget = budget.saturating_sub(len);
        keep.push(path);
    }
    let mut out = String::new();
    for f in keep.into_iter().rev() {
        out.push_str(&std::fs::read_to_string(f).unwrap_or_default());
    }
    Ok(out)
}

#[tauri::command]
pub fn write_text_file(path: String, contents: String) -> Result<(), String> {
    std::fs::write(path, contents).map_err(|e| e.to_string())
}

/// A local file path or http(s) URL as base64, for embedding images in papers
/// without depending on the webview's file/CORS access.
#[tauri::command]
pub async fn read_as_base64(source: String) -> Result<String, String> {
    use base64::Engine;
    let bytes = if source.starts_with("http://") || source.starts_with("https://") {
        let res = reqwest::get(&source).await.map_err(|e| e.to_string())?;
        if !res.status().is_success() {
            return Err(format!("HTTP {}", res.status().as_u16()));
        }
        res.bytes().await.map_err(|e| e.to_string())?.to_vec()
    } else {
        std::fs::read(source.trim_start_matches("file://")).map_err(|e| e.to_string())?
    };
    Ok(base64::engine::general_purpose::STANDARD.encode(bytes))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DirEntry {
    name: String,
    path: String,
    uri: String,
    is_directory: bool,
    is_file: bool,
    size: u64,
    mtime: u64,
}

/// Same shape as mobile's SAFDirectoryModule.readDirectory. Hidden files skipped.
#[tauri::command]
pub fn read_directory(path: String) -> Result<Vec<DirEntry>, String> {
    let dir = path.trim_start_matches("file://");
    let mut out = Vec::new();
    for entry in std::fs::read_dir(dir).map_err(|e| format!("Failed to read directory: {}", e))? {
        let entry = entry.map_err(|e| e.to_string())?;
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.') {
            continue;
        }
        let meta = entry.metadata().map_err(|e| e.to_string())?;
        let full = entry.path().to_string_lossy().to_string();
        let mtime = meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);
        out.push(DirEntry {
            name,
            uri: full.clone(),
            path: full,
            is_directory: meta.is_dir(),
            is_file: meta.is_file(),
            size: if meta.is_file() { meta.len() } else { 0 },
            mtime,
        });
    }
    Ok(out)
}

/// Content password shared with mobile (FileViewer.tsx).
const CONTENT_PASSWORD: &str = "iactive@2024";

async fn read_source(source: &str) -> Result<Vec<u8>, String> {
    if source.starts_with("http://") || source.starts_with("https://") {
        let mut req = reqwest::Client::new().get(source);
        if let Some(secret) = option_env!("OSIRIS_APP_SECRET") {
            req = req.header("x-app-secret", secret);
        }
        let res = req.send().await.map_err(|e| e.to_string())?;
        if !res.status().is_success() {
            return Err(format!("HTTP {}", res.status().as_u16()));
        }
        Ok(res.bytes().await.map_err(|e| e.to_string())?.to_vec())
    } else {
        std::fs::read(source.trim_start_matches("file://")).map_err(|e| format!("Failed to read file: {}", e))
    }
}

/// Decrypts `body` (whole 16-byte blocks) in place with AES-256-CBC, key = SHA-256(password).
fn cbc_decrypt(iv: &[u8], body: &mut [u8]) {
    use aes::cipher::{generic_array::GenericArray, BlockDecryptMut, KeyIvInit};
    use sha2::{Digest, Sha256};
    let key = Sha256::digest(CONTENT_PASSWORD.as_bytes());
    let mut cipher = cbc::Decryptor::<aes::Aes256>::new_from_slices(&key, iv).expect("32-byte key, 16-byte iv");
    for chunk in body.chunks_exact_mut(16) {
        cipher.decrypt_block_mut(GenericArray::from_mut_slice(chunk));
    }
}

/// PKCS#7 pad length of a decrypted tail, 0 when it isn't valid padding.
fn pad_len(plain: &[u8]) -> usize {
    let pad = *plain.last().unwrap_or(&0) as usize;
    if (1..=16).contains(&pad) && plain.len() >= pad && plain[plain.len() - pad..].iter().all(|&b| b as usize == pad) { pad } else { 0 }
}

/// AES-256-CBC, key = SHA-256(password), 16-byte IV prefix, PKCS#7 padding.
fn decrypt_bytes(data: &[u8]) -> Result<Vec<u8>, String> {
    if data.len() < 32 || (data.len() - 16) % 16 != 0 {
        return Err(format!("Failed to decrypt: invalid encrypted file ({} bytes)", data.len()));
    }
    let (iv, body) = data.split_at(16);
    let mut out = body.to_vec();
    cbc_decrypt(iv, &mut out);
    out.truncate(out.len() - pad_len(&out));
    Ok(out)
}

// ---- Streaming video (mobile's DecryptingDataSource) ----
// `osirisvideo://localhost/<encoded source>` serves HTTP Range requests by
// decrypting only the CBC blocks they cover: block n decrypts with ciphertext
// block n-1 (or the file IV) as its IV, so any range is randomly accessible.

/// Encrypted byte range [from, to] (inclusive) holding plaintext bytes [start, end]:
/// the IV-or-previous-block before the first block, through the last block.
fn cipher_span(start: u64, end: u64) -> (u64, u64) {
    (start / 16 * 16, (end / 16 + 2) * 16 - 1)
}

/// Plaintext bytes [start, end] from the encrypted bytes `cipher_span(start, end)`.
fn decrypt_span(span: &[u8], start: u64, end: u64) -> Result<Vec<u8>, String> {
    if span.len() < 32 || span.len() % 16 != 0 {
        return Err(format!("Failed to decrypt: short read ({} bytes)", span.len()));
    }
    let (iv, body) = span.split_at(16);
    let mut out = body.to_vec();
    cbc_decrypt(iv, &mut out);
    let off = (start % 16) as usize;
    out.get(off..off + (end - start + 1) as usize).map(<[u8]>::to_vec).ok_or_else(|| "Failed to decrypt: short read".into())
}

/// Raw `bytes=from-to` GET (the content tunnel 502s on suffix ranges and hangs on an end past
/// the file, so callers must stay inside it). Returns the bytes and the full file size.
async fn http_range(source: &str, from: u64, to: u64) -> Result<(Vec<u8>, u64), String> {
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new(); // one pool: seeks reuse the connection
    let mut req = CLIENT.get_or_init(reqwest::Client::new).get(source)
        .header("Range", format!("bytes={}-{}", from, to)).header("Accept-Encoding", "identity");
    if let Some(secret) = option_env!("OSIRIS_APP_SECRET") {
        req = req.header("x-app-secret", secret);
    }
    let res = req.send().await.map_err(|e| e.to_string())?;
    let status = res.status().as_u16();
    if status == 206 {
        let total = res.headers().get("content-range").and_then(|v| v.to_str().ok())
            .and_then(|v| v.rsplit('/').next()?.parse().ok())
            .ok_or("Server sent no Content-Range size")?;
        return Ok((res.bytes().await.map_err(|e| e.to_string())?.to_vec(), total));
    }
    if !(200..300).contains(&status) {
        return Err(format!("HTTP {}", status));
    }
    // ponytail: server ignored Range, so every request downloads the whole file.
    let all = res.bytes().await.map_err(|e| e.to_string())?;
    let total = all.len() as u64;
    Ok((all.get(from as usize..=to.min(total.saturating_sub(1)) as usize).ok_or("Range outside file")?.to_vec(), total))
}

/// Remote reads go through aligned windows of this size: AVFoundation probes the moov atom
/// with dozens of 4–100 byte reads, and each one would otherwise be a tunnel round trip (~0.5 s).
const WINDOW: u64 = 256 * 1024;
/// Extra windows fetched after a miss (1 MB with the 256 KB window).
const READ_AHEAD: u64 = 3;
/// ponytail: plain FIFO of the last 48 windows (12 MB) across all sources, linear scan.
const MAX_WINDOWS: usize = 48;

type WindowCache = std::collections::VecDeque<(String, u64, std::sync::Arc<Vec<u8>>)>;
fn windows() -> &'static Mutex<WindowCache> {
    static W: OnceLock<Mutex<WindowCache>> = OnceLock::new();
    W.get_or_init(Default::default)
}

/// Encrypted size of a remote source (one 1-byte probe, cached).
async fn http_total(source: &str) -> Result<u64, String> {
    static TOTALS: OnceLock<Mutex<std::collections::HashMap<String, u64>>> = OnceLock::new();
    let totals = TOTALS.get_or_init(Default::default);
    if let Some(&n) = totals.lock().unwrap().get(source) {
        return Ok(n);
    }
    let (_, n) = http_range(source, 0, 0).await?;
    totals.lock().unwrap().insert(source.to_string(), n);
    Ok(n)
}

/// Encrypted bytes [from, to] of a local file or URL (`to: None` = the last `from` bytes),
/// plus the encrypted file size.
async fn read_encrypted_range(source: &str, from: u64, to: Option<u64>) -> Result<(Vec<u8>, u64), String> {
    if source.starts_with("http://") || source.starts_with("https://") {
        let total = http_total(source).await?;
        if total == 0 {
            return Ok((Vec::new(), 0));
        }
        let (from, to) = match to { Some(to) => (from, to.min(total - 1)), None => (total.saturating_sub(from), total - 1) };
        if from > to {
            return Ok((Vec::new(), total)); // past the end: the caller answers 416
        }
        let (w0, w1) = (from / WINDOW, to / WINDOW);
        let cached = |w: u64| windows().lock().unwrap().iter().find(|(s, i, _)| s == source && *i == w).map(|(_, _, d)| d.clone());
        // Fetch every missing window of the span in one request, plus READ_AHEAD more: playback
        // reads forward, and each round trip to the tunnel costs ~0.5 s on top of the transfer.
        // One remote fetch at a time: the player fires overlapping range requests, and fetching
        // the same windows twice in parallel halves the link for both. A waiter re-checks the cache.
        static FETCH: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
        let _guard = if (w0..=w1).any(|w| cached(w).is_none()) { Some(FETCH.lock().await) } else { None };
        let missing: Vec<u64> = (w0..=w1).filter(|&w| cached(w).is_none()).collect();
        if let (Some(&a), Some(&b)) = (missing.first(), missing.last()) {
            let (data, _) = http_range(source, a * WINDOW, ((b + 1 + READ_AHEAD) * WINDOW).min(total) - 1).await?;
            let mut cache = windows().lock().unwrap();
            for (i, chunk) in data.chunks(WINDOW as usize).enumerate() {
                cache.push_back((source.to_string(), a + i as u64, std::sync::Arc::new(chunk.to_vec())));
            }
        }
        let mut out = Vec::with_capacity((to - from + 1) as usize);
        for w in w0..=w1 {
            let d = cached(w).ok_or("Failed to read video: window evicted")?;
            let lo = if w == w0 { (from - w * WINDOW) as usize } else { 0 };
            let hi = if w == w1 { (to - w * WINDOW + 1) as usize } else { d.len() };
            out.extend_from_slice(d.get(lo..hi.min(d.len())).ok_or("Failed to read video: short read")?);
        }
        let mut cache = windows().lock().unwrap();
        while cache.len() > MAX_WINDOWS {
            cache.pop_front();
        }
        return Ok((out, total));
    }
    use std::io::{Read, Seek, SeekFrom};
    let mut f = std::fs::File::open(source.trim_start_matches("file://")).map_err(|e| format!("Failed to read file: {}", e))?;
    let total = f.metadata().map_err(|e| e.to_string())?.len();
    let (a, b) = match to { Some(to) => (from, to.min(total.saturating_sub(1))), None => (total.saturating_sub(from), total.saturating_sub(1)) };
    f.seek(SeekFrom::Start(a)).map_err(|e| e.to_string())?;
    let mut buf = vec![0; (b + 1).saturating_sub(a) as usize];
    f.read_exact(&mut buf).map_err(|e| e.to_string())?;
    Ok((buf, total))
}

/// Decrypted size of `source`: encrypted size - IV - PKCS#7 padding (read from the last block).
async fn plain_len(source: &str) -> Result<u64, String> {
    static CACHE: OnceLock<Mutex<std::collections::HashMap<String, u64>>> = OnceLock::new();
    let cache = CACHE.get_or_init(Default::default);
    if let Some(&n) = cache.lock().unwrap().get(source) {
        return Ok(n);
    }
    let (mut tail, total) = read_encrypted_range(source, 32, None).await?; // last block + its IV
    if total < 32 || (total - 16) % 16 != 0 || tail.len() != 32 {
        return Err(format!("Failed to decrypt: invalid encrypted file ({} bytes)", total));
    }
    let (iv, last) = tail.split_at_mut(16);
    cbc_decrypt(iv, last);
    let n = total - 16 - pad_len(last) as u64;
    cache.lock().unwrap().insert(source.to_string(), n);
    Ok(n)
}

/// Largest slice served for an open-ended `bytes=N-` request.
const VIDEO_CHUNK: u64 = 2 * 1024 * 1024;

fn video_mime(source: &str) -> &'static str {
    let lower = source.to_lowercase();
    let name = lower.split("path=").nth(1).unwrap_or_else(|| lower.split('?').next().unwrap_or(""));
    let name = name.split('&').next().unwrap_or("");
    if name.ends_with(".mkv") || name.ends_with("%2emkv") { "video/x-matroska" } else if name.ends_with(".webm") { "video/webm" } else { "video/mp4" }
}

/// Handler for the `osirisvideo` URI scheme (registered in main.rs).
pub async fn serve_video(request: tauri::http::Request<Vec<u8>>) -> tauri::http::Response<Vec<u8>> {
    use tauri::http::{header, Response};
    let path = request.uri().path().trim_start_matches('/');
    let source = percent_encoding::percent_decode_str(path).decode_utf8_lossy().to_string();
    let range = request.headers().get(header::RANGE).and_then(|v| v.to_str().ok()).map(str::to_string);
    let result = async {
        // "bytes=a-b" / "bytes=a-"; no Range header is treated as "bytes=0-".
        let (start, end) = range.as_deref().and_then(|r| r.strip_prefix("bytes="))
            .map(|r| { let (a, b) = r.split_once('-').unwrap_or((r, "")); (a.trim().parse().unwrap_or(0u64), b.trim().parse::<u64>().ok()) })
            .unwrap_or((0, None));
        let end = end.unwrap_or(start + VIDEO_CHUNK - 1).max(start);
        // Size (from the last block) and the data in parallel: on a remote source each is a round trip.
        // The data read clamps to the file, which still covers the clamped plaintext range below.
        let (from, to) = cipher_span(start, end);
        let (len, span) = tokio::join!(plain_len(&source), read_encrypted_range(&source, from, Some(to)));
        let len = len?;
        if start >= len {
            return Ok(Response::builder().status(416).header(header::CONTENT_RANGE, format!("bytes */{}", len)).body(Vec::new()).unwrap());
        }
        let end = end.min(len - 1);
        let (span, _) = span?;
        let body = decrypt_span(&span, start, end)?;
        Ok::<_, String>(Response::builder().status(206)
            .header(header::CONTENT_TYPE, video_mime(&source))
            .header(header::ACCEPT_RANGES, "bytes")
            .header(header::CONTENT_RANGE, format!("bytes {}-{}/{}", start, end, len))
            .header(header::CONTENT_LENGTH, body.len())
            .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
            .header(header::ACCESS_CONTROL_EXPOSE_HEADERS, "*")
            .body(body).unwrap())
    }.await;
    result.unwrap_or_else(|e| {
        log::error!("[video] {}: {}", source, e);
        Response::builder().status(500).header(header::CONTENT_TYPE, "text/plain")
            .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*").body(e.into_bytes()).unwrap()
    })
}

fn is_plain_xml(data: &[u8]) -> bool {
    String::from_utf8_lossy(&data[..data.len().min(10)]).trim_start().starts_with('<')
}

/// Decrypts a local file or URL into a temp file and returns its path.
#[tauri::command]
pub async fn decrypt_to_file(source: String, extension: String) -> Result<String, String> {
    let data = read_source(&source).await?;
    let plain = decrypt_bytes(&data)?;
    if plain.is_empty() {
        return Err("Decrypted file was not created successfully or is empty".into());
    }
    let mut path = std::env::temp_dir();
    path.push("decrypted_files");
    std::fs::create_dir_all(&path).map_err(|e| e.to_string())?;
    let nanos = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0);
    path.push(format!("decrypted_{}.{}", nanos, extension));
    std::fs::write(&path, plain).map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().to_string())
}

/// XML quiz text: plain files pass through, encrypted ones are decrypted.
#[tauri::command]
pub async fn read_quiz_text(source: String) -> Result<String, String> {
    let data = read_source(&source).await?;
    let bytes = if is_plain_xml(&data) { data } else { decrypt_bytes(&data)? };
    Ok(String::from_utf8_lossy(&bytes).to_string())
}

/// Removes decrypted temp files older than a day (mobile's cache cleanup).
#[tauri::command]
pub fn cleanup_decrypted_files() {
    let mut dir = std::env::temp_dir();
    dir.push("decrypted_files");
    let Ok(entries) = std::fs::read_dir(dir) else { return };
    for e in entries.flatten() {
        let old = e.metadata().and_then(|m| m.modified()).ok()
            .and_then(|t| t.elapsed().ok())
            .map_or(false, |age| age.as_secs() > 24 * 60 * 60);
        if old {
            let _ = std::fs::remove_file(e.path());
        }
    }
}

/// Deletes one decrypted temp file when the viewer closes; refuses anything else.
#[tauri::command]
pub fn delete_decrypted_file(path: String) {
    let mut dir = std::env::temp_dir();
    dir.push("decrypted_files");
    if std::path::Path::new(&path).starts_with(&dir) {
        let _ = std::fs::remove_file(path);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn encrypt(plain: &[u8]) -> Vec<u8> {
        use aes::cipher::{generic_array::GenericArray, BlockEncryptMut, KeyIvInit};
        use sha2::{Digest, Sha256};
        let key = Sha256::digest(CONTENT_PASSWORD.as_bytes());
        let iv = [7u8; 16];
        let pad = 16 - plain.len() % 16;
        let mut body = plain.to_vec();
        body.extend(std::iter::repeat(pad as u8).take(pad));
        let mut c = cbc::Encryptor::<aes::Aes256>::new_from_slices(&key, &iv).unwrap();
        for chunk in body.chunks_exact_mut(16) {
            c.encrypt_block_mut(GenericArray::from_mut_slice(chunk));
        }
        [iv.to_vec(), body].concat()
    }

    #[test]
    fn decrypt_round_trip_strips_padding() {
        for plain in [&b"<quiz></quiz>"[..], &[0u8; 32][..], b"a"] {
            assert_eq!(decrypt_bytes(&encrypt(plain)).unwrap(), plain);
        }
        assert!(decrypt_bytes(b"short").is_err());
        assert!(is_plain_xml(b"  <quiz>"));
        assert!(!is_plain_xml(&encrypt(b"<quiz>")));
    }

    #[test]
    fn range_decrypt_matches_full_decrypt() {
        let plain: Vec<u8> = (0..1000u32).map(|i| (i * 31 % 251) as u8).collect();
        let enc = encrypt(&plain);
        let len = plain.len() as u64;
        for (start, end) in [(0, 0), (0, 15), (0, 16), (5, 37), (16, 31), (17, 500), (999, 999), (980, 999), (0, len - 1)] {
            let (from, to) = cipher_span(start, end);
            let got = decrypt_span(&enc[from as usize..=to as usize], start, end).unwrap();
            assert_eq!(got, &plain[start as usize..=end as usize], "range {}-{}", start, end);
        }
        // Size from the last block (what plain_len computes).
        let mut tail = enc[enc.len() - 32..].to_vec();
        let (iv, last) = tail.split_at_mut(16);
        cbc_decrypt(iv, last);
        assert_eq!(enc.len() as u64 - 16 - pad_len(last) as u64, len);
        assert_eq!(video_mime("/x/a.MKV"), "video/x-matroska");
        assert_eq!(video_mime("https://h/f?path=a%2Fb.mp4&x=1"), "video/mp4");
    }

    /// Tiny Range-only HTTP server like the content tunnel; counts requests.
    fn range_server(data: Vec<u8>) -> (String, std::sync::Arc<std::sync::atomic::AtomicUsize>) {
        use std::io::{BufRead, BufReader, Write};
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/v.mp4", listener.local_addr().unwrap());
        let hits = std::sync::Arc::new(std::sync::atomic::AtomicUsize::new(0));
        let h = hits.clone();
        std::thread::spawn(move || for mut s in listener.incoming().flatten() {
            let mut range = (0, 0);
            for line in BufReader::new(s.try_clone().unwrap()).lines().map_while(Result::ok).take_while(|l| !l.is_empty()) {
                if let Some(r) = line.to_lowercase().strip_prefix("range: bytes=") {
                    let (a, b) = r.split_once('-').unwrap();
                    range = (a.parse::<usize>().unwrap(), b.parse::<usize>().unwrap()); // suffix ranges would panic, like the tunnel's 502
                }
            }
            h.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
            assert!(range.1 < data.len(), "range past the end");
            let body = &data[range.0..=range.1];
            let _ = write!(s, "HTTP/1.1 206 Partial Content\r\nContent-Length: {}\r\nContent-Range: bytes {}-{}/{}\r\nConnection: close\r\n\r\n", body.len(), range.0, range.1, data.len());
            let _ = s.write_all(body);
        });
        (url, hits)
    }

    #[tokio::test]
    async fn remote_reads_are_windowed() {
        let plain: Vec<u8> = (0..(WINDOW as u32 * 3 + 777)).map(|i| (i % 249) as u8).collect();
        let enc = encrypt(&plain);
        let (url, hits) = range_server(enc.clone());
        assert_eq!(plain_len(&url).await.unwrap(), plain.len() as u64);
        let before = hits.load(std::sync::atomic::Ordering::SeqCst);
        // Many tiny tail reads (AVFoundation's moov probing) hit the cached tail window.
        for start in [plain.len() as u64 - 100, plain.len() as u64 - 60, plain.len() as u64 - 8] {
            let (from, to) = cipher_span(start, start + 3);
            let (span, _) = read_encrypted_range(&url, from, Some(to)).await.unwrap();
            assert_eq!(decrypt_span(&span, start, start + 3).unwrap(), &plain[start as usize..start as usize + 4]);
        }
        assert_eq!(hits.load(std::sync::atomic::Ordering::SeqCst), before);
        // A span across windows comes back intact.
        let (span, total) = read_encrypted_range(&url, 100, Some(WINDOW * 2 + 50)).await.unwrap();
        assert_eq!((span.as_slice(), total), (&enc[100..=(WINDOW * 2 + 50) as usize], enc.len() as u64));
    }

    #[tokio::test]
    async fn serve_video_answers_ranges() {
        let plain: Vec<u8> = (0..5000u32).map(|i| (i % 253) as u8).collect();
        let file = std::env::temp_dir().join("osiris_video_test.mp4");
        std::fs::write(&file, encrypt(&plain)).unwrap();
        let url = format!("osirisvideo://localhost/{}", percent_encoding::utf8_percent_encode(file.to_str().unwrap(), percent_encoding::NON_ALPHANUMERIC));
        for (range, want) in [("bytes=0-1", 0..2), ("bytes=4090-", 4090..5000), ("bytes=123-4567", 123..4568)] {
            let req = tauri::http::Request::builder().uri(&url).header("Range", range).body(Vec::new()).unwrap();
            let res = serve_video(req).await;
            assert_eq!(res.status(), 206, "{}", String::from_utf8_lossy(res.body()));
            assert_eq!(res.body(), &plain[want.clone()]);
            assert_eq!(res.headers()["content-range"], format!("bytes {}-{}/5000", want.start, want.end - 1).as_str());
        }
        let req = tauri::http::Request::builder().uri(&url).header("Range", "bytes=5000-").body(Vec::new()).unwrap();
        assert_eq!(serve_video(req).await.status(), 416);
        let _ = std::fs::remove_file(file);
    }
}

/// Opens `html` in its own window and shows the system print dialog for it
/// (window.print() is a no-op in WKWebView). The window stays as a preview.
#[tauri::command]
pub async fn print_html(app: tauri::AppHandle, html: String, title: String) -> Result<(), String> {
    use base64::Engine;
    use tauri::{webview::PageLoadEvent, WebviewUrl, WebviewWindowBuilder};
    let url = format!("data:text/html;base64,{}", base64::engine::general_purpose::STANDARD.encode(html));
    let label = format!("print-{}", std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0));
    WebviewWindowBuilder::new(&app, label, WebviewUrl::External(url.parse().map_err(|e| format!("{:?}", e))?))
        .title(title)
        .inner_size(820.0, 900.0)
        .on_page_load(|webview, payload| {
            if payload.event() == PageLoadEvent::Finished {
                let _ = webview.print();
            }
        })
        .build()
        .map_err(|e| e.to_string())?;
    Ok(())
}
