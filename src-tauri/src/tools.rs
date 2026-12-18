//! 외부 명령 실행과 화면에 보여 줄 오류

use base64::Engine;
use serde::Serialize;
use std::io::Read;
use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone, Serialize)]
pub struct TaskError {
    pub reason: String,
    pub action: String,
    pub code: String,
}

pub type Result<T> = std::result::Result<T, TaskError>;

pub fn fail(code: &str, reason: impl Into<String>, action: impl Into<String>) -> TaskError {
    TaskError { reason: reason.into(), action: action.into(), code: code.into() }
}

pub fn cancelled() -> TaskError {
    fail("MT-0001", "작업을 취소했습니다.", "")
}

/// 준비 작업을 멈추라는 신호
pub static CANCEL: AtomicBool = AtomicBool::new(false);

pub fn check_cancel() -> Result<()> {
    if CANCEL.load(Ordering::SeqCst) {
        Err(cancelled())
    } else {
        Ok(())
    }
}

pub struct Output {
    pub code: i32,
    pub text: String,
}

/// 명령을 실행한다. 출력은 들어오는 대로 `on_output`에 넘긴다.
pub fn run_with(
    program: &str,
    args: &[&str],
    env: &[(&str, &str)],
    cancellable: bool,
    on_output: &mut dyn FnMut(&str),
) -> std::result::Result<Output, String> {
    let mut child = Command::new(program)
        .args(args)
        .envs(env.iter().copied())
        .creation_flags(CREATE_NO_WINDOW)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("{program}: {e}"))?;

    let (sender, receiver) = std::sync::mpsc::channel::<Vec<u8>>();
    let streams: [Box<dyn Read + Send>; 2] =
        [Box::new(child.stdout.take().unwrap()), Box::new(child.stderr.take().unwrap())];
    for mut stream in streams {
        let sender = sender.clone();
        std::thread::spawn(move || {
            let mut chunk = [0u8; 4096];
            while let Ok(n) = stream.read(&mut chunk) {
                if n == 0 || sender.send(chunk[..n].to_vec()).is_err() {
                    break;
                }
            }
        });
    }
    drop(sender);

    // 여러 바이트 문자가 조각 사이에서 잘리지 않게 바이트로 모은 뒤 해석한다.
    let mut bytes = Vec::new();
    loop {
        match receiver.recv_timeout(Duration::from_millis(200)) {
            Ok(chunk) => {
                on_output(&String::from_utf8_lossy(&chunk));
                bytes.extend(chunk);
            }
            Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => break,
            Err(std::sync::mpsc::RecvTimeoutError::Timeout) => {}
        }
        if cancellable && CANCEL.load(Ordering::SeqCst) {
            let _ = child.kill();
            let _ = child.wait();
            return Err("취소됨".into());
        }
    }
    let status = child.wait().map_err(|e| e.to_string())?;
    Ok(Output { code: status.code().unwrap_or(-1), text: String::from_utf8_lossy(&bytes).into_owned() })
}

pub fn run(program: &str, args: &[&str]) -> std::result::Result<String, String> {
    let output = run_with(program, args, &[], false, &mut |_| {})?;
    if output.code == 0 {
        Ok(output.text)
    } else {
        Err(format!("{program} 오류 {:#x}", output.code))
    }
}

/// PowerShell 스크립트를 실행하고 출력을 돌려준다. 값은 문자열에 끼우지 않고 환경 변수로 넘긴다.
pub fn powershell(script: &str, env: &[(&str, &str)]) -> std::result::Result<String, String> {
    let full = format!(
        "$ErrorActionPreference='Stop';$ProgressPreference='SilentlyContinue';\
         [Console]::OutputEncoding=[Text.Encoding]::UTF8;\
         try{{\n{script}\n}}catch{{[Console]::Error.Write('MTERR:'+$_.Exception.Message);exit 1}}"
    );
    let utf16: Vec<u8> = full.encode_utf16().flat_map(u16::to_le_bytes).collect();
    let encoded = base64::engine::general_purpose::STANDARD.encode(utf16);
    let args = ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", &encoded];
    let output = run_with("powershell.exe", &args, env, false, &mut |_| {})?;
    if output.code == 0 {
        return Ok(output.text);
    }
    Err(output.text.rsplit("MTERR:").next().unwrap_or_default().trim().to_string())
}

pub fn powershell_json<T: serde::de::DeserializeOwned>(
    script: &str,
    env: &[(&str, &str)],
) -> std::result::Result<T, String> {
    let text = powershell(script, env)?;
    serde_json::from_str(text.trim()).map_err(|e| format!("{e}: {}", text.chars().take(200).collect::<String>()))
}

/// 앱이 만드는 파일을 두는 폴더
pub fn data_dir() -> PathBuf {
    let root = std::env::var_os("ProgramData").map_or_else(|| PathBuf::from(r"C:\ProgramData"), PathBuf::from);
    let dir = root.join("MosinTools");
    let _ = std::fs::create_dir_all(&dir);
    dir
}

/// 명령 출력에서 `{GUID}`를 찾는다. 안내 문구는 언어마다 달라 읽지 않는다.
pub fn first_guid(text: &str) -> Option<String> {
    text.match_indices('{').find_map(|(start, _)| {
        let end = start + text[start..].find('}')? + 1;
        let guid = &text[start..end];
        let valid = guid.len() == 38 && guid[1..37].chars().all(|c| c.is_ascii_hexdigit() || c == '-');
        valid.then(|| guid.to_string())
    })
}

/// 출력의 마지막 백분율(0~1)
pub fn percent(text: &str) -> Option<f64> {
    let end = text.rfind('%')?;
    let start = text[..end]
        .rfind(|c: char| !c.is_ascii_digit() && c != '.')
        .map_or(0, |i| i + text[i..].chars().next().map_or(1, char::len_utf8));
    text[start..end].parse::<f64>().ok().map(|v| (v / 100.0).clamp(0.0, 1.0))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_guid_in_any_language() {
        let guid = "{0c5a3b1e-8d2f-11ee-b9d1-0242ac120002}";
        assert_eq!(first_guid(&format!("항목 {guid}을(를) 만들었습니다.")).as_deref(), Some(guid));
        assert_eq!(first_guid("{bootmgr} 항목"), None);
        assert_eq!(first_guid("열린 { 괄호"), None);
    }

    #[test]
    fn reads_percentages() {
        assert_eq!(percent("██ 45%"), Some(0.45));
        assert_eq!(percent("가%"), None);
    }

    #[test]
    fn powershell_passes_values_and_errors() {
        let out = powershell("Write-Output ($env:MT_X + '가')", &[("MT_X", "a'b")]).unwrap();
        assert_eq!(out.trim(), "a'b가");
        assert_eq!(powershell("throw '한글 오류'", &[]).unwrap_err(), "한글 오류");
    }
}
