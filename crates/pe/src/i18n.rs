//! WinPE 화면의 문구. 한국어 원문을 키로 쓰고, 언어는 앱이 옆에 적어 둔 파일에서 읽는다.

use std::sync::OnceLock;

/// 화면에 쓸 글꼴 이름과 직접 불러올 파일
pub struct Font {
    pub face: &'static str,
    pub files: [&'static str; 2],
}

static LANGUAGE: OnceLock<String> = OnceLock::new();

/// 실행 파일 옆의 언어 파일을 읽는다. 없으면 한국어를 쓴다.
pub fn load() {
    let file = std::env::current_exe().ok().map(|exe| exe.with_file_name(mosin_plan::LANGUAGE_FILE));
    let text = file.and_then(|f| std::fs::read_to_string(f).ok()).unwrap_or_default();
    let _ = LANGUAGE.set(text.trim().to_string());
}

fn language() -> &'static str {
    LANGUAGE.get().map_or("ko", |l| l)
}

pub fn font() -> Font {
    Font { face: mosin_plan::font_face(language()), files: mosin_plan::font_files(language()) }
}

fn translate(text: &'static str, language: &str) -> &'static str {
    let Some((_, [en, ja, zh])) = TABLE.iter().find(|(key, _)| *key == text) else { return text };
    match language {
        "en" => en,
        "ja" => ja,
        "zh" => zh,
        _ => text,
    }
}

pub fn t(text: &'static str) -> &'static str {
    translate(text, language())
}

/// `{}` 자리에 값을 넣는다.
pub fn tf(text: &'static str, value: &str) -> String {
    t(text).replace("{}", value)
}

/// 문장 뒤 괄호에 자세한 이유를 붙인다.
pub fn why(text: &'static str, reason: impl std::fmt::Display) -> String {
    format!("{} ({reason})", t(text))
}

#[rustfmt::skip]
const TABLE: &[(&str, [&str; 3])] = &[
    ("디스크 포맷", ["Format disk", "ディスクのフォーマット", "格式化磁盘"]),
    ("디스크를 지우는 중", ["Erasing the disk", "ディスクを消去しています", "正在清除磁盘"]),
    ("Windows 설치", ["Install Windows", "Windows のインストール", "安装 Windows"]),
    ("Windows를 설치하는 중", ["Installing Windows", "Windows をインストールしています", "正在安装 Windows"]),
    ("부팅 설정", ["Set up startup", "起動の設定", "设置启动"]),
    ("새 Windows로 켜지도록 설정하는 중", ["Setting up the new Windows to start", "新しい Windows で起動するように設定しています", "正在设置从新 Windows 启动"]),
    ("끝날 때까지 전원을 끄지 마세요.", ["Do not turn off your PC until this is finished.", "完了するまで電源を切らないでください。", "完成之前请勿关闭电源。"]),
    ("{} 설치 중", ["Installing {}", "{} をインストールしています", "正在安装 {}"]),
    ("설치를 준비하는 중", ["Getting ready to install", "インストールの準備をしています", "正在准备安装"]),
    ("설치가 멈췄습니다", ["Installation stopped", "インストールが停止しました", "安装已停止"]),
    ("다시 시도해 주세요. 전원을 껐다 켜도 이 화면에서 이어 할 수 있습니다.", ["Please try again. Even if you turn the PC off and on, you can continue from this screen.", "もう一度お試しください。電源を入れ直しても、この画面から続行できます。", "请重试。即使关机后再开机，也可以从此屏幕继续。"]),
    ("아직 지워진 자료는 없습니다. 원래 Windows로 돌아갈 수 있습니다.", ["Nothing has been erased yet. You can go back to your current Windows.", "まだ何も消去されていません。元の Windows に戻れます。", "尚未清除任何数据。您可以返回原来的 Windows。"]),
    ("다시 시도", ["Try again", "再試行", "重试"]),
    ("다시 시작", ["Restart", "再起動", "重新启动"]),
    ("원래 Windows로", ["Back to Windows", "元の Windows へ", "返回原 Windows"]),
    ("새 Windows로 다시 시작합니다", ["Restarting into the new Windows", "新しい Windows で再起動します", "即将重启进入新 Windows"]),
    ("몇 분 동안 여러 번 재부팅될 수 있습니다. 앱과 드라이버 설치는 이어서 진행합니다.", ["Your PC may restart several times over the next few minutes. Apps and drivers will be installed after that.", "数分間、何度か再起動することがあります。その後、アプリとドライバーのインストールを続けます。", "接下来几分钟内可能会多次重启。之后将继续安装应用和驱动程序。"]),
    ("대기", ["Waiting", "待機中", "等待中"]),
    ("진행 중", ["In progress", "進行中", "进行中"]),
    ("완료", ["Done", "完了", "完成"]),
    ("실패", ["Failed", "失敗", "失败"]),
    ("설치 계획을 읽지 못했습니다.", ["Could not read the installation plan.", "インストール計画を読み取れませんでした。", "无法读取安装计划。"]),
    ("설치 계획의 버전이 맞지 않습니다.", ["The installation plan version does not match.", "インストール計画のバージョンが一致しません。", "安装计划的版本不匹配。"]),
    ("설치 파일이 있는 임시 파티션을 찾지 못했습니다.", ["Could not find the temporary partition with the installation files.", "インストールファイルのある一時パーティションが見つかりませんでした。", "找不到包含安装文件的临时分区。"]),
    ("{}을(를) 실행하지 못했습니다.", ["Could not run {}.", "{} を実行できませんでした。", "无法运行 {}。"]),
    ("{} 오류", ["{} error", "{} エラー", "{} 错误"]),
    ("설치할 디스크를 찾지 못했습니다.", ["Could not find the disk to install to.", "インストール先のディスクが見つかりませんでした。", "找不到要安装的磁盘。"]),
    ("같은 ID를 가진 디스크가 여러 개라서 멈췄습니다.", ["Stopped because several disks have the same ID.", "同じ ID のディスクが複数あるため停止しました。", "存在多个 ID 相同的磁盘，因此已停止。"]),
    ("Windows 이미지 파일이 없습니다.", ["The Windows image file is missing.", "Windows イメージファイルがありません。", "缺少 Windows 映像文件。"]),
    ("부팅 파티션이 있는 디스크를 찾지 못했습니다.", ["Could not find the disk with the boot partition.", "ブートパーティションのあるディスクが見つかりませんでした。", "找不到启动分区所在的磁盘。"]),
    ("부팅 파티션을 찾지 못했습니다.", ["Could not find the boot partition.", "ブートパーティションが見つかりませんでした。", "找不到启动分区。"]),
    ("지울 파티션이 정해지지 않았습니다.", ["The partition to erase is not set.", "消去するパーティションが決まっていません。", "未指定要清除的分区。"]),
    ("지울 파티션이 잘못 지정됐습니다.", ["The partition to erase is set incorrectly.", "消去するパーティションの指定が正しくありません。", "要清除的分区指定有误。"]),
    ("지울 파티션을 찾지 못했습니다.", ["Could not find the partition to erase.", "消去するパーティションが見つかりませんでした。", "找不到要清除的分区。"]),
    ("지울 파티션의 크기가 준비할 때와 다릅니다.", ["The size of the partition to erase has changed since preparation.", "消去するパーティションのサイズが準備時と異なります。", "要清除的分区大小与准备时不同。"]),
    ("새 파티션에 쓸 수 없습니다.", ["Could not write to the new partition.", "新しいパーティションに書き込めません。", "无法写入新分区。"]),
    ("드라이브 문자가 부족합니다.", ["No drive letters are available.", "使用できるドライブ文字がありません。", "没有可用的驱动器号。"]),
    ("임시 파티션을 확인하지 못했습니다.", ["Could not verify the temporary partition.", "一時パーティションを確認できませんでした。", "无法确认临时分区。"]),
    ("디스크를 다시 읽지 못했습니다.", ["Could not read the disk again.", "ディスクを再度読み取れませんでした。", "无法重新读取磁盘。"]),
    ("Windows를 설치할 공간이 40GB보다 작습니다.", ["There is less than 40GB of space to install Windows.", "Windows のインストールに使える領域が 40GB 未満です。", "可用于安装 Windows 的空间不足 40GB。"]),
    ("부팅 설정을 백업하지 못했습니다.", ["Could not back up the boot settings.", "起動設定をバックアップできませんでした。", "无法备份启动设置。"]),
    ("진행 상태를 쓰지 못했습니다.", ["Could not save the progress.", "進行状況を書き込めませんでした。", "无法写入进度。"]),
    ("설치할 파티션이 준비되지 않았습니다.", ["The partition to install to is not ready.", "インストール先のパーティションが準備できていません。", "要安装的分区尚未就绪。"]),
    ("Windows 파일을 복사하지 못했습니다.", ["Could not copy the Windows files.", "Windows のファイルをコピーできませんでした。", "无法复制 Windows 文件。"]),
    ("키보드 종류를 적용하지 못했습니다.", ["Could not apply the keyboard type.", "キーボードの種類を適用できませんでした。", "无法应用键盘类型。"]),
    ("일부 드라이버를 넣지 못했습니다.", ["Could not add some drivers.", "一部のドライバーを追加できませんでした。", "部分驱动程序未能添加。"]),
    ("설정 파일을 복사하지 못했습니다.", ["Could not copy the settings files.", "設定ファイルをコピーできませんでした。", "无法复制设置文件。"]),
    ("새 Windows를 찾지 못했습니다.", ["Could not find the new Windows.", "新しい Windows が見つかりませんでした。", "找不到新 Windows。"]),
    ("부팅 파티션이 준비되지 않았습니다.", ["The boot partition is not ready.", "ブートパーティションが準備できていません。", "启动分区尚未就绪。"]),
    ("부팅 파일을 만들지 못했습니다.", ["Could not create the boot files.", "起動ファイルを作成できませんでした。", "无法创建启动文件。"]),
    ("디스크 작업이 실패했습니다.", ["The disk operation failed.", "ディスクの操作に失敗しました。", "磁盘操作失败。"]),
];

#[cfg(test)]
mod tests {
    use super::*;

    const KOREAN: std::ops::RangeInclusive<char> = '가'..='힣';

    /// 화면에 나올 수 있는 한국어 문구는 모두 표에 있어야 한다. 주석과 로그는 뺀다.
    #[test]
    fn every_message_is_translated() {
        for source in [include_str!("main.rs"), include_str!("steps.rs"), include_str!("scene.rs")] {
            let code = source.split("#[cfg(test)]").next().unwrap();
            for line in code.lines().filter(|l| !l.trim_start().starts_with("//") && !l.contains(".log(")) {
                for text in line.split('"').skip(1).step_by(2).filter(|s| s.chars().any(|c| KOREAN.contains(&c))) {
                    assert!(TABLE.iter().any(|(key, _)| *key == text), "번역이 없습니다: {text}");
                }
            }
        }
    }

    #[test]
    fn translations_keep_placeholders() {
        for (key, all) in TABLE {
            for text in all {
                assert!(!text.is_empty() && !text.chars().any(|c| KOREAN.contains(&c)), "{key}");
                assert_eq!(text.matches("{}").count(), key.matches("{}").count(), "{key}");
            }
        }
        assert_eq!(translate("완료", "ja"), "完了");
        assert_eq!(translate("완료", "ko"), "완료");
        assert_eq!(translate("없는 문구", "en"), "없는 문구");
    }
}
