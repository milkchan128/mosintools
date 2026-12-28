//! winget에 없는 앱을 제작자의 GitHub 릴리스에서 받아 설치한다. 여기에 적어 둔 저장소에서만 받는다.

use crate::packages::Package;
use crate::tools::{data_dir, fail, powershell, Result, TaskError};
use serde::Deserialize;
use sha2::{Digest, Sha256};
use std::fs;
use std::path::PathBuf;
use std::process::Command;
use std::time::Duration;
use tauri::async_runtime::block_on;

pub struct App {
    /// catalog.ts의 ID
    id: &'static str,
    repo: &'static str,
    /// 설치 파일 이름의 끝부분
    asset: &'static str,
    /// 창 없이 설치하는 옵션
    silent: &'static [&'static str],
    /// 설치되는 위치 (%LOCALAPPDATA% 아래). 두 앱 모두 설치 위치를 바꿀 수 없다.
    exe: &'static str,
}

const APPS: &[App] = &[
    App {
        id: "rlaahrhk.RenewDesk",
        repo: "rlaahrhk/RenewDesk",
        asset: "_x64-setup.exe",
        silent: &["/S"],
        exe: r"RenewDesk\renewdesk.exe",
    },
    App {
        id: "FlipsideStudios.Flipside",
        repo: "blixfncs123-blip/Flipside",
        asset: "Flipside-Setup.exe",
        silent: &["/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART", "/SP-"],
        exe: r"Programs\Flipside\Flipside.exe",
    },
];

#[derive(Deserialize)]
struct Release {
    tag_name: String,
    assets: Vec<Asset>,
}

#[derive(Deserialize)]
struct Asset {
    name: String,
    size: u64,
    /// GitHub가 올릴 때 계산한 `sha256:…`
    digest: Option<String>,
    browser_download_url: String,
}

struct Installer {
    url: String,
    size: u64,
    hash: String,
}

pub fn find(id: &str) -> Option<&'static App> {
    APPS.iter().find(|app| app.id == id)
}

fn lost() -> TaskError {
    fail("MT-2105", "설치 파일을 받지 못했습니다.", "인터넷 연결을 확인한 뒤 다시 시도해 주세요.")
}

/// 정해 둔 저장소의 파일이고 해시가 있을 때만 받는다.
fn pick(app: &App, release: Release) -> Option<Installer> {
    let asset = release.assets.into_iter().find(|a| a.name.ends_with(app.asset))?;
    let hash = asset.digest?.strip_prefix("sha256:")?.to_ascii_lowercase();
    let trusted =
        asset.browser_download_url.starts_with(&format!("https://github.com/{}/releases/download/", app.repo));
    (trusted && hash.len() == 64).then_some(Installer { url: asset.browser_download_url, size: asset.size, hash })
}

fn get(url: &str, limit: u64, report: &dyn Fn(u64)) -> std::result::Result<Vec<u8>, String> {
    block_on(async {
        let client = crate::iso::client()?;
        // GitHub API는 User-Agent가 없는 요청을 거절한다.
        let mut response = client.get(url).header("User-Agent", "MosinTools").send().await?.error_for_status()?;
        let mut data = Vec::new();
        while let Some(chunk) = response.chunk().await? {
            data.extend_from_slice(&chunk);
            if data.len() as u64 > limit {
                break;
            }
            report(data.len() as u64);
        }
        Ok(data)
    })
    .map_err(|e: reqwest::Error| e.without_url().to_string())
}

fn latest(app: &App) -> Option<Release> {
    let url = format!("https://api.github.com/repos/{}/releases/latest", app.repo);
    serde_json::from_slice(&get(&url, 4 << 20, &|_| {}).ok()?).ok()
}

fn exe(app: &App) -> Option<PathBuf> {
    Some(PathBuf::from(std::env::var_os("LOCALAPPDATA")?).join(app.exe)).filter(|path| path.is_file())
}

fn newer(a: &str, b: &str) -> bool {
    let parts = |v: &str| v.split('.').map(|n| n.parse().unwrap_or(0)).collect::<Vec<u32>>();
    parts(a) > parts(b)
}

/// 설치된 앱과 새 버전. 두 앱은 스스로 업데이트하므로 등록 정보가 아니라 실행 파일의 버전을 읽는다.
pub fn installed(ids: &[String]) -> Vec<(String, Package)> {
    let wanted = APPS.iter().filter(|app| ids.iter().any(|id| id == app.id));
    let read = |app: &App| {
        let path = exe(app)?;
        let script = "(Get-Item -LiteralPath $env:MT_EXE).VersionInfo.ProductVersion";
        let version = powershell(script, &[("MT_EXE", &path.to_string_lossy())]).ok()?.trim().to_string();
        let available = latest(app)
            .map(|release| release.tag_name.trim_start_matches('v').to_string())
            .filter(|tag| newer(tag, &version));
        Some((app.id.to_string(), Package { installed: version, available }))
    };
    wanted.filter_map(read).collect()
}

