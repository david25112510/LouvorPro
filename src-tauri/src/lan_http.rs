//! Transporte HTTP somente na subrede privada do computador. A janela
//! principal conserva a única sessão efêmera e valida papéis/estado com os
//! mesmos schemas TypeScript da web. A LAN nunca recebe rotas de operador,
//! conta, biblioteca, filesystem ou IPC Tauri.
use axum::{
    body::{to_bytes, Body},
    extract::{ConnectInfo, Request, State as AxumState},
    http::{header, HeaderMap, HeaderValue, Method, StatusCode},
    response::Response,
    Router,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::{HashMap, HashSet},
    net::{IpAddr, Ipv4Addr, SocketAddr, TcpListener, UdpSocket},
    sync::{
        atomic::{AtomicBool, AtomicU64, Ordering},
        Arc, Mutex,
    },
    time::{Duration, Instant},
};
use tokio::sync::{oneshot, Semaphore};

pub(crate) const PORT: u16 = 49231;
const MAX_BODY: usize = 8192;
const MAX_INFLIGHT: usize = 96;
const TIMEOUT: Duration = Duration::from_secs(3);
const LEASE: Duration = Duration::from_secs(25);
const CSP: &str = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; worker-src 'none'";
static NEXT_REQUEST: AtomicU64 = AtomicU64::new(1);

#[derive(Clone, Copy)]
pub(crate) struct Network {
    pub(crate) ip: Ipv4Addr,
    pub(crate) mask: Ipv4Addr,
}
impl Network {
    fn contains(&self, ip: IpAddr) -> bool {
        match ip {
            IpAddr::V4(other) => {
                other.is_private()
                    && (u32::from(self.ip) & u32::from(self.mask))
                        == (u32::from(other) & u32::from(self.mask))
            }
            IpAddr::V6(_) => false,
        }
    }
}

pub(crate) fn private_interfaces() -> Result<Vec<Network>, String> {
    let addresses = if_addrs::get_if_addrs()
        .map_err(|_| "Não foi possível identificar a rede do computador.".to_owned())?;
    let mut found = Vec::new();
    for interface in addresses {
        if let if_addrs::IfAddr::V4(addr) = interface.addr {
            let mask = u32::from(addr.netmask);
            if addr.ip.is_private()
                && mask != 0
                && mask != u32::MAX
                && !found.iter().any(|entry: &Network| entry.ip == addr.ip)
            {
                found.push(Network {
                    ip: addr.ip,
                    mask: addr.netmask,
                });
            }
        }
    }
    Ok(found)
}
pub(crate) fn choose_network(mut interfaces: Vec<Network>) -> Option<Network> {
    // Consultar a rota padrão via connect() UDP não envia nenhum pacote.
    // Endereço TEST-NET reservado, sem DNS nem servidor externo. Se o
    // computador está sem internet, ainda escolhe uma interface privada.
    let preferred = UdpSocket::bind("0.0.0.0:0").ok().and_then(|socket| {
        socket.connect("203.0.113.1:9").ok()?;
        socket.local_addr().ok().map(|addr| addr.ip())
    });
    interfaces.sort_by_key(|n| {
        (
            Some(IpAddr::V4(n.ip)) != preferred,
            n.ip.octets()[0] != 192,
            n.ip,
        )
    });
    interfaces.into_iter().next()
}

#[derive(Debug, Serialize)]
pub(crate) struct LanRequest {
    id: String,
    method: String,
    path: String,
    ip: String,
    body: Value,
    cookie: Option<String>,
    reader: Option<String>,
    etag: Option<String>,
}
#[derive(Debug, Deserialize)]
pub(crate) struct LanReply {
    status: u16,
    body: Value,
    cookie: Option<String>,
    etag: Option<String>,
}
pub(crate) type Pending = Arc<Mutex<HashMap<String, oneshot::Sender<LanReply>>>>;

