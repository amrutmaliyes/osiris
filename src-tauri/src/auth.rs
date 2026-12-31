// src-tauri/src/auth.rs

use crate::db::get_db_path; // Import db module and necessary functions
use chrono::{NaiveDateTime, Utc, DateTime}; // Add chrono to Cargo.toml for date handling
use rusqlite::{Connection, OptionalExtension, Result};
use serde::{Deserialize, Serialize}; // Assuming get_db_path is public in db.rs
use serde::de::DeserializeOwned;
use log::{info, error, warn}; // Added log imports

#[derive(Debug, Serialize, Deserialize, Clone)] // Derive Clone for passing data
pub struct ActivationDetails {
    pub id: i64,
    pub email: String,
    pub organization_name: String,
    pub serial_mac_id: String,
    pub activation_code: String,
    pub start_date: Option<String>, // Use String for dates from DB for simplicity, parse to NaiveDateTime when needed
    pub end_date: Option<String>,
}

// Updated to match frontend camelCase and required fields, will convert to snake_case
#[derive(Debug, Serialize, Deserialize)]
pub struct NewActivationData {
    #[serde(rename = "institutionName")]
    pub institution_name: String,
    #[serde(rename = "headOfInstitution")]
    pub head_of_institution: String,
    #[serde(rename = "mobileNo")]
    pub mobile_no: String,
    #[serde(rename = "serialNumber")]
    pub serial_number: String,
    #[serde(rename = "productKey")]
    pub product_key: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct LoginCredentials {
    pub email: String,
    pub password: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct LoginResponse {
    pub username: String,
    pub role: String,
}

#[derive(Debug, Deserialize)]
struct V2Envelope<T> {
    success: bool,
    data: Option<T>,
    code: Option<String>,
    message: Option<String>,
}

#[derive(Debug, Deserialize)]
struct V2ActivationData {
    message: Option<String>,
    expiry_date: String,
    credentials: ApiCredentials,
}

#[derive(Debug, Deserialize)]
struct V2RenewalData {
    status: String,
    expiry_date: String,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OnlineContentItem {
    pub name: String,
    #[serde(rename = "type")]
    pub item_type: String,
    pub size: Option<u64>,
    pub image_url: Option<String>,
}

#[derive(Debug, Deserialize)]
struct OnlineContentData {
    items: Vec<OnlineContentItem>,
}

fn api_v2_base_url() -> &'static str {
    option_env!("OSIRIS_API_BASE_URL").unwrap_or("http://iactiveapi.lattech.in/api/v2")
}

fn api_v2_app_secret() -> Result<&'static str, String> {
    option_env!("OSIRIS_APP_SECRET")
        .filter(|secret| !secret.is_empty())
        .ok_or_else(|| "The desktop build is missing OSIRIS_APP_SECRET, required by API v2 device endpoints.".to_string())
}

async fn decode_v2<T: DeserializeOwned>(response: reqwest::Response) -> Result<(reqwest::StatusCode, V2Envelope<T>), String> {
    let status = response.status();
    let envelope = response.json::<V2Envelope<T>>().await.map_err(|e| {
        error!("Could not parse API v2 response: {}", e);
        format!("API v2 returned an invalid response: {}", e)
    })?;
    Ok((status, envelope))
}

fn v2_error<T>(status: reqwest::StatusCode, envelope: &V2Envelope<T>) -> String {
    envelope.message.clone()
        .or_else(|| envelope.code.as_ref().map(|code| format!("API v2 request failed ({})", code)))
        .unwrap_or_else(|| format!("API v2 request failed with status {}", status))
}

#[derive(Debug, Deserialize)]
struct ApiCredentials {
    username: String,
    password: String,
}

#[tauri::command]
pub async fn get_mac_address() -> Result<String, String> {
    match mac_address::get_mac_address() {
        Ok(Some(ma)) => {
            info!("Successfully retrieved MAC address.");
            Ok(ma.to_string())
        }
        Ok(None) => {
            warn!("Could not get MAC address: None returned.");
            Err("Could not get MAC address".to_string())
        }
        Err(e) => {
            error!("Failed to get MAC address: {}", e);
            Err(e.to_string())
        }
    }
}

/// Returns only the institution label for the learner shell. Device ids and
/// activation keys stay inside the Rust layer and are never sent to the UI.
#[tauri::command]
pub fn get_institution_name() -> Result<Option<String>, String> {
    let db_path = get_db_path()?;
    if !db_path.exists() {
        return Ok(None);
    }
    let db = Connection::open(&db_path).map_err(|e| e.to_string())?;
    db.query_row(
        "SELECT organization_name FROM Activations ORDER BY id DESC LIMIT 1",
        [],
        |row| row.get(0),
    )
    .optional()
    .map_err(|e| e.to_string())
}

/// Lists a directory from the API v2 online video catalog using the locally
/// stored activation. Credentials remain in Rust and are never returned to UI.
#[tauri::command]
pub async fn list_online_content(path: String, folder: Option<String>) -> Result<Vec<OnlineContentItem>, String> {
    let db_path = get_db_path()?;
    let db = Connection::open(&db_path).map_err(|e| e.to_string())?;
    let activation: Option<(String, String)> = db.query_row(
        "SELECT activation_code, serial_mac_id FROM Activations ORDER BY id DESC LIMIT 1",
        [],
        |row| Ok((row.get(0)?, row.get(1)?)),
    ).optional().map_err(|e| e.to_string())?;
    drop(db);
    let (product_key, device_id) = activation.ok_or_else(|| "This device is not activated".to_string())?;
    let app_secret = api_v2_app_secret()?;
    let api_url = format!("{}/online-video/list", api_v2_base_url().trim_end_matches('/'));
    let response = reqwest::Client::new()
        .get(api_url)
        .header("x-app-secret", app_secret)
        .header("x-product-key", product_key)
        .header("x-device-id", device_id)
        .query(&[("path", path), ("folder", folder.unwrap_or_else(|| "content".to_string()))])
        .send().await.map_err(|e| format!("API v2 catalog request failed: {}", e))?;
    let (status, envelope) = decode_v2::<OnlineContentData>(response).await?;
    if !status.is_success() || !envelope.success {
        return Err(v2_error(status, &envelope));
    }
    envelope.data.map(|data| data.items)
        .ok_or_else(|| "API v2 catalog response was missing data".to_string())
}

#[tauri::command]
pub async fn perform_new_activation(form_data: NewActivationData) -> Result<String, String> {
    info!("Attempting new activation.");
    // 1. Get MAC address
    let mac_id = get_mac_address().await?;

    // Clone the necessary form_data fields for the API request body and DB insert
    let institution_name_clone = form_data.institution_name.clone();
    let head_of_institution_clone = form_data.head_of_institution.clone();
    let mobile_no_clone = form_data.mobile_no.clone();
    let serial_number_clone = form_data.serial_number.clone();
    let product_key_clone = form_data.product_key.clone();

    let api_url = format!("{}/devices/onboard", api_v2_base_url().trim_end_matches('/'));
    let app_secret = api_v2_app_secret()?;
    let request_body = serde_json::json!({
        "institution": institution_name_clone,
        "head_of_institution": head_of_institution_clone,
        "phone_number": mobile_no_clone,
        "serial_key": serial_number_clone,
        "product_key": product_key_clone,
        "mac_id": mac_id,
        "device_id": mac_id,
    });
    let response = reqwest::Client::new()
        .post(api_url)
        .header("x-app-secret", app_secret)
        .json(&request_body)
        .send()
        .await
        .map_err(|e| format!("API v2 onboarding request failed: {}", e))?;
    let (status, envelope) = decode_v2::<V2ActivationData>(response).await?;
    if !status.is_success() || !envelope.success {
        return Err(v2_error(status, &envelope));
    }
    let api_response = envelope.data.ok_or_else(|| "API v2 onboarding response was missing data".to_string())?;

    // 5. Save details to local DB
    info!("Saving new activation details to local DB.");
    let db_path = get_db_path()?;
    let mut db = Connection::open(&db_path).map_err(|e| {
        error!("Failed to open database for new activation: {}", e);
        e.to_string()
    })?;

    let tx = db.transaction().map_err(|e| {
        error!("Failed to start database transaction for new activation: {}", e);
        e.to_string()
    })?;

    // Parse expiry date from API response and format for DB
    let expiry_datetime = DateTime::parse_from_rfc3339(&api_response.expiry_date)
        .map_err(|e| {
            error!("Failed to parse API expiry date for new activation: {}", e);
            format!("Failed to parse API expiry date: {}", e)
        })?;
    let end_date_str = expiry_datetime.with_timezone(&Utc).naive_utc().format("%Y-%m-%d %H:%M:%S").to_string();

    let start_date_str = Utc::now().naive_utc().format("%Y-%m-%d %H:%M:%S").to_string(); // Example start date

    // Insert into Activations table
    tx.execute(
        "INSERT INTO Activations (email, organization_name, serial_mac_id, activation_code, start_date, end_date) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        [&
            api_response.credentials.username,
            &institution_name_clone,
            &mac_id,
            &product_key_clone,
            &start_date_str,
            &end_date_str,
        ],
    ).map_err(|e| {
        error!("Failed to insert activation into DB: {}", e);
        e.to_string()
    })?;