/// 게시된 해시와 같은 설치 파일만 돌려준다. 끊기면 두 번까지 다시 받는다.
fn download(app: &App, report: &dyn Fn(f64)) -> Result<Vec<u8>> {
    for attempt in 0..3 {
        std::thread::sleep(Duration::from_secs(attempt * 3));
        let Some(release) = latest(app) else { continue };
        let file = pick(app, release).ok_or_else(|| {
            fail("MT-2106", "GitHub에서 설치 파일을 찾지 못했습니다.", "앱 공식 사이트에서 직접 설치해 주세요.")
        })?;
        let Ok(data) = get(&file.url, file.size, &|n| report(n as f64 / file.size.max(1) as f64)) else { continue };
        if format!("{:x}", Sha256::digest(&data)) != file.hash {
            return Err(fail("MT-2107", "받은 설치 파일이 게시된 정보와 다릅니다.", "다시 시도해 주세요."));
        }
        return Ok(data);
    }
    Err(lost())
}

pub fn install(app: &App, report: &dyn Fn(f64)) -> Result<bool> {
    let data = download(app, &|p| report(p * 0.8))?;
    let path = data_dir().join(format!("{}-setup.exe", app.id));
    let run = fs::write(&path, data).and_then(|()| Command::new(&path).args(app.silent).status());
    let _ = fs::remove_file(&path);
    let status = run.map_err(|e| match e.raw_os_error() {
        // ERROR_SYSTEM_INTEGRITY_POLICY_VIOLATION
        Some(4551) => fail(
            "MT-2110",
            "Windows의 스마트 앱 컨트롤이 서명되지 않은 설치 파일을 막았습니다.",
            "이 앱을 쓰려면 Windows 보안의 앱 및 브라우저 컨트롤에서 스마트 앱 컨트롤 설정을 확인해 주세요.",
        ),
        _ => fail("MT-2108", e.to_string(), "다시 시도해 주세요."),
    })?;
    if status.success() && exe(app).is_some() {
        return Ok(false);
    }
    let code = format!("MT-2109 ({:#X})", status.code().unwrap_or(-1));
    Err(fail(&code, "설치 프로그램이 오류로 끝났습니다.", "잠시 뒤에 다시 시도해 주세요."))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn release(name: &str, digest: Option<String>, url: &str) -> Release {
        let asset = Asset { name: name.into(), size: 1, digest, browser_download_url: url.into() };
        Release { tag_name: "v1.0.0".into(), assets: vec![asset] }
    }

    #[test]
    fn every_app_is_in_catalog() {
        let catalog = include_str!("../../src/data/catalog.ts");
        for app in APPS {
            assert!(catalog.contains(&format!("['{}'", app.id)), "{}", app.id);
        }
    }

    #[test]
    fn picks_only_verified_installer_from_repo() {
        let app = find("rlaahrhk.RenewDesk").unwrap();
        let hash = || Some(format!("sha256:{}", "ab".repeat(32)));
        let url = "https://github.com/rlaahrhk/RenewDesk/releases/download/v1.0.0/a.exe";
        assert!(pick(app, release("RenewDesk_1.0.0_x64-setup.exe", hash(), url)).is_some());
        assert!(pick(app, release("RenewDesk_1.0.0_x64-update.exe", hash(), url)).is_none());
        assert!(pick(app, release("RenewDesk_1.0.0_x64-setup.exe", None, url)).is_none());
        assert!(pick(app, release("RenewDesk_1.0.0_x64-setup.exe", hash(), "https://example.com/a.exe")).is_none());
    }

    #[test]
    fn compares_versions_as_numbers() {
        assert!(newer("0.1.10", "0.1.9") && newer("1.2", "1.1.1"));
        assert!(!newer("0.1.9", "0.1.9") && !newer("0.1.9", "0.2.0"));
    }

    /// 실제 릴리스를 받아 해시를 확인한다. 설치하지는 않는다.
    #[test]
    #[ignore = "인터넷에서 설치 파일을 받는다"]
    fn downloads_real_installers() {
        std::thread::scope(|scope| {
            for app in APPS {
                scope.spawn(|| assert!(download(app, &|_| {}).unwrap().starts_with(b"MZ"), "{}", app.id));
            }
        });
        let ids: Vec<String> = APPS.iter().map(|app| app.id.to_string()).collect();
        for (id, package) in installed(&ids) {
            println!("{id} {} {:?}", package.installed, package.available);
        }
    }
}
