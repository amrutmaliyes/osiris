//! Pictures of the app window (the pen's Snapshot) and PDFs of HTML pages (report and paper
//! downloads), through each platform's own webview: mobile uses PixelCopy and expo-print.

use base64::{engine::general_purpose::STANDARD, Engine};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{webview::PageLoadEvent, AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use tokio::sync::oneshot;

type Reply<T> = Arc<Mutex<Option<oneshot::Sender<Result<T, String>>>>>;

fn send<T>(tx: &Reply<T>, result: Result<T, String>) {
    if let Some(tx) = tx.lock().ok().and_then(|mut g| g.take()) {
        let _ = tx.send(result);
    }
}

async fn wait<T>(rx: oneshot::Receiver<Result<T, String>>) -> Result<T, String> {
    tokio::time::timeout(Duration::from_secs(30), rx)
        .await
        .map_err(|_| "Timed out".to_string())?
        .map_err(|_| "No answer from the webview".to_string())?
}

fn now_ms() -> u128 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0)
}

/// What the window shows right now, as a base64 PNG (video frames and web pages included).
#[tauri::command]
pub async fn capture_window(window: WebviewWindow) -> Result<String, String> {
    let (tx, rx) = oneshot::channel();
    let tx: Reply<Vec<u8>> = Arc::new(Mutex::new(Some(tx)));
    window.with_webview(move |webview| platform::snapshot(&webview, tx)).map_err(|e| e.to_string())?;
    Ok(STANDARD.encode(wait(rx).await?))
}

/// Prints `html` to an A4 PDF at `path`, without a dialog, from a window nobody sees.
#[tauri::command]
pub async fn html_to_pdf(app: AppHandle, html: String, path: String) -> Result<(), String> {
    // A file, not a data: URL: a paper with its pictures inlined is too long for one.
    let page = std::env::temp_dir().join(format!("osiris-print-{}.html", now_ms()));
    std::fs::write(&page, html).map_err(|e| e.to_string())?;
    let result = print_page(&app, &page, PathBuf::from(path)).await;
    let _ = std::fs::remove_file(&page);
    result
}

async fn print_page(app: &AppHandle, page: &Path, out: PathBuf) -> Result<(), String> {
    let url = tauri::Url::from_file_path(page).map_err(|_| "Bad page path".to_string())?;
    let (loaded_tx, loaded) = oneshot::channel();
    let loaded_tx: Reply<()> = Arc::new(Mutex::new(Some(loaded_tx)));
    let window = WebviewWindowBuilder::new(app, format!("pdf-{}", now_ms()), WebviewUrl::External(url))
        .visible(false)
        .inner_size(794.0, 1123.0) // A4 at 96 dpi
        .on_page_load(move |_, payload| {
            if payload.event() == PageLoadEvent::Finished {
                send(&loaded_tx, Ok(()));
            }
        })
        .build()
        .map_err(|e| e.to_string())?;
    let result = async {
        wait(loaded).await?;
        let _ = std::fs::remove_file(&out);
        let (tx, rx) = oneshot::channel();
        let tx: Reply<()> = Arc::new(Mutex::new(Some(tx)));
        let target = out.clone();
        window.with_webview(move |webview| platform::pdf(&webview, &target, tx)).map_err(|e| e.to_string())?;
        wait(rx).await?;
        finished(&out).await
    }
    .await;
    let _ = window.destroy();
    result
}

/// The print job may still be writing after it was accepted: done once the PDF has its end marker.
async fn finished(path: &Path) -> Result<(), String> {
    for _ in 0..300 {
        if let Ok(bytes) = std::fs::read(path) {
            if bytes[bytes.len().saturating_sub(1024)..].windows(5).any(|w| w == b"%%EOF") {
                return Ok(());
            }
        }
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
    Err("The PDF was not written".into())
}

fn snapshot_dir(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app.path().app_data_dir().map_err(|e| e.to_string())?.join("snapshots"))
}

/// Saves a snapshot (already cropped to the content) as snapshot-<epoch ms>.png, like mobile.
#[tauri::command]
pub fn save_snapshot(app: AppHandle, png: String) -> Result<String, String> {
    let dir = snapshot_dir(&app)?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = dir.join(format!("snapshot-{}.png", now_ms()));
    std::fs::write(&path, STANDARD.decode(png).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().to_string())
}

