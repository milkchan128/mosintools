//! Microsoft 공식 다운로드 페이지에서 Windows 설치 ISO를 받는다.
//! 링크는 하루만 쓸 수 있어, 받을 때마다 숨긴 창으로 페이지를 열어 새로 얻는다.

use crate::tools::{fail, Result, TaskError};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc;
use std::time::{Duration, Instant};
use tauri::async_runtime::block_on;
use tauri::{AppHandle, Url, WebviewUrl, WebviewWindowBuilder};

const GB: u64 = 1 << 30;
const PAGE: &str = "https://www.microsoft.com/en-us/software-download/";
/// ISO를 내주는 Microsoft 서버. 다른 곳에서는 받지 않는다.
const FILE_HOST: &str = "software.download.prss.microsoft.com";
/// 페이지가 찾은 값을 앱에 알릴 때 쓰는 주소. 실제로 열리지 않고 on_navigation에서 가로챈다.
const REPORT_HOST: &str = "mosintools.invalid";
/// Windows 10 페이지는 Windows에서 열면 ISO 대신 설치 도구를 안내한다.
const OTHER_OS: &str =
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
const RETRIES: u32 = 6;

/// 사람이 누르는 순서대로 에디션과 언어를 고르고 64비트 링크와 SHA-256을 찾는다.
const PICK: &str = r##"
(() => {
  if (location.hostname !== 'www.microsoft.com' || window.top !== window) return
  const find = (s) => document.querySelector(s)
  const choose = (select, option) => {
    select.value = option.value
    select.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const shown = (s) => [...document.querySelectorAll(s)].find((e) => e.offsetParent && e.innerText.trim())
  const tell = (values) => {
    clearInterval(timer)
    location.href = 'https://mosintools.invalid/?' + new URLSearchParams(values)
  }
  const steps = [
    () => {
      const select = find('#product-edition')
      const option = [...(select?.options ?? [])].find((o) => /^\d+$/.test(o.value))
      if (!option || !find('#submit-product-edition')) return false
      choose(select, option)
      return true
    },
    () => (find('#submit-product-edition').click(), true),
    () => {
      const select = find('#product-languages')
      const option = [...(select?.options ?? [])].find((o) => /"__LANGUAGE__"/.test(o.value))
      if (!option || !find('#submit-sku')) return false
      choose(select, option)
      return true
    },
    () => (find('#submit-sku').click(), true),
    () => {
      const link = [...document.querySelectorAll('a[href*=".iso"]')].find((a) => /x64/i.test(new URL(a.href).pathname))
      if (!link) return false
      const row = [...document.querySelectorAll('tr')].find((r) => /^__LANGUAGE__ 64/.test(r.cells[0]?.textContent.trim()))
      const hash = [...(row?.cells ?? [])].map((c) => c.textContent.trim()).find((t) => /^[0-9a-f]{64}$/i.test(t))
      tell({ url: link.href, hash: hash ?? '' })
      return false
    },
  ]
  let step = 0
  const timer = setInterval(() => {
    if (steps[step]?.()) step += 1
    else if (step > 1) {
      const error = shown('[id*="rror-modal"], [id$="-error"], [id$="Error"]')
      if (error) tell({ error: error.innerText.trim().slice(0, 200) })
    }
  }, 700)
})()
"##;

/// 페이지의 언어 목록과 해시 표에서 고를 언어를 넣는다. 'English International'은 고르지 않는다.
fn picker(language: &str) -> Option<String> {
    let name = match language {
        "ko-KR" => "Korean",
        "en-US" => r"English(?: \(United States\))?",
        "ja-JP" => "Japanese",
        "zh-CN" => r"Chinese \(?Simplified\)?",
        _ => return None,
    };
    Some(PICK.replace("__LANGUAGE__", name))
}

static CANCEL: AtomicBool = AtomicBool::new(false);

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Progress {
    pub step: &'static str,
    pub done: u64,
    pub total: u64,
}

#[derive(Debug, PartialEq)]
struct Link {
    url: Url,
    name: String,
    /// 페이지에 없으면 빈 값이다.
    hash: String,
}

pub fn cancel() {
    CANCEL.store(true, Ordering::SeqCst);
}

fn check_cancel() -> Result<()> {
    if CANCEL.load(Ordering::SeqCst) {
        Err(fail("MT-5000", "다운로드를 취소했습니다.", ""))
    } else {
        Ok(())
    }
}

fn blocked(detail: &str) -> TaskError {
    let detail = if detail.is_empty() { String::new() } else { format!(" ({detail})") };
    fail(
        "MT-5002",
        format!("Microsoft에서 다운로드 주소를 받지 못했습니다.{detail}"),
        "VPN을 쓰고 있다면 끄고 잠시 뒤에 다시 시도해 주세요. 계속되면 Microsoft 사이트에서 ISO를 직접 받아 선택해 주세요.",
    )
}

/// 페이지가 알린 값을 검사한다. Microsoft 서버의 ISO가 아니면 받지 않는다.
fn parse_report(report: &Url) -> Result<Link> {
    let value = |key: &str| report.query_pairs().find(|(k, _)| k == key).map(|(_, v)| v.into_owned());
    if let Some(error) = value("error") {
        return Err(blocked(&error.split_whitespace().collect::<Vec<_>>().join(" ")));
    }
    let url = value("url").and_then(|u| Url::parse(&u).ok()).ok_or_else(|| blocked(""))?;
    let name = url.path().rsplit('/').next().unwrap_or_default().to_string();
    let safe = name.len() > 4
        && name.to_ascii_lowercase().ends_with(".iso")
        && name.chars().all(|c| c.is_ascii_alphanumeric() || "._-".contains(c));
    if url.scheme() != "https" || url.host_str() != Some(FILE_HOST) || !safe {
        return Err(blocked("알 수 없는 주소"));
    }
    let hash = value("hash").unwrap_or_default().to_ascii_lowercase();
    let valid = hash.len() == 64 && hash.bytes().all(|b| b.is_ascii_hexdigit());
    Ok(Link { url, name, hash: if valid { hash } else { String::new() } })
}

fn find_link(app: &AppHandle, version: &str, language: &str) -> Result<Link> {
    let page = match version {
        "10" => "windows10ISO",
        "11" => "windows11",
        _ => return Err(fail("MT-5001", "받을 수 없는 Windows입니다.", "")),
    };
    let script = picker(language).ok_or_else(|| fail("MT-5009", "받을 수 없는 언어입니다.", ""))?;
    let url: Url = format!("{PAGE}{page}").parse().expect("올바른 주소");
    let (sender, receiver) = mpsc::channel();
    let mut window = WebviewWindowBuilder::new(app, "iso-lookup", WebviewUrl::External(url))
        .title("MosinTools")
        .visible(false)
        .focused(false)
        .skip_taskbar(true)
        .incognito(true)
        .initialization_script(&script)
        .on_download(|_, _| false)
        .on_navigation(move |to| {
            if to.host_str() == Some(REPORT_HOST) {
                let _ = sender.send(to.clone());
                return false;
            }
            to.scheme() == "about"
                || to.scheme() == "https"
                    && to.host_str().is_some_and(|h| h == "microsoft.com" || h.ends_with(".microsoft.com"))
        });
    if version == "10" {
        window = window.user_agent(OTHER_OS);
    }
    let window = window.build().map_err(|e| blocked(&e.to_string()))?;
    let start = Instant::now();
    let found = loop {
        if let Err(stop) = check_cancel() {
            break Err(stop);
        }
        match receiver.recv_timeout(Duration::from_millis(200)) {
            Ok(report) => break parse_report(&report),
            Err(_) if start.elapsed() > Duration::from_secs(60) => break Err(blocked("응답 없음")),
            Err(_) => {}
        }
    };
    let _ = window.destroy();
    found
}

fn free_space(folder: &Path) -> Option<u64> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Storage::FileSystem::GetDiskFreeSpaceExW;
    let path: Vec<u16> = folder.as_os_str().encode_wide().chain([0]).collect();
    let mut free = 0u64;
    let ok = unsafe { GetDiskFreeSpaceExW(path.as_ptr(), &mut free, std::ptr::null_mut(), std::ptr::null_mut()) };
    (ok != 0).then_some(free)
}