    // Insert the user credentials from the API response
    tx.execute(
        "INSERT INTO Users (username, password, role) VALUES (?1, ?2, ?3)",
        [&
            api_response.credentials.username,
            &api_response.credentials.password, // WARNING: Passwords should be hashed before storing!
            "admin" // Assuming the API registered user is admin, adjust if roles are returned
        ],
    )
    .map_err(|e| {
        error!("Failed to insert user into DB: {}", e);
        e.to_string()
    })?;

    tx.commit().map_err(|e| {
        error!("Failed to commit database transaction for new activation: {}", e);
        e.to_string()
    })?;

    info!("New activation successful.");
    // 6. Return success message (can be from API response)
    Ok(api_response.message.unwrap_or_else(|| "Device onboarded successfully".to_string()))
}

#[tauri::command]
pub async fn perform_reactivation(activation_key: String) -> Result<String, String> {
    info!("Attempting reactivation for key: {}", activation_key);
    // 1. Get MAC address
    let mac_id = get_mac_address().await?;

    let api_url = format!("{}/devices/check-renew", api_v2_base_url().trim_end_matches('/'));
    let app_secret = api_v2_app_secret()?;
    let response = reqwest::Client::new()
        .post(api_url)
        .header("x-app-secret", app_secret)
        .json(&serde_json::json!({ "device_id": mac_id, "product_key": activation_key }))
        .send()
        .await
        .map_err(|e| format!("API v2 activation check failed: {}", e))?;
    let (status, envelope) = decode_v2::<V2RenewalData>(response).await?;
    if !status.is_success() || !envelope.success {
        return Err(v2_error(status, &envelope));
    }
    let api_response = envelope.data.ok_or_else(|| "API v2 activation check response was missing data".to_string())?;

    // 4. Update local DB with new dates from API response
    info!("Updating local DB with reactivation details.");
    let db_path = get_db_path()?;
    let db = Connection::open(&db_path).map_err(|e| {
        error!("Failed to open database for reactivation: {}", e);
        e.to_string()
    })?;

    // Parse expiry date from API response and format for DB
    let expiry_datetime = DateTime::parse_from_rfc3339(&api_response.expiry_date)
        .map_err(|e| {
            error!("Failed to parse API expiry date for reactivation: {}", e);
            format!("Failed to parse API expiry date: {}", e)
        })?;
    let end_date_str = expiry_datetime.with_timezone(&Utc).naive_utc().format("%Y-%m-%d %H:%M:%S").to_string();

    let start_date_str = Utc::now().naive_utc().format("%Y-%m-%d %H:%M:%S").to_string(); // Assuming new start date is now

    let updated_rows = db.execute(
        "UPDATE Activations SET start_date = ?1, end_date = ?2 WHERE activation_code = ?3 AND serial_mac_id = ?4",
        [&start_date_str, &end_date_str, &activation_key, &mac_id],
    ).map_err(|e| {
        error!("Failed to update activation in DB: {}", e);
        e.to_string()
    })?;

    if updated_rows == 0 {
        // This case might need more specific handling depending on your app logic
        // If the API succeeded but no matching local activation was found, maybe insert instead of update?
        warn!("Reactivation API succeeded, but no matching local activation found for key {}", activation_key);
        // For now, we return an error, but you might want to change this.
        return Err("Reactivation succeeded on backend, but failed to update local record.".to_string());
    }

    info!("Reactivation successful.");
    // 5. Return success message from API
    Ok(api_response.status)
}