#[derive(Clone)]
struct Bridge {
    deliver: Arc<dyn Fn(&LanRequest) -> bool + Send + Sync>,
    asset_bytes: Arc<dyn Fn(&str) -> Option<(Vec<u8>, String)> + Send + Sync>,
    network: Network,
    address: SocketAddr,
    assets: Arc<HashSet<String>>,
    pending: Pending,
    permits: Arc<Semaphore>,
}
pub(crate) struct Running {
    pub(crate) base: String,
    pub(crate) network: Network,
    pub(crate) checked_at: Instant,
    pub(crate) touched: Arc<Mutex<Instant>>,
    pub(crate) pending: Pending,
    pub(crate) alive: Arc<AtomicBool>,
    stop: oneshot::Sender<()>,
}
pub(crate) fn stop(old: Running) {
    old.alive.store(false, Ordering::Relaxed);
    if let Ok(mut pending) = old.pending.lock() {
        pending.clear();
    }
    let _ = old.stop.send(());
}

fn allowed_api(path: &str, method: &Method) -> bool {
    matches!(
        (path, method.as_str()),
        ("/api/remoto/status", "GET")
            | ("/api/remoto/parear", "POST")
            | ("/api/remoto/sessao", "GET")
            | ("/api/remoto/sessao", "DELETE")
            | ("/api/remoto/comando", "POST")
            | ("/api/acompanhar/entrar", "POST")
            | ("/api/acompanhar/estado", "GET")
    )
}
fn public_asset(path: &str) -> Option<String> {
    match path {
        "/remoto" | "/remoto/" => Some("remoto/index.html".into()),
        "/acompanhar" | "/acompanhar/" => Some("acompanhar/index.html".into()),
        "/icon.svg" | "/favicon.ico" | "/manifest.webmanifest" => Some(path[1..].to_owned()),
        _ if path.starts_with("/_next/static/") || path.starts_with("/icons/") => {
            // Apenas caminhos simples do próprio build. Sem escapes, path
            // traversal, extensão HTML, source map, disco ou fallback index.
            let safe = path.len() <= 500
                && path
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b"/._-~".contains(&b))
                && !path.split('/').any(|p| p == ".." || p == ".");
            let ext = path.rsplit('.').next().unwrap_or("");
            if safe
                && [
                    "js", "css", "woff", "woff2", "svg", "png", "ico", "jpg", "webp", "ttf",
                ]
                .contains(&ext)
            {
                Some(path[1..].to_owned())
            } else {
                None
            }
        }
        _ => None,
    }
}
fn header_value(
    headers: &HeaderMap,
    name: impl axum::http::header::AsHeaderName,
    max: usize,
) -> Option<String> {
    let value = headers.get(name)?.to_str().ok()?;
    (value.len() <= max).then(|| value.to_owned())
}
fn exact_host_and_origin(
    address: SocketAddr,
    ip: IpAddr,
    network: Network,
    headers: &HeaderMap,
    method: &Method,
) -> bool {
    let host = address.to_string();
    network.contains(ip)
        && header_value(headers, header::HOST, 100).as_deref() == Some(host.as_str())
        && header_value(headers, "sec-fetch-site", 32).as_deref() != Some("cross-site")
        && (*method == Method::GET
            || *method == Method::HEAD
            || header_value(headers, header::ORIGIN, 150).as_deref()
                == Some(format!("http://{host}").as_str()))
}

