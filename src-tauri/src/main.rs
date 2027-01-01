#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod activation;
mod desktop;
mod finish;
mod github;
mod iso;
mod packages;
mod prepare;
mod system;
mod telemetry;
mod tools;
mod wifi;

use serde_json::Value;
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{BufRead, Read, Seek, SeekFrom, Write};
use std::path::Path;
use std::sync::atomic::Ordering;
use std::sync::Mutex;
use tauri::ipc::{Channel, Response};
use tauri::Manager;
use tools::{fail, Result, CANCEL};

type Text<T> = std::result::Result<T, String>;

/// 오래 걸리는 일이 화면을 멈추지 않게 다른 스레드에서 실행한다.
async fn blocking<T: Send + 'static>(work: impl FnOnce() -> T + Send + 'static) -> T {
    tauri::async_runtime::spawn_blocking(work).await.expect("작업 스레드 오류")
}

/* ── 정보 읽기 ── */

#[tauri::command]
async fn get_pc() -> Text<Value> {
    blocking(system::pc).await
}

#[tauri::command]
async fn get_disks() -> Text<Vec<system::DiskInfo>> {
    blocking(system::disks).await
}

#[tauri::command]
async fn get_drivers() -> Text<Value> {
    blocking(system::drivers).await
}

#[tauri::command]
async fn get_packages(ids: Vec<String>) -> Text<HashMap<String, packages::Package>> {
    blocking(move || packages::installed(&ids)).await
}

#[tauri::command]
async fn search_driver_updates() -> Text<Value> {
    blocking(finish::search_drivers).await
}

/* ── 파일 ── */

fn has_extension(path: &str, extension: &str) -> bool {
    Path::new(path).extension().is_some_and(|e| e.eq_ignore_ascii_case(extension))
}

#[tauri::command]
async fn iso_size(path: String) -> Text<u64> {
    if !has_extension(&path, "iso") {
        return Err("ISO 파일이 아닙니다.".into());
    }
    blocking(move || fs::metadata(&path).map(|m| m.len()).map_err(|e| e.to_string())).await
}

/// ISO의 일부만 읽는다. 다른 파일은 열 수 없다.
#[tauri::command]
async fn read_iso(path: String, start: u64, length: u32) -> Text<Response> {
    if !has_extension(&path, "iso") || length > 32 * 1024 * 1024 {
        return Err("읽을 수 없는 범위입니다.".into());
    }
    let read = move || -> std::io::Result<Vec<u8>> {
        let mut data = vec![0u8; length as usize];
        let mut file = File::open(&path)?;
        file.seek(SeekFrom::Start(start))?;
        file.read_exact(&mut data)?;
        Ok(data)
    };
    blocking(read).await.map(Response::new).map_err(|e| e.to_string())
}

/// ISO를 저장할 기본 폴더
#[tauri::command]
fn downloads_folder(app: tauri::AppHandle) -> Text<String> {
    app.path().download_dir().map(|p| p.to_string_lossy().into_owned()).map_err(|e| e.to_string())
}

#[tauri::command]
async fn download_iso(
    app: tauri::AppHandle,
    version: String,
    language: String,
    folder: String,
    on_progress: Channel<iso::Progress>,
) -> Result<String> {
    blocking(move || {
        iso::download(&app, &version, &language, &folder, &|p| {
            let _ = on_progress.send(p);
        })
    })
    .await
}

#[tauri::command]
fn cancel_iso_download() {
    iso::cancel();
}

#[tauri::command]
async fn save_unattend(path: String, content: String) -> Text<()> {
    if !has_extension(&path, "xml") {
        return Err("XML 파일로만 저장할 수 있습니다.".into());
    }
    blocking(move || fs::write(&path, content).map_err(|e| e.to_string())).await
}

const SETTINGS_LIMIT: u64 = 1024 * 1024;

#[tauri::command]
async fn save_settings(path: String, content: String) -> Text<()> {
    if !has_extension(&path, "json") {
        return Err("JSON 파일로만 저장할 수 있습니다.".into());
    }
    blocking(move || fs::write(&path, content).map_err(|e| e.to_string())).await
}

