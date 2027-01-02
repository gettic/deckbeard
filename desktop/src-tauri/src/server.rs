//! Finds your own Deckbeard server, and shows it in the same window, in a page of its own.
//! That page can't use anything of this program, whatever the server sends.

use std::{
    fs,
    net::Ipv4Addr,
    path::PathBuf,
    sync::Mutex,
    time::{Duration, Instant},
};

use tauri::{
    webview::{Color, PageLoadEvent, WebviewBuilder},
    AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, Rect, Url, WebviewUrl, Window,
    WindowEvent,
};
use tauri_plugin_opener::OpenerExt;

const HOME: &str = "main";
const CARDS: &str = "cards";
/// All that your server's page can ask of this program, by going to one of these addresses. It never gets there, and
/// hears nothing back. Our own page then does it, or asks you first.
const ASKS: [&str; 4] = ["look", "server", "beta", "stuck"];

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
    Ok(app
        .path()
        .app_config_dir()
        .map_err(|e| e.to_string())?
        .join("server.json"))
}
fn read(app: &AppHandle) -> Option<Saved> {
    serde_json::from_slice(&fs::read(file(app).ok()?).ok()?).ok()
}

#[tauri::command]
pub fn saved_server(app: AppHandle) -> Option<String> {
    read(&app).map(|s| s.url)
}

/// Betas are for people who want to help testing. Whoever installed one by hand gets the next ones too, until they say no.
pub fn wants_beta(app: &AppHandle) -> bool {
    let said = app
        .path()
        .app_config_dir()
        .ok()
        .and_then(|d| fs::read_to_string(d.join("beta.txt")).ok());
    said.map_or(!app.package_info().version.pre.is_empty(), |s| {
        s.trim() == "yes"
    })
}
#[tauri::command]
pub fn set_beta(app: AppHandle, on: bool) -> Result<(), String> {
    let folder = app.path().app_config_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&folder).map_err(|e| e.to_string())?;
    fs::write(folder.join("beta.txt"), if on { "yes" } else { "no" }).map_err(|e| e.to_string())?;
    tell_page(&app);
    Ok(())
}
#[tauri::command]
pub fn saved_beta(app: AppHandle) -> bool {
    wants_beta(&app)
}
/// What your server's page may know about the program.
fn facts(app: &AppHandle) -> String {
    format!(
        "window.deckbeardProgram = \"{}\"; window.deckbeardBeta = {};",
        app.package_info().version,
        wants_beta(app)
    )
}
fn tell_page(app: &AppHandle) {
    if let Some(cards) = app.get_webview(CARDS) {
        let _ = cards.eval(format!(
            "{} dispatchEvent(new Event(\"deckbeard-program\"))",
            facts(app)
        ));
    }
}

/// At home nobody else is listening. Outside, a password needs https.
fn at_home(url: &Url) -> bool {
    let host = url.host_str().unwrap_or("").to_lowercase();
    if let Ok(ip) = host.parse::<Ipv4Addr>() {
        let [a, b, ..] = ip.octets();
        // The last one is what Tailscale uses, and Tailscale is safe by itself.
        return ip.is_private()
            || ip.is_loopback()
            || ip.is_link_local()
            || (a == 100 && (64..128).contains(&b));
    }
    if host.starts_with('[') {
        return host.starts_with("[fd") || host.starts_with("[fe80") || host == "[::1]";
    }
    !host.contains('.')
        || [".local", ".lan", ".home", ".home.arpa", ".ts.net"]
            .iter()
            .any(|end| host.ends_with(end))
}

/// People type "192.168.1.5:21993" or "cards.example.com", so we try what fits.
fn places(typed: &str) -> Result<Vec<Url>, String> {
    let typed = typed.trim();
    let wrong = || {
        "That isn't an address. It looks like https://cards.example.com or 192.168.1.5:21993"
            .to_string()
    };
    if typed.is_empty() {
        return Err(wrong());
    }
    let tries: Vec<String> = if typed.contains("://") {
        vec![typed.into()]
    } else {
        vec![format!("https://{typed}"), format!("http://{typed}")]
    };
    let mut all = vec![];
    for t in tries {
        let mut url = Url::parse(&t).map_err(|_| wrong())?;
        if !matches!(url.scheme(), "http" | "https")
            || url.host_str().is_none()
            || !url.username().is_empty()
            || url.password().is_some()
        {
            return Err(wrong());
        }
        url.set_path("/");
        url.set_query(None);
        url.set_fragment(None);
        all.push(url.clone());
        // Without a port, also try Deckbeard's own.
        if url.scheme() == "http"
            && url.port().is_none()
            && !typed.contains("://")
            && url.set_port(Some(21993)).is_ok()
        {
            all.push(url);
        }
    }
    Ok(all)
}

