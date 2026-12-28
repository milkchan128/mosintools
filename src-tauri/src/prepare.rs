//! 재부팅하기 전에 지금 Windows에서 하는 준비.
//! 여기서는 C: 크기를 줄여 임시 파티션을 만들 뿐, 자료를 지우지 않는다. 언제든 되돌릴 수 있다.

use crate::system::{self, DiskInfo};
use crate::tools::*;
use mosin_plan::*;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

const GB: u64 = 1 << 30;
const MB: u64 = 1 << 20;
const RETRY: &str = "다시 시도해 주세요. 계속되면 설정의 로그를 확인해 주세요.";
const RESTART: &str = "재설치를 취소하고 처음부터 다시 시작해 주세요.";

/// WinPE에서 실행할 설치 프로그램. 빌드할 때 앱 안에 넣는다.
const PE: &[u8] = include_bytes!(concat!(env!("CARGO_MANIFEST_DIR"), "/../target/release/mosin-pe.exe"));

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Request {
    pub iso_path: String,
    pub image_index: u32,
    pub windows_name: String,
    /// WinPE 화면에 쓸 앱의 언어
    pub language: String,
    pub disk_id: String,
    pub scope: Scope,
    pub keep_drivers: bool,
    pub layered_driver: Option<u8>,
    pub unattend_xml: String,
    /// 새 Windows의 앱이 이어받을 설정. 비밀번호는 들어 있지 않다.
    pub resume: Value,
}

/// 앱이 꺼져도 정리할 수 있게 파일로 남기는 정보
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Session {
    staging: Option<PartitionRef>,
    old_size: u64,
    entries: Vec<String>,
    setup_entry: String,
    iso_mounted: Option<String>,
    image_file: String,
    image_size: u64,
    /// 모든 준비가 끝났는지
    ready: bool,
}

static REQUEST: Mutex<Option<Request>> = Mutex::new(None);

fn session_file() -> PathBuf {
    data_dir().join("prepare.json")
}

fn load() -> Session {
    fs::read_to_string(session_file()).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
}

fn save(session: &Session) -> Result<()> {
    fs::write(session_file(), serde_json::to_vec_pretty(session).unwrap_or_default())
        .map_err(|e| fail("MT-1001", format!("진행 상태를 저장하지 못했습니다. ({e})"), RETRY))
}

/// 지난번에 준비만 하고 남은 파일이 있는지
pub fn has_leftover() -> bool {
    session_file().exists()
}

fn request() -> Result<Request> {
    let current = REQUEST.lock().unwrap().clone();
    current.ok_or_else(|| fail("MT-1000", "설치 설정을 찾지 못했습니다.", RESTART))
}

fn find_disk(id: &str) -> Result<(Vec<DiskInfo>, DiskInfo)> {
    let disks = system::disks().map_err(|e| fail("MT-1101", format!("디스크를 읽지 못했습니다. ({e})"), RETRY))?;
    let disk =
        disks.iter().find(|d| same_guid(&d.guid, id)).cloned().ok_or_else(|| {
            fail("MT-1102", "선택한 디스크를 찾지 못했습니다.", "디스크 단계에서 다시 선택해 주세요.")
        })?;
    if let Some(reason) = &disk.blocked {
        return Err(fail("MT-1103", reason.clone(), "다른 디스크를 선택해 주세요."));
    }
    Ok((disks, disk))
}

/// 설치할 때 함께 남겨 둔 MosinTools 설치 프로그램
fn own_installer() -> Result<PathBuf> {
    let path = std::env::current_exe().ok().and_then(|p| Some(p.parent()?.join("MosinTools-setup.exe")));
    path.filter(|p| p.is_file()).ok_or_else(|| {
        fail(
            "MT-1109",
            "새 Windows에 넣을 MosinTools 설치 파일이 없습니다.",
            "MosinTools를 다시 설치한 뒤 시도해 주세요.",
        )
    })
}

pub fn start(new: Request) {
    CANCEL.store(false, std::sync::atomic::Ordering::SeqCst);
    *REQUEST.lock().unwrap() = Some(new);
}

pub fn run_step(id: &str, report: &dyn Fn(f64)) -> Result<()> {
    check_cancel()?;
    let req = request()?;
    match id {
        "verify" => verify(&req, report),
        "copy-iso" => copy_iso(&req, report),
        "drivers" => drivers(&req, report),
        "environment" => environment(&req, report),
        "reboot" => boot_entry(&req, report),
        _ => Err(fail("MT-1002", "알 수 없는 작업입니다.", "")),
    }
}

// ── 1. 확인 ──

const STATUS: &str = "$b=@(Get-CimInstance Win32_Battery)
[pscustomobject]@{uefi=($env:firmware_type -eq 'UEFI');battery=[bool]($b|Where-Object BatteryStatus -eq 1);arch=$env:PROCESSOR_ARCHITECTURE}|ConvertTo-Json -Compress";

