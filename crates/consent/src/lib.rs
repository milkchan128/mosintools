//! 오류·사용 기록을 보내도 되는지에 대한 사용자의 선택. 설치 프로그램과 앱이 함께 쓴다.
//! 파일이 없으면 아직 묻지 않은 것이고, 그동안은 아무것도 보내지 않는다.

use serde::{Deserialize, Serialize};
use std::fs;
use std::io;
use std::path::Path;

pub const FILE: &str = "consent.json";

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Consent {
    pub share: bool,
    /// 같은 PC의 기록을 묶는 무작위 번호. PC나 사람을 알아낼 수 있는 값은 쓰지 않는다.
    pub install: String,
}

pub fn load(dir: &Path) -> Option<Consent> {
    serde_json::from_str(&fs::read_to_string(dir.join(FILE)).ok()?).ok()
}

/// 선택을 저장한다. 껐다가 다시 켜면 이전 기록과 이어지지 않게 번호를 새로 만든다.
pub fn save(dir: &Path, share: bool) -> io::Result<Consent> {
    let install = load(dir).filter(|old| old.share && share).map_or_else(new_id, |old| old.install);
    let consent = Consent { share, install };
    fs::create_dir_all(dir)?;
    fs::write(dir.join(FILE), serde_json::to_vec(&consent)?)?;
    Ok(consent)
}

pub fn new_id() -> String {
    uuid::Uuid::new_v4().simple().to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn remembers_choice_and_renews_id() {
        let dir = std::env::temp_dir().join(format!("mosin-consent-{}", new_id()));
        assert_eq!(load(&dir), None);
        let first = save(&dir, true).unwrap();
        assert_eq!(first.install.len(), 32);
        assert_eq!(save(&dir, true).unwrap(), first);
        assert!(!save(&dir, false).unwrap().share);
        assert_ne!(save(&dir, true).unwrap().install, first.install);
        fs::write(dir.join(FILE), "{").unwrap();
        assert_eq!(load(&dir), None);
        fs::remove_dir_all(&dir).unwrap();
    }
}