fn response(status: StatusCode, bytes: Vec<u8>, mime: &str) -> Response {
    Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, mime)
        .header(header::CACHE_CONTROL, "no-store")
        .header(header::CONTENT_SECURITY_POLICY, CSP)
        .header(header::X_CONTENT_TYPE_OPTIONS, "nosniff")
        .header(header::X_FRAME_OPTIONS, "DENY")
        .header(header::REFERRER_POLICY, "no-referrer")
        .body(Body::from(bytes))
        .unwrap_or_else(|_| Response::new(Body::empty()))
}
fn error(status: StatusCode, text: &str) -> Response {
    response(
        status,
        json!({ "error": text }).to_string().into_bytes(),
        "application/json",
    )
}
fn json_reply(reply: LanReply) -> Response {
    let status = StatusCode::from_u16(reply.status).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR);
    let mut result = response(
        status,
        if status == StatusCode::NOT_MODIFIED {
            Vec::new()
        } else {
            reply.body.to_string().into_bytes()
        },
        "application/json",
    );
    if let Some(value) = reply
        .cookie
        .and_then(|value| HeaderValue::from_str(&value).ok())
    {
        result.headers_mut().insert(header::SET_COOKIE, value);
    }
    if let Some(value) = reply
        .etag
        .and_then(|value| HeaderValue::from_str(&value).ok())
    {
        result.headers_mut().insert(header::ETAG, value);
    }
    result
}

async fn handle(
    AxumState(bridge): AxumState<Bridge>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    request: Request,
) -> Response {
    let _permit = match bridge.permits.clone().try_acquire_owned() {
        Ok(p) => p,
        Err(_) => {
            return error(
                StatusCode::SERVICE_UNAVAILABLE,
                "Rede local ocupada. Tente novamente.",
            )
        }
    };
    let (parts, body) = request.into_parts();
    if !exact_host_and_origin(
        bridge.address,
        peer.ip(),
        bridge.network,
        &parts.headers,
        &parts.method,
    ) {
        return error(
            StatusCode::FORBIDDEN,
            "Somente a rede local desta interface é permitida.",
        );
    }
    let path = parts.uri.path().to_owned();
    if allowed_api(&path, &parts.method) {
        let body = if parts.method == Method::POST {
            let content_type =
                header_value(&parts.headers, header::CONTENT_TYPE, 100).unwrap_or_default();
            if content_type.split(';').next() != Some("application/json") {
                return error(StatusCode::UNSUPPORTED_MEDIA_TYPE, "Envie JSON.");
            }
            let bytes = match tokio::time::timeout(TIMEOUT, to_bytes(body, MAX_BODY)).await {
                Ok(Ok(bytes)) => bytes,
                _ => return error(StatusCode::BAD_REQUEST, "Corpo grande ou conexão lenta."),
            };
            match serde_json::from_slice(&bytes) {
                Ok(value) => value,
                Err(_) => return error(StatusCode::BAD_REQUEST, "JSON inválido."),
            }
        } else {
            Value::Null
        };
        let id = NEXT_REQUEST.fetch_add(1, Ordering::Relaxed).to_string();
        let (send, receive) = oneshot::channel();
        if let Ok(mut pending) = bridge.pending.lock() {
            pending.insert(id.clone(), send);
        } else {
            return error(StatusCode::SERVICE_UNAVAILABLE, "Canal indisponível.");
        }
        let payload = LanRequest {
            id: id.clone(),
            method: parts.method.as_str().to_owned(),
            path,
            ip: peer.ip().to_string(),
            body,
            cookie: header_value(&parts.headers, header::COOKIE, 4096),
            reader: header_value(&parts.headers, "x-louvorpro-leitor", 64),
            etag: header_value(&parts.headers, header::IF_NONE_MATCH, 200),
        };
        // Encaminha para a sessão autorizada da janela principal.
        let result = if (bridge.deliver)(&payload) {
            tokio::time::timeout(TIMEOUT, receive)
                .await
                .ok()
                .and_then(Result::ok)
        } else {
            None
        };
        if let Ok(mut pending) = bridge.pending.lock() {
            pending.remove(&id);
        }
        return result
            .map(json_reply)
            .unwrap_or_else(|| error(StatusCode::SERVICE_UNAVAILABLE, "Operador indisponível."));
    }
    if parts.method != Method::GET && parts.method != Method::HEAD {
        return error(StatusCode::NOT_FOUND, "Rota não disponível na rede local.");
    }
    let Some(asset_path) = public_asset(&path) else {
        return error(
            StatusCode::NOT_FOUND,
            "Abra /remoto ou /acompanhar pelo QR do operador.",
        );
    };
    if !bridge.assets.contains(&asset_path) {
        return error(StatusCode::NOT_FOUND, "Arquivo não encontrado.");
    }
    // O resolver só conhece o build embarcado. Nunca lemos caminho arbitrário do PC.
    let Some((bytes, mime)) = (bridge.asset_bytes)(&asset_path) else {
        return error(StatusCode::NOT_FOUND, "Arquivo não encontrado.");
    };
    let mut result = response(
        StatusCode::OK,
        if parts.method == Method::HEAD {
            Vec::new()
        } else {
            bytes
        },
        &mime,
    );
    // Chunks com hash do build não contêm dados do culto e podem ser
    // reutilizados pelo celular, poupando Wi-Fi para quem acompanha.
    if asset_path.starts_with("_next/static/") {
        result.headers_mut().insert(
            header::CACHE_CONTROL,
            HeaderValue::from_static("public, max-age=604800, immutable"),
        );
    }
    result
}

