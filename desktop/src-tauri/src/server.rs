//! Finds your own Deckbeard server, and shows it in the same window, in a page of its own.
//! That page can't use anything of this program, whatever the server sends.

use std::{fs, net::Ipv4Addr, path::PathBuf, sync::Mutex, time::Duration};

use tauri::{
    menu::{Menu, MenuItem},
    webview::{Color, PageLoadEvent, WebviewBuilder},
    AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, Rect, Url, WebviewUrl, Window, WindowEvent,
};
use tauri_plugin_opener::OpenerExt;

const HOME: &str = "main";
const CARDS: &str = "cards";

#[derive(Default, serde::Serialize, serde::Deserialize)]
pub struct Saved {
    url: String,
    id: String,
}

#[derive(serde::Deserialize)]
struct State {
    version: Option<String>,
    id: Option<String>,
    trouble: Option<Trouble>,
}
#[derive(serde::Deserialize)]
struct Trouble {
    text: String,
}

#[derive(serde::Serialize)]
pub struct Found {
    url: String,
    id: String,
    /// What you should know before you log in there.
    warning: Option<String>,
}

fn file(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app.path().app_config_dir().map_err(|e| e.to_string())?.join("server.json"))
}
fn read(app: &AppHandle) -> Option<Saved> {
    serde_json::from_slice(&fs::read(file(app).ok()?).ok()?).ok()
}

#[tauri::command]
pub fn saved_server(app: AppHandle) -> Option<String> {
    read(&app).map(|s| s.url)
}

/// At home nobody else is listening. Outside, a password needs https.
fn at_home(url: &Url) -> bool {
    let host = url.host_str().unwrap_or("").to_lowercase();
    if let Ok(ip) = host.parse::<Ipv4Addr>() {
        let [a, b, ..] = ip.octets();
        // The last one is what Tailscale uses, and Tailscale is safe by itself.
        return ip.is_private() || ip.is_loopback() || ip.is_link_local() || (a == 100 && (64..128).contains(&b));
    }
    if host.starts_with('[') {
        return host.starts_with("[fd") || host.starts_with("[fe80") || host == "[::1]";
    }
    !host.contains('.') || [".local", ".lan", ".home", ".home.arpa", ".ts.net"].iter().any(|end| host.ends_with(end))
}

/// People type "192.168.1.5:21993" or "cards.example.com", so we try what fits.
fn places(typed: &str) -> Result<Vec<Url>, String> {
    let typed = typed.trim();
    let wrong = || "That isn't an address. It looks like 192.168.1.5:21993 or https://cards.example.com".to_string();
    if typed.is_empty() {
        return Err(wrong());
    }
    let tries: Vec<String> = if typed.contains("://") { vec![typed.into()] } else { vec![format!("https://{typed}"), format!("http://{typed}")] };
    let mut all = vec![];
    for t in tries {
        let mut url = Url::parse(&t).map_err(|_| wrong())?;
        if !matches!(url.scheme(), "http" | "https") || url.host_str().is_none() || !url.username().is_empty() || url.password().is_some() {
            return Err(wrong());
        }
        url.set_path("/");
        url.set_query(None);
        url.set_fragment(None);
        all.push(url.clone());
        // Without a port, also try Deckbeard's own.
        if url.scheme() == "http" && url.port().is_none() && !typed.contains("://") && url.set_port(Some(21993)).is_ok() {
            all.push(url);
        }
    }
    Ok(all)
}

#[tauri::command]
pub async fn find_server(app: AppHandle, address: String) -> Result<Found, String> {
    if rustls::crypto::CryptoProvider::get_default().is_none() {
        let _ = rustls::crypto::ring::default_provider().install_default();
    }
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(8))
        .build()
        .map_err(|e| e.to_string())?;
    let mut answered = false;
    for place in places(&address)? {
        let Ok(answer) = client.get(place.join("api/state").map_err(|e| e.to_string())?).send().await else { continue };
        answered = true;
        let Ok(mut url) = answer.url().join("/") else { continue };
        url.set_query(None);
        let Ok(state) = answer.json::<State>().await else { continue };
        if let Some(trouble) = state.trouble {
            return Err(format!("This is your Deckbeard, but it has a problem. {}", trouble.text));
        }
        let (Some(_), Some(id)) = (state.version, state.id) else { continue };
        let other = read(&app).is_some_and(|s| s.url == url.as_str() && !s.id.is_empty() && s.id != id);
        let warning = if other {
            Some("This is another Deckbeard than last time at this address. Did you start with a new, empty one? If not, don't log in.".into())
        } else if url.scheme() == "http" && !at_home(&url) {
            Some("This address isn't safe outside your home: others could read your password on the way. Use an address that starts with https.".into())
        } else {
            None
        };
        return Ok(Found { url: url.into(), id, warning });
    }
    Err(if answered {
        "Something answers there, but it isn't Deckbeard 0.1.0 or newer. Check the address, and update the server.".into()
    } else {
        "Nothing answers at that address. Check that it's right, and that your server is on.".into()
    })
}

