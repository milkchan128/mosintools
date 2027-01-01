//! Wi-Fi 검색과 연결. netsh 출력은 언어마다 달라 WLAN API를 직접 부른다.

use crate::tools::{data_dir, fail, powershell, Result};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::ffi::c_void;
use std::fs;
use std::ptr::{null, null_mut};
use std::sync::mpsc::{channel, Sender};
use std::time::Duration;
use windows_sys::core::GUID;
use windows_sys::Win32::Foundation::{ERROR_ACCESS_DENIED, HANDLE};
use windows_sys::Win32::Globalization::{MultiByteToWideChar, CP_ACP};
use windows_sys::Win32::NetworkManagement::WiFi::*;

const RETRY: &str = "다시 시도해 주세요. 계속되면 랜선이나 휴대폰 USB 테더링을 연결해 주세요.";

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Security {
    Open,
    /// 비밀번호 없이 암호화하는 연결
    Owe,
    Wep,
    Wpa,
    Wpa2,
    Wpa3,
    /// 회사나 학교 계정이 필요해 여기서는 연결할 수 없다.
    Enterprise,
}

#[derive(Debug, Clone, Serialize)]
pub struct Network {
    /// SSID 바이트. UTF-8이 아닌 이름도 그대로 연결할 수 있게 16진수로 주고받는다.
    pub id: String,
    pub name: String,
    pub signal: u32,
    pub security: Security,
    pub connected: bool,
}

#[derive(Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiList {
    /// Wi-Fi 장치가 있고 드라이버가 설치되어 있는지
    pub adapter: bool,
    /// 위치 권한이 꺼져 있어 Windows가 목록을 주지 않는 상태
    pub denied: bool,
    /// 비행기 모드나 노트북 스위치로 무선이 꺼진 상태
    pub radio_off: bool,
    pub networks: Vec<Network>,
}

fn wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain([0]).collect()
}

struct Client(HANDLE);

impl Client {
    fn open() -> Option<Self> {
        let (mut version, mut handle) = (0, null_mut());
        let code = unsafe { WlanOpenHandle(2, null(), &mut version, &mut handle) };
        (code == 0).then_some(Self(handle))
    }

    fn interfaces(&self) -> Vec<GUID> {
        let mut list = null_mut();
        unsafe {
            if WlanEnumInterfaces(self.0, null(), &mut list) != 0 || list.is_null() {
                return vec![];
            }
            let count = (*list).dwNumberOfItems as usize;
            let first = (*list).InterfaceInfo.as_ptr();
            let found = (0..count).map(|i| (*first.add(i)).InterfaceGuid).collect();
            WlanFreeMemory(list as *const c_void);
            found
        }
    }

    /// 꺼 둔 무선을 켠다. 장치 스위치로 꺼져 있어 켤 수 없으면 false다.
    fn turn_on(&self, interface: &GUID) -> bool {
        let (mut size, mut data) = (0, null_mut());
        unsafe {
            if WlanQueryInterface(
                self.0,
                interface,
                wlan_intf_opcode_radio_state,
                null(),
                &mut size,
                &mut data,
                null_mut(),
            ) != 0
            {
                return true;
            }
            let state = data as *const WLAN_RADIO_STATE;
            let count = ((*state).dwNumberOfPhys as usize).min(64);
            let radios: Vec<_> = (&(*state).PhyRadioState)[..count].to_vec();
            WlanFreeMemory(data);
            for radio in radios.iter().filter(|r| r.dot11SoftwareRadioState == dot11_radio_state_off) {
                let on = WLAN_PHY_RADIO_STATE { dot11SoftwareRadioState: dot11_radio_state_on, ..*radio };
                WlanSetInterface(
                    self.0,
                    interface,
                    wlan_intf_opcode_radio_state,
                    size_of_val(&on) as u32,
                    &on as *const _ as *const c_void,
                    null(),
                );
            }
            radios.is_empty() || radios.iter().any(|r| r.dot11HardwareRadioState != dot11_radio_state_off)
        }
    }

