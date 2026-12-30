//! Casca nativa do LouvorPro para Windows (Fase 20, decisão D29).
//!
//! O aplicativo é o MESMO front-end da web (exportação estática em
//! `out/`, servida pelo Tauri/WebView2) em modo local completo e
//! offline. A rede local opcional é apenas transporte HTTP efêmero
//! (lan.rs); as regras de negócio permanecem na janela principal. Os
//! plugins oficiais que o adaptador
//! `lib/platform/desktop.ts` usa, cada um atrás de permissão mínima
//! por janela (`capabilities/`):
//!
//! - `single-instance`: abrir o LouvorPro de novo foca o operador
//!   já aberto em vez de abrir um segundo (dois operadores no mesmo
//!   computador brigariam pela projeção);
//! - `dialog` + `fs`: salvar/abrir backup e importações pelo
//!   diálogo nativo do Windows, com acesso só ao arquivo escolhido;
//! - `global-shortcut`: atalhos globais opcionais, desligados por
//!   padrão e ligados por opt-in do operador na tela.
//!
//! Conta/sincronização dependem da nuvem quando ela existir
//! (base da API configurável no front; docs/DESKTOP.md). Controle remoto
//! e acompanhamento LAN são independentes e só iniciam por opt-in.

mod lan;
mod lan_http;
use tauri::Manager;

pub fn run() {
    tauri::Builder::default()
        // Instância única primeiro (recomendação do plugin): a
        // segunda abertura só traz o operador para a frente.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.show();
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .manage(lan::LanNative::default())
        .invoke_handler(tauri::generate_handler![
            lan::lan_start,
            lan::lan_stop,
            lan::lan_reply
        ])
        .on_window_event(|window, event| {
            if window.label() == "main" && matches!(event, tauri::WindowEvent::Destroyed) {
                window.state::<lan::LanNative>().stop();
            }
        })
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o LouvorPro");
}
