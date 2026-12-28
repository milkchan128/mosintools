//! 오류와 사용 기록. 사용자가 동의했을 때만 모아서 보낸다.
//! 보내지 못한 기록은 파일에 남겨 두었다가 다음에 보낸다.

use crate::tools::data_dir;
use mosin_consent::{Consent, FILE as CONSENT_FILE};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

const ENDPOINT: &str = "https://mosintools-telemetry.s1208w1111.workers.dev/v1/batches";
/// 오래 연결되지 않은 PC에서 끝없이 쌓이지 않게 한다.
const QUEUE_LIMIT: u64 = 512 * 1024;
/// 중계 서버가 한 번에 받는 양보다 조금 작게 보낸다.
const BATCH_EVENTS: usize = 150;
const BATCH_BYTES: usize = 48 * 1024;
const MESSAGE_LIMIT: usize = 2000;
const INTERVAL: Duration = Duration::from_secs(30);

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Event {
    #[serde(default)]
    at: u64,
    kind: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    level: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    name: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    code: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    message: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    data: Option<Value>,
}

/// 기록 파일을 동시에 고치지 않게 한다.
static FILES: Mutex<()> = Mutex::new(());

fn lock() -> MutexGuard<'static, ()> {
    FILES.lock().unwrap_or_else(|e| e.into_inner())
}

fn queue_file() -> PathBuf {
    data_dir().join("telemetry.jsonl")
}

fn batch_file() -> PathBuf {
    data_dir().join("telemetry.batch.json")
}

pub fn consent() -> Option<Consent> {
    mosin_consent::load(&data_dir())
}

pub fn set_consent(share: bool) -> Result<(), String> {
    let _files = lock();
    if !share {
        let _ = fs::remove_file(queue_file());
        let _ = fs::remove_file(batch_file());
    }
    mosin_consent::save(&data_dir(), share).map(|_| ()).map_err(|e| format!("선택을 저장하지 못했습니다. ({e})"))
}

/// 재설치해도 같은 선택을 다시 묻지 않게 새 Windows로 넘긴다.
pub fn hand_over(dir: &Path) {
    let _ = fs::copy(data_dir().join(CONSENT_FILE), dir.join(CONSENT_FILE));
}

pub fn record(mut event: Event) {
    let _files = lock();
    if !consent().is_some_and(|c| c.share) {
        return;
    }
    event.at = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64);
    event.message = event.message.map(|m| scrub(&m).chars().take(MESSAGE_LIMIT).collect());
    event.name = event.name.map(|n| scrub(&n).chars().take(200).collect());
    let path = queue_file();
    if fs::metadata(&path).is_ok_and(|m| m.len() > QUEUE_LIMIT) {
        return;
    }
    if let (Ok(line), Ok(mut file)) =
        (serde_json::to_string(&event), fs::OpenOptions::new().create(true).append(true).open(path))
    {
        let _ = writeln!(file, "{line}");
    }
}

/* ── 개인정보 가리기 ── */

