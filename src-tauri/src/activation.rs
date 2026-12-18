//! Windows 정품 인증. 사용자가 가진 제품 키만 쓰며, slmgr /ipk와 /ato가 부르는 함수를 그대로 부른다.

use crate::tools::{fail, powershell_json, Result, TaskError};
use serde::{Deserialize, Serialize};

/// 추가 기능(ESU 등)이 아닌 Windows 본체의 라이선스만 찾는다.
/// LicenseIsAddon을 WHERE에 넣으면 10초 넘게 걸려서 받은 뒤에 거른다.
const PRODUCT: &str = r#"
function Get-WindowsLicense($end) {
 Get-CimInstance -Query "SELECT ID,LicenseIsAddon,LicenseStatus,ProductKeyChannel,PartialProductKey,GracePeriodRemaining FROM SoftwareLicensingProduct WHERE ApplicationID='55c92734-d682-4d71-983e-d6ec3f16059f' AND PartialProductKey IS NOT NULL" |
  Where-Object {-not $_.LicenseIsAddon -and (-not $end -or $_.PartialProductKey -eq $end)} | Sort-Object {$_.LicenseStatus -ne 1} | Select-Object -First 1
}
"#;

const STATUS: &str = r#"
$p=Get-WindowsLicense
$s=Get-CimInstance SoftwareLicensingService
$fw="$($s.OA3xOriginalProductKey)".Trim()
[pscustomobject]@{
 status=$(if($p){[int]$p.LicenseStatus}else{0})
 channel="$($p.ProductKeyChannel)"
 keyEnd="$($p.PartialProductKey)"
 minutesLeft=[int64]$(if($p){$p.GracePeriodRemaining}else{0})
 firmwareKeyEnd=$(if($fw){$fw.Substring([math]::Max(0,$fw.Length-5))}else{''})
 firmwareEdition="$($s.OA3xOriginalProductKeyDescription)"
}|ConvertTo-Json -Compress
"#;

/// 실패하면 어느 단계에서 어떤 코드로 실패했는지 돌려준다. 키는 환경 변수로만 받고 출력하지 않는다.
const ACTIVATE: &str = r#"
$step='key'
try{
 $s=Get-CimInstance SoftwareLicensingService
 $key=$env:MT_KEY; if(-not $key){$key="$($s.OA3xOriginalProductKey)".Trim()}
 if(-not $key){throw 'no key'}
 $step='install'
 Invoke-CimMethod -InputObject $s -MethodName InstallProductKey -Arguments @{ProductKey=$key} | Out-Null
 Invoke-CimMethod -InputObject $s -MethodName RefreshLicenseStatus | Out-Null
 $step='find'
 $p=Get-WindowsLicense $key.Substring($key.Length-5)
 if(-not $p){throw 'no product'}
 $step='volume'
 if($p.ProductKeyChannel -eq 'Volume:GVLK'){throw 'volume setup key'}
 $step='activate'
 Invoke-CimMethod -InputObject $p -MethodName Activate | Out-Null
 Invoke-CimMethod -InputObject $s -MethodName RefreshLicenseStatus | Out-Null
 $step=$(if((Get-WindowsLicense).LicenseStatus -eq 1){'done'}else{'pending'})
 $code=0
}catch{
 $code=[int64]$_.Exception.ErrorData.error_Code
 if(-not $code){$code=[int64]$_.Exception.HResult -band 0xFFFFFFFFL}
}
[pscustomobject]@{step=$step;code=$code}|ConvertTo-Json -Compress
"#;

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    /// SoftwareLicensingProduct.LicenseStatus. 1이면 인증된 상태다.
    status: u32,
    channel: String,
    key_end: String,
    minutes_left: i64,
    /// 메인보드에 저장된 키의 끝 다섯 자리. 전체 키는 화면으로 넘기지 않는다.
    firmware_key_end: String,
    firmware_edition: String,
}

#[derive(Deserialize)]
struct Outcome {
    step: String,
    code: u32,
}

pub fn status() -> std::result::Result<Status, String> {
    powershell_json(&format!("{PRODUCT}{STATUS}"), &[])
}

fn valid_key(key: &str) -> bool {
    let groups: Vec<&str> = key.split('-').collect();
    groups.len() == 5
        && groups.iter().all(|g| g.len() == 5 && g.chars().all(|c| c.is_ascii_uppercase() || c.is_ascii_digit()))
}

