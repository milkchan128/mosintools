#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
//! MosinTools 설치 창. 화면과 정보 제공 동의를 맡고, 설치는 안에 든 NSIS 설치 파일에 맡긴다.

mod payload;

use payload::Payload;
use serde::Serialize;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::ipc::Channel;
use tauri::WindowEvent;
use windows_sys::Win32::System::Registry::{RegGetValueW, HKEY_LOCAL_MACHINE, RRF_RT_REG_SZ};

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const VERSION: &str = env!("CARGO_PKG_VERSION");
const UNINSTALL_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Uninstall\MosinTools";
const APP: &str = "MosinTools.exe";

/// 설치하는 중에는 창을 닫지 못하게 한다.
static BUSY: AtomicBool = AtomicBool::new(false);

type Text<T> = Result<T, String>;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Setup {
    version: &'static str,
    /// 이미 설치된 버전
    installed: Option<String>,
    folder: String,
    /// 전에 고른 정보 제공 여부
    share: Option<bool>,
}

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "camelCase")]
enum Stage {
    Unpack,
    Install,
    Verify,
}

/// 앱과 같은 폴더(tools.rs의 data_dir)
fn data_dir() -> PathBuf {
    std::env::var_os("ProgramData").map_or_else(|| PathBuf::from(r"C:\ProgramData"), PathBuf::from).join("MosinTools")
}

fn uninstall_value(name: &str) -> Option<String> {
    let wide = |s: &str| s.encode_utf16().chain([0]).collect::<Vec<u16>>();
    let mut buffer = [0u16; 1024];
    let mut size = std::mem::size_of_val(&buffer) as u32;
    let status = unsafe {
        RegGetValueW(
            HKEY_LOCAL_MACHINE,
            wide(UNINSTALL_KEY).as_ptr(),
            wide(name).as_ptr(),
            RRF_RT_REG_SZ,
            std::ptr::null_mut(),
            buffer.as_mut_ptr().cast(),
            &mut size,
        )
    };
    let length = (size as usize / 2).saturating_sub(1);
    (status == 0).then(|| String::from_utf16_lossy(&buffer[..length]).trim_matches('"').to_string())
}

/// 설치된 앱의 폴더와 버전
fn installed() -> Option<(PathBuf, String)> {
    let folder = PathBuf::from(uninstall_value("InstallLocation")?);
    folder.join(APP).is_file().then_some(())?;
    Some((folder, uninstall_value("DisplayVersion")?))
}

#[tauri::command]
fn setup_info() -> Setup {
    let found = installed();
    let program_files =
        std::env::var_os("ProgramFiles").map_or_else(|| PathBuf::from(r"C:\Program Files"), PathBuf::from);
    let folder = found.as_ref().map_or_else(|| program_files.join("MosinTools"), |(folder, _)| folder.clone());
    Setup {
        version: VERSION,
        installed: found.map(|(_, version)| version),
        folder: folder.to_string_lossy().into_owned(),
        share: mosin_consent::load(&data_dir()).map(|c| c.share),
    }
}

/// 재설치를 준비하는 중에 앱을 억지로 끄면 디스크 작업이 끊기므로 사용자가 직접 닫게 한다.
fn app_is_running() -> bool {
    Command::new("tasklist.exe")
        .args(["/FI", &format!("IMAGENAME eq {APP}"), "/NH", "/FO", "CSV"])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .is_ok_and(|o| String::from_utf8_lossy(&o.stdout).contains(APP))
}

fn check_folder(folder: &str) -> Text<()> {
    let path = Path::new(folder);
    let depth = path.components().count();
    if !path.is_absolute() || depth < 3 || folder.contains(['"', '\n', '\r']) {
        return Err("이 폴더에는 설치할 수 없습니다. 다른 폴더를 골라 주세요.".into());
    }
    Ok(())
}

fn install(folder: &str, share: bool, report: &dyn Fn(Stage)) -> Text<()> {
    check_folder(folder)?;
    if app_is_running() {
        return Err("MosinTools가 켜져 있습니다. 닫은 뒤 다시 시도해 주세요.".into());
    }
    report(Stage::Unpack);
    let payload = Payload::unpack().map_err(|e| format!("설치 파일을 꺼내지 못했습니다. ({e})"))?;
    report(Stage::Install);
    let code = payload
        .run(&["/S".to_string(), format!("/D={folder}")])
        .map_err(|e| format!("설치 파일을 실행하지 못했습니다. ({e})"))?;
    report(Stage::Verify);
    if code != 0 {
        return Err(format!("설치를 마치지 못했습니다. (코드 {code})"));
    }
    if installed().is_none_or(|(_, version)| version != VERSION) {
        return Err("설치한 파일을 찾지 못했습니다. 백신이 막았는지 확인한 뒤 다시 시도해 주세요.".into());
    }
    // 저장하지 못하면 앱이 처음 켜질 때 다시 묻는다.
    let _ = mosin_consent::save(&data_dir(), share);
    Ok(())
}

#[tauri::command]
async fn setup_install(folder: String, share: bool, on_stage: Channel<Stage>) -> Text<()> {
    if BUSY.swap(true, Ordering::SeqCst) {
        return Err("이미 설치하고 있습니다.".into());
    }
    let result = tauri::async_runtime::spawn_blocking(move || {
        install(&folder, share, &|stage| {
            let _ = on_stage.send(stage);
        })
    })
    .await;
    BUSY.store(false, Ordering::SeqCst);
    result.unwrap_or_else(|e| Err(e.to_string()))
}

#[tauri::command]
fn setup_launch(app: tauri::AppHandle) -> Text<()> {
    let (folder, _) =
        installed().ok_or("설치한 파일을 찾지 못했습니다. 백신이 막았는지 확인한 뒤 다시 시도해 주세요.")?;
    Command::new(folder.join(APP)).spawn().map_err(|e| format!("MosinTools를 열지 못했습니다. ({e})"))?;
    app.exit(0);
    Ok(())
}

fn main() {
    // 옵션을 붙여 실행했거나 화면을 그릴 WebView2가 없으면 NSIS 설치 파일이 직접 처리한다.
    let args: Vec<_> = std::env::args_os().skip(1).collect();
    if !args.is_empty() || tauri::webview_version().is_err() {
        let code = Payload::unpack().and_then(|p| p.run(&args)).unwrap_or(-1);
        std::process::exit(code);
    }
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .on_window_event(|_, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                if BUSY.load(Ordering::SeqCst) {
                    api.prevent_close();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![setup_info, setup_install, setup_launch])
        .run(tauri::generate_context!())
        .expect("MosinTools 설치 창을 열지 못했습니다.");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_unsafe_folders() {
        assert!(check_folder(r"C:\Program Files\MosinTools").is_ok());
        for bad in ["", "MosinTools", r"C:\", r"\MosinTools", "C:\\a\"b"] {
            assert!(check_folder(bad).is_err(), "{bad}");
        }
    }
}
