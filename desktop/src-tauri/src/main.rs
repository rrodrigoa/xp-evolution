#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::{fs::OpenOptions, io::Write, time::Duration};
use tauri::{webview::PageLoadEvent, Manager};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};

mod sidecar;

struct SmokeMode { handshake: bool, run: bool, installed: bool }

fn workspace_path(app: &tauri::AppHandle) -> Result<std::path::PathBuf, &'static str> {
    #[cfg(debug_assertions)]
    if let Some(path) = std::env::args_os().skip_while(|arg| arg != "--workbench-test-data").nth(1) {
        let path = std::path::PathBuf::from(path);
        if path.is_absolute() && path.is_dir() {
            return Ok(path);
        }
        return Err("IPC_WORKSPACE_UNAVAILABLE");
    }
    app.path().app_local_data_dir().map_err(|_| "IPC_WORKSPACE_UNAVAILABLE")
}

#[tauri::command]
async fn desktop_status(app: tauri::AppHandle, smoke: tauri::State<'_, SmokeMode>) -> Result<serde_json::Value, String> {
    if smoke.installed && sidecar::bundled_path().is_none() {
        app.exit(2);
        return Err("IPC_PACKAGED_SIDECAR_MISSING".into());
    }
    let mut result = tauri::async_runtime::spawn_blocking(sidecar::handshake)
        .await
        .map_err(|_| "IPC_START_FAILED".to_owned())?;
    if smoke.handshake || smoke.run {
        match &result {
            Ok(_) => println!("XP_EVOLUTIONS_DESKTOP_IPC_READY"),
            Err(code) => eprintln!("{code}"),
        }
        if smoke.handshake || result.is_err() {
            app.exit(if result.is_ok() { 0 } else { 2 });
        } else if let Ok(value) = &mut result {
            value["smokeRun"] = serde_json::Value::Bool(true);
        }
    }
    result
}

#[tauri::command]
async fn desktop_operation(app: tauri::AppHandle, method: String, params: serde_json::Value) -> Result<serde_json::Value, String> {
    match method.as_str() {
        "run_comparison" | "evaluate_candidates" | "stage_candidate" | "revoke_candidate"
        | "revision_status" | "rollback" | "research_preview" | "note_open" | "note_preview"
        | "workspace_list" | "workspace_create" | "workspace_open" | "workspace_settings"
        | "workspace_models" | "chat_create" | "chat_open" | "chat_send" | "agent_get" | "agent_save" => {},
        _ => return Err("IPC_METHOD_DENIED".into()),
    }
    let workspace = workspace_path(&app)?;
    tauri::async_runtime::spawn_blocking(move || sidecar::request(&method, params, Some(&workspace)))
        .await.map_err(|_| "IPC_START_FAILED".to_owned())?
}

async fn approve_native(
    app: tauri::AppHandle, title: &'static str, message: String,
    method: &'static str, params: serde_json::Value,
) -> Result<serde_json::Value, String> {
    let workspace = app.path().app_local_data_dir().map_err(|_| "IPC_WORKSPACE_UNAVAILABLE")?;
    tauri::async_runtime::spawn_blocking(move || {
        let yes = app.dialog().message(message).title(title)
            .buttons(MessageDialogButtons::YesNo).blocking_show();
        if !yes {
            return Ok(serde_json::json!({"status": "denied"}));
        }
        sidecar::request(method, params, Some(&workspace))
    }).await.map_err(|_| "IPC_START_FAILED".to_owned())?
}

#[tauri::command]
async fn desktop_research_confirm(
    app: tauri::AppHandle, request_id: String, url: String, domain: String,
) -> Result<serde_json::Value, String> {
    if url.len() > 2048 || !url.starts_with("https://") || url.bytes().any(|b| !(33..=126).contains(&b))
        || request_id.len() != 32 || domain.len() > 253 {
        return Err("RESEARCH_ORIGIN_DENIED".into());
    }
    let message = format!("Allow one read-only HTTPS request to this exact URL?\n\n{url}");
    approve_native(app, "Approve research request", message, "research_approved",
        serde_json::json!({"request_id": request_id, "url": url, "domain": domain})).await
}

#[tauri::command]
async fn desktop_note_confirm(
    app: tauri::AppHandle, request_id: String, before_digest: String, after: String,
) -> Result<serde_json::Value, String> {
    if request_id.len() != 32 || before_digest.len() != 71 || after.len() > 4096 {
        return Err("NATIVE_NOTE_INVALID".into());
    }
    let workspace = app.path().app_local_data_dir().map_err(|_| "IPC_WORKSPACE_UNAVAILABLE")?;
    let review_args = serde_json::json!({"before_digest": before_digest, "after": after});
    let review = tauri::async_runtime::spawn_blocking(move ||
        sidecar::request("note_review", review_args, Some(&workspace))
    ).await.map_err(|_| "IPC_START_FAILED".to_owned())??;
    let path = review["path"].as_str().ok_or("NATIVE_NOTE_INVALID")?;
    let before = review["text"].as_str().ok_or("NATIVE_NOTE_INVALID")?;
    let message = format!("Update this app-owned file?\n{path}\n\nBefore\n{before}\n\nAfter\n{after}");
    approve_native(app, "Approve temporary note edit", message, "note_approved",
        serde_json::json!({"request_id": request_id, "before_digest": before_digest, "after": after})).await
}

#[tauri::command]
fn desktop_smoke_rendered(app: tauri::AppHandle, smoke: tauri::State<'_, SmokeMode>) {
    if smoke.run {
        println!("XP_EVOLUTIONS_DESKTOP_RUN_RENDERED");
        if smoke.installed {
            let proof = std::env::var_os("XP_EVOLUTIONS_SMOKE_OUTPUT").and_then(|path| {
                let mut file = OpenOptions::new().write(true).create_new(true).open(path).ok()?;
                writeln!(file, "{{\"status\":\"completed\",\"bundled_sidecar\":true,\"run_rendered\":true}}").ok()
            });
            if proof.is_none() {
                app.exit(2);
                return;
            }
        }
        app.exit(0);
    }
}

fn main() {
    let smoke = std::env::args().any(|arg| arg == "--smoke");
    let installed = std::env::args().any(|arg| arg == "--smoke-installed");
    let smoke_run = installed || std::env::args().any(|arg| arg == "--smoke-run");
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(SmokeMode { handshake: smoke, run: smoke_run, installed })
        .invoke_handler(tauri::generate_handler![desktop_status, desktop_operation, desktop_smoke_rendered, desktop_research_confirm, desktop_note_confirm])
        .setup(move |app| {
            if smoke || smoke_run {
                let handle = app.handle().clone();
                std::thread::spawn(move || {
                    std::thread::sleep(Duration::from_secs(30));
                    handle.exit(2);
                });
            }
            Ok(())
        })
        .on_page_load(move |webview, event| {
            if (smoke || smoke_run) && webview.label() == "main" && event.event() == PageLoadEvent::Finished {
                println!("XP_EVOLUTIONS_DESKTOP_PAGE_LOADED");
            }
        })
        .run(tauri::generate_context!())
        .expect("XP Evolutions desktop could not start");
}