fn on_system_drive(folder: &Path) -> bool {
    let drive = std::env::var("SystemDrive").unwrap_or_else(|_| "C:".into());
    folder.to_string_lossy().to_ascii_lowercase().starts_with(&drive.to_ascii_lowercase())
}

/// C:에 받으면 재설치를 준비할 때 설치 파일을 한 번 더 복사할 자리까지 남아야 한다.
fn space_needed(total: u64, have: u64, system: bool) -> u64 {
    total.saturating_sub(have) + if system { total + 7 * GB } else { GB / 2 }
}

fn save_error(e: std::io::Error) -> TaskError {
    fail("MT-5004", format!("ISO를 저장하지 못했습니다. ({e})"), "저장 위치를 바꾼 뒤 다시 시도해 주세요.")
}

fn hash_file(path: &Path, report: &mut dyn FnMut(u64)) -> Result<String> {
    let mut file = File::open(path).map_err(save_error)?;
    let mut buffer = vec![0u8; 4 << 20];
    let mut hash = Sha256::new();
    let mut done = 0;
    loop {
        check_cancel()?;
        let n = file.read(&mut buffer).map_err(save_error)?;
        if n == 0 {
            return Ok(hash.finalize().iter().map(|b| format!("{b:02x}")).collect());
        }
        hash.update(&buffer[..n]);
        done += n as u64;
        report(done);
    }
}