    fn networks(&self, interface: &GUID) -> std::result::Result<Vec<Network>, u32> {
        let mut list = null_mut();
        unsafe {
            let code = WlanGetAvailableNetworkList(self.0, interface, 0, null(), &mut list);
            if code != 0 {
                return Err(code);
            }
            let count = (*list).dwNumberOfItems as usize;
            let first = (*list).Network.as_ptr();
            let found = (0..count).filter_map(|i| network(&*first.add(i))).collect();
            WlanFreeMemory(list as *const c_void);
            Ok(found)
        }
    }
}

impl Drop for Client {
    fn drop(&mut self) {
        unsafe { WlanCloseHandle(self.0, null()) };
    }
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02X}")).collect()
}

fn from_hex(text: &str) -> Option<Vec<u8>> {
    let valid = !text.is_empty() && text.len().is_multiple_of(2) && text.len() <= 64 && text.is_ascii();
    valid.then(|| (0..text.len()).step_by(2).map(|i| u8::from_str_radix(&text[i..i + 2], 16).ok()).collect())?
}

/// 예전 공유기는 이름을 EUC-KR로 보내기도 한다.
fn decode(bytes: &[u8]) -> String {
    if let Ok(text) = std::str::from_utf8(bytes) {
        return text.to_string();
    }
    let mut out = [0u16; 64];
    let n = unsafe { MultiByteToWideChar(CP_ACP, 0, bytes.as_ptr(), bytes.len() as i32, out.as_mut_ptr(), 64) };
    String::from_utf16_lossy(&out[..n.max(0) as usize])
}

fn security(auth: DOT11_AUTH_ALGORITHM, secured: bool) -> Security {
    match auth {
        DOT11_AUTH_ALGO_OWE => Security::Owe,
        DOT11_AUTH_ALGO_80211_OPEN if !secured => Security::Open,
        DOT11_AUTH_ALGO_80211_OPEN | DOT11_AUTH_ALGO_80211_SHARED_KEY => Security::Wep,
        DOT11_AUTH_ALGO_WPA_PSK => Security::Wpa,
        DOT11_AUTH_ALGO_RSNA_PSK => Security::Wpa2,
        DOT11_AUTH_ALGO_WPA3_SAE => Security::Wpa3,
        _ => Security::Enterprise,
    }
}

fn network(raw: &WLAN_AVAILABLE_NETWORK) -> Option<Network> {
    let ssid = &raw.dot11Ssid.ucSSID[..(raw.dot11Ssid.uSSIDLength as usize).min(32)];
    // 이름을 숨긴 공유기는 직접 입력해야 연결할 수 있다.
    if ssid.iter().all(|b| *b == 0) {
        return None;
    }
    Some(Network {
        id: hex(ssid),
        name: decode(ssid),
        signal: raw.wlanSignalQuality,
        security: security(raw.dot11DefaultAuthAlgorithm, raw.bSecurityEnabled != 0),
        connected: raw.dwFlags & WLAN_AVAILABLE_NETWORK_CONNECTED != 0,
    })
}

/// 같은 이름은 신호가 가장 센 것 하나만 남긴다.
fn tidy(networks: Vec<Network>) -> Vec<Network> {
    let mut best: HashMap<String, Network> = HashMap::new();
    for n in networks {
        match best.get_mut(&n.id) {
            Some(old) => {
                let connected = old.connected || n.connected;
                if n.signal > old.signal {
                    *old = n;
                }
                old.connected = connected;
            }
            None => {
                best.insert(n.id.clone(), n);
            }
        }
    }
    let mut list: Vec<_> = best.into_values().collect();
    list.sort_by(|a, b| (b.connected, b.signal, &a.name).cmp(&(a.connected, a.signal, &b.name)));
    list
}

