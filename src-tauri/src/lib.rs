// Learn more about Tauri commands at https://tauri.app/develop/calling-rust/
use std::fs;
use std::path::Path;
use tauri::Manager;

#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello, {}! You've been greeted from Rust!", name)
}

#[tauri::command]
fn save_impayments_pdf(
    app: tauri::AppHandle,
    file_name: String,
    pdf_bytes: Vec<u8>,
) -> Result<String, String> {
    let downloads_dir = app
        .path()
        .download_dir()
        .map_err(|error| format!("Couldn't find the Downloads folder: {error}"))?;
    fs::create_dir_all(&downloads_dir)
        .map_err(|error| format!("Couldn't create the Downloads folder: {error}"))?;

    let safe_name = Path::new(&file_name)
        .file_name()
        .and_then(|name| name.to_str())
        .filter(|name| name.ends_with(".pdf"))
        .ok_or_else(|| "The report filename is invalid.".to_string())?;
    let requested_path = downloads_dir.join(safe_name);
    let path = if requested_path.exists() {
        let stem = Path::new(safe_name)
            .file_stem()
            .and_then(|stem| stem.to_str())
            .unwrap_or("impagos");
        let mut suffix = 1;
        loop {
            let candidate = downloads_dir.join(format!("{stem} ({suffix}).pdf"));
            if !candidate.exists() {
                break candidate;
            }
            suffix += 1;
        }
    } else {
        requested_path
    };

    fs::write(&path, pdf_bytes)
        .map_err(|error| format!("Couldn't save the report PDF: {error}"))?;
    Ok(path.to_string_lossy().into_owned())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![greet, save_impayments_pdf])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
