//! winget으로 앱을 확인하고 설치한다. winget에 없는 앱은 github.rs로 넘긴다.

use crate::tools::{fail, percent, powershell, run_with, Result, TaskError};
use serde::Serialize;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

#[derive(Serialize, Default, Clone)]
pub struct Package {
    pub installed: String,
    /// 새 버전이 있을 때만 값이 있다.
    pub available: Option<String>,
}

fn winget() -> Option<PathBuf> {
    let path = PathBuf::from(std::env::var_os("LOCALAPPDATA")?).join(r"Microsoft\WindowsApps\winget.exe");
    // 실행 별칭은 일반 파일이 아니라서 exists()로는 확인되지 않는다.
    path.symlink_metadata().ok().map(|_| path)
}

fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.chars().all(|c| c.is_ascii_alphanumeric() || ".-+_".contains(c))
}

/// 앱을 받을 곳. winget 저장소의 ID에는 항상 점이 있고 Microsoft Store ID에는 없다.
fn source(id: &str) -> &'static str {
    if id.contains('.') {
        "winget"
    } else {
        "msstore"
    }
}

/// `winget upgrade` 표에서 앱 ID 다음에 나오는 현재 버전과 새 버전을 읽는다.
pub fn parse_upgrade(table: &str, id: &str) -> Option<(String, String)> {
    table.lines().find_map(|line| {
        let words: Vec<&str> = line.split_whitespace().filter(|w| *w != "<").collect();
        let at = words.iter().position(|w| *w == id)?;
        Some((words.get(at + 1)?.to_string(), words.get(at + 2)?.to_string()))
    })
}

/// 설치된 앱과 새 버전. winget이 없으면 오류다.
pub fn installed(ids: &[String]) -> std::result::Result<HashMap<String, Package>, String> {
    let winget = winget().ok_or("winget을 찾지 못했습니다.")?;
    let program = winget.to_string_lossy().into_owned();
    let file = crate::tools::data_dir().join("packages.json");
    let export = {
        let (program, file) = (program.clone(), file.to_string_lossy().into_owned());
        std::thread::spawn(move || {
            let args =
                ["export", "-o", &file, "--include-versions", "--accept-source-agreements", "--disable-interactivity"];
            run_with(&program, &args, &[], false, &mut |_| {})
        })
    };
    let github = {
        let ids = ids.to_vec();
        std::thread::spawn(move || crate::github::installed(&ids))
    };
    let args = ["upgrade", "--accept-source-agreements", "--disable-interactivity"];
    let table = run_with(&program, &args, &[], false, &mut |_| {})?.text;
    export.join().map_err(|_| "winget 실행 오류")??;

    let text = std::fs::read_to_string(&file).map_err(|e| e.to_string())?;
    let _ = std::fs::remove_file(&file);
    let json: serde_json::Value =
        serde_json::from_str(text.trim_start_matches('\u{feff}')).map_err(|e| e.to_string())?;
    let mut found: HashMap<_, _> = github.join().unwrap_or_default().into_iter().collect();
    let packages = json["Sources"].as_array().into_iter().flatten().flat_map(|s| s["Packages"].as_array()).flatten();
    for package in packages {
        let Some(id) = package["PackageIdentifier"].as_str().filter(|id| ids.iter().any(|x| x == id)) else { continue };
        let upgrade = parse_upgrade(&table, id);
        found.insert(
            id.to_string(),
            Package {
                installed: package["Version"].as_str().unwrap_or_default().to_string(),
                available: upgrade.map(|u| u.1),
            },
        );
    }
    Ok(found)
}

/// 사용자가 인터넷 없이 계속하기를 골랐는지. 남은 작업이 저마다 오래 기다리지 않게 한다.
pub static OFFLINE: AtomicBool = AtomicBool::new(false);

pub fn online() -> bool {
    use std::net::{TcpStream, ToSocketAddrs};
    ("cdn.winget.microsoft.com", 443)
        .to_socket_addrs()
        .ok()
        .and_then(|mut a| a.next())
        .is_some_and(|a| TcpStream::connect_timeout(&a, Duration::from_secs(5)).is_ok())
}

fn offline() -> TaskError {
    fail("MT-2101", "인터넷에 연결되지 않았습니다.", "Wi-Fi나 랜선을 연결한 뒤 다시 시도해 주세요.")
}

pub fn wait_online(limit: Duration) -> Result<()> {
    let start = Instant::now();
    while !online() {
        if OFFLINE.load(Ordering::SeqCst) || start.elapsed() > limit {
            return Err(offline());
        }
        std::thread::sleep(Duration::from_secs(3));
    }
    Ok(())
}

/// 연결되거나 사용자가 건너뛸 때까지 기다린다. 화면에서는 그동안 Wi-Fi를 고를 수 있다.
pub fn wait_for_network() -> Result<()> {
    OFFLINE.store(false, Ordering::SeqCst);
    while !online() {
        if OFFLINE.load(Ordering::SeqCst) {
            return Err(offline());
        }
        std::thread::sleep(Duration::from_secs(1));
    }
    Ok(())
}

