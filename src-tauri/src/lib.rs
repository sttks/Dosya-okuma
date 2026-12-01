mod archive;
mod clients;
mod commands;
mod preview;
mod printing;
mod settings;
mod sys;
mod yargidir;
mod yargipro;

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            commands::load_settings,
            commands::save_settings,
            commands::suggest_archive_dir,
            commands::load_archive,
            commands::mark_seen,
            commands::mark_printed,
            commands::bridge_status,
            commands::sync_from_uyap,
            commands::read_for_preview,
            commands::print_pdf,
            commands::open_externally,
            commands::yargipro_schema,
            commands::list_client_files,
            commands::load_clients,
            commands::save_clients,
        ])
        .run(tauri::generate_context!())
        .expect("Dosya Masası başlatılamadı");
}
