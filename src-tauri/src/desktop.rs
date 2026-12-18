//! 새 Windows의 바탕 화면(explorer.exe)이 떠 있는지 확인하고, 없으면 연다.

use crate::tools::{fail, run, Result};
use std::os::windows::process::CommandExt;
use std::process::Command;
use std::ptr::null;
use std::time::{Duration, Instant};
use windows_sys::core::w;
use windows_sys::Win32::UI::WindowsAndMessaging::FindWindowW;

/// 작업 표시줄이 있으면 바탕 화면이 열린 것으로 본다. 탐색기 창만 떠 있을 때와 구분된다.
fn ready() -> bool {
    !unsafe { FindWindowW(w!("Shell_TrayWnd"), null()) }.is_null()
}

fn wait(limit: Duration, done: impl Fn() -> bool) -> bool {
    let start = Instant::now();
    while !done() {
        if start.elapsed() > limit {
            return false;
        }
        std::thread::sleep(Duration::from_millis(250));
    }
    true
}

/// 바탕 화면이 뜰 때까지 기다리고, 뜨지 않으면 직접 연다.
pub fn ensure(patience: Duration) -> Result<()> {
    if wait(patience, ready) {
        return Ok(());
    }
    let explorer = std::env::var("windir").unwrap_or_else(|_| r"C:\Windows".into()) + r"\explorer.exe";
    for _ in 0..3 {
        // 관리자 권한으로 실행해도 explorer.exe가 스스로 일반 권한으로 바꿔 연다.
        let _ = Command::new(&explorer).creation_flags(0x0000_0008).spawn();
        if wait(Duration::from_secs(12), ready) {
            return Ok(());
        }
    }
    Err(fail(
        "MT-3006",
        "바탕 화면을 열지 못했습니다.",
        "다시 시도해 주세요. 계속되면 Ctrl+Shift+Esc로 작업 관리자를 열어 explorer.exe를 실행하거나 재부팅해 주세요.",
    ))
}

/// 첫 로그인 때 바꾼 설정이 보이게 탐색기를 다시 연다.
pub fn refresh() -> Result<()> {
    ensure(Duration::from_secs(20))?;
    let _ = run("taskkill.exe", &["/f", "/im", "explorer.exe"]);
    wait(Duration::from_secs(5), || !ready());
    // 보통은 Windows가 바로 다시 연다. 그러지 않으면 여기서 연다.
    ensure(Duration::from_secs(6))
}