fn read_settings_file(path: &str) -> Text<String> {
    if !has_extension(path, "json") {
        return Err("JSON 파일만 불러올 수 있습니다.".into());
    }
    let file = File::open(path).map_err(|e| e.to_string())?;
    let mut data = Vec::new();
    file.take(SETTINGS_LIMIT + 1).read_to_end(&mut data).map_err(|e| e.to_string())?;
    if data.len() as u64 > SETTINGS_LIMIT {
        return Err("파일이 너무 큽니다.".into());
    }
    String::from_utf8(data).map_err(|_| "UTF-8로 저장된 파일이 아닙니다.".into())
}

#[tauri::command]
async fn read_settings(path: String) -> Text<String> {
    blocking(move || read_settings_file(&path)).await
}

/* ── 작업 ── */

/// 디스크와 부팅 설정을 바꾸는 일은 한 번에 하나만 한다.
static WORK: Mutex<()> = Mutex::new(());

fn exclusive<T>(work: impl FnOnce() -> T) -> T {
    let _guard = WORK.lock().unwrap_or_else(|e| e.into_inner());
    work()
}

#[tauri::command]
fn start_prepare(request: prepare::Request) {
    prepare::start(request);
}

/// 작업 하나를 실행한다. 재부팅해야 적용되면 true를 돌려준다.
#[tauri::command]
async fn run_task(kind: String, id: String, on_progress: Channel<f64>) -> Result<bool> {
    blocking(move || {
        let report = move |p: f64| {
            let _ = on_progress.send(p);
        };
        exclusive(|| match kind.as_str() {
            "prepare" => prepare::run_step(&id, &report).map(|_| false),
            "finish" => finish::run_task(&id, &report),
            "app" => packages::install(&id, &report),
            "driver" => finish::update_drivers(&[id], &report),
            _ => Err(fail("MT-0002", "알 수 없는 작업입니다.", "")),
        })
    })
    .await
}

#[tauri::command]
fn has_leftover() -> bool {
    prepare::has_leftover()
}

#[tauri::command]
async fn cancel_prepare() -> Result<()> {
    CANCEL.store(true, Ordering::SeqCst);
    blocking(|| {
        exclusive(prepare::cleanup).map_err(|e| {
            fail(
                "MT-1701",
                format!("준비한 파일을 모두 정리하지 못했습니다. ({e})"),
                "앱을 다시 열면 정리를 다시 시도할 수 있습니다.",
            )
        })
    })
    .await
}

#[tauri::command]
async fn reboot_to_install() -> Result<()> {
    blocking(|| exclusive(prepare::reboot_to_install)).await
}

#[tauri::command]
async fn restart_pc() -> Result<()> {
    blocking(prepare::restart).await
}

#[tauri::command]
fn load_resume() -> Option<Value> {
    finish::load()
}

#[tauri::command]
fn finish_resume() {
    finish::done();
}

/// 설치 도중 다른 프로그램이 탐색기를 닫았어도 바탕 화면이 남게 한다.
#[tauri::command]
async fn ensure_desktop() -> Result<()> {
    blocking(|| desktop::ensure(std::time::Duration::from_secs(3))).await
}

/* ── 네트워크 ── */

#[tauri::command]
async fn is_online() -> bool {
    blocking(packages::online).await
}

#[tauri::command]
async fn wifi_list() -> wifi::WifiList {
    blocking(wifi::list).await
}

#[tauri::command]
async fn wifi_connect(request: wifi::Request) -> Result<()> {
    blocking(move || wifi::connect(&request)).await
}

#[tauri::command]
async fn wifi_allow_location() -> Text<()> {
    blocking(wifi::allow_location).await
}

#[tauri::command]
fn open_network_settings() -> Text<()> {
    tools::run("cmd.exe", &["/c", "start", "ms-settings:network"]).map(|_| ())
}

