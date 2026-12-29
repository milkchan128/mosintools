//! PC, 디스크, 드라이버 정보를 읽기만 한다.

use crate::tools::powershell_json;
use serde::{Deserialize, Serialize};
use serde_json::Value;

const PC: &str = r#"
$os=Get-CimInstance Win32_OperatingSystem
$reg=Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion'
$ram=@(Get-CimInstance Win32_PhysicalMemory)
$kind=@{24='DDR3';26='DDR4';34='DDR5';35='LPDDR5';30='LPDDR4'}[[int]($ram|Select-Object -First 1).SMBIOSMemoryType]
$gb=[math]::Round((($ram|Measure-Object Capacity -Sum).Sum)/1GB)
if(-not $gb){$gb=[math]::Round($os.TotalVisibleMemorySize/1MB)}
$secure=$false; try{$secure=[bool](Confirm-SecureBootUEFI)}catch{}
$gpu=@(Get-CimInstance Win32_VideoController | Where-Object {$_.PNPDeviceID -notlike 'ROOT*' -and $_.PNPDeviceID -notlike 'SWD*'} | ForEach-Object Name | Select-Object -Unique)
[pscustomobject]@{
 deviceName=$env:COMPUTERNAME
 windows=(($os.Caption -replace '^Microsoft ','')+' '+$reg.DisplayVersion).Trim()
 build="$($reg.CurrentBuild).$($reg.UBR)"
 license=$reg.EditionID
 arch=@{'AMD64'='x64';'ARM64'='ARM64';'x86'='x86'}["$((Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\Session Manager\Environment').PROCESSOR_ARCHITECTURE)"]
 processor=((Get-CimInstance Win32_Processor | Select-Object -First 1).Name -replace '\s+',' ').Trim()
 memory=("${gb}GB "+$kind).Trim()
 graphics=($gpu -join ', ')
 uefi=($env:firmware_type -eq 'UEFI')
 secureBoot=$secure
}|ConvertTo-Json -Compress
"#;

const DISKS: &str = r#"
# SSD/HDD 표시에만 쓴다. 안에서 난 예외는 SilentlyContinue로 막히지 않으므로 따로 잡는다.
$media=@{}; try{Get-PhysicalDisk -ErrorAction SilentlyContinue | ForEach-Object { $media["$($_.DeviceId)"]="$($_.MediaType)" }}catch{}
$types=@{'{c12a7328-f81f-11d2-ba4b-00a0c93ec93b}'='efi';'{e3c9e316-0b5c-4db8-817d-f92df00215ae}'='reserved';'{de94bba4-06d1-4d40-a16a-bfd50179d6ac}'='recovery';'{5808c8aa-7e8f-42e0-85d2-e1e90434cfb3}'='dynamic';'{af9b60a0-1431-4f62-bc68-3311714a69ad}'='dynamic'}
$out=foreach($d in (Get-Disk | Sort-Object Number)){
 $parts=foreach($p in (Get-Partition -DiskNumber $d.Number -ErrorAction SilentlyContinue | Sort-Object Offset)){
  $v=$p | Get-Volume -ErrorAction SilentlyContinue
  [pscustomobject]@{
   guid="$($p.Guid)"; kind="$($types["$($p.GptType)"])"; letter="$($p.DriveLetter)".Trim([char]0)
   label="$($v.FileSystemLabel)"; fileSystem="$($v.FileSystemType)"; size=[int64]$p.Size
   used=$(if($v.Size){[int64]($v.Size-$v.SizeRemaining)}else{0}); isBoot=[bool]$p.IsBoot; isSystem=[bool]$p.IsSystem
  }
 }
 [pscustomobject]@{
  guid="$($d.Guid)"; number=[int]$d.Number; name="$($d.FriendlyName)".Trim(); bus="$($d.BusType)"; media="$($media["$($d.Number)"])"
  style="$($d.PartitionStyle)"; size=[int64]$d.Size; offline=[bool]($d.IsOffline -or $d.IsReadOnly); partitions=@($parts)
 }
}
ConvertTo-Json -InputObject @($out) -Depth 5 -Compress
"#;

const DRIVERS: &str = r#"
$drivers=@(Get-CimInstance Win32_PnPSignedDriver | Where-Object {$_.InfName -like 'oem*' -and $_.DeviceName -and $_.DeviceID -notlike 'SWD\*' -and $_.DeviceID -notlike 'ROOT\*'} |
 Group-Object DeviceName | ForEach-Object { $g=$_.Group[0]; [pscustomobject]@{id="$($g.DeviceID)";name="$($g.DeviceName)";kind="$($g.DeviceClass)";provider="$($g.DriverProviderName)";version="$($g.DriverVersion)"} })