/// 주변 Wi-Fi를 찾는다. 검색에 몇 초 걸린다.
pub fn list() -> WifiList {
    let mut result = WifiList::default();
    let Some(client) = Client::open() else { return result };
    let interfaces = client.interfaces();
    result.adapter = !interfaces.is_empty();
    result.radio_off = result.adapter && !interfaces.iter().any(|i| client.turn_on(i));
    if !result.adapter || result.radio_off {
        return result;
    }
    for interface in &interfaces {
        unsafe { WlanScan(client.0, interface, null(), null(), null()) };
    }
    std::thread::sleep(Duration::from_secs(4));
    let mut found = vec![];
    for interface in &interfaces {
        match client.networks(interface) {
            Ok(networks) => found.extend(networks),
            Err(code) => result.denied |= code == ERROR_ACCESS_DENIED,
        }
    }
    result.networks = tidy(found);
    result
}

/* ── 연결 ── */

fn escape(text: &str) -> String {
    text.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;").replace('\'', "&apos;")
}

/// 비밀번호 형식이 보안 방식에 맞는지 확인한다.
fn check_password(security: Security, password: &str) -> Result<()> {
    let n = password.len();
    let is_hex = password.bytes().all(|b| b.is_ascii_hexdigit());
    let printable = password.bytes().all(|b| (0x20..0x7f).contains(&b));
    let ok = match security {
        Security::Open | Security::Owe => true,
        Security::Wep => printable && (n == 5 || n == 13 || (is_hex && (n == 10 || n == 26))),
        Security::Wpa | Security::Wpa2 | Security::Wpa3 => printable && ((8..=63).contains(&n) || (n == 64 && is_hex)),
        Security::Enterprise => {
            return Err(fail(
                "MT-2202",
                "회사나 학교 계정이 필요한 Wi-Fi입니다.",
                "여기서는 연결할 수 없습니다. 다른 Wi-Fi를 고르거나 랜선을 연결해 주세요.",
            ))
        }
    };
    ok.then_some(()).ok_or_else(|| {
        fail("MT-2201", "비밀번호 형식이 맞지 않습니다.", "영문과 숫자로 된 8자 이상의 비밀번호인지 확인해 주세요.")
    })
}

fn profile_xml(name: &str, ssid: &[u8], security: Security, password: &str, hidden: bool) -> String {
    let (auth, encryption) = match security {
        Security::Open | Security::Enterprise => ("open", "none"),
        Security::Owe => ("OWE", "AES"),
        Security::Wep => ("open", "WEP"),
        Security::Wpa => ("WPAPSK", "TKIP"),
        Security::Wpa2 => ("WPA2PSK", "AES"),
        Security::Wpa3 => ("WPA3SAE", "AES"),
    };
    let key = match security {
        Security::Open | Security::Owe | Security::Enterprise => String::new(),
        _ => {
            let kind = if security == Security::Wep || password.len() == 64 { "networkKey" } else { "passPhrase" };
            format!(
                "<sharedKey><keyType>{kind}</keyType><protected>false</protected>\
                 <keyMaterial>{}</keyMaterial></sharedKey>",
                escape(password)
            )
        }
    };
    format!(
        "<?xml version=\"1.0\"?><WLANProfile xmlns=\"http://www.microsoft.com/networking/WLAN/profile/v1\">\
         <name>{}</name><SSIDConfig><SSID><hex>{}</hex></SSID><nonBroadcast>{hidden}</nonBroadcast></SSIDConfig>\
         <connectionType>ESS</connectionType><connectionMode>auto</connectionMode><MSM><security><authEncryption>\
         <authentication>{auth}</authentication><encryption>{encryption}</encryption><useOneX>false</useOneX>\
         </authEncryption>{key}</security></MSM></WLANProfile>",
        escape(name),
        hex(ssid),
    )
}

