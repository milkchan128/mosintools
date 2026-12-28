//! 안에 든 NSIS 설치 파일을 꺼내 실행한다.

use std::ffi::OsStr;
use std::fs::{self, File, OpenOptions};
use std::io::{self, Read};
use std::os::windows::fs::OpenOptionsExt;
use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use std::process::Command;

const PAYLOAD: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/payload.exe"));
const FILE_SHARE_READ: u32 = 1;

/// 꺼낸 설치 파일. 사라질 때 함께 지운다.
pub struct Payload {
    folder: PathBuf,
    file: PathBuf,
    /// 실행하는 동안 다른 프로그램이 파일을 바꿔치기하지 못하게 열어 둔다.
    lock: Option<File>,
}

impl Payload {
    pub fn unpack() -> io::Result<Self> {
        if PAYLOAD.is_empty() {
            return Err(io::ErrorKind::NotFound.into());
        }
        let folder = std::env::temp_dir().join(format!("mosintools-{}", mosin_consent::new_id()));
        fs::create_dir(&folder)?;
        let mut payload = Self { file: folder.join("MosinTools-setup.exe"), folder, lock: None };
        fs::write(&payload.file, PAYLOAD)?;
        let mut lock = OpenOptions::new().read(true).share_mode(FILE_SHARE_READ).open(&payload.file)?;
        // 쓰고 다시 여는 사이에 바뀌지 않았는지 확인한다.
        let mut written = Vec::with_capacity(PAYLOAD.len());
        lock.read_to_end(&mut written)?;
        if written != PAYLOAD {
            return Err(io::ErrorKind::InvalidData.into());
        }
        payload.lock = Some(lock);
        Ok(payload)
    }

    /// 끝날 때까지 기다렸다가 종료 코드를 돌려준다. NSIS의 `/D=`는 따옴표 없이 받으므로 그대로 넘긴다.
    pub fn run<T: AsRef<OsStr>>(&self, args: &[T]) -> io::Result<i32> {
        let mut command = Command::new(&self.file);
        for arg in args {
            command.raw_arg(arg);
        }
        Ok(command.status()?.code().unwrap_or(-1))
    }
}

impl Drop for Payload {
    fn drop(&mut self) {
        self.lock = None;
        let _ = fs::remove_dir_all(&self.folder);
    }
}