/// Other websites open in your own browser. When Windows can't do that, the page shows the address, so you can copy it.
fn outside(app: &AppHandle, to: &Url) {
    if matches!(to.scheme(), "http" | "https") && app.opener().open_url(to.as_str(), None::<&str>).is_err() {
        if let (Some(cards), Ok(address)) = (app.get_webview(CARDS), serde_json::to_string(to.as_str())) {
            let _ = cards.eval(format!("dispatchEvent(new CustomEvent(\"deckbeard-link\", {{ detail: {address} }}))"));
        }
    }
}
/// In here, a link that asks for a new window does nothing at all: `on_new_window` below never gets it. So these links
/// take the normal way, and `on_navigation` opens them in your own browser. Your cards stay where they are.
const LINKS: &str = r#"(() => {
  const go = (to) => { try { const url = new URL(to, location.href); if (/^https?:$/.test(url.protocol)) location.assign(url.href); } catch {} };
  const click = (e) => {
    const a = e.target.closest?.("a[href]");
    if (!a || e.defaultPrevented || a.hasAttribute("download") || e.button > 1) return;
    if (a.target === "_blank" || e.button === 1 || e.ctrlKey || e.shiftKey || e.metaKey) { e.preventDefault(); go(a.href); }
  };
  addEventListener("click", click); addEventListener("auxclick", click);
  window.open = (to) => { if (to) go(to); return null; };
})();"#;

#[tauri::command]
pub async fn open_server(app: AppHandle, url: String, id: String) -> Result<(), String> {
    let server = Url::parse(&url).map_err(|e| e.to_string())?;
    if !matches!(server.scheme(), "http" | "https") {
        return Err("That isn't an address.".into());
    }
    let path = file(&app)?;
    fs::create_dir_all(path.parent().ok_or("No folder")?).map_err(|e| e.to_string())?;
    fs::write(path, serde_json::to_vec(&Saved { url, id }).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;

    let window = app.get_window(HOME).ok_or("No window")?;
    if let Some(old) = app.get_webview(CARDS) {
        old.close().map_err(|e| e.to_string())?;
    }
    let item = MenuItem::with_id(&app, "home", "Server and updates", true, None::<&str>).map_err(|e| e.to_string())?;
    let menu = Menu::with_items(&app, &[&item]).map_err(|e| e.to_string())?;
    let (origin, opener, second) = (server.origin(), app.clone(), app.clone());
    let cards = WebviewBuilder::new(CARDS, WebviewUrl::External(server))
        .background_color(Color(10, 8, 7, 255))
        // So the page doesn't offer you the program you're already in.
        .initialization_script(format!("window.deckbeardProgram = true; if (window === top) {LINKS}"))
        // Only your server is shown in here. Other links open in your browser.
        .on_navigation(move |to| {
            if to.origin() == origin {
                return true;
            }
            outside(&opener, to);
            false
        })
        .on_new_window(move |to, _| {
            outside(&second, &to);
            tauri::webview::NewWindowResponse::Deny
        })
        // It loads below the edge of the window, and only then takes the place of the first page.
        .on_page_load(|cards, load| {
            if matches!(load.event(), PageLoadEvent::Finished) && view(cards.app_handle()) == View::Opening {
                show(cards.app_handle(), View::Cards(0.0));
            }
        });
    set_view(&app, View::Opening);
    let size = window.inner_size().map_err(|e| e.to_string())?;
    window.add_child(cards, PhysicalPosition::new(0, size.height as i32), size).map_err(|e| e.to_string())?;
    window.set_menu(menu).map_err(|e| e.to_string())?;
    Ok(())
}

/// What the one window shows. The first page always fills it, and your cards lie on top.
#[derive(Clone, Copy, PartialEq)]
pub enum View {
    Home,
    Opening,
    /// Your cards, with this much room left at the bottom for the line about a new version.
    Cards(f64),
}
pub struct Shown(pub Mutex<View>);

fn view(app: &AppHandle) -> View {
    *app.state::<Shown>().0.lock().unwrap()
}
fn set_view(app: &AppHandle, to: View) {
    *app.state::<Shown>().0.lock().unwrap() = to;
}
fn show(app: &AppHandle, to: View) {
    set_view(app, to);
    place(app);
    let front = if to == View::Home { HOME } else { CARDS };
    if let Some(page) = app.get_webview(front) {
        let _ = page.set_focus();
    }
}
/// Puts your cards where they belong, also when the window gets another size.
fn place(app: &AppHandle) {
    let (Some(window), Some(cards)) = (app.get_window(HOME), app.get_webview(CARDS)) else { return };
    let View::Cards(room) = view(app) else {
        if view(app) == View::Home {
            let _ = cards.hide();
        }
        return;
    };
    let (Ok(size), Ok(scale)) = (window.inner_size(), window.scale_factor()) else { return };
    if size.width == 0 || size.height == 0 {
        return; // the window is down in the taskbar
    }
    let height = size.height.saturating_sub((room * scale).ceil() as u32);
    let _ = cards.set_bounds(Rect { position: PhysicalPosition::new(0, 0).into(), size: PhysicalSize::new(size.width, height).into() });
    let _ = cards.show();
}

/// There is a new version: your cards make room for the line at the bottom. It doesn't take over what you're typing.
#[tauri::command]
pub fn show_line(app: AppHandle, height: f64) {
    if matches!(view(&app), View::Cards(_)) {
        set_view(&app, View::Cards(height.clamp(0.0, 200.0)));
        place(&app);
    }
}

#[tauri::command]
pub fn back_to_cards(app: AppHandle) {
    if app.get_webview(CARDS).is_some() {
        show(&app, View::Cards(0.0));
    }
}

pub fn on_menu(app: &AppHandle, event: tauri::menu::MenuEvent) {
    if event.id() == "home" && matches!(view(app), View::Cards(_)) {
        show(app, View::Home);
        let _ = app.emit_to(HOME, "home", ());
    }
}

pub fn on_window(window: &Window, event: &WindowEvent) {
    let app = window.app_handle();
    match event {
        WindowEvent::Resized(_) | WindowEvent::ScaleFactorChanged { .. } => place(app),
        WindowEvent::Focused(true) => {
            let _ = app.emit_to(HOME, "back", ());
        }
        _ => {}
    }
}