/// 연결이 끝났다는 알림에서 이유 코드를 꺼낸다. 0이면 성공이다.
unsafe extern "system" fn on_event(data: *mut L2_NOTIFICATION_DATA, context: *mut c_void) {
    let data = &*data;
    let complete = data.NotificationSource == WLAN_NOTIFICATION_SOURCE_ACM
        && data.NotificationCode == wlan_notification_acm_connection_complete as u32;
    if complete && !data.pData.is_null() {
        let detail = data.pData as *const WLAN_CONNECTION_NOTIFICATION_DATA;
        let _ = (*(context as *const Sender<u32>)).send((*detail).wlanReasonCode);
    }
}

fn reason_text(code: u32) -> String {
    let mut text = [0u16; 512];
    unsafe { WlanReasonCodeToString(code, text.len() as u32, text.as_mut_ptr(), null()) };
    let end = text.iter().position(|c| *c == 0).unwrap_or(0);
    String::from_utf16_lossy(&text[..end])
}

/// 프로필 하나로 연결해 보고, 실패하면 이유 코드를 돌려준다. 시간이 지나면 None이다.
fn try_profile(client: &Client, interface: &GUID, name: &str, xml: &str) -> std::result::Result<(), Option<u32>> {
    let (sender, receiver) = channel::<u32>();
    let context = &sender as *const Sender<u32> as *const c_void;
    let (xml, profile) = (wide(xml), wide(name));
    let mut reason = 0;
    unsafe {
        if WlanSetProfile(client.0, interface, 0, xml.as_ptr(), null(), 1, null(), &mut reason) != 0 {
            return Err(Some(reason));
        }
        WlanRegisterNotification(
            client.0,
            WLAN_NOTIFICATION_SOURCE_ACM,
            0,
            Some(on_event),
            context,
            null(),
            null_mut(),
        );
        let parameters = WLAN_CONNECTION_PARAMETERS {
            wlanConnectionMode: wlan_connection_mode_profile,
            strProfile: profile.as_ptr(),
            pDot11Ssid: null_mut(),
            pDesiredBssidList: null_mut(),
            dot11BssType: dot11_BSS_type_infrastructure,
            dwFlags: 0,
        };
        let code = WlanConnect(client.0, interface, &parameters, null());
        let outcome = if code == 0 { receiver.recv_timeout(Duration::from_secs(30)).ok() } else { None };
        // 알림을 끊으면 진행 중인 콜백까지 끝난 뒤에 돌아온다. 그다음에 sender를 버려야 안전하다.
        WlanRegisterNotification(client.0, WLAN_NOTIFICATION_SOURCE_NONE, 0, None, null(), null(), null_mut());
        if outcome == Some(0) {
            return Ok(());
        }
        // 틀린 비밀번호로 계속 연결을 시도하지 않게 지운다.
        WlanDeleteProfile(client.0, interface, profile.as_ptr(), null());
        Err(outcome)
    }
}

#[derive(Debug, Deserialize)]
pub struct Request {
    /// 목록에서 고른 Wi-Fi의 SSID 바이트
    id: Option<String>,
    /// 직접 입력한 이름. 숨겨진 Wi-Fi일 수 있다.
    name: String,
    security: Option<Security>,
    password: String,
}

/// 먼저 시도할 보안 방식부터 차례로 적은 목록
fn candidates(security: Option<Security>, password: &str) -> Vec<Security> {
    match security {
        // 두 방식을 함께 쓰는 공유기에서 WPA3만 실패하는 장치가 있다.
        Some(Security::Wpa3) => vec![Security::Wpa3, Security::Wpa2],
        Some(one) => vec![one],
        None if password.is_empty() => vec![Security::Open],
        None => vec![Security::Wpa2, Security::Wpa3],
    }
}

