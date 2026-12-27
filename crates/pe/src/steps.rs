//! 포맷, Windows 설치, 부팅 설정을 차례로 실행한다.

use crate::disk::{self, Disk};
use crate::i18n::{t, tf, why};
use mosin_plan::*;
use std::fs;
use std::io::{Read, Write};
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
/// 지우기 시작했다는 표시. 있으면 원래 Windows로 돌아갈 수 없다.
const STARTED: &str = "started";
const MIN_WINDOWS: u64 = 40 * 1024 * disk::MB;

pub type Progress<'a> = &'a dyn Fn(f64);

pub struct Job {
    pub plan: Plan,
    /// 임시 파티션의 설치 폴더
    stage: PathBuf,
    windows: Option<char>,
    esp: Option<char>,
    pub result: StageResult,
}

fn log_line(stage: &Path, text: &str) {
    if let Ok(mut f) = fs::OpenOptions::new().create(true).append(true).open(stage.join("setup.log")) {
        let _ = writeln!(f, "{text}");
    }
}

/// `[====  23.0%  ]` 같은 출력에서 마지막 숫자를 읽는다.
pub fn percent(text: &str) -> Option<f64> {
    let end = text.rfind('%')?;
    let start = text[..end].rfind(|c: char| !c.is_ascii_digit() && c != '.').map_or(0, |i| i + 1);
    text[start..end].parse::<f64>().ok().map(|v| (v / 100.0).clamp(0.0, 1.0))
}

impl Job {
    /// 설치 계획이 든 파티션을 모든 디스크에서 찾는다.
    pub fn find() -> Result<Job, String> {
        for d in disk::list() {
            for p in &d.parts {
                let file = disk::device_path(d.number, p.number, &format!(r"{STAGE_DIR}\{PLAN_FILE}"));
                let Ok(text) = fs::read_to_string(&file) else { continue };
                let plan: Plan =
                    serde_json::from_str(&text).map_err(|e| why("설치 계획을 읽지 못했습니다.", e))?;
                if plan.version != PLAN_VERSION {
                    return Err(t("설치 계획의 버전이 맞지 않습니다.").into());
                }
                // 예전에 남은 파일이 아니라 이 파티션을 위해 만든 계획인지 확인한다.
                if !same_guid(&plan.staging.disk, &d.guid) || !same_guid(&plan.staging.partition, &p.guid) {
                    continue;
                }
                let letter = assign(d.number, p.number)?;
                return Ok(Job {
                    plan,
                    stage: PathBuf::from(format!(r"{letter}:\{STAGE_DIR}")),
                    windows: None,
                    esp: None,
                    result: StageResult::default(),
                });
            }
        }
        Err(t("설치 파일이 있는 임시 파티션을 찾지 못했습니다.").into())
    }

    /// 이미 지우기 시작했는지 여부
    pub fn started(&self) -> bool {
        self.stage.join(STARTED).exists()
    }

    pub fn log(&self, text: &str) {
        log_line(&self.stage, text);
    }