#[tauri::command]
pub fn check_activation_expiry() -> Result<bool, String> {
    info!("Checking activation expiry.");
    let db_path = get_db_path()?;
    let db = Connection::open(&db_path).map_err(|e| {
        error!("Failed to open database for expiry check: {}", e);
        e.to_string()
    })?;

    let mut stmt = db
        .prepare("SELECT end_date FROM Activations ORDER BY id DESC LIMIT 1")
        .map_err(|e| {
            error!("Failed to prepare statement for expiry check: {}", e);
            e.to_string()
        })?;

    let end_date_str_result: Result<String, _> = stmt.query_row([], |row| row.get(0));

    match end_date_str_result {
        Ok(end_date_str) => {
            info!("Retrieved end_date_str from DB: {}", end_date_str);
            // Attempt to parse the date string using the format observed in the print output
            let end_date = NaiveDateTime::parse_from_str(&end_date_str, "%Y-%m-%d %H:%M:%S")
                .map_err(|e| {
                    error!("Failed to parse end_date_str: {}", e);
                    format!("Failed to parse end_date_str: {}", e)
                })?;
            let now = Utc::now().naive_utc();
            Ok(now > end_date) // True if expired
        }
        Err(rusqlite::Error::QueryReturnedNoRows) => {
            info!("No activation found for expiry check. Treating as expired.");
            Ok(true) // No activation found, treat as expired or requiring activation
        }
        Err(e) => {
            error!("Error querying activation expiry: {}", e);
            Err(e.to_string())
        }
    }
}

#[tauri::command]
pub fn perform_login(credentials: LoginCredentials) -> Result<LoginResponse, String> {
    info!("Attempting local learner login for user: {}", credentials.email);
    let db_path = get_db_path()?;
    let db = Connection::open(&db_path).map_err(|e| {
        error!("Failed to open database for login: {}", e);
        e.to_string()
    })?;
    let mut stmt = db.prepare("SELECT password, role FROM Users WHERE username = ?1")
        .map_err(|e| e.to_string())?;
    let (stored_password, role): (String, String) = stmt
        .query_row([&credentials.email], |row| Ok((row.get(0)?, row.get(1)?)))
        .map_err(|_| "Invalid username or password".to_string())?;
    if stored_password != credentials.password {
        warn!("Local login failed for user {}", credentials.email);
        return Err("Invalid username or password".to_string());
    }
    Ok(LoginResponse { username: credentials.email, role })
}
