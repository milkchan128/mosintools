//! WinPE에서 실행되는 MosinTools 설치 프로그램

#![windows_subsystem = "windows"]

mod disk;
mod i18n;
mod scene;
mod steps;
mod ui;

use i18n::{t, tf};
use std::sync::mpsc::{channel, Receiver};
use std::time::Duration;
use steps::{Job, Progress};
use ui::{Action, Status, View};
use windows_sys::Win32::System::Registry::{RegCloseKey, RegOpenKeyExW, HKEY, HKEY_LOCAL_MACHINE, KEY_READ};

type Step = fn(&mut Job, Progress) -> Result<(), String>;

/// 단계 이름, 진행 중 제목, 전체에서 차지하는 비율
const STEPS: [(&str, &str, f64, Step); 3] = [
    ("디스크 포맷", "디스크를 지우는 중", 0.05, Job::format),
    ("Windows 설치", "Windows를 설치하는 중", 0.9, Job::install),
    ("부팅 설정", "새 Windows로 켜지도록 설정하는 중", 0.05, Job::boot),
];
const KEEP_POWER: &str = "끝날 때까지 전원을 끄지 마세요.";

/// 일반 Windows에서 실수로 실행하면 디스크를 지울 수 있으므로 WinPE인지 먼저 확인한다.
fn in_winpe() -> bool {
    let mut key: HKEY = std::ptr::null_mut();
    let path = disk::wide(r"SYSTEM\CurrentControlSet\Control\MiniNT");
    unsafe {
        let found = RegOpenKeyExW(HKEY_LOCAL_MACHINE, path.as_ptr(), 0, KEY_READ, &mut key) == 0;
        if found {
            RegCloseKey(key);
        }
        found
    }
}

fn reboot() -> ! {
    let _ = std::process::Command::new("wpeutil.exe").arg("reboot").status();
    std::thread::sleep(Duration::from_secs(30));
    std::process::exit(0)
}

/// 오류를 보여 주고 사용자가 고를 때까지 기다린다.
fn ask(error: String, started: bool, actions: &Receiver<Action>) {
    ui::update(|v| {
        v.title = t("설치가 멈췄습니다").into();
        v.lead = if started {
            t("다시 시도해 주세요. 전원을 껐다 켜도 이 화면에서 이어 할 수 있습니다.").into()
        } else {
            t("아직 지워진 자료는 없습니다. 원래 Windows로 돌아갈 수 있습니다.").into()
        };
        v.error = Some(error);
        v.buttons = vec![
            (t("다시 시도"), Action::Retry),
            (t(if started { "다시 시작" } else { "원래 Windows로" }), Action::Reboot),
        ];
    });
    if actions.recv() == Ok(Action::Reboot) {
        reboot();
    }
    ui::update(|v| v.error = None);
}

fn work(actions: Receiver<Action>) {
    // 저장 장치가 잡히는 데 시간이 걸리는 PC가 있어 잠시 기다리며 찾는다.
    let mut job = loop {
        let mut found = Job::find();
        for _ in 0..15 {
            if found.is_ok() {
                break;
            }
            std::thread::sleep(Duration::from_secs(1));
            found = Job::find();
        }
        match found {
            Ok(job) => break job,
            Err(error) => ask(error, false, &actions),
        }
    };

    let mut before = 0.0;
    for (i, (name, title, weight, step)) in STEPS.into_iter().enumerate() {
        loop {
            let heading = if i == 1 { tf("{} 설치 중", &job.plan.windows_name) } else { t(title).to_string() };
            ui::update(|v| {
                v.title = heading;
                v.lead = t(KEEP_POWER).into();
                v.tasks[i].1 = Status::Running;
            });
            job.log(&format!("== {name}"));
            let report = move |p: f64| ui::update(|v| v.progress = before + weight * p);
            report(0.0);
            match step(&mut job, &report) {
                Ok(()) => break,
                Err(error) => {
                    job.log(&error);
                    ui::update(|v| v.tasks[i].1 = Status::Failed);
                    ask(error, job.started(), &actions);
                }
            }
        }
        before += weight;
        ui::update(|v| v.tasks[i].1 = Status::Done);
    }

    ui::update(|v| {
        v.progress = 1.0;
        v.title = t("새 Windows로 다시 시작합니다").into();
        v.lead = t("몇 분 동안 여러 번 재부팅될 수 있습니다. 앱과 드라이버 설치는 이어서 진행합니다.").into();
    });
    std::thread::sleep(Duration::from_secs(5));
    ui::update(|v| v.leaving = true);
    std::thread::sleep(Duration::from_millis(scene::LEAVE as u64 + 200));
    reboot();
}

fn main() {
    if !in_winpe() {
        return;
    }
    i18n::load();
    let (sender, receiver) = channel();
    std::thread::spawn(move || work(receiver));
    ui::run(
        View {
            title: t("설치를 준비하는 중").into(),
            lead: t(KEEP_POWER).into(),
            progress: 0.0,
            tasks: STEPS.iter().map(|s| (t(s.0), Status::Waiting)).collect(),
            error: None,
            buttons: vec![],
            leaving: false,
        },
        sender,
    );
}
