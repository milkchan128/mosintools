fn main() {
    // 파티션과 부팅 설정을 바꾸려면 관리자 권한이 필요하다.
    let windows = tauri_build::WindowsAttributes::new().app_manifest(include_str!("app.manifest"));
    tauri_build::try_build(tauri_build::Attributes::new().windows_attributes(windows)).expect("tauri-build");
}
