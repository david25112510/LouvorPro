fn main() {
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&["lan_start", "lan_stop", "lan_reply"]),
    ))
    .expect("erro ao preparar permissões nativas");
}
