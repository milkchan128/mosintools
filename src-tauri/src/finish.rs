//! 새 Windows에서 이어서 하는 일과 Windows Update 드라이버

use crate::desktop;
use crate::packages::wait_online;
use crate::prepare::remove_staging;
use crate::tools::*;
use crate::wifi;
use mosin_plan::{PartitionRef, StageResult, RESULT_FILE};
use serde_json::Value;
use std::fs;
use std::path::PathBuf;
use std::time::Duration;

const RESUME_FILE: &str = "resume.json";

/// 재설치하기 전에 정해 둔 내용. 새 Windows에서 마치기 전까지만 있다.
pub fn load() -> Option<Value> {
    serde_json::from_str(&fs::read_to_string(data_dir().join(RESUME_FILE)).ok()?).ok()
}

pub fn done() {
    wifi::restore_location();
    for name in [RESUME_FILE, RESULT_FILE, "MosinTools-setup.exe"] {
        let _ = fs::remove_file(data_dir().join(name));
    }
}

pub fn run_task(id: &str, report: &dyn Fn(f64)) -> Result<bool> {
    match id {
        "desktop" => desktop::ensure(Duration::from_secs(20)).map(|_| false),
        "desktop-refresh" => desktop::refresh().map(|_| false),
        "cleanup" => clean().map(|_| false),
        "network" => {
            let online = wait_online(Duration::from_secs(180));
            wifi::restore_location();
            online.map(|_| false)
        }
        "driver-restore" => restored().map(|_| false),
        "driver-update" => update_drivers(&[], report),
        _ => Err(fail("MT-3000", "알 수 없는 작업입니다.", "")),
    }
}

/// 한 번만 쓰기로 한 자동 로그인을 끄고, 거기에 쓰려고 저장된 비밀번호를 지운다.
const STOP_AUTO_LOGON: &str = r#"
$k='HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon'
if($null -eq (Get-ItemProperty $k).AutoLogonCount){return}
Set-ItemProperty $k AutoAdminLogon '0'
'AutoLogonCount','DefaultPassword'|ForEach-Object{Remove-ItemProperty $k $_ -ErrorAction SilentlyContinue}
Add-Type -Namespace Mosin -Name Lsa -MemberDefinition '
[StructLayout(LayoutKind.Sequential)] public struct Str { public ushort Length; public ushort Max; public IntPtr Buffer; }
[StructLayout(LayoutKind.Sequential)] public struct Attr { public int Length; public IntPtr Root; public IntPtr Name; public uint Flags; public IntPtr Sd; public IntPtr Qos; }
[DllImport("advapi32.dll")] public static extern uint LsaOpenPolicy(IntPtr system, ref Attr attr, uint access, out IntPtr policy);
[DllImport("advapi32.dll")] public static extern uint LsaStorePrivateData(IntPtr policy, ref Str key, IntPtr data);
[DllImport("advapi32.dll")] public static extern uint LsaClose(IntPtr policy);'
$a=New-Object Mosin.Lsa+Attr; $h=[IntPtr]::Zero
if([Mosin.Lsa]::LsaOpenPolicy([IntPtr]::Zero,[ref]$a,0x20,[ref]$h) -eq 0){
 $n='DefaultPassword'; $s=New-Object Mosin.Lsa+Str
 $s.Length=$n.Length*2; $s.Max=$s.Length+2; $s.Buffer=[Runtime.InteropServices.Marshal]::StringToHGlobalUni($n)
 [void][Mosin.Lsa]::LsaStorePrivateData($h,[ref]$s,[IntPtr]::Zero); [void][Mosin.Lsa]::LsaClose($h)
}
"#;