fn verify(req: &Request, report: &dyn Fn(f64)) -> Result<()> {
    if has_leftover() {
        cleanup().map_err(|e| fail("MT-1104", format!("이전에 준비한 파일을 정리하지 못했습니다. ({e})"), RETRY))?;
    }
    report(0.2);
    let status: Value = powershell_json(STATUS, &[])
        .map_err(|e| fail("MT-1105", format!("PC 상태를 확인하지 못했습니다. ({e})"), RETRY))?;
    if status["uefi"] != true {
        return Err(fail(
            "MT-1106",
            "이 PC는 레거시(BIOS) 방식으로 켜져 있습니다.",
            "UEFI 방식 PC에서만 USB 없이 설치할 수 있습니다.",
        ));
    }
    if status["arch"] != "AMD64" {
        return Err(fail("MT-1107", "64비트 인텔·AMD PC에서만 설치할 수 있습니다.", ""));
    }
    if status["battery"] == true {
        return Err(fail(
            "MT-1108",
            "배터리로 켜져 있습니다.",
            "설치 도중 꺼지지 않도록 충전기를 연결한 뒤 다시 시도해 주세요.",
        ));
    }
    own_installer()?;
    report(0.5);
    let (disks, target) = find_disk(&req.disk_id)?;
    if !disks.iter().any(|d| d.is_current() && d.style == "GPT") {
        return Err(fail("MT-1110", "지금 Windows가 있는 디스크가 GPT 방식이 아닙니다.", ""));
    }
    if req.scope == Scope::Windows && !target.is_current() {
        return Err(fail(
            "MT-1111",
            "이 디스크에는 지금 쓰는 Windows가 없습니다.",
            "디스크 단계에서 지울 범위를 다시 선택해 주세요.",
        ));
    }
    if !Path::new(&req.iso_path).is_file() {
        return Err(fail(
            "MT-1112",
            "ISO 파일을 찾지 못했습니다.",
            "옮겼다면 ISO 단계에서 다시 선택해 주세요. 네트워크 드라이브에 있다면 이 PC로 복사해 주세요.",
        ));
    }
    report(1.0);
    Ok(())
}

// ── 2. 설치 파일 복사 ──

const MOUNT_ISO: &str = r#"
$i=Get-DiskImage -ImagePath $env:MT_ISO
$was=[bool]$i.Attached
if(-not $was){Mount-DiskImage -ImagePath $env:MT_ISO -StorageType ISO -Access ReadOnly|Out-Null;$i=Get-DiskImage -ImagePath $env:MT_ISO}
$l=$null
for($n=0;$n -lt 20 -and -not $l;$n++){$l=($i|Get-Volume -ErrorAction SilentlyContinue).DriveLetter;if(-not $l){Start-Sleep -Milliseconds 250}}
[pscustomobject]@{was=$was;letter="$l";device="$($i.DevicePath)"}|ConvertTo-Json -Compress
"#;