pub fn connect(request: &Request) -> Result<()> {
    let ssid = match &request.id {
        Some(id) => from_hex(id),
        None => Some(request.name.trim().as_bytes().to_vec()).filter(|b| (1..=32).contains(&b.len())),
    };
    let ssid = ssid.ok_or_else(|| fail("MT-2200", "Wi-Fi 이름이 올바르지 않습니다.", "이름을 다시 확인해 주세요."))?;
    let hidden = request.id.is_none();
    let name = decode(&ssid);
    let options = candidates(request.security, &request.password);
    check_password(options[0], &request.password)?;

    let no_adapter = || fail("MT-2203", "Wi-Fi 장치를 찾지 못했습니다.", RETRY);
    let client = Client::open().ok_or_else(no_adapter)?;
    let interface = client.interfaces().into_iter().next().ok_or_else(no_adapter)?;
    let mut last = None;
    for security in options {
        let xml = profile_xml(&name, &ssid, security, &request.password, hidden);
        match try_profile(&client, &interface, &name, &xml) {
            Ok(()) => return Ok(()),
            Err(code) => last = last.or(code),
        }
    }
    Err(match last {
        Some(
            WLAN_REASON_CODE_MSMSEC_PSK_MISMATCH_SUSPECTED
            | WLAN_REASON_CODE_MSMSEC_KEY_START_TIMEOUT
            | WLAN_REASON_CODE_MSMSEC_KEY_SUCCESS_TIMEOUT,
        ) => fail("MT-2204", "비밀번호가 맞지 않는 것 같습니다.", "비밀번호를 확인하고 다시 연결해 주세요."),
        Some(code) => fail("MT-2205", format!("연결하지 못했습니다. {}", reason_text(code)), RETRY),
        None => fail("MT-2206", "시간 안에 연결하지 못했습니다.", "공유기에 더 가까이 가거나 이름을 확인해 주세요."),
    })
}

/* ── 위치 권한 ── */

/// Windows 11 24H2부터는 위치 서비스가 켜져 있어야 Wi-Fi 목록을 준다.
/// 목록을 찾는 동안만 켜고, 원래 값을 파일에 남겨 두었다가 되돌린다.
const LOCATION_FILE: &str = "location.json";

/// 설정 앱의 위치 서비스 스위치와 같은 명령. 없거나 실패해도 레지스트리 값으로 이어 간다.
const LOCATION_SWITCH: &str = r#"
$s='SOFTWARE\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\location'
function Switch-Location($on){
 try{$p=Start-Process "$env:windir\System32\SystemSettingsAdminFlows.exe" "SetCamSystemGlobal location $on" -WindowStyle Hidden -PassThru
  if(-not $p.WaitForExit(10000)){$p.Kill()}}catch{}
}
function Update-Location{Restart-Service lfsvc -Force -WarningAction SilentlyContinue -ErrorAction SilentlyContinue}
"#;

const ALLOW_LOCATION: &str = r#"
$items=@(@('HKLM:\SOFTWARE\Policies\Microsoft\Windows\LocationAndSensors','DisableLocation',$null),
 @("HKLM:\$s",'Value','Allow'),@("HKCU:\$s",'Value','Allow'),@("HKCU:\$s\NonPackaged",'Value','Allow'),
 @('HKLM:\SYSTEM\CurrentControlSet\Services\lfsvc\Service\Configuration','Status',1))
$old=@($items|ForEach-Object{[pscustomobject]@{path=$_[0];name=$_[1];value=(Get-ItemProperty $_[0] -ErrorAction SilentlyContinue).($_[1])}})
if(-not@(0..4|Where-Object{$old[$_].value -ne $items[$_][2]}).Count){return}
if(-not(Test-Path $env:MT_FILE)){[IO.File]::WriteAllText($env:MT_FILE,(ConvertTo-Json -InputObject $old -Compress))}
Remove-ItemProperty $items[0][0] $items[0][1] -ErrorAction SilentlyContinue
Switch-Location 1
foreach($i in $items[1..4]){if(-not(Test-Path $i[0])){New-Item $i[0] -Force|Out-Null};Set-ItemProperty $i[0] $i[1] $i[2]}
Update-Location
"#;