/// 새 Windows가 다르게 붙인 드라이브 문자를 예전 값으로 되돌린다.
const RESTORE_LETTERS: &str = r#"
$want=@((ConvertFrom-Json $env:MT_LETTERS)|ForEach-Object{$_})
$all=@(Get-Partition|Where-Object Guid)
$move=@(foreach($w in $want){
 $p=$all|Where-Object Guid -eq $w.partition|Select-Object -First 1
 if($p -and "$($p.DriveLetter)" -ne $w.letter){[pscustomobject]@{p=$p;to=$w.letter}}
})
# 서로 문자를 맞바꿀 수 있게 먼저 모두 떼어 낸다.
foreach($m in $move){if([int][char]$m.p.DriveLetter){$m.p|Remove-PartitionAccessPath -AccessPath "$($m.p.DriveLetter):\"}}
$failed=@()
foreach($m in $move){
 $v=Get-CimInstance Win32_Volume -Filter "DriveLetter='$($m.to):'"
 # CD 드라이브처럼 나중에 생긴 장치가 쓰고 있으면 뒤쪽 문자로 옮긴다.
 if($v -and $v.DriveType -in 2,5){
  $f=90..71|ForEach-Object{[char]$_}|Where-Object{-not(Test-Path "${_}:\") -and $want.letter -notcontains "$_"}|Select-Object -First 1
  $v|Set-CimInstance -Property @{DriveLetter="${f}:"}
 }
 try{Get-Partition -DiskNumber $m.p.DiskNumber -PartitionNumber $m.p.PartitionNumber|Set-Partition -NewDriveLetter $m.to}
 catch{$failed+=$m.to;Get-Partition -DiskNumber $m.p.DiskNumber -PartitionNumber $m.p.PartitionNumber|Add-PartitionAccessPath -AssignDriveLetter -ErrorAction SilentlyContinue}
}
if($failed.Count){throw "$($failed -join ', ')"}
"#;

/// 임시 파티션을 없애고 비밀번호가 들어 있던 응답 파일을 지운다.
fn clean() -> Result<()> {
    let windows = PathBuf::from(std::env::var("windir").unwrap_or_else(|_| r"C:\Windows".into()));
    let _ = fs::remove_file(windows.join(r"Panther\unattend.xml"));
    powershell(STOP_AUTO_LOGON, &[])
        .map_err(|e| fail("MT-3004", format!("자동 로그인을 끄지 못했습니다. ({e})"), "다시 시도해 주세요."))?;
    let saved = load().unwrap_or_default();
    let staging = serde_json::from_value::<PartitionRef>(saved["staging"].clone()).ok();
    if let Some(staging) = staging {
        remove_staging(&staging, 0).map_err(|e| {
            fail(
                "MT-3001",
                format!("임시 파티션을 정리하지 못했습니다. ({e})"),
                "다시 시도해 주세요. 새 Windows를 쓰는 데는 문제가 없습니다.",
            )
        })?;
    }
    if saved["letters"].as_array().is_some_and(|l| !l.is_empty()) {
        powershell(RESTORE_LETTERS, &[("MT_LETTERS", &saved["letters"].to_string())]).map_err(|e| {
            fail(
                "MT-3005",
                format!("드라이브 문자를 예전처럼 바꾸지 못했습니다. ({e})"),
                "자료는 그대로 있습니다. 다시 시도하거나 디스크 관리에서 직접 바꿔 주세요.",
            )
        })?;
    }
    Ok(())
}

fn restored() -> Result<()> {
    let result: StageResult = fs::read_to_string(data_dir().join(RESULT_FILE))
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_default();
    let _ = run("pnputil.exe", &["/scan-devices"]);
    if result.drivers_requested && !result.drivers_ok {
        return Err(fail(
            "MT-3002",
            "가져온 드라이버 중 일부를 설치하지 못했습니다.",
            "아래의 확인되지 않은 장치를 보고 필요한 드라이버만 설치해 주세요.",
        ));
    }
    Ok(())
}

const SEARCH: &str = r#"
$s=New-Object -ComObject Microsoft.Update.Session
$s.ClientApplicationID='MosinTools'
$r=$s.CreateUpdateSearcher().Search("IsInstalled=0 and Type='Driver' and IsHidden=0")
"#;

const LIST: &str = r#"
$o=@($r.Updates|ForEach-Object{[pscustomobject]@{id=$_.Identity.UpdateID;title="$($_.Title)";model="$($_.DriverModel)"
 date=$(if($_.DriverVerDate){$_.DriverVerDate.ToString('yyyy-MM-dd')}else{''})}})
ConvertTo-Json -InputObject $o -Compress
"#;

/// 내려받기와 설치 결과를 드라이버마다 확인하고, 실패한 것만 다시 시도한다.
/// 하나도 설치하지 못하면 마지막 원인을 `0x…` 코드로 던진다.
const INSTALL: &str = r#"
$ids=@($env:MT_IDS -split ','|Where-Object{$_})
$todo=@($r.Updates|Where-Object{-not $ids.Count -or $ids -contains $_.Identity.UpdateID})
if(-not $todo.Count){
 # 검색이 온전한데 목록에 없으면, 먼저 설치한 드라이버와 함께 적용됐거나 더는 필요 없는 것이다.
 if($ids.Count -and $r.ResultCode -ne 2){throw '드라이버를 찾지 못했습니다.'};'0';return
}
$i=$s.CreateUpdateInstaller()
# 새 Windows가 스스로 업데이트를 설치하는 중이면 끝나기를 기다린다.
for($n=0;$i.IsBusy -and $n -lt 60;$n++){Start-Sleep 5}
if($i.RebootRequiredBeforeInstallation){throw '0x80240016'}
$ok=0;$reboot=0;$code=0
foreach($try in 1..3){
 if($try -gt 1){Start-Sleep 15}
 $left=@()
 try{
  $c=New-Object -ComObject Microsoft.Update.UpdateColl;$go=New-Object -ComObject Microsoft.Update.UpdateColl
  foreach($u in $todo){if(-not $u.EulaAccepted){$u.AcceptEula()};[void]$c.Add($u)}
  $d=$s.CreateUpdateDownloader();$d.Updates=$c;$x=$d.Download()
  for($k=0;$k -lt $todo.Count;$k++){
   $q=$x.GetUpdateResult($k)
   if($todo[$k].IsDownloaded -or $q.ResultCode -in 2,3){[void]$go.Add($todo[$k])}
   else{$left+=$todo[$k];$code=$(if($q.HResult){$q.HResult}else{0x80246007})}
  }
  if($go.Count){
   $i.Updates=$go;$x=$i.Install();if($x.RebootRequired){$reboot=1}
   for($k=0;$k -lt $go.Count;$k++){
    $q=$x.GetUpdateResult($k)
    if($q.ResultCode -in 2,3 -or $q.HResult -eq 0x80240017){$ok++}else{$left+=$go.Item($k);$code=$q.HResult}
   }
  }
 }catch{$left=$todo;$code=$_.Exception.GetBaseException().HResult}
 $todo=$left
 if(-not $todo.Count -or $reboot){break}
}
if(-not $ok){throw ('0x{0:X8}' -f $code)}
$reboot
"#;

/// Windows Update의 오류 코드를 안내 문구로 바꾼다.
fn explain_update(error: &str) -> TaskError {
    let code = error.strip_prefix("0x").and_then(|hex| u32::from_str_radix(hex, 16).ok());
    let (reason, action) = match code {
        Some(0x8024_0016) => (
            "다른 업데이트를 설치하고 있거나 Windows가 재부팅을 기다리고 있습니다.".into(),
            "재부팅한 뒤 다시 시도해 주세요.",
        ),
        Some(0x8024_6007) => (
            "Windows Update에서 드라이버를 내려받지 못했습니다.".into(),
            "인터넷 연결을 확인하고 잠시 뒤에 다시 시도해 주세요.",
        ),
        _ => (
            format!("드라이버를 설치하지 못했습니다. ({error})"),
            "Windows 설정의 Windows Update에서 상태를 확인한 뒤 다시 시도해 주세요.",
        ),
    };
    let id = if code.is_some() { format!("MT-3003 ({error})") } else { "MT-3003".into() };
    fail(&id, reason, action)
}

/// Windows Update에서 이 PC에 맞는 새 드라이버를 찾는다.
pub fn search_drivers() -> std::result::Result<Value, String> {
    powershell_json(&format!("{SEARCH}{LIST}"), &[])
}

/// 지정한 드라이버를 설치한다. 목록이 비어 있으면 찾은 것을 모두 설치한다. 재부팅이 필요하면 true다.
pub fn update_drivers(ids: &[String], report: &dyn Fn(f64)) -> Result<bool> {
    wait_online(Duration::from_secs(180))?;
    report(0.05);
    let text =
        powershell(&format!("{SEARCH}{INSTALL}"), &[("MT_IDS", &ids.join(","))]).map_err(|e| explain_update(&e))?;
    Ok(text.trim().ends_with('1'))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 실제 Windows Update 대신 쓰는 흉내. 드라이버는 a와 b이고, 결과 코드는 시도할 때마다 하나씩 꺼낸다.
    const FAKE: &str = r#"
function New-Object($ComObject){,[Collections.ArrayList]::new()}
function Start-Sleep($n){}
$plan=ConvertFrom-Json $env:MT_PLAN;$global:turn=@{download=0;install=0}
function Get-Outcome($kind,$updates){
 $n=$global:turn[$kind]++
 $x=[pscustomobject]@{RebootRequired=($kind -eq 'install' -and $plan.reboot);hr=@($updates|ForEach-Object{[int]@($plan.$kind.($_.Identity.UpdateID))[$n]})}
 $x|Add-Member -PassThru ScriptMethod GetUpdateResult {param($k)[pscustomobject]@{HResult=$this.hr[$k];ResultCode=$(if($this.hr[$k]){4}else{2})}}
}
$r=[pscustomobject]@{ResultCode=$plan.search;Updates=@('a','b'|ForEach-Object{[pscustomobject]@{Identity=@{UpdateID=$_};EulaAccepted=$true;IsDownloaded=$false}})}
$s=[pscustomobject]@{}
$s|Add-Member ScriptMethod CreateUpdateDownloader {[pscustomobject]@{Updates=$null}|Add-Member -PassThru ScriptMethod Download {Get-Outcome download $this.Updates}}
$s|Add-Member ScriptMethod CreateUpdateInstaller {[pscustomobject]@{Updates=$null;IsBusy=$false;RebootRequiredBeforeInstallation=$plan.pending}|Add-Member -PassThru ScriptMethod Install {Get-Outcome install $this.Updates}}
"#;

    const NOT_DOWNLOADED: i32 = 0x8024_6007_u32 as i32;
    const INSTALLER_FAILED: i32 = 0x8024_200B_u32 as i32;

    fn install(ids: &str, plan: Value) -> std::result::Result<String, String> {
        powershell(&format!("{FAKE}{INSTALL}"), &[("MT_IDS", ids), ("MT_PLAN", &plan.to_string())])
            .map(|text| text.trim().to_string())
    }

    fn plan(download: Value, install: Value) -> Value {
        serde_json::json!({"search": 2, "pending": false, "reboot": false, "download": download, "install": install})
    }

    #[test]
    fn retries_failed_drivers() {
        let zero = serde_json::json!([0, 0, 0]);
        let late = serde_json::json!([NOT_DOWNLOADED, 0, 0]);
        // 처음에 내려받지 못해도 다시 받아 설치한다.
        let steps = plan(serde_json::json!({"a": late}), serde_json::json!({"a": zero}));
        assert_eq!(install("a", steps).as_deref(), Ok("0"));
        // 끝까지 실패하면 포괄 코드가 아니라 실제 원인을 알린다.
        let never = serde_json::json!([NOT_DOWNLOADED, NOT_DOWNLOADED, NOT_DOWNLOADED]);
        let steps = plan(serde_json::json!({"a": never}), serde_json::json!({"a": zero}));
        assert_eq!(install("a", steps).unwrap_err(), "0x80246007");
        let broken = serde_json::json!([INSTALLER_FAILED, INSTALLER_FAILED, INSTALLER_FAILED]);
        let steps = plan(serde_json::json!({"a": zero}), serde_json::json!({"a": broken}));
        assert_eq!(install("a", steps).unwrap_err(), "0x8024200B");
        // 모두 설치할 때 하나가 실패해도 나머지는 설치한다.
        let mut steps = plan(serde_json::json!({"a": never, "b": zero}), serde_json::json!({"a": zero, "b": zero}));
        steps["reboot"] = true.into();
        assert_eq!(install("", steps).as_deref(), Ok("1"));
    }

    #[test]
    fn skips_drivers_no_longer_offered() {
        let mut steps = plan(serde_json::json!({}), serde_json::json!({}));
        assert_eq!(install("gone", steps.clone()).as_deref(), Ok("0"));
        steps["search"] = 3.into();
        assert_eq!(install("gone", steps.clone()).unwrap_err(), "드라이버를 찾지 못했습니다.");
        steps["pending"] = true.into();
        assert_eq!(install("a", steps).unwrap_err(), "0x80240016");
    }

    #[test]
    fn explains_update_errors() {
        let error = explain_update("0x80246007");
        assert_eq!(error.code, "MT-3003 (0x80246007)");
        assert!(error.reason.contains("내려받지 못했습니다"));
        assert!(explain_update("0x8024200B").reason.contains("0x8024200B"));
        assert_eq!(explain_update("드라이버를 찾지 못했습니다.").code, "MT-3003");
    }
}