/// 이 아래의 경로는 어느 PC에서나 같아 그대로 두고, 나머지 경로는 드라이브 문자만 남긴다.
const PUBLIC_FOLDERS: [&str; 3] = [r":\windows\", r":\program files", r":\programdata\"];

/// 메시지에서 경로, 이메일, 제품 키, PC 이름과 사용자 이름을 가린다.
pub fn scrub(text: &str) -> String {
    let mut out = text.lines().map(hide_paths).collect::<Vec<_>>().join("\n");
    for name in ["USERNAME", "COMPUTERNAME"] {
        if let Some(value) = std::env::var(name).ok().filter(|v| v.chars().count() > 1) {
            out = out.replace(&value, "***");
        }
    }
    out.split_inclusive(char::is_whitespace)
        .map(|word| {
            if word.contains('@') || has_product_key(word) {
                format!("***{}", &word[word.trim_end().len()..])
            } else {
                word.into()
            }
        })
        .collect()
}

/// 경로에는 빈칸도 들어가므로 따옴표나 줄 끝까지 가린다.
fn hide_paths(line: &str) -> String {
    let mut out = String::new();
    let mut rest = line;
    while let Some(start) = next_path(rest) {
        out.push_str(&rest[..start]);
        let path = &rest[start..];
        let end = path.find(['"', '\'', '<', '>', '|']).unwrap_or(path.len());
        let lower = path[..end].to_ascii_lowercase();
        if PUBLIC_FOLDERS.iter().any(|folder| lower[1..].starts_with(folder)) {
            // 뒤에 다른 경로가 이어질 수 있으므로 드라이브만 넘기고 계속 찾는다.
            out.push_str(&path[..3]);
            rest = &path[3..];
            continue;
        }
        // 네트워크 경로는 서버 이름부터 가린다.
        out.push_str(if path.starts_with('\\') { r"\\" } else { &path[..3] });
        out.push_str("***");
        rest = &path[end..];
    }
    out + rest
}

/// `C:\`, `C:/`나 네트워크 경로가 시작하는 자리
fn next_path(text: &str) -> Option<usize> {
    let bytes = text.as_bytes();
    (0..bytes.len().saturating_sub(2)).find(|&i| {
        let drive = bytes[i].is_ascii_alphabetic()
            && bytes[i + 1] == b':'
            && matches!(bytes[i + 2], b'\\' | b'/')
            // https:// 같은 주소는 경로가 아니다.
            && !(i > 0 && bytes[i - 1].is_ascii_alphanumeric());
        drive
            || (bytes[i..].starts_with(br"\\")
                && bytes[i + 2].is_ascii_alphanumeric()
                && (i == 0 || bytes[i - 1] != b':'))
    })
}

fn has_product_key(word: &str) -> bool {
    let groups: Vec<&str> = word.split(|c: char| !c.is_ascii_alphanumeric()).collect();
    groups.windows(5).any(|w| w.iter().all(|g| g.len() == 5))
}

/* ── 보내기 ── */

/// 보낼 묶음을 만든다. 응답을 받지 못했으면 같은 묶음을 같은 번호로 다시 보내 두 번 쌓이지 않게 한다.
fn next_batch() -> Option<String> {
    let _files = lock();
    let consent = consent().filter(|c| c.share)?;
    if let Ok(saved) = fs::read_to_string(batch_file()) {
        return Some(saved);
    }
    let queue = fs::read_to_string(queue_file()).ok()?;
    let (events, used) = take(&queue);
    let rest = &queue[used..];
    if events.is_empty() {
        let _ = fs::remove_file(queue_file());
        return None;
    }
    let batch = json!({
        "id": mosin_consent::new_id(),
        "install": consent.install,
        "version": env!("CARGO_PKG_VERSION"),
        "events": events,
    })
    .to_string();
    fs::write(batch_file(), &batch).ok()?;
    let _ = if rest.is_empty() { fs::remove_file(queue_file()) } else { fs::write(queue_file(), rest) };
    Some(batch)
}

/// 한 번에 보낼 만큼 앞에서 덜어 낸다. 깨진 줄은 건너뛴다. 덜어 낸 바이트 수도 함께 돌려준다.
fn take(queue: &str) -> (Vec<Event>, usize) {
    let mut events = vec![];
    let mut used = 0;
    for line in queue.split_inclusive('\n') {
        if events.len() == BATCH_EVENTS || (!events.is_empty() && used + line.len() > BATCH_BYTES) {
            break;
        }
        used += line.len();
        events.extend(serde_json::from_str::<Event>(line).ok());
    }
    (events, used)
}

/// 쌓인 기록을 모두 보낸다. 실패하면 남겨 두고 다음 차례에 다시 보낸다.
async fn flush(client: &reqwest::Client) {
    while let Some(batch) = next_batch() {
        let sent = client.post(ENDPOINT).header("content-type", "application/json").body(batch).send().await;
        match sent.map(|r| r.status().as_u16()) {
            // 형식이 잘못됐다고 하면 다시 보내도 소용없으므로 버린다.
            Ok(200..=299 | 400 | 413) => {
                let _files = lock();
                let _ = fs::remove_file(batch_file());
            }
            _ => return,
        }
    }
}

/// 앱이 켜져 있는 동안 모인 기록을 보내고, 예상하지 못한 종료를 기록한다.
pub fn start() {
    let default_hook = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        let at = info.location().map(|l| format!("{}:{}", l.file(), l.line()));
        let message = info.payload_as_str().map(str::to_string);
        record(Event { kind: "crash".into(), name: at, message, ..Event::default() });
        default_hook(info);
    }));
    let Ok(client) = reqwest::Client::builder().timeout(Duration::from_secs(20)).build() else { return };
    tauri::async_runtime::spawn(async move {
        loop {
            flush(&client).await;
            let _ = tauri::async_runtime::spawn_blocking(|| std::thread::sleep(INTERVAL)).await;
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hides_personal_values() {
        assert_eq!(
            scrub(r"Windows ISO를 받았습니다. C:\Users\홍 길동\Downloads\Win11.iso"),
            r"Windows ISO를 받았습니다. C:\***"
        );
        assert_eq!(scrub(r#"'D:\내 자료\a.iso' 오류 0x5"#), r"'D:\***' 오류 0x5");
        assert_eq!(scrub(r"열 수 없음: \\nas\가족\a"), r"열 수 없음: \\***");
        assert_eq!(
            scrub(r"C:\Windows\System32\dism.exe 오류 C:\Users\a b"),
            r"C:\Windows\System32\dism.exe 오류 C:\***"
        );
        assert_eq!(scrub("키 AAAAA-BBBBB-CCCCC-DDDDD-EEEEE 확인"), "키 *** 확인");
        assert_eq!(scrub("a@b.kr 계정"), "*** 계정");
        assert_eq!(scrub("https://example.com/a (MT-1101)\n둘째 줄"), "https://example.com/a (MT-1101)\n둘째 줄");
        assert_eq!(scrub("가"), "가");
    }

    #[test]
    fn splits_queue_into_batches() {
        let line = "{\"at\":1,\"kind\":\"log\"}\n";
        let queue = format!("깨진 줄\n{}", line.repeat(BATCH_EVENTS + 1));
        let (events, used) = take(&queue);
        assert_eq!((events.len(), &queue[used..]), (BATCH_EVENTS, line));
        let long = format!("{{\"kind\":\"log\",\"message\":\"{}\"}}\n", "a".repeat(BATCH_BYTES / 2));
        assert_eq!(take(&long.repeat(3)).0.len(), 1);
        assert_eq!(take("깨진 줄").0.len(), 0);
    }

    #[test]
    #[ignore = "중계 서버에 시험 기록을 보낸다"]
    fn sends_only_after_consent() {
        let root = std::env::temp_dir().join(format!("mosintools-telemetry-{}", mosin_consent::new_id()));
        std::env::set_var("ProgramData", &root);
        let event = || Event { kind: "log".into(), message: Some(r"시험 C:\Users\a".into()), ..Event::default() };
        record(event());
        assert!(!queue_file().exists());
        set_consent(true).unwrap();
        record(event());
        assert!(queue_file().exists());
        tauri::async_runtime::block_on(flush(&reqwest::Client::new()));
        assert!(!queue_file().exists() && !batch_file().exists());
        record(event());
        set_consent(false).unwrap();
        assert!(!queue_file().exists());
        println!("install={}", consent().unwrap().install);
        fs::remove_dir_all(&root).unwrap();
    }
}