    fn run(&self, program: &str, args: &[&str], progress: Option<Progress>) -> Result<(), String> {
        self.log(&format!("> {program} {}", args.join(" ")));
        let mut child = Command::new(program)
            .args(args)
            .creation_flags(CREATE_NO_WINDOW)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|e| format!("{} ({e})", tf("{}을(를) 실행하지 못했습니다.", program)))?;
        let mut out = child.stdout.take().unwrap();
        let mut chunk = [0u8; 512];
        let mut tail = String::new();
        while let Ok(n) = out.read(&mut chunk) {
            if n == 0 {
                break;
            }
            tail.push_str(&String::from_utf8_lossy(&chunk[..n]));
            if let (Some(report), Some(value)) = (progress, percent(&tail)) {
                report(value);
            }
            if tail.len() > 4096 {
                let cut = (tail.len() - 2048..tail.len()).find(|i| tail.is_char_boundary(*i)).unwrap();
                tail.drain(..cut);
            }
        }
        let status = child.wait().map_err(|e| e.to_string())?;
        if status.success() {
            return Ok(());
        }
        self.log(&tail);
        self.log(&format!("종료 코드 {:?}", status.code()));
        Err(format!("{} {:#x}", tf("{} 오류", program), status.code().unwrap_or(-1)))
    }

    fn diskpart(&self, lines: &[String]) -> Result<(), String> {
        self.log(&lines.join("\r\n"));
        diskpart(lines)
    }

    fn target(&self) -> Result<Disk, String> {
        let found: Vec<Disk> =
            disk::list().into_iter().filter(|d| same_guid(&d.guid, &self.plan.target_disk)).collect();
        match found.len() {
            1 => Ok(found.into_iter().next().unwrap()),
            0 => Err(t("설치할 디스크를 찾지 못했습니다.").into()),
            _ => Err(t("같은 ID를 가진 디스크가 여러 개라서 멈췄습니다.").into()),
        }
    }

    fn bcd(&self) -> Option<String> {
        self.esp.map(|e| format!(r"{e}:\EFI\Microsoft\Boot\BCD"))
    }

    /// 계획과 실제 디스크가 정확히 맞는지 확인한 뒤에만 지운다.
    pub fn format(&mut self, report: Progress) -> Result<(), String> {
        let target = self.target()?;
        let image = self.stage.join(&self.plan.image_file);
        if !image.is_file() {
            return Err(t("Windows 이미지 파일이 없습니다.").into());
        }

        // 부팅 파티션을 먼저 연결한다.
        if let Some(esp) = self.plan.esp.clone() {
            let d = disk::list()
                .into_iter()
                .find(|d| same_guid(&d.guid, &esp.disk))
                .ok_or(t("부팅 파티션이 있는 디스크를 찾지 못했습니다."))?;
            let p = d.part(&esp.partition).ok_or(t("부팅 파티션을 찾지 못했습니다."))?.number;
            self.esp = Some(assign(d.number, p)?);
            report(0.1);
        }

        match self.plan.scope {
            Scope::Windows => {
                let guid = self.plan.target_partition.clone().ok_or(t("지울 파티션이 정해지지 않았습니다."))?;
                if same_guid(&guid, &self.plan.staging.partition) {
                    return Err(t("지울 파티션이 잘못 지정됐습니다.").into());
                }
                let part = target.part(&guid).ok_or(t("지울 파티션을 찾지 못했습니다."))?.clone();
                if part.size != self.plan.target_size {
                    return Err(t("지울 파티션의 크기가 준비할 때와 다릅니다.").into());
                }
                self.begin()?;
                let letter = next_letter()?;
                self.diskpart(&[
                    format!("select disk {}", target.number),
                    format!("select partition {}", part.number),
                    "format fs=ntfs quick label=Windows override".into(),
                    format!("assign letter={letter}"),
                ])?;
                self.windows = Some(letter);
            }
            Scope::Disk => self.format_disk(&target, report)?,
        }

        let root = format!(r"{}:\", self.windows.unwrap());
        fs::create_dir_all(format!(r"{root}Windows")).map_err(|e| why("새 파티션에 쓸 수 없습니다.", e))?;
        report(1.0);
        Ok(())
    }

    fn format_disk(&mut self, target: &Disk, report: Progress) -> Result<(), String> {
        let staging_here = same_guid(&target.guid, &self.plan.staging.disk);
        let letter = next_letter()?;
        if !staging_here {
            // 임시 파티션이 다른 디스크에 있으면 처음부터 새로 나눈다.
            self.begin()?;
            let esp = disk::free_letters().into_iter().find(|c| *c != letter).ok_or(t("드라이브 문자가 부족합니다."))?;
            self.diskpart(&[
                format!("select disk {}", target.number),
                "clean".into(),
                "convert gpt".into(),
                // 실패해도 같은 디스크를 다시 찾을 수 있게 원래 ID를 되돌려 준다.
                format!("uniqueid disk id={}", self.plan.target_disk.trim_matches(['{', '}'])),
                "create partition efi size=300".into(),
                "format fs=fat32 quick label=System".into(),
                format!("assign letter={esp}"),
                "create partition msr size=16".into(),
                "create partition primary".into(),
                "format fs=ntfs quick label=Windows".into(),
                format!("assign letter={letter}"),
            ])?;
            self.esp = Some(esp);
            self.windows = Some(letter);
            return Ok(());
        }

        target.part(&self.plan.staging.partition).ok_or(t("임시 파티션을 확인하지 못했습니다."))?;
        let esp = self.plan.esp.as_ref().map(|e| e.partition.clone()).unwrap_or_default();
        let doomed: Vec<u32> = target
            .parts
            .iter()
            .filter(|p| {
                !same_guid(&p.guid, &self.plan.staging.partition)
                    && !same_guid(&p.guid, &esp)
                    && !same_guid(&p.kind, disk::MSR_TYPE)
            })
            .map(|p| p.number)
            .collect();
        self.begin()?;
        if !doomed.is_empty() {
            let mut script = vec![format!("select disk {}", target.number)];
            for number in doomed {
                script.push(format!("select partition {number}"));
                script.push("delete partition override".into());
            }
            self.diskpart(&script)?;
        }
        report(0.5);
        let now = disk::read(target.number).ok_or(t("디스크를 다시 읽지 못했습니다."))?;
        let (offset, size) = disk::choose_gap(&now, &self.plan.staging.partition, MIN_WINDOWS)
            .ok_or(t("Windows를 설치할 공간이 40GB보다 작습니다."))?;
        self.diskpart(&[
            format!("select disk {}", target.number),
            format!("create partition primary offset={} size={}", offset / 1024, size / disk::MB),
            "format fs=ntfs quick label=Windows".into(),
            format!("assign letter={letter}"),
        ])?;
        self.windows = Some(letter);
        Ok(())
    }

    /// 지우기 직전에, 전원이 꺼져도 다시 설치 환경으로 켜지도록 부팅 순서를 바꾼다.
    fn begin(&mut self) -> Result<(), String> {
        if let Some(bcd) = self.bcd() {
            let backup = format!("{bcd}.mosin");
            if !Path::new(&backup).exists() {
                fs::copy(&bcd, &backup).map_err(|e| why("부팅 설정을 백업하지 못했습니다.", e))?;
            }
            let entry = self.plan.setup_entry.clone();
            self.run("bcdedit.exe", &["/store", &bcd, "/default", &entry], None)?;
            self.run("bcdedit.exe", &["/store", &bcd, "/displayorder", &entry, "/addfirst"], None)?;
            self.run("bcdedit.exe", &["/store", &bcd, "/timeout", "3"], None)?;
        }
        fs::write(self.stage.join(STARTED), b"1").map_err(|e| why("진행 상태를 쓰지 못했습니다.", e))
    }

    pub fn install(&mut self, report: Progress) -> Result<(), String> {
        let letter = self.windows.ok_or(t("설치할 파티션이 준비되지 않았습니다."))?;
        let root = format!(r"{letter}:\");
        let dism_log = format!("/LogPath:{}", self.stage.join("dism.log").display());
        let image = format!("/ImageFile:{}", self.stage.join(&self.plan.image_file).display());
        let index = format!("/Index:{}", self.plan.image_index);
        let apply_dir = format!("/ApplyDir:{root}");
        self.run(
            "dism.exe",
            &["/English", "/Apply-Image", &image, &index, &apply_dir, &dism_log],
            Some(&|p| report(p * 0.88)),
        )
        .map_err(|e| why("Windows 파일을 복사하지 못했습니다.", e))?;

        let scratch = self.stage.join("scratch");
        let _ = fs::create_dir_all(&scratch);
        let scratch = format!("/ScratchDir:{}", scratch.display());
        let offline = format!("/Image:{root}");

        if let Some(kind) = self.plan.layered_driver {
            let value = format!("/Set-LayeredDriver:{kind}");
            if let Err(e) = self.run("dism.exe", &["/English", &offline, &value, &scratch, &dism_log], None) {
                self.result.warnings.push(why("키보드 종류를 적용하지 못했습니다.", e));
            }
        }
        report(0.9);

        for (dir, required) in [(BOOT_DRIVERS_DIR, true), (DRIVERS_DIR, false)] {
            let source = self.stage.join(dir);
            if !has_inf(&source) {
                continue;
            }
            let driver = format!("/Driver:{}", source.display());
            let outcome = self.run(
                "dism.exe",
                &["/English", &offline, "/Add-Driver", &driver, "/Recurse", &scratch, &dism_log],
                None,
            );
            if !required {
                self.result.drivers_requested = true;
                self.result.drivers_ok = outcome.is_ok();
            }
            if let Err(e) = outcome {
                self.result.warnings.push(why("일부 드라이버를 넣지 못했습니다.", e));
            }
        }
        report(0.97);

        copy_tree(&self.stage.join(PAYLOAD_DIR), Path::new(&root))
            .map_err(|e| why("설정 파일을 복사하지 못했습니다.", e))?;
        report(1.0);
        Ok(())
    }

    pub fn boot(&mut self, report: Progress) -> Result<(), String> {
        let windows = format!(r"{}:\Windows", self.windows.ok_or(t("새 Windows를 찾지 못했습니다."))?);
        let esp = format!("{}:", self.esp.ok_or(t("부팅 파티션이 준비되지 않았습니다."))?);
        let bcd = self.bcd().unwrap();
        let reused = self.plan.esp.is_some();
        if reused && self.plan.scope == Scope::Disk {
            // 디스크 전체를 지웠으니 예전 부팅 항목도 남기지 않는다.
            let _ = fs::remove_file(&bcd);
        } else if reused {
            for entry in self.plan.old_entry.iter().chain([&self.plan.setup_entry]) {
                let _ = self.run("bcdedit.exe", &["/store", &bcd, "/delete", entry, "/cleanup"], None);
            }
        }
        report(0.3);
        let tool = format!(r"{windows}\System32\bcdboot.exe");
        self.run(&tool, &[&windows, "/s", &esp, "/f", "UEFI"], None)
            .or_else(|_| self.run("bcdboot.exe", &[&windows, "/s", &esp, "/f", "UEFI"], None))
            .map_err(|e| why("부팅 파일을 만들지 못했습니다.", e))?;
        let _ = fs::remove_file(format!("{bcd}.mosin"));
        report(0.8);

        let handoff = format!(r"{}:\{HANDOFF_DIR}", self.windows.unwrap());
        let _ = fs::create_dir_all(&handoff);
        let _ =
            fs::write(format!(r"{handoff}\{RESULT_FILE}"), serde_json::to_vec_pretty(&self.result).unwrap_or_default());
        self.log("설치를 마쳤습니다.");
        for name in ["setup.log", "dism.log"] {
            let _ = fs::copy(self.stage.join(name), format!(r"{handoff}\winpe-{name}"));
        }
        // 이 부팅 항목이 다시 실행되더라도 새 Windows를 지우지 않게 계획을 없앤다.
        let _ = fs::remove_file(self.stage.join(PLAN_FILE));
        report(1.0);
        Ok(())
    }
}

fn next_letter() -> Result<char, String> {
    disk::free_letters().first().copied().ok_or_else(|| t("드라이브 문자가 부족합니다.").into())
}

fn assign(disk_number: u32, part: u32) -> Result<char, String> {
    let letter = next_letter()?;
    diskpart(&[
        format!("select disk {disk_number}"),
        format!("select partition {part}"),
        format!("assign letter={letter}"),
    ])?;
    Ok(letter)
}

fn diskpart(lines: &[String]) -> Result<(), String> {
    let script = std::env::temp_dir().join("mosin-diskpart.txt");
    fs::write(&script, lines.join("\r\n") + "\r\n").map_err(|e| e.to_string())?;
    let output = Command::new("diskpart.exe")
        .arg("/s")
        .arg(&script)
        .creation_flags(CREATE_NO_WINDOW)
        .stdin(Stdio::null())
        .output()
        .map_err(|e| format!("{} ({e})", tf("{}을(를) 실행하지 못했습니다.", "diskpart")))?;
    if output.status.success() {
        Ok(())
    } else {
        Err(why("디스크 작업이 실패했습니다.", format!("diskpart {:#x}", output.status.code().unwrap_or(-1))))
    }
}

fn has_inf(dir: &Path) -> bool {
    fs::read_dir(dir).is_ok_and(|entries| {
        entries.flatten().any(|e| {
            let path = e.path();
            if path.is_dir() {
                has_inf(&path)
            } else {
                path.extension().is_some_and(|x| x.eq_ignore_ascii_case("inf"))
            }
        })
    })
}

fn copy_tree(from: &Path, to: &Path) -> std::io::Result<()> {
    fs::create_dir_all(to)?;
    for entry in fs::read_dir(from)? {
        let entry = entry?;
        let target = to.join(entry.file_name());
        if entry.file_type()?.is_dir() {
            copy_tree(&entry.path(), &target)?;
        } else {
            fs::copy(entry.path(), &target)?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::percent;

    #[test]
    fn reads_last_percentage() {
        assert_eq!(percent("[==   12.5%    ]\r[===   23.0%   ]"), Some(0.23));
        assert_eq!(percent("[====100.0%====]"), Some(1.0));
        assert_eq!(percent("Deployment Image"), None);
        assert_eq!(percent("%"), None);
    }
}
