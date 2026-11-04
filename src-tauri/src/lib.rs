/* The native shell around the studio. The web app does the drawing; this gives
   it what a webview can't do alone: save and open files through native
   dialogs, present in a fullscreen window of its own, hand pages to the
   browser, reach the clipboard, and sit under a real menu bar. The page never
   gets a path to write to: every write goes through a dialog the person
   answered. */

use std::{
    fs,
    sync::Mutex,
    time::{SystemTime, UNIX_EPOCH},
};

use tauri::{
    http::{header::CONTENT_TYPE, Response},
    image::Image,
    ipc::{self, InvokeBody, Request},
    menu::{AboutMetadata, Menu, MenuItem, PredefinedMenuItem, Submenu},
    AppHandle, Emitter, Manager, Runtime, Url, WebviewUrl, WebviewWindowBuilder,
};
use tauri_plugin_clipboard_manager::ClipboardExt;
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

/// The page shown in the Present window, served over the `deck` scheme.
#[derive(Default)]
struct Presenting(Mutex<Vec<u8>>);

fn body<'a>(request: &'a Request<'_>) -> Result<&'a [u8], String> {
    match request.body() {
        InvokeBody::Raw(bytes) => Ok(bytes),
        _ => Err("expected raw bytes".into()),
    }
}

fn header(request: &Request<'_>, name: &str) -> String {
    request
        .headers()
        .get(name)
        .and_then(|v| v.to_str().ok())
        .unwrap_or_default()
        .to_string()
}

/// Save bytes wherever the person says. `None` when they cancel.
#[tauri::command]
async fn save_file<R: Runtime>(app: AppHandle<R>, request: Request<'_>) -> Result<Option<String>, String> {
    let name = header(&request, "x-name");
    let mut dialog = app.dialog().file().set_file_name(&name);
    if let Some((_, ext)) = name.rsplit_once('.') {
        dialog = dialog.add_filter(ext.to_uppercase(), &[ext]);
    }
    let Some(path) = dialog.blocking_save_file() else {
        return Ok(None);
    };
    let path = path.into_path().map_err(|e| e.to_string())?;
    fs::write(&path, body(&request)?).map_err(|e| e.to_string())?;
    Ok(Some(path.display().to_string()))
}

/// A deck file the person picks, as bytes; empty when they cancel.
#[tauri::command]
async fn open_deck_file<R: Runtime>(app: AppHandle<R>) -> Result<ipc::Response, String> {
    let picked = app.dialog().file().add_filter("Dithered deck", &["dithered", "json"]).blocking_pick_file();
    let Some(path) = picked else {
        return Ok(ipc::Response::new(Vec::<u8>::new()));
    };
    let path = path.into_path().map_err(|e| e.to_string())?;
    Ok(ipc::Response::new(fs::read(path).map_err(|e| e.to_string())?))
}

/// Hand a page to the default browser: printing to PDF, previewing a landing page.
#[tauri::command]
async fn open_in_browser<R: Runtime>(app: AppHandle<R>, request: Request<'_>) -> Result<(), String> {
    let dir = app.path().app_cache_dir().map_err(|e| e.to_string())?.join("pages");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let name = header(&request, "x-name").replace(['/', '\\'], "-");
    let path = dir.join(if name.is_empty() { "page.html".into() } else { name });
    fs::write(&path, body(&request)?).map_err(|e| e.to_string())?;
    let url = Url::from_file_path(&path).map_err(|_| "bad path".to_string())?;
    app.opener().open_url(url.as_str(), None::<&str>).map_err(|e| e.to_string())
}

/// Present a deck fullscreen in a window of its own, from slide `x-slide` (1-based).
#[tauri::command]
async fn present<R: Runtime>(app: AppHandle<R>, request: Request<'_>) -> Result<(), String> {
    *app.state::<Presenting>().0.lock().unwrap() = body(&request)?.to_vec();
    // Custom schemes are served from a local http host on Windows and Android.
    let base = if cfg!(any(windows, target_os = "android")) { "http://deck.localhost" } else { "deck://localhost" };
    let stamp = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis());
    let url = Url::parse(&format!("{base}/?app={stamp}#{}", header(&request, "x-slide"))).map_err(|e| e.to_string())?;
    // Already presenting: show the new deck in the same window.
    if let Some(window) = app.get_webview_window("present") {
        window.navigate(url).map_err(|e| e.to_string())?;
        return window.set_focus().map_err(|e| e.to_string());
    }
    let handle = app.clone();
    WebviewWindowBuilder::new(&app, "present", WebviewUrl::CustomProtocol(url))
        .title("Dithered · Present")
        .fullscreen(true)
        .focused(true)
        .background_color(tauri::webview::Color(0, 0, 0, 255))
        // The page asks for window things by navigating to these; nothing else leaves it.
        .on_navigation(move |url| match url.path() {
            "/__close" | "/__fullscreen" => {
                let close = url.path() == "/__close";
                let handle = handle.clone();
                tauri::async_runtime::spawn(async move {
                    let Some(window) = handle.get_webview_window("present") else { return };
                    if close {
                        let _ = window.close();
                    } else {
                        let on = window.is_fullscreen().unwrap_or(false);
                        let _ = window.set_fullscreen(!on);
                    }
                });
                false
            }
            _ => true,
        })
        .build()
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn copy_text<R: Runtime>(app: AppHandle<R>, text: String) -> Result<(), String> {
    app.clipboard().write_text(text).map_err(|e| e.to_string())
}