$unknown=@(Get-CimInstance Win32_PnPEntity | Where-Object {$_.ConfigManagerErrorCode -notin 0,22,45,$null} |
 ForEach-Object {[pscustomobject]@{id="$($_.DeviceID)";name=$(if($_.Name){"$($_.Name)"}else{''});hardwareId="$(@($_.HardwareID)[0])";problem=[int]$_.ConfigManagerErrorCode}})
[pscustomobject]@{drivers=$drivers;unknown=$unknown}|ConvertTo-Json -Depth 4 -Compress
"#;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PartInfo {
    pub guid: String,
    pub kind: String,
    pub letter: String,
    pub label: String,
    pub file_system: String,
    pub size: u64,
    pub used: u64,
    pub is_boot: bool,
    pub is_system: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiskInfo {
    pub guid: String,
    pub number: u32,
    pub name: String,
    pub bus: String,
    pub media: String,
    pub style: String,
    pub size: u64,
    pub offline: bool,
    pub partitions: Vec<PartInfo>,
    /// 설치할 수 없는 디스크라면 그 이유
    #[serde(default)]
    pub blocked: Option<String>,
}

impl DiskInfo {
    /// 지금 Windows가 있는 디스크인지
    pub fn is_current(&self) -> bool {
        self.partitions.iter().any(|p| p.is_boot)
    }

    fn reason(&self) -> Option<String> {
        let text = match self.bus.as_str() {
            "USB" | "SD" | "1394" | "iSCSI" => "분리할 수 있거나 네트워크로 연결된 디스크에는 설치할 수 없습니다.",
            "Storage Spaces" | "Spaces" => "저장소 공간으로 묶인 디스크에는 설치할 수 없습니다.",
            _ if self.offline => "오프라인이거나 읽기 전용인 디스크입니다.",
            _ if self.style != "GPT" => "GPT 방식 디스크에만 설치할 수 있습니다.",
            _ if self.partitions.iter().any(|p| p.kind == "dynamic") => "동적 디스크에는 설치할 수 없습니다.",
            // 지금 부팅에 쓰는 파티션이 든 다른 디스크를 지우면 PC가 켜지지 않는다.
            _ if !self.is_current() && self.partitions.iter().any(|p| p.is_system) => {
                "지금 Windows의 부팅 파일이 있는 디스크라서 지울 수 없습니다."
            }
            _ if self.size < 64 * 1024 * 1024 * 1024 => "용량이 64GB보다 작습니다.",
            _ => return None,
        };
        Some(text.into())
    }
}

pub fn pc() -> Result<Value, String> {
    powershell_json(PC, &[])
}

pub fn disks() -> Result<Vec<DiskInfo>, String> {
    let mut list: Vec<DiskInfo> = powershell_json(DISKS, &[])?;
    for disk in &mut list {
        disk.blocked = disk.reason();
    }
    Ok(list)
}

pub fn drivers() -> Result<Value, String> {
    powershell_json(DRIVERS, &[])
}

#[cfg(test)]
mod tests {
    use super::*;

    fn disk(bus: &str, style: &str, boot: bool, system: bool) -> DiskInfo {
        DiskInfo {
            guid: "{a}".into(),
            number: 0,
            name: "d".into(),
            bus: bus.into(),
            media: String::new(),
            style: style.into(),
            size: 500 << 30,
            offline: false,
            blocked: None,
            partitions: vec![PartInfo {
                guid: "{p}".into(),
                kind: String::new(),
                letter: "C".into(),
                label: String::new(),
                file_system: "NTFS".into(),
                size: 1,
                used: 0,
                is_boot: boot,
                is_system: system,
            }],
        }
    }

    /// 디스크 종류를 읽는 명령이 고장 난 PC에서도 디스크 목록은 읽어야 한다.
    #[test]
    fn reads_disks_without_media() {
        let script = format!("function Get-PhysicalDisk{{[CmdletBinding()]param() throw '잘못된 속성입니다.'}}\n{DISKS}");
        let list: Vec<DiskInfo> = powershell_json(&script, &[]).unwrap();
        assert!(list.iter().all(|d| d.media.is_empty()));
    }

    #[test]
    fn blocks_unsafe_disks() {
        assert!(disk("NVMe", "GPT", true, true).reason().is_none());
        assert!(disk("NVMe", "GPT", false, false).reason().is_none());
        assert!(disk("USB", "GPT", false, false).reason().is_some());
        assert!(disk("SATA", "MBR", true, true).reason().is_some());
        let mut dynamic = disk("SATA", "GPT", true, true);
        dynamic.partitions[0].kind = "dynamic".into();
        assert!(dynamic.reason().unwrap().contains("동적"));
        assert!(disk("SATA", "GPT", false, true).reason().unwrap().contains("부팅 파일"));
    }
}