fn client() -> Result<reqwest::Client, String> {
    if rustls::crypto::CryptoProvider::get_default().is_none() {
        let _ = rustls::crypto::ring::default_provider().install_default();
    }
    reqwest::Client::builder()
        .timeout(Duration::from_secs(8))
        .build()
        .map_err(|e| e.to_string())
}

/// Our own page asks this now and then, so you hear it when your server is gone, whatever its page does.
#[tauri::command]
pub async fn server_answers(app: AppHandle) -> Result<bool, String> {
    let Some(place) = read(&app)
        .and_then(|s| Url::parse(&s.url).ok())
        .and_then(|u| u.join("health").ok())
    else {
        return Ok(true);
    };
    Ok(client()?
        .get(place)
        .send()
        .await
        .is_ok_and(|answer| !answer.status().is_server_error()))
}

/// Something of the real page, and not only the line that says it's opening.
const PAGE: &str = "\"main > :not(noscript, .opening)\"";

/// Your server is back. If its page never came, or is an error, it's opened again. Otherwise nothing you typed is lost.
#[tauri::command]
pub fn mend_cards(app: AppHandle) {
    if let (Some(cards), Some(saved)) = (app.get_webview(CARDS), read(&app)) {
        let url = serde_json::to_string(&saved.url).unwrap_or_default();
        let _ = cards.eval(format!("if (!document.querySelector({PAGE}) || !location.protocol.startsWith(\"http\")) location.href = {url}"));
    }
}

#[tauri::command]
pub async fn find_server(app: AppHandle, address: String) -> Result<Found, String> {
    let client = client()?;
    let mut answered = false;
    for place in places(&address)? {
        let Ok(answer) = client
            .get(place.join("api/state").map_err(|e| e.to_string())?)
            .send()
            .await
        else {
            continue;
        };
        answered = true;
        let Ok(mut url) = answer.url().join("/") else {
            continue;
        };
        url.set_query(None);
        let Ok(state) = answer.json::<State>().await else {
            continue;
        };
        if let Some(trouble) = state.trouble {
            return Err(format!(
                "This is your Deckbeard, but it has a problem. {}",
                trouble.text
            ));
        }
        let (Some(_), Some(id)) = (state.version, state.id) else {
            continue;
        };
        let other =
            read(&app).is_some_and(|s| s.url == url.as_str() && !s.id.is_empty() && s.id != id);
        let warning = if other {
            Some("This is another Deckbeard than last time at this address. Did you start with a new, empty one? If not, don't log in.".into())
        } else if url.scheme() == "http" && !at_home(&url) {
            Some("This address isn't safe outside your home: others could read your password on the way. Use an address that starts with https.".into())
        } else {
            None
        };
        return Ok(Found {
            url: url.into(),
            id,
            warning,
        });
    }
    Err(if answered {
        "Something answers there, but it isn't Deckbeard 0.1.0 or newer. Check the address, and update the server.".into()
    } else {
        "Nothing answers at that address. Check that it's right, and that your server is on.".into()
    })
}

/// Other websites open in your own browser. When Windows can't do that, the page shows the address, so you can copy it.
fn outside(app: &AppHandle, to: &Url) {
    // The window can ask twice for one click, and a quick double click does too. One tab is enough.
    static LAST: Mutex<Option<(String, Instant)>> = Mutex::new(None);
    if let Ok(mut last) = LAST.lock() {
        if last
            .as_ref()
            .is_some_and(|(url, at)| url == to.as_str() && at.elapsed() < Duration::from_secs(1))
        {
            return;
        }
        *last = Some((to.as_str().into(), Instant::now()));
    }
    if matches!(to.scheme(), "http" | "https")
        && app.opener().open_url(to.as_str(), None::<&str>).is_err()
    {
        if let (Some(cards), Ok(address)) =
            (app.get_webview(CARDS), serde_json::to_string(to.as_str()))
        {
            let _ = cards.eval(format!(
                "dispatchEvent(new CustomEvent(\"deckbeard-link\", {{ detail: {address} }}))"
            ));
        }
    }
}