/// Saved snapshots, newest first (the names sort by time).
#[tauri::command]
pub fn list_snapshots(app: AppHandle) -> Result<Vec<String>, String> {
    let Ok(entries) = std::fs::read_dir(snapshot_dir(&app)?) else { return Ok(vec![]) }; // none taken yet
    let mut paths: Vec<String> = entries
        .flatten()
        .map(|e| e.path().to_string_lossy().to_string())
        .filter(|p| p.ends_with(".png"))
        .collect();
    paths.sort_unstable_by(|a, b| b.cmp(a));
    Ok(paths)
}

/// Deletes one snapshot; refuses anything outside the snapshots folder.
#[tauri::command]
pub fn delete_snapshot(app: AppHandle, path: String) -> Result<(), String> {
    let path = PathBuf::from(path);
    if path.parent() != Some(snapshot_dir(&app)?.as_path()) {
        return Err("Not a snapshot".into());
    }
    std::fs::remove_file(path).map_err(|e| e.to_string())
}

#[cfg(target_os = "macos")]
mod platform {
    use super::{send, Reply};
    use block2::RcBlock;
    use objc2::{AnyThread, MainThreadMarker};
    use objc2_app_kit::{
        NSBitmapImageFileType, NSBitmapImageRep, NSImage, NSPrintInfo, NSPrintJobSavingURL, NSPrintSaveJob, NSWindow,
    };
    use objc2_foundation::{NSDictionary, NSError, NSPoint, NSRect, NSSize, NSString, NSURL};
    use objc2_web_kit::{WKSnapshotConfiguration, WKWebView};
    use std::path::Path;
    use tauri::webview::PlatformWebview;

    pub fn snapshot(webview: &PlatformWebview, tx: Reply<Vec<u8>>) {
        unsafe {
            let view: &WKWebView = &*webview.inner().cast();
            let config = WKSnapshotConfiguration::new(MainThreadMarker::new_unchecked());
            let done = RcBlock::new(move |image: *mut NSImage, error: *mut NSError| {
                let png = match (image.as_ref(), error.as_ref()) {
                    (Some(image), _) => png(image).ok_or("The picture could not be encoded".to_string()),
                    (None, Some(error)) => Err(error.localizedDescription().to_string()),
                    (None, None) => Err("No picture returned".to_string()),
                };
                send(&tx, png);
            });
            view.takeSnapshotWithConfiguration_completionHandler(Some(&config), &done);
        }
    }

    unsafe fn png(image: &NSImage) -> Option<Vec<u8>> {
        let bitmap = NSBitmapImageRep::imageRepWithData(&*image.TIFFRepresentation()?)?;
        Some(bitmap.representationUsingType_properties(NSBitmapImageFileType::PNG, &NSDictionary::new())?.to_vec())
    }

    pub fn pdf(webview: &PlatformWebview, path: &Path, tx: Reply<()>) {
        const A4: NSSize = NSSize { width: 595.28, height: 841.89 };
        const MARGIN: f64 = 28.35; // 1 cm
        unsafe {
            let view: &WKWebView = &*webview.inner().cast();
            let window: &NSWindow = &*webview.ns_window().cast();
            let info = NSPrintInfo::initWithDictionary(NSPrintInfo::alloc(), &NSDictionary::new());
            info.setPaperSize(A4);
            info.setTopMargin(MARGIN);
            info.setBottomMargin(MARGIN);
            info.setLeftMargin(MARGIN);
            info.setRightMargin(MARGIN);
            info.setVerticallyCentered(false);
            info.setJobDisposition(NSPrintSaveJob);
            let url = NSURL::fileURLWithPath(&NSString::from_str(&path.to_string_lossy()));
            let settings = info.dictionary();
            let _: () = objc2::msg_send![&settings, setObject: &*url, forKey: NSPrintJobSavingURL];

            let operation = view.printOperationWithPrintInfo(&info);
            operation.setShowsPrintPanel(false);
            operation.setShowsProgressPanel(false);
            // WebKit's print view has no size of its own, and prints nothing without one.
            if let Some(printed) = operation.view() {
                printed.setFrame(NSRect::new(NSPoint::new(0.0, 0.0), A4));
            }
            // WebKit renders pages asynchronously, so runOperation() would deadlock; `finished` waits for the file.
            operation.runOperationModalForWindow_delegate_didRunSelector_contextInfo(window, None, None, std::ptr::null_mut());
        }
        send(&tx, Ok(()));
    }
}