/// ISO를 연다. 원래 열려 있던 ISO는 나중에 닫지 않는다.
fn mount_iso(path: &str, session: &mut Session) -> Result<PathBuf> {
    let value: Value = powershell_json(MOUNT_ISO, &[("MT_ISO", path)])
        .map_err(|e| fail("MT-1201", format!("ISO 파일을 열지 못했습니다. ({e})"), RETRY))?;
    if value["was"] != true {
        session.iso_mounted = Some(path.to_string());
        save(session)?;
    }
    let letter = value["letter"].as_str().unwrap_or_default();
    Ok(PathBuf::from(if letter.is_empty() {
        format!(r"{}\", value["device"].as_str().unwrap_or_default())
    } else {
        format!(r"{letter}:\")
    }))
}

fn unmount_iso(session: &mut Session) {
    if let Some(path) = session.iso_mounted.take() {
        let _ = powershell("Dismount-DiskImage -ImagePath $env:MT_ISO|Out-Null", &[("MT_ISO", &path)]);
        let _ = save(session);
    }
}

/// 끝까지 읽으며 해시를 구하고, `sink`가 있으면 그대로 쓴다.
fn hash_file(source: &Path, mut sink: Option<&mut File>, step: &mut dyn FnMut(u64)) -> Result<Vec<u8>> {
    let read_error = |e: std::io::Error| {
        fail(
            "MT-1202",
            format!("설치 파일을 읽는 중에 문제가 생겼습니다. ({e})"),
            "ISO가 있는 드라이브가 연결되어 있는지 확인한 뒤 다시 시도해 주세요.",
        )
    };
    let mut file = File::open(source).map_err(read_error)?;
    let mut buffer = vec![0u8; 4 * MB as usize];
    let mut hash = Sha256::new();
    loop {
        check_cancel()?;
        let n = file.read(&mut buffer).map_err(read_error)?;
        if n == 0 {
            return Ok(hash.finalize().to_vec());
        }
        hash.update(&buffer[..n]);
        if let Some(out) = sink.as_mut() {
            out.write_all(&buffer[..n])
                .map_err(|e| fail("MT-1203", format!("설치 파일을 저장하지 못했습니다. ({e})"), RETRY))?;
        }
        step(n as u64);
    }
}

/// 복사본을 다시 읽어 원본과 같은지 확인한다.
fn copy_verified(from: &Path, to: &Path, step: &mut dyn FnMut(u64)) -> Result<()> {
    let error = |e: std::io::Error| fail("MT-1203", format!("설치 파일을 저장하지 못했습니다. ({e})"), RETRY);
    let mut target = File::create(to).map_err(error)?;
    let original = hash_file(from, Some(&mut target), step)?;
    target.sync_all().map_err(error)?;
    drop(target);
    if hash_file(to, None, step)? != original {
        return Err(fail(
            "MT-1204",
            "복사한 설치 파일이 원본과 다릅니다.",
            "디스크 상태를 확인한 뒤 다시 시도해 주세요.",
        ));
    }
    Ok(())
}

const DRIVER_BYTES: &str = "$s=0
Get-WindowsDriver -Online|ForEach-Object{Split-Path $_.OriginalFileName}|Select-Object -Unique|ForEach-Object{
 $s+=(Get-ChildItem -LiteralPath $_ -Recurse -File -ErrorAction SilentlyContinue|Measure-Object Length -Sum).Sum}
[int64]$s";

/// 복사해 둘 드라이버의 크기. 확인하지 못하면 넉넉하게 잡는다.
fn driver_bytes() -> u64 {
    powershell(DRIVER_BYTES, &[]).ok().and_then(|t| t.trim().parse().ok()).unwrap_or(4 * GB)
}

const CREATE_STAGING: &str = r#"
$need=[int64]$env:MT_NEED
$c=Get-Partition -DriveLetter $env:SystemDrive.Substring(0,1)
$n=$c.DiskNumber
$disk=Get-Disk -Number $n
$free=(Get-Volume -Partition $c).SizeRemaining
if($free -lt $need+3GB){throw "SPACE:$([math]::Ceiling(($need+3GB)/1GB)):$([math]::Floor($free/1GB))"}
$end=[int64]($c.Offset+$c.Size)
$newEnd=[int64]([math]::Floor(($end-$need)/1MB)*1MB)
$min=(Get-PartitionSupportedSize -DiskNumber $n -PartitionNumber $c.PartitionNumber).SizeMin
if($newEnd-$c.Offset -lt $min){throw "SHRINK:$([math]::Ceiling($need/1GB))"}
$old=[int64]$c.Size
Resize-Partition -DiskNumber $n -PartitionNumber $c.PartitionNumber -Size ($newEnd-$c.Offset)
try{
 New-Partition -DiskNumber $n -Offset $newEnd -Size ([int64]([math]::Floor($end/1MB)*1MB-$newEnd)) -GptType '{ebd0a0a2-b9e5-4433-87c0-68b6b72699c7}'|Out-Null
 $p=Get-Partition -DiskNumber $n|Where-Object Offset -eq $newEnd
 $p|Format-Volume -FileSystem NTFS -NewFileSystemLabel MOSINTOOLS -Confirm:$false|Out-Null
 # 새 Windows가 이 파티션에 D:를 먼저 주면 원래 D:였던 드라이브의 문자가 밀린다.
 $p|Set-Partition -NoDefaultDriveLetter $true
}catch{
 $m=$_.Exception.Message
 Get-Partition -DiskNumber $n|Where-Object Offset -eq $newEnd|Remove-Partition -Confirm:$false
 Resize-Partition -DiskNumber $n -PartitionNumber $c.PartitionNumber -Size $old
 throw $m
}
[pscustomobject]@{disk="$($disk.Guid)";partition="$($p.Guid)";old=$old}|ConvertTo-Json -Compress
"#;

fn staging_error(e: String) -> TaskError {
    let part = |i: usize| e.split(':').nth(i).unwrap_or("?").to_string();
    if e.starts_with("SPACE:") {
        fail(
            "MT-1209",
            format!("C:에 빈 공간이 {}GB 필요한데 {}GB만 남아 있습니다.", part(1), part(2)),
            "필요 없는 파일을 지우거나 옮긴 뒤 다시 시도해 주세요.",
        )
    } else if e.starts_with("SHRINK:") {
        fail(
            "MT-1210",
            format!("C:에서 설치 파일을 둘 {}GB를 떼어 낼 수 없습니다.", part(1)),
            "옮길 수 없는 파일이 C: 끝에 있습니다. 최대 절전 모드를 끄고 재부팅한 뒤 다시 시도해 주세요.",
        )
    } else {
        fail("MT-1211", format!("임시 파티션을 만들지 못했습니다. ({e})"), RETRY)
    }
}

const STAGE_LETTER: &str = r#"
$d=Get-Disk|Where-Object Guid -eq $env:MT_DISK
$p=Get-Partition -DiskNumber $d.Number|Where-Object Guid -eq $env:MT_PART
if(-not $p){throw '임시 파티션을 찾지 못했습니다.'}
if([int][char]$p.DriveLetter){$l=$p.DriveLetter}else{
 $l=90..69|ForEach-Object{[char]$_}|Where-Object{-not(Get-PSDrive -Name $_ -ErrorAction SilentlyContinue) -and -not(Test-Path "${_}:\")}|Select-Object -First 1
 $p|Add-PartitionAccessPath -AccessPath "${l}:\"
}
"$l"
"#;

/// 임시 파티션의 최상위 경로. 드라이브 문자가 없으면 붙인다.
fn stage_root(session: &Session) -> Result<PathBuf> {
    let staging = session.staging.as_ref().ok_or_else(|| fail("MT-1205", "임시 파티션이 없습니다.", RESTART))?;
    let letter = powershell(STAGE_LETTER, &[("MT_DISK", &staging.disk), ("MT_PART", &staging.partition)])
        .map_err(|e| fail("MT-1206", format!("임시 파티션을 열지 못했습니다. ({e})"), RETRY))?;
    Ok(PathBuf::from(format!(r"{}:\", letter.trim())))
}

fn copy_iso(req: &Request, report: &dyn Fn(f64)) -> Result<()> {
    let mut session = load();
    let result = copy_iso_files(req, &mut session, report);
    unmount_iso(&mut session);
    result
}

fn copy_iso_files(req: &Request, session: &mut Session, report: &dyn Fn(f64)) -> Result<()> {
    let iso = mount_iso(&req.iso_path, session)?;
    let image = ["install.wim", "install.esd"].into_iter().find(|n| iso.join("sources").join(n).is_file()).ok_or_else(
        || {
            fail(
                "MT-1207",
                "ISO에서 지원하는 Windows 이미지를 찾지 못했습니다.",
                "install.wim이나 install.esd가 든 ISO를 선택해 주세요.",
            )
        },
    )?;
    let files = [
        (iso.join("sources").join(image), image),
        (iso.join(r"sources\boot.wim"), "boot.wim"),
        (iso.join(r"boot\boot.sdi"), "boot.sdi"),
    ];
    let mut total = 0;
    for (path, name) in &files {
        total += fs::metadata(path)
            .map_err(|e| fail("MT-1208", format!("ISO에 {name} 파일이 없습니다. ({e})"), "다른 ISO를 선택해 주세요."))?
            .len();
    }

    if session.staging.is_none() {
        // 드라이버와 설치 환경을 고칠 때 쓸 여유 공간까지 잡는다.
        let drivers = if req.keep_drivers { driver_bytes() } else { GB / 2 };
        check_cancel()?;
        let need = total + drivers + drivers / 5 + 4 * GB;
        let made: Value = powershell_json(CREATE_STAGING, &[("MT_NEED", &need.to_string())]).map_err(staging_error)?;
        let text = |key: &str| made[key].as_str().unwrap_or_default().to_string();
        session.staging = Some(PartitionRef { disk: text("disk"), partition: text("partition") });
        session.old_size = made["old"].as_u64().unwrap_or(0);
        save(session)?;
    }

    let stage = stage_root(session)?.join(STAGE_DIR);
    fs::create_dir_all(&stage).map_err(|e| fail("MT-1212", format!("임시 폴더를 만들지 못했습니다. ({e})"), RETRY))?;
    // 계정 비밀번호가 든 파일이 들어가므로 관리자만 열 수 있게 한다.
    let folder = stage.to_string_lossy().into_owned();
    run("icacls.exe", &[&folder, "/inheritance:r", "/grant", "*S-1-5-32-544:(OI)(CI)F", "*S-1-5-18:(OI)(CI)F"])
        .map_err(|e| fail("MT-1213", format!("임시 폴더를 보호하지 못했습니다. ({e})"), RETRY))?;

    let mut done = 0u64;
    let mut step = |n: u64| {
        done += n;
        report(done as f64 / (total * 2) as f64);
    };
    for (from, name) in &files {
        copy_verified(from, &stage.join(name), &mut step)?;
    }
    session.image_file = image.into();
    session.image_size = fs::metadata(stage.join(image)).map(|m| m.len()).unwrap_or(0);
    save(session)
}

// ── 3. 드라이버 ──

const STORAGE_DRIVERS: &str = "Get-CimInstance Win32_PnPSignedDriver|
 Where-Object{$_.DeviceClass -in 'SCSIADAPTER','HDC' -and $_.InfName -like 'oem*.inf'}|ForEach-Object InfName|Select-Object -Unique";

fn windows_dir() -> PathBuf {
    PathBuf::from(std::env::var("windir").unwrap_or_else(|_| r"C:\Windows".into()))
}

fn fresh_dir(dir: &Path) -> Result<String> {
    let _ = fs::remove_dir_all(dir);
    fs::create_dir_all(dir).map_err(|e| fail("MT-1301", format!("폴더를 만들지 못했습니다. ({e})"), RETRY))?;
    Ok(dir.to_string_lossy().into_owned())
}

/// 따로 설치한 드라이버가 하나라도 있는지. 없으면 pnputil이 오류로 끝나므로 먼저 확인한다.
fn has_extra_drivers() -> bool {
    fs::read_dir(windows_dir().join("INF")).is_ok_and(|entries| {
        entries.flatten().any(|e| {
            let name = e.file_name().to_string_lossy().to_ascii_lowercase();
            name.starts_with("oem") && name.ends_with(".inf")
        })
    })
}

fn drivers(req: &Request, report: &dyn Fn(f64)) -> Result<()> {
    let stage = stage_root(&load())?.join(STAGE_DIR);

    // 저장 장치 드라이버가 없으면 WinPE와 새 Windows가 디스크를 보지 못하는 PC가 있다.
    let boot = fresh_dir(&stage.join(BOOT_DRIVERS_DIR))?;
    let list = powershell(STORAGE_DRIVERS, &[])
        .map_err(|e| fail("MT-1302", format!("저장 장치 드라이버를 확인하지 못했습니다. ({e})"), RETRY))?;
    for inf in list.split_whitespace() {
        run("pnputil.exe", &["/export-driver", inf, &boot])
            .map_err(|e| fail("MT-1303", format!("저장 장치 드라이버를 복사하지 못했습니다. ({e})"), RETRY))?;
    }
    report(0.2);

    let all = fresh_dir(&stage.join(DRIVERS_DIR))?;
    if req.keep_drivers && has_extra_drivers() {
        let output = run_with("pnputil.exe", &["/export-driver", "*", &all], &[], true, &mut |_| {});
        check_cancel()?;
        let copied = fs::read_dir(&all).is_ok_and(|mut d| d.next().is_some());
        if !copied || output.is_err() {
            return Err(fail("MT-1304", "지금 쓰는 드라이버를 복사하지 못했습니다.", RETRY));
        }
    }
    report(1.0);
    Ok(())
}

// ── 4. 설치 환경 ──

/// WIM 머리글에 적힌, 부팅할 때 쓰는 이미지 번호
fn boot_index(head: &[u8]) -> Option<u32> {
    let index = u32::from_le_bytes(head.get(120..124)?.try_into().ok()?);
    (head.starts_with(b"MSWIM") && index > 0).then_some(index)
}

fn environment(req: &Request, report: &dyn Fn(f64)) -> Result<()> {
    let stage = stage_root(&load())?.join(STAGE_DIR);
    let mount = stage.join("mount");
    discard_mount(&mount);
    let result = customize(&req.language, &stage, &mount, report);
    if result.is_err() {
        discard_mount(&mount);
        return result;
    }
    let _ = fs::remove_dir(&mount);
    write_payload(req, &stage)?;
    report(1.0);
    Ok(())
}

fn dism(args: &[&str], report: &dyn Fn(f64)) -> Result<()> {
    let output = run_with("dism.exe", args, &[], true, &mut |text| {
        if let Some(p) = percent(text) {
            report(p);
        }
    });
    check_cancel()?;
    let detail = match output {
        Ok(o) if o.code == 0 => return Ok(()),
        Ok(o) => format!("DISM {:#x}", o.code),
        Err(e) => e,
    };
    Err(fail("MT-1404", format!("설치 환경을 준비하지 못했습니다. ({detail})"), RETRY))
}

/// ISO의 WinPE가 켜지면 Windows 설치 화면 대신 MosinTools를 실행하게 바꾼다.
fn customize(language: &str, stage: &Path, mount: &Path, report: &dyn Fn(f64)) -> Result<()> {
    let put = |e: std::io::Error| fail("MT-1405", format!("설치 환경에 파일을 넣지 못했습니다. ({e})"), RETRY);
    let wim = stage.join("boot.wim");
    let mut head = [0u8; 124];
    File::open(&wim).and_then(|mut f| f.read_exact(&mut head)).map_err(put)?;
    let index = boot_index(&head).ok_or_else(|| {
        fail("MT-1402", "부팅할 수 있는 WinPE가 아닙니다.", "Microsoft에서 받은 ISO를 사용해 주세요.")
    })?;
    let mount_arg = format!("/MountDir:{}", mount.display());
    let scratch = format!("/ScratchDir:{}", fresh_dir(&stage.join("scratch"))?);
    fresh_dir(mount)?;

    let image = format!("/ImageFile:{}", wim.display());
    dism(&["/English", "/Mount-Image", &image, &format!("/Index:{index}"), &mount_arg, &scratch], &|p| {
        report(p * 0.4)
    })?;

    let system32 = mount.join(r"Windows\System32");
    fs::write(system32.join("mosin-pe.exe"), PE).map_err(put)?;
    fs::write(
        system32.join("winpeshl.ini"),
        "[LaunchApps]\r\n%SYSTEMROOT%\\System32\\wpeinit.exe\r\n%SYSTEMROOT%\\System32\\mosin-pe.exe\r\n",
    )
    .map_err(put)?;
    fs::write(system32.join(LANGUAGE_FILE), language).map_err(put)?;
    // 앱과 언어가 다른 ISO의 WinPE에는 그 언어의 글꼴이 없다.
    for font in font_files(language) {
        let source = windows_dir().join("Fonts").join(font);
        let target = mount.join(r"Windows\Fonts").join(font);
        if !target.exists() && source.is_file() {
            fs::copy(source, target).map_err(put)?;
        }
    }
    let boot_drivers = stage.join(BOOT_DRIVERS_DIR);
    if fs::read_dir(&boot_drivers).is_ok_and(|mut d| d.next().is_some()) {
        let offline = format!("/Image:{}", mount.display());
        let source = format!("/Driver:{}", boot_drivers.display());
        dism(&["/English", &offline, "/Add-Driver", &source, "/Recurse", &scratch], &|p| report(0.4 + p * 0.1))?;
    }
    dism(&["/English", "/Unmount-Image", &mount_arg, "/Commit", &scratch], &|p| report(0.5 + p * 0.45))
}

fn discard_mount(mount: &Path) {
    if mount.join("Windows").exists() {
        let target = format!("/MountDir:{}", mount.display());
        let _ = run("dism.exe", &["/English", "/Unmount-Image", &target, "/Discard"]);
    }
}

/// 새 Windows로 옮길 응답 파일과 이어하기 정보
fn write_payload(req: &Request, stage: &Path) -> Result<()> {
    let error = |e: std::io::Error| fail("MT-1406", format!("설정 파일을 만들지 못했습니다. ({e})"), RETRY);
    let payload = stage.join(PAYLOAD_DIR);
    let _ = fs::remove_dir_all(&payload);
    let panther = payload.join(r"Windows\Panther");
    let handoff = payload.join(HANDOFF_DIR);
    fs::create_dir_all(&panther).map_err(error)?;
    fs::create_dir_all(&handoff).map_err(error)?;
    fs::write(panther.join("unattend.xml"), &req.unattend_xml).map_err(error)?;
    fs::copy(own_installer()?, handoff.join("MosinTools-setup.exe")).map_err(error)?;
    crate::telemetry::hand_over(&handoff);
    let staging = load().staging;
    let disks = system::disks().map_err(|e| fail("MT-1101", format!("디스크를 읽지 못했습니다. ({e})"), RETRY))?;
    let resume = serde_json::json!({
        "windowsName": req.windows_name,
        "letters": drive_letters(&disks, staging.as_ref()),
        "staging": staging,
        "config": req.resume,
    });
    fs::write(handoff.join("resume.json"), serde_json::to_vec_pretty(&resume).unwrap_or_default()).map_err(error)
}

/// 새 Windows에서 그대로 쓸 드라이브 문자. C:와 임시 파티션은 뺀다.
fn drive_letters(disks: &[DiskInfo], staging: Option<&PartitionRef>) -> Vec<DriveLetter> {
    let is_staging = |guid: &str| staging.is_some_and(|s| same_guid(&s.partition, guid));
    disks
        .iter()
        .flat_map(|d| &d.partitions)
        .filter(|p| !p.is_boot && !p.letter.is_empty() && !p.guid.is_empty() && !is_staging(&p.guid))
        .map(|p| DriveLetter { partition: p.guid.clone(), letter: p.letter.clone() })
        .collect()
}

// ── 5. 부팅 항목 ──

fn bcd(args: &[&str]) -> Result<String> {
    run("bcdedit.exe", args).map_err(|e| fail("MT-1501", format!("부팅 항목을 만들지 못했습니다. ({e})"), RETRY))
}

fn delete_entries(session: &mut Session) {
    for entry in std::mem::take(&mut session.entries) {
        let _ = run("bcdedit.exe", &["/delete", &entry, "/f"]);
    }
}

/// 부팅 항목을 만들고 바로 기록해 두어, 중간에 멈춰도 지울 수 있게 한다.
fn create_entry(session: &mut Session, args: &[&str]) -> Result<String> {
    let guid = first_guid(&bcd(args)?).ok_or_else(|| fail("MT-1502", "부팅 항목을 확인하지 못했습니다.", RETRY))?;
    session.entries.push(guid.clone());
    save(session)?;
    Ok(guid)
}

fn boot_entry(req: &Request, report: &dyn Fn(f64)) -> Result<()> {
    let mut session = load();
    let root = stage_root(&session)?;
    let drive = root.to_string_lossy().trim_end_matches('\\').to_string();
    delete_entries(&mut session);

    let device = create_entry(&mut session, &["/create", "/d", "MosinTools", "/device"])?;
    let setup = create_entry(&mut session, &["/create", "/d", "MosinTools", "/application", "osloader"])?;
    bcd(&["/set", &device, "ramdisksdidevice", &format!("partition={drive}")])?;
    bcd(&["/set", &device, "ramdisksdipath", &format!(r"\{STAGE_DIR}\boot.sdi")])?;
    let ramdisk = format!(r"ramdisk=[{drive}]\{STAGE_DIR}\boot.wim,{device}");
    for (name, value) in [
        ("device", ramdisk.as_str()),
        ("osdevice", ramdisk.as_str()),
        ("path", r"\Windows\System32\Boot\winload.efi"),
        ("systemroot", r"\Windows"),
        ("detecthal", "yes"),
        ("winpe", "yes"),
    ] {
        bcd(&["/set", &setup, name, value])?;
    }
    report(0.5);

    let plan = make_plan(req, &session, &setup)?;
    fs::write(root.join(STAGE_DIR).join(PLAN_FILE), serde_json::to_vec_pretty(&plan).unwrap_or_default())
        .map_err(|e| fail("MT-1505", format!("설치 계획을 저장하지 못했습니다. ({e})"), RETRY))?;
    session.setup_entry = setup;
    session.ready = true;
    save(&session)?;
    report(1.0);
    Ok(())
}

fn make_plan(req: &Request, session: &Session, setup: &str) -> Result<Plan> {
    // 준비하는 동안 바뀌었을 수 있으므로 디스크를 다시 읽는다.
    let (disks, target) = find_disk(&req.disk_id)?;
    let windows = target.partitions.iter().find(|p| p.is_boot);
    if req.scope == Scope::Windows && windows.is_none() {
        return Err(fail("MT-1504", "지울 Windows 파티션을 찾지 못했습니다.", RESTART));
    }
    let esp = if target.is_current() {
        let found = disks.iter().find_map(|d| {
            let part = d.partitions.iter().find(|p| p.is_system)?;
            Some(PartitionRef { disk: d.guid.clone(), partition: part.guid.clone() })
        });
        Some(found.ok_or_else(|| fail("MT-1503", "부팅 파티션을 찾지 못했습니다.", RETRY))?)
    } else {
        None
    };
    Ok(Plan {
        version: PLAN_VERSION,
        windows_name: req.windows_name.clone(),
        image_file: session.image_file.clone(),
        image_index: req.image_index,
        scope: req.scope,
        target_disk: target.guid.clone(),
        target_partition: windows.filter(|_| req.scope == Scope::Windows).map(|p| p.guid.clone()),
        target_size: windows.map_or(0, |p| p.size),
        esp,
        staging: session.staging.clone().ok_or_else(|| fail("MT-1205", "임시 파티션이 없습니다.", RESTART))?,
        setup_entry: setup.to_string(),
        old_entry: run("bcdedit.exe", &["/enum", "{current}", "/v"]).ok().and_then(|t| first_guid(&t)),
        layered_driver: req.layered_driver,
    })
}

// ── 취소와 재부팅 ──

const REMOVE_STAGING: &str = r#"
$d=Get-Disk|Where-Object Guid -eq $env:MT_DISK
if(-not $d){return}
$p=Get-Partition -DiskNumber $d.Number|Where-Object Guid -eq $env:MT_PART
if(-not $p){return}
$label=($p|Get-Volume).FileSystemLabel
if($label -and $label -ne 'MOSINTOOLS'){throw '임시 파티션이 아닌 것 같아 지우지 않았습니다.'}
$off=[int64]$p.Offset
$p|Remove-Partition -Confirm:$false
$prev=Get-Partition -DiskNumber $d.Number|Where-Object{[math]::Abs($_.Offset+$_.Size-$off) -le 2MB}|Select-Object -First 1
if($prev){
 $max=[int64](Get-PartitionSupportedSize -DiskNumber $d.Number -PartitionNumber $prev.PartitionNumber).SizeMax
 $old=[int64]$env:MT_OLD
 if($old -gt 0 -and $old -lt $max){$max=$old}
 if($max -gt $prev.Size){Resize-Partition -DiskNumber $d.Number -PartitionNumber $prev.PartitionNumber -Size $max}
}
"#;

/// 임시 파티션을 지우고 앞 파티션을 넓힌다. `old_size`가 0이면 최대로 넓힌다.
pub fn remove_staging(staging: &PartitionRef, old_size: u64) -> std::result::Result<(), String> {
    let old = old_size.to_string();
    let env = [("MT_DISK", staging.disk.as_str()), ("MT_PART", staging.partition.as_str()), ("MT_OLD", old.as_str())];
    powershell(REMOVE_STAGING, &env).map(|_| ())
}

/// 준비한 것을 모두 되돌린다.
pub fn cleanup() -> std::result::Result<(), String> {
    let mut session = load();
    unmount_iso(&mut session);
    let _ = run("bcdedit.exe", &["/deletevalue", "{bootmgr}", "bootsequence"]);
    delete_entries(&mut session);
    if let Some(staging) = session.staging.clone() {
        if let Ok(root) = stage_root(&session) {
            discard_mount(&root.join(STAGE_DIR).join("mount"));
        }
        remove_staging(&staging, session.old_size)?;
    }
    let _ = fs::remove_file(session_file());
    Ok(())
}

const SUSPEND_BITLOCKER: &str = "$v=Get-CimInstance -Namespace root/cimv2/Security/MicrosoftVolumeEncryption -ClassName Win32_EncryptableVolume|Where-Object DriveLetter -eq $env:SystemDrive
if($v.ProtectionStatus -eq 1){& manage-bde.exe -protectors -disable $env:SystemDrive -RebootCount 1|Out-Null}";

/// 다음 부팅 한 번만 설치 환경으로 켜지게 하고 재부팅한다.
/// 이 함수를 부르기 전에는 PC를 다시 켜도 원래 Windows가 그대로 켜진다.
pub fn reboot_to_install() -> Result<()> {
    let session = load();
    let stage = stage_root(&session)?.join(STAGE_DIR);
    let intact = session.ready
        && stage.join(PLAN_FILE).is_file()
        && stage.join("boot.wim").is_file()
        && fs::metadata(stage.join(&session.image_file)).is_ok_and(|m| m.len() == session.image_size);
    if !intact {
        return Err(fail("MT-1601", "준비한 설치 파일이 온전하지 않습니다.", RESTART));
    }
    // 부팅 설정이 바뀌면 BitLocker가 복구 키를 물을 수 있어 재부팅 한 번 동안만 보호를 멈춘다.
    let _ = powershell(SUSPEND_BITLOCKER, &[]);
    run("bcdedit.exe", &["/bootsequence", &session.setup_entry])
        .map_err(|e| fail("MT-1602", format!("재부팅 설정을 바꾸지 못했습니다. ({e})"), RETRY))?;
    restart().inspect_err(|_| {
        let _ = run("bcdedit.exe", &["/deletevalue", "{bootmgr}", "bootsequence"]);
    })
}

pub fn restart() -> Result<()> {
    run("shutdown.exe", &["/r", "/f", "/t", "1"])
        .map(|_| ())
        .map_err(|e| fail("MT-1603", format!("재부팅하지 못했습니다. ({e})"), "시작 메뉴에서 직접 재부팅해 주세요."))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_boot_index() {
        let mut head = vec![0u8; 124];
        head[..5].copy_from_slice(b"MSWIM");
        assert_eq!(boot_index(&head), None);
        head[120] = 2;
        assert_eq!(boot_index(&head), Some(2));
        assert_eq!(boot_index(&head[..100]), None);
    }

    #[test]
    fn explains_space_errors() {
        assert!(staging_error("SPACE:15:4".into()).reason.contains("15GB 필요한데 4GB"));
        assert_eq!(staging_error("SHRINK:12".into()).code, "MT-1210");
        assert_eq!(staging_error("기타".into()).code, "MT-1211");
    }

    #[test]
    fn copy_is_verified() {
        let dir = std::env::temp_dir().join(format!("mosin-copy-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let (from, to) = (dir.join("a"), dir.join("b"));
        fs::write(&from, vec![7u8; 5 * MB as usize + 3]).unwrap();
        let mut moved = 0;
        copy_verified(&from, &to, &mut |n| moved += n).unwrap();
        assert_eq!(fs::read(&to).unwrap(), fs::read(&from).unwrap());
        assert_eq!(moved, 2 * (5 * MB + 3));
        fs::remove_dir_all(&dir).unwrap();
    }
}