#[tauri::command]
pub async fn open_server(app: AppHandle, url: String, id: String) -> Result<(), String> {
    let server = Url::parse(&url).map_err(|e| e.to_string())?;
    if !matches!(server.scheme(), "http" | "https") {
        return Err("That isn't an address.".into());
    }
    let path = file(&app)?;
    fs::create_dir_all(path.parent().ok_or("No folder")?).map_err(|e| e.to_string())?;
    fs::write(
        path,
        serde_json::to_vec(&Saved { url, id }).map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())?;

    let window = app.get_window(HOME).ok_or("No window")?;
    if let Some(old) = app.get_webview(CARDS) {
        old.close().map_err(|e| e.to_string())?;
    }
    // A page that stays empty says so itself, in case your server answers but its page is broken.
    let empty = format!("{} if (window === top) setTimeout(() => {{ if (!document.querySelector({PAGE})) location.assign(\"/program/stuck\"); }}, 45000);", facts(&app));
    let (origin, opener, second) = (server.origin(), app.clone(), app.clone());
    let cards = WebviewBuilder::new(CARDS, WebviewUrl::External(server))
        .background_color(Color(10, 8, 7, 255))
        // Ctrl with + and -, for who wants everything bigger. And no lists of old addresses and names under the boxes.
        .zoom_hotkeys_enabled(true)
        .general_autofill_enabled(false)
        // So the page doesn't offer you the program you're already in, and can say which version it is.
        .initialization_script(empty)
        // Only your server is shown in here. Other links open in your browser.
        .on_navigation(move |to| {
            if to.origin() == origin {
                if let Some(ask) = to.path().strip_prefix("/program/") {
                    if let Some(ask) = ASKS.into_iter().find(|a| *a == ask) {
                        let app = opener.clone();
                        tauri::async_runtime::spawn(async move { asked(&app, ask) });
                    }
                    return false;
                }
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
            if matches!(load.event(), PageLoadEvent::Finished)
                && view(cards.app_handle()) == View::Opening
            {
                show(cards.app_handle(), View::Cards(0.0));
            }
        });
    set_view(&app, View::Opening);
    let size = window.inner_size().map_err(|e| e.to_string())?;
    window
        .add_child(cards, PhysicalPosition::new(0, size.height as i32), size)
        .map_err(|e| e.to_string())?;
    Ok(())
}

/// Our own bar at the top stays free. It's drawn by the first page.
#[cfg(windows)]
const BAR: f64 = crate::edge::HEIGHT;
#[cfg(not(windows))]
const BAR: f64 = 0.0;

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
    let (Some(window), Some(cards)) = (app.get_window(HOME), app.get_webview(CARDS)) else {
        return;
    };
    let View::Cards(room) = view(app) else {
        if view(app) == View::Home {
            let _ = cards.hide();
        }
        return;
    };
    let (Ok(size), Ok(scale)) = (window.inner_size(), window.scale_factor()) else {
        return;
    };
    if size.width == 0 || size.height == 0 {
        return; // the window is down in the taskbar
    }
    let top = (BAR * scale).round() as u32;
    let height = size
        .height
        .saturating_sub(top + (room * scale).ceil() as u32);
    let _ = cards.set_bounds(Rect {
        position: PhysicalPosition::new(0, top as i32).into(),
        size: PhysicalSize::new(size.width, height).into(),
    });
    let _ = cards.show();
    #[cfg(windows)]
    crate::edge::on_top(app);
}

/// There is a new version: your cards make room for the line at the bottom. It doesn't take over what you're typing.
#[tauri::command]
pub fn show_line(app: AppHandle, height: f64) {
    if matches!(view(&app), View::Cards(_)) {
        set_view(&app, View::Cards(height.clamp(0.0, 200.0)));
        place(&app);
    }
}

/// The buttons in the settings. Our own page does it, and shows it in the line under your cards.
fn asked(app: &AppHandle, what: &str) {
    if !matches!(view(app), View::Cards(_)) {
        return;
    }
    if what == "server" {
        return home(app);
    }
    if what != "stuck" {
        if let Some(page) = app.get_webview(HOME) {
            let _ = page.set_focus();
        }
    }
    let _ = app.emit_to(HOME, what, ());
}

#[tauri::command]
pub fn show_home(app: AppHandle) {
    home(&app);
}
/// The page with your server's address. Only when you ask for it, or when there is no server to show.
pub fn home(app: &AppHandle) {
    if view(app) != View::Home {
        show(app, View::Home);
        let _ = app.emit_to(HOME, "home", ());
    }
}

#[tauri::command]
pub fn back_to_cards(app: AppHandle) {
    if app.get_webview(CARDS).is_some() {
        show(&app, View::Cards(0.0));
    }
}

pub fn on_window(window: &Window, event: &WindowEvent) {
    let app = window.app_handle();
    match event {
        WindowEvent::Resized(_) | WindowEvent::ScaleFactorChanged { .. } => {
            place(app);
            crate::frame::changed(window);
        }
        WindowEvent::Moved(_) => crate::frame::changed(window),
        WindowEvent::Focused(false) | WindowEvent::CloseRequested { .. } => crate::frame::keep(app),
        WindowEvent::Focused(true) => {
            let _ = app.emit_to(HOME, "back", ());
        }
        _ => {}
    }
}
