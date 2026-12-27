use std::process::{Child, Command};
use std::sync::Mutex;
use tauri::Manager;

struct BackendProcess(Mutex<Option<Child>>);

#[tauri::command]
fn backend_status() -> String {
    "http://127.0.0.1:8766".to_string()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(BackendProcess(Mutex::new(None)))
        .setup(|app| {
            // Spawn local FastAPI backend if running in bundled/desktop mode
            let candidate_dirs = [
                std::path::PathBuf::from("/Volumes/Nvme/my_projects/zeroGravity/backend"),
                std::env::current_dir().unwrap_or_default().join("..").join("backend"),
            ];
            for backend_dir in candidate_dirs {
                let python_bin = backend_dir.join(".venv").join("bin").join("python");
                if python_bin.exists() {
                    if let Ok(child) = Command::new(python_bin)
                        .args(["-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8766"])
                        .current_dir(&backend_dir)
                        .spawn()
                    {
                        let state = app.state::<BackendProcess>();
                        if let Ok(mut guard) = state.0.lock() {
                            *guard = Some(child);
                        };
                        break;
                    }
                }
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::Destroyed = event {
                let state = window.state::<BackendProcess>();
                if let Ok(mut guard) = state.0.lock() {
                    if let Some(mut child) = guard.take() {
                        let _ = child.kill();
                    }
                };
            }
        })
        .invoke_handler(tauri::generate_handler![backend_status])
        .run(tauri::generate_context!())
        .expect("error while running ZeroGravity Tauri application");
}
