mod commands;
mod convert;
mod files;
mod state;

use convert::ConversionManager;
use state::AppRuntimeState;
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(ConversionManager::default())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let config_dir = app
                .path()
                .app_config_dir()
                .unwrap_or_else(|_| std::env::temp_dir().join("Varaq"));
            let data_dir = app
                .path()
                .app_data_dir()
                .unwrap_or_else(|_| config_dir.clone());
            let library_dir = data_dir.join("library");

            let _ = std::fs::create_dir_all(&library_dir);
            let _ = app.asset_protocol_scope().allow_directory(&library_dir, true);
            if let Ok(cache_dir) = app.path().app_cache_dir() {
                let _ = app.asset_protocol_scope().allow_directory(&cache_dir, true);
            }

            let runtime_state = AppRuntimeState::new(config_dir, library_dir);
            app.manage(runtime_state);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_startup_context,
            commands::list_library_documents,
            commands::open_markdown_file,
            commands::save_markdown_file,
            commands::save_markdown_to_library,
            commands::delete_library_document,
            commands::export_html_file,
            commands::resolve_editor_image_path,
            commands::start_conversion,
            commands::cancel_conversion,
            commands::resolve_and_open_relative,
            commands::open_external_url,
            commands::update_preferences,
            commands::set_file_direction,
            commands::set_file_scroll,
            commands::remove_recent_file,
            commands::clear_recent_files,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Varaq Android");
}
