//! IPC exclusivo da janela main; a camada HTTP (lan_http) não conhece
//! Tauri, arquivo, conta nem a lógica do operador.
use crate::lan_http::{
    choose_network, private_interfaces, start_server, stop, LanReply, Running, PORT,
};
use std::{
    collections::HashSet,
    net::TcpListener,
    sync::{atomic::Ordering, Mutex},
    time::{Duration, Instant},
};
use tauri::{AppHandle, Emitter, Manager, State, WebviewWindow};

#[derive(Default)]
pub struct LanNative(Mutex<Option<Running>>);
impl LanNative {
    pub fn stop(&self) {
        if let Ok(mut running) = self.0.lock() {
            if let Some(old) = running.take() {
                stop(old);
            }
        }
    }
}

fn ok_main(window: &WebviewWindow) -> Result<(), String> {
    if window.label() == "main" {
        Ok(())
    } else {
        Err("Apenas a janela principal do operador pode usar a rede local.".into())
    }
}

#[tauri::command]
pub(crate) fn lan_start(
    window: WebviewWindow,
    app: AppHandle,
    state: State<'_, LanNative>,
) -> Result<String, String> {
    ok_main(&window)?;
    let mut running = state.0.lock().map_err(|_| "Rede local indisponível.")?;
    if let Some(current) = running.as_mut() {
        if current.alive.load(Ordering::Relaxed) {
            if current.checked_at.elapsed() >= Duration::from_secs(10) {
                current.checked_at = Instant::now();
                if !private_interfaces()?
                    .iter()
                    .any(|n| n.ip == current.network.ip && n.mask == current.network.mask)
                {
                    if let Some(old) = running.take() {
                        stop(old);
                    }
                    return Err("A rede mudou. Reconecte os celulares pelo novo QR.".into());
                }
            }
            if let Ok(mut touched) = current.touched.lock() {
                *touched = Instant::now();
            }
            return Ok(current.base.clone());
        }
    }
    if let Some(old) = running.take() {
        stop(old);
    }
    let network = choose_network(private_interfaces()?).ok_or(
        "Nenhuma rede IPv4 privada detectada. Conecte o PC e o celular à mesma rede Wi-Fi ou cabo.",
    )?;
    // Porta estável para uso recorrente; se ocupada, o SO escolhe uma livre.
    let listener = TcpListener::bind((network.ip, PORT))
        .or_else(|_| TcpListener::bind((network.ip, 0)))
        .map_err(|_| "Não foi possível abrir a porta na rede privada.")?;
    // Checagem exata impede que o resolver retorne index.html se a rota
    // móvel estiver ausente. Em dev exige gerar o front desktop primeiro.
    let resolver = app.asset_resolver();
    let assets: HashSet<String> = resolver
        .iter()
        .map(|(key, _)| key.trim_start_matches('/').to_owned())
        .collect();
    if !assets.contains("remoto/index.html") || !assets.contains("acompanhar/index.html") {
        return Err(
            "O front móvel não está no aplicativo. Gere/instale a versão desktop completa.".into(),
        );
    }
    drop(resolver);
    let delivery_app = app.clone();
    let asset_app = app;
    let native = start_server(
        listener,
        network,
        assets,
        move |request| {
            delivery_app
                .emit_to("main", "louvorpro:lan-request", request)
                .is_ok()
        },
        move |asset_path| {
            asset_app
                .asset_resolver()
                .get(asset_path.to_owned())
                .map(|asset| (asset.bytes, asset.mime_type))
        },
    )?;
    let base = native.base.clone();
    *running = Some(native);
    Ok(base)
}

#[tauri::command]
pub(crate) fn lan_stop(window: WebviewWindow, state: State<'_, LanNative>) -> Result<(), String> {
    ok_main(&window)?;
    state.stop();
    Ok(())
}

#[tauri::command]
pub(crate) fn lan_reply(
    window: WebviewWindow,
    state: State<'_, LanNative>,
    id: String,
    response: LanReply,
) -> Result<(), String> {
    ok_main(&window)?;
    let running = state.0.lock().map_err(|_| "Rede local indisponível.")?;
    if let Some(current) = running.as_ref() {
        if let Ok(mut pending) = current.pending.lock() {
            if let Some(sender) = pending.remove(&id) {
                let _ = sender.send(response);
            }
        }
    }
    Ok(())
}
