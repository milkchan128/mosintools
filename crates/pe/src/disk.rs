//! 디스크의 GPT 구성을 Windows에서 직접 읽는다. 글자를 해석하지 않으므로 언어와 상관없이 정확하다.

use std::ptr::{null, null_mut};
use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE};
use windows_sys::Win32::Storage::FileSystem::{
    CreateFileW, GetLogicalDrives, FILE_SHARE_READ, FILE_SHARE_WRITE, OPEN_EXISTING,
};
use windows_sys::Win32::System::IO::DeviceIoControl;

const IOCTL_DISK_GET_DRIVE_LAYOUT_EX: u32 = 0x0007_0050;
const GENERIC_READ: u32 = 0x8000_0000;
const PARTITION_STYLE_GPT: u32 = 1;
const HEADER: usize = 48;
const ENTRY: usize = 144;

pub const MB: u64 = 1024 * 1024;
pub const MSR_TYPE: &str = "e3c9e316-0b5c-4db8-817d-f92df00215ae";

#[derive(Debug, Clone, PartialEq)]
pub struct Part {
    pub number: u32,
    pub guid: String,
    pub kind: String,
    pub offset: u64,
    pub size: u64,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Disk {
    pub number: u32,
    pub guid: String,
    pub usable_start: u64,
    pub usable_end: u64,
    pub parts: Vec<Part>,
}

impl Disk {
    pub fn part(&self, guid: &str) -> Option<&Part> {
        self.parts.iter().find(|p| mosin_plan::same_guid(&p.guid, guid))
    }
}

pub fn wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain([0]).collect()
}

fn guid(b: &[u8]) -> String {
    format!(
        "{:08x}-{:04x}-{:04x}-{:02x}{:02x}-{:02x}{:02x}{:02x}{:02x}{:02x}{:02x}",
        u32::from_le_bytes(b[0..4].try_into().unwrap()),
        u16::from_le_bytes(b[4..6].try_into().unwrap()),
        u16::from_le_bytes(b[6..8].try_into().unwrap()),
        b[8],
        b[9],
        b[10],
        b[11],
        b[12],
        b[13],
        b[14],
        b[15]
    )
}

/// DRIVE_LAYOUT_INFORMATION_EX를 해석한다. GPT가 아니면 None이다.
pub fn parse_layout(number: u32, b: &[u8]) -> Option<Disk> {
    let u32_at = |at: usize| Some(u32::from_le_bytes(b.get(at..at + 4)?.try_into().ok()?));
    let u64_at = |at: usize| Some(u64::from_le_bytes(b.get(at..at + 8)?.try_into().ok()?));
    if u32_at(0)? != PARTITION_STYLE_GPT {
        return None;
    }
    let usable_start = u64_at(24)?;
    let mut parts = Vec::new();
    for i in 0..u32_at(4)? as usize {
        let at = HEADER + i * ENTRY;
        let part_number = u32_at(at + 24)?;
        let size = u64_at(at + 16)?;
        if part_number == 0 || size == 0 {
            continue;
        }
        parts.push(Part {
            number: part_number,
            kind: guid(b.get(at + 32..at + 48)?),
            guid: guid(b.get(at + 48..at + 64)?),
            offset: u64_at(at + 8)?,
            size,
        });
    }
    parts.sort_by_key(|p| p.offset);
    Some(Disk { number, guid: guid(b.get(8..24)?), usable_start, usable_end: usable_start + u64_at(32)?, parts })
}

pub fn read(number: u32) -> Option<Disk> {
    let path = wide(&format!(r"\\.\PhysicalDrive{number}"));
    let mut buffer = vec![0u8; 64 * 1024];
    let mut returned = 0u32;
    let ok = unsafe {
        let handle = CreateFileW(
            path.as_ptr(),
            GENERIC_READ,
            FILE_SHARE_READ | FILE_SHARE_WRITE,
            null(),
            OPEN_EXISTING,
            0,
            null_mut(),
        );
        if handle == INVALID_HANDLE_VALUE {
            return None;
        }
        let ok = DeviceIoControl(
            handle,
            IOCTL_DISK_GET_DRIVE_LAYOUT_EX,
            null(),
            0,
            buffer.as_mut_ptr().cast(),
            buffer.len() as u32,
            &mut returned,
            null_mut(),
        );
        CloseHandle(handle);
        ok
    };
    if ok == 0 {
        return None;
    }
    parse_layout(number, &buffer[..returned as usize])
}

