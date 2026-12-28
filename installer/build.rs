use std::path::PathBuf;
use std::{env, fs};

fn main() {
    // 앱이 만든 NSIS 설치 파일을 안에 넣는다. 테스트할 때는 없어도 된다.
    let root = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap());
    let name = format!("MosinTools_{}_x64-setup.exe", env::var("CARGO_PKG_VERSION").unwrap());
    let source = root.join("../target/release/bundle/nsis").join(name);
    let target = PathBuf::from(env::var("OUT_DIR").unwrap()).join("payload.exe");
    println!("cargo:rerun-if-changed={}", source.display());
    match fs::read(&source) {
        Ok(data) => fs::write(target, data).unwrap(),
        Err(e) if env::var("PROFILE").unwrap() == "release" => panic!("{}: {e}", source.display()),
        Err(_) => fs::write(target, []).unwrap(),
    }

    // Program Files에 설치하므로 관리자 권한이 필요하다.
    println!("cargo:rerun-if-changed=../src-tauri/app.manifest");
    let windows = tauri_build::WindowsAttributes::new()
        .app_manifest(include_str!("../src-tauri/app.manifest"))
        .window_icon_path("../src-tauri/icons/icon.ico");
    tauri_build::try_build(tauri_build::Attributes::new().windows_attributes(windows)).expect("tauri-build");
}
