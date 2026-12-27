//! Windows 앱이 쓰고 WinPE 설치 프로그램이 읽는 설치 계획.

use serde::{Deserialize, Serialize};

/// 임시 파티션 안에서 설치 파일을 두는 폴더
pub const STAGE_DIR: &str = "mosin";
pub const PLAN_FILE: &str = "plan.json";
/// WinPE에서 mosin-pe.exe 옆에 두는, 화면 언어를 적은 파일
pub const LANGUAGE_FILE: &str = "mosin-language.txt";
/// 새 Windows로 옮길 파일. 안쪽 구조 그대로 C:에 복사한다.
pub const PAYLOAD_DIR: &str = "payload";
pub const DRIVERS_DIR: &str = "drivers";
/// 새 Windows가 디스크를 읽는 데 필요한 드라이버. 드라이버 설정과 상관없이 넣는다.
pub const BOOT_DRIVERS_DIR: &str = "boot-drivers";
/// 새 Windows에서 이어받을 내용을 두는 곳
pub const HANDOFF_DIR: &str = r"ProgramData\MosinTools";
pub const RESULT_FILE: &str = "result.json";

pub const PLAN_VERSION: u32 = 1;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Scope {
    /// Windows 파티션 하나만 지운다.
    Windows,
    /// 디스크 전체를 지운다.
    Disk,
}

/// 디스크 번호는 부팅할 때마다 바뀔 수 있어 GPT의 고유 ID로만 가리킨다.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PartitionRef {
    pub disk: String,
    pub partition: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Plan {
    pub version: u32,
    pub windows_name: String,
    pub image_file: String,
    pub image_index: u32,
    pub scope: Scope,
    pub target_disk: String,
    /// `Scope::Windows`일 때 지울 파티션
    pub target_partition: Option<String>,
    /// 파티션 크기까지 같아야 포맷한다.
    pub target_size: u64,
    /// 계속 쓸 부팅 파티션. 다른 디스크에 설치할 때는 새로 만들므로 없다.
    pub esp: Option<PartitionRef>,
    pub staging: PartitionRef,
    /// 설치 환경을 가리키는 부팅 항목
    pub setup_entry: String,
    /// 지워질 Windows를 가리키는 부팅 항목
    pub old_entry: Option<String>,
    pub layered_driver: Option<u8>,
}

/// 재설치하기 전에 쓰던 드라이브 문자
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DriveLetter {
    pub partition: String,
    pub letter: String,
}

/// WinPE에서 한 일의 결과. 새 Windows의 앱이 읽어 보여 준다.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StageResult {
    pub drivers_requested: bool,
    pub drivers_ok: bool,
    pub warnings: Vec<String>,
}

/// `{ABCD-...}`와 `abcd-...`를 같은 값으로 본다.
pub fn same_guid(a: &str, b: &str) -> bool {
    let clean = |s: &str| s.trim().trim_matches(['{', '}']).to_ascii_lowercase();
    !clean(a).is_empty() && clean(a) == clean(b)
}

/// WinPE 화면에 쓰는 글꼴. 언어마다 한자 모양이 달라 따로 고른다.
pub fn font_face(language: &str) -> &'static str {
    match language {
        "ja" => "Yu Gothic UI",
        "zh" => "Microsoft YaHei UI",
        _ => "Malgun Gothic",
    }
}

/// `font_face`가 들어 있는 보통 굵기와 굵은 글꼴 파일
pub fn font_files(language: &str) -> [&'static str; 2] {
    match language {
        "ja" => ["YuGothM.ttc", "YuGothB.ttc"],
        "zh" => ["msyh.ttc", "msyhbd.ttc"],
        _ => ["malgun.ttf", "malgunbd.ttf"],
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn guid_comparison() {
        assert!(same_guid("{AB-1}", "ab-1"));
        assert!(!same_guid("ab-1", "ab-2"));
        assert!(!same_guid("", "{}"));
    }
}
