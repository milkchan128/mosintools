//! 새 Windows에서 이어서 하는 일과 Windows Update 드라이버

use crate::desktop;
use crate::packages::{wait_for_network, wait_online};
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
            let online = wait_for_network();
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

const INSTALL: &str = r#"
$ids=@($env:MT_IDS -split ','|Where-Object{$_})
$c=New-Object -ComObject Microsoft.Update.UpdateColl
foreach($u in $r.Updates){
 if(-not $ids.Count -or $ids -contains $u.Identity.UpdateID){if(-not $u.EulaAccepted){$u.AcceptEula()};[void]$c.Add($u)}
}
if(-not $c.Count){if($ids.Count){throw '드라이버를 찾지 못했습니다.'};'0';return}
$d=$s.CreateUpdateDownloader();$d.Updates=$c;[void]$d.Download()
$i=$s.CreateUpdateInstaller();$i.Updates=$c;$x=$i.Install()
if($x.ResultCode -notin 2,3){throw ('Windows Update 오류 0x{0:X8}' -f $x.HResult)}
[int]$x.RebootRequired
"#;

/// Windows Update에서 이 PC에 맞는 새 드라이버를 찾는다.
pub fn search_drivers() -> std::result::Result<Value, String> {
    powershell_json(&format!("{SEARCH}{LIST}"), &[])
}

/// 지정한 드라이버를 설치한다. 목록이 비어 있으면 찾은 것을 모두 설치한다. 재부팅이 필요하면 true다.
pub fn update_drivers(ids: &[String], report: &dyn Fn(f64)) -> Result<bool> {
    wait_online(Duration::from_secs(180))?;
    report(0.05);
    let text = powershell(&format!("{SEARCH}{INSTALL}"), &[("MT_IDS", &ids.join(","))]).map_err(|e| {
        fail(
            "MT-3003",
            format!("드라이버를 설치하지 못했습니다. ({e})"),
            "Windows 설정의 Windows Update에서 상태를 확인한 뒤 다시 시도해 주세요.",
        )
    })?;
    Ok(text.trim().ends_with('1'))
}
