use std::process::{Child, Command};
use std::sync::Mutex;
use tauri::Manager;

struct BackendProcess(Mutex<Option<Child>>);

#[tauri::command]
fn backend_status() -> String {
    "http://127.0.0.1:8766".to_string()
}

fn find_python_and_backend() -> Option<(std::path::PathBuf, std::path::PathBuf)> {
    let mut dirs = vec![
        std::path::PathBuf::from("/Volumes/Nvme/my_projects/zeroGravity/backend"),
    ];
    if let Ok(cwd) = std::env::current_dir() {
        dirs.push(cwd.join("backend"));
        dirs.push(cwd.join("..").join("backend"));
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(parent) = exe.parent() {
            dirs.push(parent.join("backend"));
            dirs.push(parent.join("..").join("backend"));
        }
    }

    for backend_dir in dirs {
        #[cfg(target_os = "windows")]
        let python_bin = backend_dir.join(".venv").join("Scripts").join("python.exe");
        #[cfg(not(target_os = "windows"))]
        let python_bin = backend_dir.join(".venv").join("bin").join("python");

        if python_bin.exists() {
            return Some((python_bin, backend_dir));
        }
    }
    None
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(BackendProcess(Mutex::new(None)))
        .setup(|app| {
            if let Some((python_bin, backend_dir)) = find_python_and_backend() {
                if let Ok(child) = Command::new(python_bin)
                    .args(["-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8766"])
                    .current_dir(&backend_dir)
                    .spawn()
                {
                    let state = app.state::<BackendProcess>();
                    if let Ok(mut guard) = state.0.lock() {
                        *guard = Some(child);
                    };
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