/// 새로 설치한 Windows에서는 winget이 아직 등록되지 않았을 수 있다.
fn ensure_winget() -> Result<String> {
    let works = || {
        let path = winget()?.to_string_lossy().into_owned();
        run_with(&path, &["--version"], &[], false, &mut |_| {}).ok().filter(|o| o.code == 0).map(|_| path)
    };
    if let Some(path) = works() {
        return Ok(path);
    }
    let _ = powershell(
        "Add-AppxPackage -RegisterByFamilyName -MainPackage Microsoft.DesktopAppInstaller_8wekyb3d8bbwe",
        &[],
    );
    if let Some(path) = works() {
        return Ok(path);
    }
    // Microsoft가 안내하는 복구 방법
    let repair = powershell(
        "[Net.ServicePointManager]::SecurityProtocol='Tls12'\n\
         Install-PackageProvider -Name NuGet -Force | Out-Null\n\
         Install-Module -Name Microsoft.WinGet.Client -Force -Repository PSGallery | Out-Null\n\
         Repair-WinGetPackageManager -AllUsers | Out-Null",
        &[],
    );
    works().ok_or_else(|| {
        let detail = repair.err().map(|e| format!(" ({e})")).unwrap_or_default();
        fail(
            "MT-2102",
            format!("앱 설치 도구(winget)를 준비하지 못했습니다.{detail}"),
            "Microsoft Store에서 ‘앱 설치 관리자’를 설치한 뒤 다시 시도해 주세요.",
        )
    })
}

/// winget의 종료 코드를 안내 문구로 바꾼다.
fn explain(code: i32) -> (&'static str, &'static str) {
    match code as u32 {
        0x8A15_0011 => (
            "받은 설치 파일이 게시된 정보와 다릅니다.",
            "앱이 막 업데이트된 경우입니다. 몇 시간 뒤에 다시 시도해 주세요.",
        ),
        0x8A15_0008 | 0x8007_2EE7 | 0x8007_2EFD => {
            ("설치 파일을 받지 못했습니다.", "인터넷 연결을 확인한 뒤 다시 시도해 주세요.")
        }
        0x8A15_0014 => ("winget에서 이 앱을 찾지 못했습니다.", "앱 공식 사이트에서 직접 설치해 주세요."),
        0x8A15_0101 | 0x8A15_0102 => {
            ("앱이나 다른 설치 작업이 실행 중입니다.", "실행 중인 앱과 설치 창을 닫고 다시 시도해 주세요.")
        }
        0x8A15_0105 => ("디스크 공간이 부족합니다.", "공간을 비운 뒤 다시 시도해 주세요."),
        _ => ("설치 프로그램이 오류로 끝났습니다.", "잠시 뒤에 다시 시도해 주세요."),
    }
}

/// 앱 하나를 설치하거나 최신 버전으로 바꾼다.
pub fn install(id: &str, report: &dyn Fn(f64)) -> Result<bool> {
    if !valid_id(id) {
        return Err(fail("MT-2100", "앱 ID가 올바르지 않습니다.", ""));
    }
    wait_online(Duration::from_secs(180))?;
    if let Some(app) = crate::github::find(id) {
        return crate::github::install(app, report);
    }
    let program = ensure_winget()?;
    let args = [
        "install",
        "--id",
        id,
        "-e",
        "--source",
        source(id),
        "--silent",
        "--accept-package-agreements",
        "--accept-source-agreements",
        "--disable-interactivity",
    ];
    let output = run_with(&program, &args, &[], false, &mut |text| {
        if let Some(p) = percent(text) {
            // 내려받기까지만 진행률이 나온다. 설치가 끝나야 100%로 바꾼다.
            report(p * 0.8);
        }
    })
    .map_err(|e| fail("MT-2103", e, "다시 시도해 주세요."))?;
    match output.code as u32 {
        0 => Ok(false),
        // 이미 최신 버전
        0x8A15_002B | 0x8A15_0061 => Ok(false),
        // 설치됐고 재부팅하면 끝난다.
        0x8A15_0109 | 0x8A15_010A => Ok(true),
        _ => {
            let (reason, action) = explain(output.code);
            Err(fail(&format!("MT-2104 ({:#X})", output.code), reason, action))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_upgrade_table() {
        let table = "Name      Id                         Version    Available\n\
                     ----------------------------------------------------\n\
                     KakaoTalk Kakao.KakaoTalk            26.11.0.5  26.12.0.1\n\
                     Code (User) Microsoft.VisualStudioCode < 1.146.0 1.151.0\n";
        assert_eq!(parse_upgrade(table, "Kakao.KakaoTalk"), Some(("26.11.0.5".into(), "26.12.0.1".into())));
        assert_eq!(parse_upgrade(table, "Microsoft.VisualStudioCode"), Some(("1.146.0".into(), "1.151.0".into())));
        assert_eq!(parse_upgrade(table, "Git.Git"), None);
    }

    #[test]
    fn picks_source_from_id() {
        assert_eq!(source("Notion.NotionCalendar"), "winget");
        assert_eq!(source("XPDDSV0G8L24ZM"), "msstore");
    }

    #[test]
    fn rejects_unsafe_ids() {
        assert!(valid_id("Notepad++.Notepad++"));
        assert!(!valid_id("a b") && !valid_id("--all;") && !valid_id(""));
    }
}