/// 키가 없으면 메인보드에 저장된 키를 쓴다.
pub fn activate(key: Option<&str>) -> Result<()> {
    if key.is_some_and(|k| !valid_key(k)) {
        return Err(fail("MT-4001", "제품 키 형식이 맞지 않습니다.", "25자리를 다시 확인해 주세요."));
    }
    // 키만 바뀌고 인증은 못 하는 일이 없게 먼저 확인한다.
    if !crate::packages::online() {
        return Err(fail("MT-4002", "인터넷에 연결되지 않았습니다.", "연결한 뒤 다시 시도해 주세요."));
    }
    let outcome: Outcome = powershell_json(&format!("{PRODUCT}{ACTIVATE}"), &[("MT_KEY", key.unwrap_or_default())])
        .map_err(|_| {
            fail("MT-4003", "Windows 인증 서비스를 실행하지 못했습니다.", "PC를 재부팅한 뒤 다시 시도해 주세요.")
        })?;
    if outcome.step == "done" {
        Ok(())
    } else {
        Err(explain(&outcome))
    }
}

fn explain(outcome: &Outcome) -> TaskError {
    let (reason, action) = match (outcome.step.as_str(), outcome.code) {
        ("key", _) => ("메인보드에 저장된 제품 키가 없습니다.", "가지고 있는 제품 키를 입력해 주세요."),
        ("volume", _) => (
            "회사나 학교의 볼륨 라이선스 설치용 키라서 이 키로는 정품 인증되지 않습니다.",
            "구매한 정품 키를 입력하거나 회사·학교의 전산 담당자에게 문의해 주세요.",
        ),
        ("pending", _) => ("키는 등록했지만 아직 인증되지 않았습니다.", "잠시 뒤에 상태를 다시 확인해 주세요."),
        (_, 0xC004_F050 | 0xC004_E016 | 0xC004_F025) => {
            ("올바른 제품 키가 아닙니다.", "키를 다시 확인해 주세요. B와 8, G와 6을 헷갈리기 쉽습니다.")
        }
        (_, 0xC004_F069 | 0xC004_F210 | 0xC004_F00F) => (
            "지금 Windows와 다른 에디션의 키입니다.",
            "키에 맞는 에디션으로 재설치하거나, Windows 정품 인증 설정에서 에디션을 바꿔 주세요.",
        ),
        (_, 0xC004_C008 | 0xC004_C020 | 0xC004_C770) => (
            "이 키로 인증할 수 있는 PC 수를 넘었습니다.",
            "다른 PC에서 쓰던 키라면 Windows 정품 인증 설정의 문제 해결을 이용해 주세요.",
        ),
        (_, 0xC004_C001 | 0xC004_C003 | 0xC004_C004 | 0xC004_C060) => {
            ("Microsoft에서 사용할 수 없게 막은 키입니다.", "키를 산 곳에 문의해 주세요.")
        }
        (_, 0x8007_2EE2 | 0x8007_2EE7 | 0x8007_2EFD | 0x8007_2EFE | 0x8007_2F8F) => {
            ("Microsoft 인증 서버에 연결하지 못했습니다.", "인터넷 연결과 PC 날짜를 확인한 뒤 다시 시도해 주세요.")
        }
        ("install" | "find", _) => ("제품 키를 등록하지 못했습니다.", "키를 확인한 뒤 다시 시도해 주세요."),
        _ => ("키는 등록했지만 정품 인증하지 못했습니다.", "잠시 뒤에 다시 시도해 주세요."),
    };
    let code = if outcome.code == 0 || matches!(outcome.step.as_str(), "key" | "volume" | "find") {
        "MT-4004".to_string()
    } else {
        format!("MT-4004 ({:#X})", outcome.code)
    };
    fail(&code, reason, action)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn checks_key_format() {
        assert!(valid_key("AAAAA-BBBBB-CCCCC-DDDDD-12345"));
        for key in ["", "AAAAA-BBBBB-CCCCC-DDDDD", "aaaaa-BBBBB-CCCCC-DDDDD-12345", "AAAAA-BBBBB-CCCCC-DDDDD-1234'"] {
            assert!(!valid_key(key));
        }
    }

    #[test]
    fn explains_failures() {
        let text = |step: &str, code| explain(&Outcome { step: step.into(), code });
        assert!(text("install", 0xC004_F069).reason.contains("에디션"));
        assert_eq!(text("activate", 0xC004_C008).code, "MT-4004 (0xC004C008)");
        assert!(text("volume", 0x8013_1501).reason.contains("볼륨"));
        assert_eq!(text("key", 0x8013_1501).code, "MT-4004");
    }

    /// 읽기만 하므로 실제 PC에서 실행해도 안전하다.
    #[test]
    #[ignore]
    fn reads_this_pc() {
        let status = status().unwrap();
        assert!(status.key_end.len() <= 5 && status.firmware_key_end.len() <= 5);
        println!("status={} channel={}", status.status, status.channel);
    }
}