#[cfg(windows)]
mod platform {
    use super::{send, Reply};
    use std::path::Path;
    use tauri::webview::PlatformWebview;
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        ICoreWebView2Environment6, ICoreWebView2_7, COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_PNG,
    };
    use webview2_com::{CapturePreviewCompletedHandler, PrintToPdfCompletedHandler};
    use windows::core::{Interface, HSTRING};
    use windows::Win32::Foundation::HGLOBAL;
    use windows::Win32::System::Com::StructuredStorage::CreateStreamOnHGlobal;
    use windows::Win32::System::Com::{IStream, STATFLAG_NONAME, STREAM_SEEK_SET};

    pub fn snapshot(webview: &PlatformWebview, tx: Reply<Vec<u8>>) {
        let reply = tx.clone();
        let start = || -> windows::core::Result<()> {
            unsafe {
                let stream = CreateStreamOnHGlobal(HGLOBAL::default(), true)?;
                let picture = stream.clone();
                let done = CapturePreviewCompletedHandler::create(Box::new(move |result| {
                    send(&reply, result.and_then(|_| read(&picture)).map_err(|e| e.to_string()));
                    Ok(())
                }));
                webview.controller().CoreWebView2()?.CapturePreview(COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_PNG, &stream, &done)
            }
        };
        if let Err(e) = start() {
            send(&tx, Err(e.to_string()));
        }
    }

    unsafe fn read(stream: &IStream) -> windows::core::Result<Vec<u8>> {
        let mut stat = std::mem::zeroed();
        stream.Stat(&mut stat, STATFLAG_NONAME)?;
        stream.Seek(0, STREAM_SEEK_SET, None)?;
        let mut bytes = vec![0u8; stat.cbSize as usize];
        let mut got = 0u32;
        stream.Read(bytes.as_mut_ptr().cast(), bytes.len() as u32, Some(&mut got)).ok()?;
        bytes.truncate(got as usize);
        Ok(bytes)
    }

    pub fn pdf(webview: &PlatformWebview, path: &Path, tx: Reply<()>) {
        let reply = tx.clone();
        let start = || -> windows::core::Result<()> {
            unsafe {
                let settings = webview.environment().cast::<ICoreWebView2Environment6>()?.CreatePrintSettings()?;
                settings.SetPageWidth(8.27)?; // A4, 1 cm margins, in inches
                settings.SetPageHeight(11.69)?;
                settings.SetMarginTop(0.39)?;
                settings.SetMarginBottom(0.39)?;
                settings.SetMarginLeft(0.39)?;
                settings.SetMarginRight(0.39)?;
                settings.SetShouldPrintBackgrounds(true)?;
                settings.SetShouldPrintHeaderAndFooter(false)?;
                let done = PrintToPdfCompletedHandler::create(Box::new(move |result, ok| {
                    send(&reply, match result {
                        Err(e) => Err(e.to_string()),
                        Ok(()) if !ok => Err("Windows could not write the PDF".into()),
                        Ok(()) => Ok(()),
                    });
                    Ok(())
                }));
                let view: ICoreWebView2_7 = webview.controller().CoreWebView2()?.cast()?;
                view.PrintToPdf(&HSTRING::from(path.as_os_str()), &settings, &done)
            }
        };
        if let Err(e) = start() {
            send(&tx, Err(e.to_string()));
        }
    }
}

// ponytail: Linux isn't shipped; WebKitGTK's snapshot_future and PrintOperation would go here.
#[cfg(not(any(target_os = "macos", windows)))]
mod platform {
    use super::{send, Reply};
    use tauri::webview::PlatformWebview;

    pub fn snapshot(_: &PlatformWebview, tx: Reply<Vec<u8>>) {
        send(&tx, Err("Snapshots are not supported on this system".into()));
    }
    pub fn pdf(_: &PlatformWebview, _: &std::path::Path, tx: Reply<()>) {
        send(&tx, Err("PDF export is not supported on this system".into()));
    }
}