/// 이름이 같은 다른 파일은 덮어쓰지 않는다.
fn free_name(folder: &Path, name: &str) -> PathBuf {
    let stem = name.trim_end_matches(".iso");
    let mut path = folder.join(name);
    let mut n = 2;
    while path.exists() {
        path = folder.join(format!("{stem} ({n}).iso"));
        n += 1;
    }
    path
}

pub fn client() -> std::result::Result<reqwest::Client, reqwest::Error> {
    builder().build()
}

fn builder() -> reqwest::ClientBuilder {
    reqwest::Client::builder()
        .tls_backend_native()
        .https_only(true)
        .connect_timeout(Duration::from_secs(20))
        .read_timeout(Duration::from_secs(45))
}

/// 오류 안쪽의 원인까지 이어 붙인다. 겉의 문구만으로는 DNS, TLS, 시간 초과를 구분할 수 없다.
fn causes(error: &dyn std::error::Error) -> String {
    let mut text = error.to_string();
    let mut inner = error.source();
    while let Some(cause) = inner {
        let cause_text = cause.to_string();
        if !text.contains(&cause_text) {
            text = format!("{text}: {cause_text}");
        }
        inner = cause.source();
    }
    text
}

/// 파일 크기를 물어보고, 응답을 받은 연결 방식을 함께 돌려준다.
/// 잠깐 끊긴 것이면 다시 시도하고, IPv6만 막힌 곳도 있어 한 번씩 번갈아 IPv4로만 연결한다.
fn head(url: &Url) -> Result<(reqwest::Client, reqwest::Response)> {
    let mut attempt = 0;
    loop {
        check_cancel()?;
        let ipv4 = (attempt % 2 == 1).then_some(std::net::IpAddr::V4(std::net::Ipv4Addr::UNSPECIFIED));
        let client = builder().local_address(ipv4).build().map_err(|e| blocked(&causes(&e)))?;
        let result = block_on(async { client.head(url.clone()).send().await });
        attempt += 1;
        match result {
            Ok(response) if !response.status().is_server_error() || attempt >= RETRIES => return Ok((client, response)),
            Err(e) if attempt >= RETRIES => return Err(blocked(&causes(&e.without_url()))),
            _ => {}
        }
        for _ in 0..attempt * 3 {
            check_cancel()?;
            std::thread::sleep(Duration::from_millis(300));
        }
    }
}

