#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
//! 동의한 사용자가 보낸 MosinTools 기록을 내려받아 보는 앱

mod store;

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use store::{Batch, Entry, Filter, Install, Overview, Problem, Store};
use tauri::{Manager, State};

const ENDPOINT: &str = "https://mosintools-telemetry.s1208w1111.workers.dev/v1/batches";

type Text<T> = Result<T, String>;

struct App {
    store: Mutex<Store>,
    client: reqwest::Client,
    /// 한 번에 하나만 내려받아 같은 기록이 두 번 들어가지 않게 한다.
    syncing: tauri::async_runtime::Mutex<()>,
}

impl App {
    fn store(&self) -> MutexGuard<'_, Store> {
        self.store.lock().unwrap_or_else(|e| e.into_inner())
    }
}

fn now() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as i64)
}

fn text(error: impl ToString) -> String {
    error.to_string()
}

/// 관리자 키는 저장소 밖, 사용자 폴더에만 둔다.
fn key_file() -> Text<PathBuf> {
    let home = std::env::var_os("USERPROFILE").ok_or("사용자 폴더를 찾지 못했습니다.")?;
    Ok(PathBuf::from(home).join(".mosintools").join("admin.key"))
}

fn read_key() -> Option<String> {
    let key = fs::read_to_string(key_file().ok()?).ok()?.trim().to_string();
    (!key.is_empty()).then_some(key)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Status {
    has_key: bool,
    synced_at: i64,
}

#[tauri::command]
fn status(app: State<App>) -> Status {
    Status { has_key: read_key().is_some(), synced_at: app.store().meta("synced") }
}

#[derive(Deserialize)]
struct Page {
    batches: Vec<Batch>,
    more: bool,
}

async fn fetch(client: &reqwest::Client, key: &str, after: i64) -> Text<Page> {
    let response = client
        .get(format!("{ENDPOINT}?after={after}"))
        .bearer_auth(key)
        .send()
        .await
        .map_err(|_| "중계 서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.")?;
    match response.status().as_u16() {
        200 => response.json().await.map_err(|e| format!("받은 기록을 읽지 못했습니다. ({e})")),
        401 => Err("관리자 키가 맞지 않습니다.".into()),
        code => Err(format!("중계 서버가 오류를 돌려주었습니다. (HTTP {code})")),
    }
}

/// 키가 맞는지 서버에 확인한 뒤에만 저장한다.
#[tauri::command]
async fn save_key(app: State<'_, App>, key: String) -> Text<()> {
    let key = key.trim();
    if key.is_empty() || !key.is_ascii() {
        return Err("관리자 키를 입력해 주세요.".into());
    }
    fetch(&app.client, key, i64::MAX >> 11).await?;
    let path = key_file()?;
    fs::create_dir_all(path.parent().unwrap()).map_err(text)?;
    fs::write(path, key).map_err(text)
}

/// 새 기록을 모두 내려받고 받은 수를 돌려준다.
#[tauri::command]
async fn sync(app: State<'_, App>) -> Text<usize> {
    let _one = app.syncing.lock().await;
    let key = read_key().ok_or("관리자 키가 없습니다.")?;
    let mut added = 0;
    loop {
        let after = app.store().meta("cursor");
        let page = fetch(&app.client, &key, after).await?;
        added += app.store().add(&page.batches).map_err(text)?;
        if !page.more {
            break;
        }
    }
    let store = app.store();
    store.prune(now()).map_err(text)?;
    store.set_meta("synced", now()).map_err(text)?;
    Ok(added)
}

#[tauri::command(async)]
fn overview(app: State<App>, days: i64) -> Text<Overview> {
    app.store().overview(now(), days.clamp(1, 90)).map_err(text)
}

#[tauri::command(async)]
fn problems(app: State<App>) -> Text<Vec<Problem>> {
    app.store().problems().map_err(text)
}

#[tauri::command(async)]
fn resolve(app: State<App>, key: String, resolved: bool) -> Text<()> {
    app.store().resolve(&key, resolved, now()).map_err(text)
}

#[tauri::command(async)]
fn entries(app: State<App>, filter: Filter) -> Text<Vec<Entry>> {
    app.store().entries(&filter).map_err(text)
}

#[tauri::command(async)]
fn installs(app: State<App>) -> Text<Vec<Install>> {
    app.store().installs().map_err(text)
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .setup(|app| {
            let folder = app.path().app_local_data_dir()?;
            fs::create_dir_all(&folder)?;
            app.manage(App {
                store: Mutex::new(Store::open(&folder.join("records.db"))?),
                client: reqwest::Client::builder().timeout(Duration::from_secs(30)).build()?,
                syncing: Default::default(),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            status, save_key, sync, overview, problems, resolve, entries, installs
        ])
        .run(tauri::generate_context!())
        .expect("MosinTools Viewer를 시작하지 못했습니다.");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[ignore = "관리자 키로 실제 중계 서버에서 받는다"]
    fn reads_from_relay() {
        let folder = std::env::temp_dir().join(format!("mosin-viewer-{}", std::process::id()));
        fs::create_dir_all(&folder).unwrap();
        let mut store = Store::open(&folder.join("records.db")).unwrap();
        let client = reqwest::Client::new();
        tauri::async_runtime::block_on(async {
            assert!(fetch(&client, "wrong", 0).await.is_err());
            let page = fetch(&client, &read_key().unwrap(), 0).await.unwrap();
            println!("batches={} events={}", page.batches.len(), store.add(&page.batches).unwrap());
        });
        for entry in store.entries(&Filter::default()).unwrap() {
            println!("{entry:?}");
        }
        drop(store);
        fs::remove_dir_all(&folder).unwrap();
    }
}