pub fn list() -> Vec<Disk> {
    (0..64).filter_map(read).collect()
}

/// 드라이브 문자가 없어도 파티션 안의 파일을 가리킬 수 있는 경로
pub fn device_path(disk: u32, part: u32, rest: &str) -> String {
    format!(r"\\?\GLOBALROOT\Device\Harddisk{disk}\Partition{part}\{rest}")
}

/// 아직 쓰지 않는 드라이브 문자. WinPE가 쓰는 X:와 앞쪽 문자는 피한다.
pub fn free_letters() -> Vec<char> {
    let used = unsafe { GetLogicalDrives() };
    "WVUTSRQPONMLKJIHGFE".chars().filter(|c| used & (1 << (*c as u32 - 'A' as u32)) == 0).collect()
}

/// 새 Windows를 넣을 빈 공간. 나중에 임시 파티션 자리까지 넓힐 수 있게 바로 앞 공간을 먼저 고른다.
pub fn choose_gap(disk: &Disk, staging: &str, minimum: u64) -> Option<(u64, u64)> {
    let mut cursor = disk.usable_start;
    let mut gaps = Vec::new();
    let mut before_staging = None;
    let align = |v: u64| v.div_ceil(MB) * MB;
    for part in &disk.parts {
        let start = align(cursor);
        let end = part.offset / MB * MB;
        if end > start {
            gaps.push((start, end - start));
            if mosin_plan::same_guid(&part.guid, staging) {
                before_staging = gaps.last().copied();
            }
        }
        cursor = cursor.max(part.offset + part.size);
    }
    let (start, end) = (align(cursor), disk.usable_end / MB * MB);
    if end > start {
        gaps.push((start, end - start));
    }
    before_staging
        .filter(|g| g.1 >= minimum)
        .or_else(|| gaps.into_iter().filter(|g| g.1 >= minimum).max_by_key(|g| g.1))
}

#[cfg(test)]
mod tests {
    use super::*;

    const GB: u64 = 1024 * MB;

    fn part(number: u32, guid: &str, offset: u64, size: u64) -> Part {
        Part { number, guid: guid.into(), kind: String::new(), offset, size }
    }

    fn disk(parts: Vec<Part>) -> Disk {
        Disk { number: 0, guid: "d".into(), usable_start: 17 * 1024, usable_end: 900 * GB, parts }
    }

    #[test]
    fn parses_gpt_layout() {
        let mut b = vec![0u8; HEADER + 2 * ENTRY];
        b[0] = 1;
        b[4] = 2;
        b[8] = 0xaa;
        b[24..32].copy_from_slice(&(17 * 1024u64).to_le_bytes());
        b[32..40].copy_from_slice(&(10 * GB).to_le_bytes());
        // 두 번째 항목만 실제 파티션이다.
        let at = HEADER + ENTRY;
        b[at + 8..at + 16].copy_from_slice(&MB.to_le_bytes());
        b[at + 16..at + 24].copy_from_slice(&GB.to_le_bytes());
        b[at + 24] = 3;
        b[at + 48] = 0x12;
        let d = parse_layout(7, &b).unwrap();
        assert_eq!(d.guid, "000000aa-0000-0000-0000-000000000000");
        assert_eq!(d.parts.len(), 1);
        assert_eq!((d.parts[0].number, d.parts[0].offset, d.parts[0].size), (3, MB, GB));
        assert_eq!(d.parts[0].guid, "00000012-0000-0000-0000-000000000000");
    }

    #[test]
    fn rejects_mbr_and_short_buffers() {
        assert!(parse_layout(0, &[0u8; 200]).is_none());
        let mut b = vec![0u8; 60];
        b[0] = 1;
        b[4] = 4;
        assert!(parse_layout(0, &b).is_none());
    }

    #[test]
    fn prefers_space_right_before_staging() {
        let d = disk(vec![part(1, "esp", MB, 260 * MB), part(4, "stage", 200 * GB, 12 * GB)]);
        assert_eq!(choose_gap(&d, "stage", 40 * GB), Some((261 * MB, 200 * GB - 261 * MB)));
    }

    #[test]
    fn falls_back_to_largest_space() {
        let d = disk(vec![part(1, "esp", MB, 260 * MB), part(4, "stage", 20 * GB, 12 * GB)]);
        assert_eq!(choose_gap(&d, "stage", 40 * GB), Some((32 * GB, 868 * GB)));
        assert_eq!(choose_gap(&d, "stage", 1000 * GB), None);
    }
}
