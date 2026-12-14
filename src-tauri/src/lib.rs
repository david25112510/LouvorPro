//! Casca nativa do LouvorPro para Windows (Fase 20, decisão D29).
//!
//! O aplicativo é o MESMO front-end da web (exportação estática em
//! `out/`, servida pelo Tauri/WebView2) em modo local completo e
//! offline. Aqui não há regra de negócio nem comando nativo
//! customizado: só os plugins oficiais que o adaptador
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
//! Conta/sincronização/remoto dependem da nuvem quando ela existir
//! (base da API configurável no front; docs/DESKTOP.md) — nada aqui
//! finge conexão nem guarda credencial.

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
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o LouvorPro");
}