#[tauri::command]
fn copy_png<R: Runtime>(app: AppHandle<R>, request: Request<'_>) -> Result<(), String> {
    let image = Image::from_bytes(body(&request)?).map_err(|e| e.to_string())?;
    app.clipboard().write_image(&image).map_err(|e| e.to_string())
}

/// The menu bar. Standard items stay native, so text fields cut, copy and undo
/// as they should; the studio's own items reach the page as `menu` events.
fn menu<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
    let item = |id: &str, label: &str, keys: Option<&str>| MenuItem::with_id(app, id, label, true, keys);
    let about = AboutMetadata { name: Some("Dithered".into()), ..Default::default() };
    let file = Submenu::with_items(
        app,
        "File",
        true,
        &[
            &item("open-deck", "Open Deck…", Some("CmdOrCtrl+O"))?,
            &item("save-deck", "Save Deck As…", Some("CmdOrCtrl+Shift+S"))?,
            &PredefinedMenuItem::separator(app)?,
            &item("save-png", "Save PNG…", Some("CmdOrCtrl+S"))?,
            &item("deck-html", "Export Deck HTML…", None)?,
            &item("deck-pdf", "Export PDF…", Some("CmdOrCtrl+P"))?,
            &PredefinedMenuItem::separator(app)?,
            &item("present", "Present", Some("CmdOrCtrl+Return"))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::close_window(app, None)?,
        ],
    )?;
    let edit = Submenu::with_items(
        app,
        "Edit",
        true,
        &[
            &PredefinedMenuItem::undo(app, None)?,
            &PredefinedMenuItem::redo(app, None)?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::cut(app, None)?,
            &PredefinedMenuItem::copy(app, None)?,
            &PredefinedMenuItem::paste(app, None)?,
            &PredefinedMenuItem::select_all(app, None)?,
        ],
    )?;
    let view = Submenu::with_items(
        app,
        "View",
        true,
        &[
            &item("tab-avatar", "Avatar", Some("CmdOrCtrl+1"))?,
            &item("tab-background", "Background", Some("CmdOrCtrl+2"))?,
            &item("tab-landing", "Landing", Some("CmdOrCtrl+3"))?,
            &item("tab-deck", "Deck", Some("CmdOrCtrl+4"))?,
            &PredefinedMenuItem::separator(app)?,
            &item("randomize", "Randomize", Some("CmdOrCtrl+R"))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::fullscreen(app, None)?,
        ],
    )?;
    let window = Submenu::with_items(
        app,
        "Window",
        true,
        &[&PredefinedMenuItem::minimize(app, None)?, &PredefinedMenuItem::maximize(app, None)?],
    )?;
    #[cfg(target_os = "macos")]
    {
        let dithered = Submenu::with_items(
            app,
            "Dithered",
            true,
            &[
                &PredefinedMenuItem::about(app, None, Some(about))?,
                &PredefinedMenuItem::separator(app)?,
                &PredefinedMenuItem::services(app, None)?,
                &PredefinedMenuItem::separator(app)?,
                &PredefinedMenuItem::hide(app, None)?,
                &PredefinedMenuItem::hide_others(app, None)?,
                &PredefinedMenuItem::show_all(app, None)?,
                &PredefinedMenuItem::separator(app)?,
                &PredefinedMenuItem::quit(app, None)?,
            ],
        )?;
        Menu::with_items(app, &[&dithered, &file, &edit, &view, &window])
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = about;
        Menu::with_items(app, &[&file, &edit, &view, &window])
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_window_state::Builder::default().with_denylist(&["present"]).build())
        .manage(Presenting::default())
        .register_uri_scheme_protocol("deck", |ctx, _request| {
            let page = ctx.app_handle().state::<Presenting>().0.lock().unwrap().clone();
            Response::builder().header(CONTENT_TYPE, "text/html; charset=utf-8").body(page).unwrap()
        })
        .invoke_handler(tauri::generate_handler![save_file, open_deck_file, open_in_browser, present, copy_text, copy_png])
        .setup(|app| {
            let handle = app.handle().clone();
            app.set_menu(menu(&handle)?)?;
            app.on_menu_event(move |app, event| {
                let _ = app.emit_to("main", "menu", event.id().0.clone());
            });
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Dithered");
}
