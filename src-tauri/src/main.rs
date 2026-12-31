// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod auth;
mod bridge;
mod capture;
mod content;
mod db;
mod encryption;
mod users;

use log::{error, LevelFilter};
use tauri_plugin_log::{Target, TargetKind, RotationStrategy, TimezoneStrategy};

fn main() {
    if let Err(e) = db::initialize_db() {
        error!("Failed to initialize database: {}", e);
        return;
    }

    let builder = tauri::Builder::default().plugin(
            tauri_plugin_log::Builder::default()
                .format(move |out, message, record| {
                    let log_message = format!("{}: [{}] {}", record.level(), record.target(), message);
                    out.finish(format_args!(
                        "[{}] {}",
                        chrono::Local::now().format("%Y-%m-%d %H:%M:%S"),
                        log_message
                    ));
                })
                .level(LevelFilter::Trace)
                // Mobile's logger: one file, started over once it passes 2 MB.
                .rotation_strategy(RotationStrategy::KeepOne)
                .max_file_size(2 * 1024 * 1024)
                .timezone_strategy(TimezoneStrategy::UseLocal)
                .target(Target::new(TargetKind::LogDir { file_name: None }))
                .target(Target::new(TargetKind::Stdout))
                .build(),
        );
    #[cfg(feature = "e2e-tests")]
    let builder = builder.plugin(tauri_plugin_wdio_webdriver::init());
    #[cfg(feature = "e2e-tests")]
    let builder = builder.plugin(tauri_plugin_wdio::init());

    builder
        .plugin(tauri_plugin_dialog::init())
        .register_asynchronous_uri_scheme_protocol("osirisvideo", |_ctx, request, responder| {
            tauri::async_runtime::spawn(async move { responder.respond(bridge::serve_video(request).await) });
        })
        .invoke_handler(tauri::generate_handler![
            db::has_activation,
            bridge::db_exec,
            bridge::db_run,
            bridge::db_select,
            bridge::db_delete,
            bridge::api_request,
            bridge::read_app_logs,
            bridge::write_text_file,
            bridge::read_as_base64,
            bridge::read_directory,
            bridge::decrypt_to_file,
            bridge::read_quiz_text,
            bridge::cleanup_decrypted_files,
            bridge::delete_decrypted_file,
            bridge::print_html,
            capture::capture_window,
            capture::html_to_pdf,
            capture::save_snapshot,
            capture::list_snapshots,
            capture::delete_snapshot,
            auth::get_mac_address,
            auth::perform_new_activation,
            auth::perform_reactivation,
            auth::check_activation_expiry,
            auth::get_institution_name,
            auth::list_online_content,
            auth::perform_login,
            content::has_active_content_path,
            content::add_and_set_active_content_path,
            content::get_content_paths,
            content::set_active_content_path,
            content::get_active_content_path,
            content::list_directories_in_path,
            content::delete_content_path,
            content::open_file_in_system,
            encryption::decrypt_file,
            encryption::parse_xml_quiz,
            users::add_user,
            users::get_users,
            users::update_user,
            users::delete_user
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