/// Inicia o transporte sem dependência de WebView/Tauri: os únicos
/// callbacks são a entrega de pedido e a resolução de asset embarcado.
pub(crate) fn start_server(
    listener: TcpListener,
    network: Network,
    assets: HashSet<String>,
    deliver: impl Fn(&LanRequest) -> bool + Send + Sync + 'static,
    asset_bytes: impl Fn(&str) -> Option<(Vec<u8>, String)> + Send + Sync + 'static,
) -> Result<Running, String> {
    listener
        .set_nonblocking(true)
        .map_err(|_| "Rede local indisponível.")?;
    let address = listener
        .local_addr()
        .map_err(|_| "Rede local indisponível.")?;
    let base = format!("http://{address}");
    let pending = Arc::new(Mutex::new(HashMap::new()));
    let alive = Arc::new(AtomicBool::new(true));
    let touched = Arc::new(Mutex::new(Instant::now()));
    let (stop_sender, stop_receiver) = oneshot::channel();
    let bridge = Bridge {
        deliver: Arc::new(deliver),
        asset_bytes: Arc::new(asset_bytes),
        network,
        address,
        assets: Arc::new(assets),
        pending: pending.clone(),
        permits: Arc::new(Semaphore::new(MAX_INFLIGHT)),
    };
    let worker_alive = alive.clone();
    let worker_touched = touched.clone();
    let worker_pending = pending.clone();
    let runtime = tokio::runtime::Builder::new_multi_thread()
        .worker_threads(2)
        .enable_all()
        .build()
        .map_err(|_| "Não foi possível iniciar o servidor local.")?;
    std::thread::Builder::new()
        .name("louvorpro-lan".into())
        .spawn(move || {
            runtime.block_on(async move {
                if let Ok(listener) = tokio::net::TcpListener::from_std(listener) {
                    let router = Router::new().fallback(handle).with_state(bridge);
                    let server = async {
                        let _ = axum::serve(
                            listener,
                            router.into_make_service_with_connect_info::<SocketAddr>(),
                        )
                        .await;
                    };
                    let watchdog = async {
                        loop {
                            tokio::time::sleep(Duration::from_secs(1)).await;
                            let expired = worker_touched
                                .lock()
                                .map(|seen| seen.elapsed() > LEASE)
                                .unwrap_or(true);
                            if expired {
                                break;
                            }
                        }
                    };
                    // Sem graceful shutdown ilimitado: ao perder o operador ou
                    // fechar a main, derruba também conexões que ficaram pendentes.
                    tokio::select! { _ = server => {}, _ = watchdog => {}, _ = stop_receiver => {} }
                }
            });
            worker_alive.store(false, Ordering::Relaxed);
            if let Ok(mut pending) = worker_pending.lock() {
                pending.clear();
            }
        })
        .map_err(|_| "Não foi possível iniciar o servidor local.")?;
    Ok(Running {
        base,
        network,
        checked_at: Instant::now(),
        touched,
        pending,
        alive,
        stop: stop_sender,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_private_same_subnet() {
        let n = Network {
            ip: Ipv4Addr::new(192, 168, 1, 2),
            mask: Ipv4Addr::new(255, 255, 255, 0),
        };
        assert!(n.contains("192.168.1.20".parse().unwrap()));
        assert!(!n.contains("192.168.2.20".parse().unwrap()));
        assert!(!n.contains("1.1.1.1".parse().unwrap()));
    }
    #[test]
    fn no_admin_or_arbitrary_assets() {
        assert!(allowed_api("/api/remoto/comando", &Method::POST));
        assert!(!allowed_api("/api/remoto/operador", &Method::POST));
        assert!(!allowed_api("/api/acompanhar/operador", &Method::POST));
        assert!(public_asset("/remoto").is_some());
        assert!(public_asset("/_next/static/chunks/x.js").is_some());
        assert!(public_asset("/_next/static/chunks/0~hash.js").is_some());
        for p in [
            "/",
            "/index.html",
            "/privacidade",
            "/.env",
            "/_next/static/../index.html",
            "/_next/static/%2e%2e/x.js",
            "/_next/static/source.js.map",
        ] {
            assert!(public_asset(p).is_none(), "{p}");
        }
    }
    #[test]
    fn origin_and_host_are_exact() {
        let n = Network {
            ip: Ipv4Addr::new(192, 168, 1, 2),
            mask: Ipv4Addr::new(255, 255, 255, 0),
        };
        let address = "192.168.1.2:49231".parse().unwrap();
        let peer = "192.168.1.3".parse().unwrap();
        let mut headers = HeaderMap::new();
        headers.insert(header::HOST, HeaderValue::from_static("192.168.1.2:49231"));
        assert!(exact_host_and_origin(
            address,
            peer,
            n,
            &headers,
            &Method::GET
        ));
        assert!(!exact_host_and_origin(
            address,
            peer,
            n,
            &headers,
            &Method::POST
        ));
        headers.insert(
            header::ORIGIN,
            HeaderValue::from_static("http://192.168.1.2:49231"),
        );
        assert!(exact_host_and_origin(
            address,
            peer,
            n,
            &headers,
            &Method::POST
        ));
        headers.insert(header::HOST, HeaderValue::from_static("evil.example"));
        assert!(!exact_host_and_origin(
            address,
            peer,
            n,
            &headers,
            &Method::POST
        ));
    }
    #[tokio::test]
    async fn actual_handler_checks_routes_and_forwards_bounded_request() {
        let network = Network {
            ip: Ipv4Addr::new(192, 168, 1, 2),
            mask: Ipv4Addr::new(255, 255, 255, 0),
        };
        let address = "192.168.1.2:49231".parse().unwrap();
        let peer = "192.168.1.3:5000".parse().unwrap();
        let pending: Pending = Arc::new(Mutex::new(HashMap::new()));
        let reply_pending = pending.clone();
        let bridge = Bridge {
            deliver: Arc::new(move |request| {
                assert_eq!(request.path, "/api/remoto/comando");
                assert_eq!(request.ip, "192.168.1.3");
                assert_eq!(request.body["type"], "next");
                assert_eq!(request.cookie.as_deref(), Some("test-cookie=opaque"));
                let sender = reply_pending.lock().unwrap().remove(&request.id).unwrap();
                sender
                    .send(LanReply {
                        status: 200,
                        body: json!({"ok": true}),
                        cookie: None,
                        etag: None,
                    })
                    .is_ok()
            }),
            asset_bytes: Arc::new(|path| match path {
                "remoto/index.html" => Some((b"<html>remoto</html>".to_vec(), "text/html".into())),
                "_next/static/chunks/test.js" => {
                    Some((b"console.log(1)".to_vec(), "application/javascript".into()))
                }
                _ => None,
            }),
            network,
            address,
            pending,
            permits: Arc::new(Semaphore::new(2)),
            assets: Arc::new(HashSet::from([
                "remoto/index.html".into(),
                "_next/static/chunks/test.js".into(),
            ])),
        };
        let request = |method: Method, uri: &str, origin: &str, data: String| {
            Request::builder()
                .method(method)
                .uri(uri)
                .header(header::HOST, "192.168.1.2:49231")
                .header(header::ORIGIN, origin)
                .header(header::CONTENT_TYPE, "application/json")
                .header(header::COOKIE, "test-cookie=opaque")
                .body(Body::from(data))
                .unwrap()
        };
        let call = |req| handle(AxumState(bridge.clone()), ConnectInfo(peer), req);
        let success = call(request(
            Method::POST,
            "/api/remoto/comando",
            "http://192.168.1.2:49231",
            r#"{"type":"next"}"#.into(),
        ))
        .await;
        assert_eq!(success.status(), StatusCode::OK);
        assert_eq!(
            &to_bytes(success.into_body(), 64).await.unwrap()[..],
            b"{\"ok\":true}"
        );
        let invalid = call(request(
            Method::POST,
            "/api/remoto/comando",
            "https://other.example",
            "{}".into(),
        ))
        .await;
        assert_eq!(invalid.status(), StatusCode::FORBIDDEN);
        let admin = call(request(
            Method::POST,
            "/api/remoto/operador",
            "http://192.168.1.2:49231",
            "{}".into(),
        ))
        .await;
        assert_eq!(admin.status(), StatusCode::NOT_FOUND);
        let huge = call(request(
            Method::POST,
            "/api/remoto/comando",
            "http://192.168.1.2:49231",
            "x".repeat(MAX_BODY + 1),
        ))
        .await;
        assert_eq!(huge.status(), StatusCode::BAD_REQUEST);
        let page = call(request(Method::GET, "/remoto/", "", String::new())).await;
        assert_eq!(page.status(), StatusCode::OK);
        assert_eq!(page.headers()[header::CONTENT_SECURITY_POLICY], CSP);
        assert_eq!(page.headers()[header::CACHE_CONTROL], "no-store");
        let js = call(request(
            Method::GET,
            "/_next/static/chunks/test.js",
            "",
            String::new(),
        ))
        .await;
        assert_eq!(js.status(), StatusCode::OK);
        assert_eq!(js.headers()[header::CONTENT_TYPE], "application/javascript");
        assert_eq!(
            js.headers()[header::CACHE_CONTROL],
            "public, max-age=604800, immutable"
        );
        assert_eq!(
            call(request(Method::GET, "/index.html", "", String::new()))
                .await
                .status(),
            StatusCode::NOT_FOUND
        );
    }
    #[test]
    fn listener_closes_and_does_not_accept_other_interfaces() {
        use std::io::{Read, Write};
        use std::net::TcpStream;
        let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let address = listener.local_addr().unwrap();
        // Fixture de loopback apenas no teste: o serviço de produção
        // nunca escolhe loopback. Uma origem fora da subrede é recusada.
        let network = Network {
            ip: Ipv4Addr::new(192, 168, 1, 2),
            mask: Ipv4Addr::new(255, 255, 255, 0),
        };
        let running = start_server(listener, network, HashSet::new(), |_| false, |_| None).unwrap();
        let mut stream = TcpStream::connect(address).unwrap();
        stream
            .set_read_timeout(Some(Duration::from_secs(4)))
            .unwrap();
        write!(
            stream,
            "GET /remoto HTTP/1.1\r\nHost: {address}\r\nConnection: close\r\n\r\n"
        )
        .unwrap();
        let mut response = String::new();
        stream.read_to_string(&mut response).unwrap();
        assert!(response.starts_with("HTTP/1.1 403"), "{response}");
        drop(stream);
        stop(running);
        let deadline = Instant::now() + Duration::from_secs(4);
        loop {
            if TcpStream::connect_timeout(&address, Duration::from_millis(100)).is_err() {
                break;
            }
            assert!(Instant::now() < deadline, "listener não fechou");
            std::thread::sleep(Duration::from_millis(30));
        }
    }
}