/// `part` 뒤에 이어서 받는다. 끊기면 오류를 돌려주고 받은 만큼은 남겨 둔다.
async fn fetch(
    client: &reqwest::Client,
    link: &Link,
    part: &Path,
    total: u64,
    report: &mut dyn FnMut(u64),
) -> std::result::Result<(), TaskError> {
    let lost = |e: String| {
        fail(
            "MT-5003",
            format!("다운로드가 끊겼습니다. ({e})"),
            "인터넷 연결을 확인한 뒤 다시 시도해 주세요. 받은 부분부터 이어서 받습니다.",
        )
    };
    let mut file = fs::OpenOptions::new().create(true).append(true).open(part).map_err(save_error)?;
    let mut done = file.metadata().map_err(save_error)?.len();
    if done == total {
        return Ok(());
    }
    let range = format!("bytes={done}-");
    let mut response =
        client.get(link.url.clone()).header("Range", range).send().await.map_err(|e| lost(causes(&e.without_url())))?;
    if response.status().as_u16() != 206 {
        return Err(lost(format!("HTTP {}", response.status().as_u16())));
    }
    while let Some(chunk) = response.chunk().await.map_err(|e| lost(causes(&e.without_url())))? {
        check_cancel()?;
        file.write_all(&chunk).map_err(save_error)?;
        done += chunk.len() as u64;
        report(done);
    }
    file.sync_all().map_err(save_error)?;
    if done == total {
        Ok(())
    } else {
        Err(lost("파일이 덜 왔습니다".into()))
    }
}

/// 받은 ISO의 경로를 돌려준다. 같은 파일이 이미 있으면 다시 받지 않는다.
pub fn download(app: &AppHandle, version: &str, language: &str, folder: &str, report: &dyn Fn(Progress)) -> Result<String> {
    CANCEL.store(false, Ordering::SeqCst);
    let folder = PathBuf::from(folder);
    if !folder.is_dir() {
        return Err(fail("MT-5005", "저장할 폴더를 찾지 못했습니다.", "저장 위치를 다시 선택해 주세요."));
    }
    if !crate::packages::online() {
        return Err(fail("MT-5006", "인터넷에 연결되지 않았습니다.", "연결한 뒤 다시 시도해 주세요."));
    }
    report(Progress { step: "find", done: 0, total: 0 });
    let link = find_link(app, version, language)?;
    save(&link, &folder, report).map(|path| path.to_string_lossy().into_owned())
}