const RESTORE_LOCATION: &str = r#"
$old=@((ConvertFrom-Json ([IO.File]::ReadAllText($env:MT_FILE)))|ForEach-Object{$_})
if(($old|Where-Object path -eq "HKLM:\$s").value -ne 'Allow'){Switch-Location 0}
foreach($i in $old){
 if($null -eq $i.value){Remove-ItemProperty $i.path $i.name -ErrorAction SilentlyContinue}
 elseif($i.value -is [string]){Set-ItemProperty $i.path $i.name $i.value}
 else{Set-ItemProperty $i.path $i.name ([int]$i.value) -Type DWord}
}
Update-Location
"#;

fn location_script(script: &str) -> std::result::Result<(), String> {
    let file = data_dir().join(LOCATION_FILE);
    powershell(&format!("{LOCATION_SWITCH}{script}"), &[("MT_FILE", &file.to_string_lossy())]).map(|_| ())
}

pub fn allow_location() -> std::result::Result<(), String> {
    location_script(ALLOW_LOCATION)
}

pub fn restore_location() {
    let file = data_dir().join(LOCATION_FILE);
    if file.exists() && location_script(RESTORE_LOCATION).is_ok() {
        let _ = fs::remove_file(file);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample(name: &str, signal: u32, connected: bool) -> Network {
        Network { id: hex(name.as_bytes()), name: name.into(), signal, security: Security::Wpa2, connected }
    }

    #[test]
    fn keeps_strongest_and_puts_connected_first() {
        let list =
            tidy(vec![sample("a", 20, false), sample("b", 90, false), sample("a", 70, true), sample("c", 95, false)]);
        let names: Vec<_> = list.iter().map(|n| (n.name.as_str(), n.signal)).collect();
        assert_eq!(names, [("a", 70), ("c", 95), ("b", 90)]);
    }

    #[test]
    fn ssid_bytes_survive() {
        let bytes = [0xB0, 0xA1, 0x41];
        assert_eq!(from_hex(&hex(&bytes)).unwrap(), bytes);
        assert_eq!(decode("거실 Wi-Fi".as_bytes()), "거실 Wi-Fi");
        for bad in ["", "ABC", "GG", &"41".repeat(33), "가나"] {
            assert_eq!(from_hex(bad), None);
        }
    }

    #[test]
    fn profile_escapes_values() {
        let xml = profile_xml("A&B", b"A&B", Security::Wpa2, "pa<ss>\"word", true);
        assert!(xml.contains("<name>A&amp;B</name>") && xml.contains("<hex>412642</hex>"));
        assert!(xml.contains("<keyMaterial>pa&lt;ss&gt;&quot;word</keyMaterial>"));
        assert!(xml.contains("<nonBroadcast>true</nonBroadcast>"));
        assert!(!profile_xml("a", b"a", Security::Open, "", false).contains("sharedKey"));
    }

    #[test]
    fn checks_password_format() {
        assert!(check_password(Security::Wpa2, "12345678").is_ok());
        assert!(check_password(Security::Wpa2, "1234567").is_err());
        assert!(check_password(Security::Wpa3, "한글비밀번호").is_err());
        assert!(check_password(Security::Open, "").is_ok());
        assert_eq!(check_password(Security::Enterprise, "").unwrap_err().code, "MT-2202");
    }

    #[test]
    fn tries_both_methods_when_unknown() {
        assert_eq!(candidates(None, ""), [Security::Open]);
        assert_eq!(candidates(None, "x"), [Security::Wpa2, Security::Wpa3]);
        assert_eq!(candidates(Some(Security::Wpa3), "x"), [Security::Wpa3, Security::Wpa2]);
    }

    /// 이 PC에 Wi-Fi가 없어도 오류 없이 빈 결과를 돌려준다.
    #[test]
    fn listing_never_panics() {
        let found = list();
        assert!(found.adapter || found.networks.is_empty());
    }
}