#[tauri::command]
fn open_location_settings() -> Text<()> {
    tools::run("cmd.exe", &["/c", "start", "ms-settings:privacy-location"]).map(|_| ())
}

/* ── 정품 인증 ── */

#[tauri::command]
async fn license_status() -> Text<activation::Status> {
    blocking(activation::status).await
}

#[tauri::command]
async fn activate_windows(key: Option<String>) -> Result<()> {
    blocking(move || exclusive(|| activation::activate(key.as_deref()))).await
}

#[tauri::command]
fn open_activation_settings() -> Text<()> {
    tools::run("cmd.exe", &["/c", "start", "ms-settings:activation"]).map(|_| ())
}

#[tauri::command]
fn open_link(page: String) -> Text<()> {
    desktop::open_link(&page)
}

/* ── 로그: 한 줄에 JSON 하나 ── */

const LOG_FILE: &str = "app.log";

#[tauri::command]
fn append_log(entry: Value) {
    let path = tools::data_dir().join(LOG_FILE);
    if fs::metadata(&path).is_ok_and(|m| m.len() > 1024 * 1024) {
        let _ = fs::rename(&path, path.with_extension("old.log"));
    }
    if let Ok(mut file) = fs::OpenOptions::new().create(true).append(true).open(path) {
        let _ = writeln!(file, "{entry}");
    }
}

#[tauri::command]
fn read_logs() -> Vec<Value> {
    let Ok(file) = File::open(tools::data_dir().join(LOG_FILE)) else { return vec![] };
    let entries: Vec<Value> = std::io::BufReader::new(file)
        .lines()
        .map_while(|line| line.ok())
        .filter_map(|line| serde_json::from_str(&line).ok())
        .collect();
    entries[entries.len().saturating_sub(200)..].to_vec()
}

#[tauri::command]
fn clear_logs() {
    let _ = fs::remove_file(tools::data_dir().join(LOG_FILE));
}

/* ── 오류·사용 기록 ── */

/// 보내도 되는지에 대한 선택. 아직 묻지 않았으면 null이다.
#[tauri::command]
fn get_consent() -> Option<bool> {
    telemetry::consent().map(|c| c.share)
}

#[tauri::command]
fn set_consent(share: bool) -> Text<()> {
    telemetry::set_consent(share)
}

#[tauri::command]
fn track(event: telemetry::Event) {
    telemetry::record(event);
}

fn main() {
    telemetry::start();
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            get_pc,
            get_disks,
            get_drivers,
            get_packages,
            search_driver_updates,
            iso_size,
            read_iso,
            downloads_folder,
            download_iso,
            cancel_iso_download,
            save_unattend,
            save_settings,
            read_settings,
            start_prepare,
            run_task,
            has_leftover,
            cancel_prepare,
            reboot_to_install,
            restart_pc,
            load_resume,
            finish_resume,
            ensure_desktop,
            is_online,
            wifi_list,
            wifi_connect,
            wifi_allow_location,
            open_network_settings,
            open_location_settings,
            license_status,
            activate_windows,
            open_activation_settings,
            open_link,
            append_log,
            read_logs,
            clear_logs,
            get_consent,
            set_consent,
            track
        ])
        .run(tauri::generate_context!())
        .expect("MosinTools를 시작하지 못했습니다.");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_only_small_utf8_json() {
        let folder = std::env::temp_dir().join(format!("mosintools-settings-{}", std::process::id()));
        fs::create_dir_all(&folder).unwrap();
        let read = |name: &str, data: &[u8]| {
            let path = folder.join(name);
            fs::write(&path, data).unwrap();
            read_settings_file(&path.to_string_lossy())
        };
        assert_eq!(read("설정.json", "{\"이름\":1}".as_bytes()).unwrap(), "{\"이름\":1}");
        assert!(read("a.txt", b"{}").is_err());
        assert!(read("b.json", &[0xff, 0xfe]).is_err());
        assert!(read("c.json", &vec![b' '; SETTINGS_LIMIT as usize + 1]).is_err());
        fs::remove_dir_all(&folder).unwrap();
    }
}