fn save(link: &Link, folder: &Path, report: &dyn Fn(Progress)) -> Result<PathBuf> {
    let (client, head) = head(&link.url)?;
    let total = head
        .headers()
        .get("content-length")
        .and_then(|v| v.to_str().ok()?.parse::<u64>().ok())
        .filter(|n| head.status().is_success() && *n > GB)
        .ok_or_else(|| blocked(&format!("HTTP {}", head.status().as_u16())))?;

    // 화면에는 1초에 네 번까지만 알린다.
    let mut last = Instant::now() - Duration::from_secs(1);
    let mut tell = |step: &'static str, done: u64| {
        if done >= total || last.elapsed() > Duration::from_millis(250) {
            last = Instant::now();
            report(Progress { step, done, total });
        }
    };

    let existing = folder.join(&link.name);
    if !link.hash.is_empty()
        && fs::metadata(&existing).is_ok_and(|m| m.len() == total)
        && hash_file(&existing, &mut |n| tell("verify", n))? == link.hash
    {
        return Ok(existing);
    }

    let part = folder.join(format!("{}.part", link.name));
    let mut have = fs::metadata(&part).map_or(0, |m| m.len());
    if have > total {
        fs::remove_file(&part).map_err(save_error)?;
        have = 0;
    }
    let need = space_needed(total, have, on_system_drive(folder));
    if let Some(free) = free_space(folder).filter(|free| *free < need) {
        return Err(fail(
            "MT-5007",
            format!("빈 공간이 {}GB 필요한데 {}GB만 남아 있습니다.", need.div_ceil(GB), free / GB),
            "필요 없는 파일을 지우거나 다른 드라이브를 저장 위치로 골라 주세요.",
        ));
    }

    let mut attempt = 0;
    loop {
        let before = fs::metadata(&part).map_or(0, |m| m.len());
        let result = block_on(fetch(&client, link, &part, total, &mut |n| tell("download", n)));
        let Err(error) = result else { break };
        if CANCEL.load(Ordering::SeqCst) {
            let _ = fs::remove_file(&part);
            return Err(error);
        }
        // 조금이라도 더 받았다면 처음부터 다시 센다.
        attempt = if fs::metadata(&part).map_or(0, |m| m.len()) > before { 1 } else { attempt + 1 };
        if error.code != "MT-5003" || attempt >= RETRIES {
            return Err(error);
        }
        for _ in 0..attempt * 10 {
            check_cancel().inspect_err(|_| {
                let _ = fs::remove_file(&part);
            })?;
            std::thread::sleep(Duration::from_millis(300));
        }
    }

    if !link.hash.is_empty() {
        let hash = hash_file(&part, &mut |n| tell("verify", n));
        if !matches!(&hash, Ok(h) if *h == link.hash) {
            let _ = fs::remove_file(&part);
            hash?;
            return Err(fail(
                "MT-5008",
                "받은 ISO가 Microsoft에서 게시한 파일과 다릅니다.",
                "잘못된 파일은 지웠습니다. 다시 받아 주세요.",
            ));
        }
    }
    let path = free_name(folder, &link.name);
    fs::rename(&part, &path).map_err(save_error)?;
    Ok(path)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn report(values: &[(&str, &str)]) -> Url {
        Url::parse_with_params("https://mosintools.invalid/", values).unwrap()
    }

    #[test]
    fn accepts_only_microsoft_iso() {
        let hash = "AB".repeat(32);
        let good = "https://software.download.prss.microsoft.com/dbazure/Win10_22H2_Korean_x64v1.iso?t=1&h=2";
        let link = parse_report(&report(&[("url", good), ("hash", &hash)])).unwrap();
        assert_eq!((link.name.as_str(), link.hash), ("Win10_22H2_Korean_x64v1.iso", hash.to_lowercase()));
        assert_eq!(parse_report(&report(&[("url", good), ("hash", "xyz")])).unwrap().hash, "");
        for bad in [
            "https://example.com/Win11.iso",
            "http://software.download.prss.microsoft.com/a/Win11.iso",
            "https://software.download.prss.microsoft.com.example.com/Win11.iso",
            "https://software.download.prss.microsoft.com/a/setup.exe",
            "https://software.download.prss.microsoft.com/a/..%5Cx.iso",
            "",
        ] {
            assert!(parse_report(&report(&[("url", bad)])).is_err(), "{bad}");
        }
        assert!(parse_report(&report(&[("error", "차단됨")])).unwrap_err().reason.contains("차단됨"));
    }

    #[test]
    fn leaves_room_for_staging_on_system_drive() {
        assert_eq!(space_needed(8 * GB, 0, true), 23 * GB);
        assert_eq!(space_needed(8 * GB, 3 * GB, false), 5 * GB + GB / 2);
    }

    #[test]
    fn picks_only_supported_languages() {
        for language in ["ko-KR", "en-US", "ja-JP", "zh-CN"] {
            assert!(!picker(language).unwrap().contains("__LANGUAGE__"), "{language}");
        }
        assert!(picker("ja-JP").unwrap().contains(r#"/"Japanese"/"#));
        assert!(picker("en-GB").is_none());
    }

    #[test]
    fn shows_inner_cause() {
        let inner = std::io::Error::other("dns error");
        let outer = std::io::Error::other(Outer(inner));
        assert_eq!(causes(&outer), "error sending request: dns error");
    }

    #[derive(Debug)]
    struct Outer(std::io::Error);
    impl std::fmt::Display for Outer {
        fn fmt(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
            f.write_str("error sending request")
        }
    }
    impl std::error::Error for Outer {
        fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
            Some(&self.0)
        }
    }

    /// 두 연결 방식 모두 Microsoft 서버의 응답을 받는지 확인한다.
    #[test]
    #[ignore = "인터넷에 연결한다"]
    fn reaches_microsoft() {
        let url: Url = format!("https://{FILE_HOST}/dbazure/none.iso").parse().unwrap();
        assert!(head(&url).unwrap().1.status().is_client_error());
        let ipv4 = std::net::IpAddr::V4(std::net::Ipv4Addr::UNSPECIFIED);
        let client = builder().local_address(ipv4).build().unwrap();
        assert!(block_on(async { client.head(url).send().await }).unwrap().status().is_client_error());
    }

    #[test]
    fn never_overwrites() {
        let folder = std::env::temp_dir().join(format!("mosintools-iso-{}", std::process::id()));
        fs::create_dir_all(&folder).unwrap();
        fs::write(folder.join("a.iso"), b"1").unwrap();
        assert_eq!(free_name(&folder, "a.iso"), folder.join("a (2).iso"));
        assert_eq!(free_name(&folder, "b.iso"), folder.join("b.iso"));
        fs::remove_dir_all(folder).unwrap();
    }
}
