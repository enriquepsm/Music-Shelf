mod windows_media;

use lofty::file::{AudioFile, FileType, TaggedFileExt};
use lofty::probe::Probe;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::DialogExt;

#[derive(Debug, Serialize, Deserialize, Default)]
struct AppConfig {
    library_dir: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct LibraryConfigResponse {
    library_dir: String,
    default_dir: String,
    is_custom: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct WrittenFileInfo {
    path: String,
    size: u64,
}

fn config_file_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Falha ao localizar pasta de dados do app: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("Falha ao criar pasta de dados: {e}"))?;
    Ok(dir.join("config.json"))
}

fn default_library_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Falha ao localizar pasta de dados do app: {e}"))?;
    Ok(dir.join("library"))
}

fn load_config(app: &AppHandle) -> Result<AppConfig, String> {
    let path = config_file_path(app)?;
    if !path.exists() {
        return Ok(AppConfig::default());
    }
    let raw = fs::read_to_string(&path).map_err(|e| format!("Erro ao ler config.json: {e}"))?;
    serde_json::from_str(&raw).map_err(|e| format!("Erro ao interpretar config.json: {e}"))
}

fn save_config(app: &AppHandle, cfg: &AppConfig) -> Result<(), String> {
    let path = config_file_path(app)?;
    let raw = serde_json::to_string_pretty(cfg).map_err(|e| format!("Erro ao serializar config: {e}"))?;
    fs::write(&path, raw).map_err(|e| format!("Erro ao salvar config.json: {e}"))
}

fn resolve_library_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let cfg = load_config(app)?;
    let dir = match cfg.library_dir {
        Some(custom) if !custom.trim().is_empty() => PathBuf::from(custom),
        _ => default_library_dir(app)?,
    };
    fs::create_dir_all(dir.join("albums"))
        .map_err(|e| format!("Não foi possível acessar/criar a pasta da biblioteca: {e}"))?;
    Ok(dir)
}

fn sanitize_segment(input: &str) -> Result<String, String> {
    let cleaned: String = input
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
        .collect();
    if cleaned.is_empty() || cleaned == "." || cleaned == ".." || cleaned.contains("..") {
        return Err("Nome de arquivo ou pasta inválido.".to_string());
    }
    Ok(cleaned)
}

#[tauri::command]
fn get_library_config(app: AppHandle) -> Result<LibraryConfigResponse, String> {
    let default_dir = default_library_dir(&app)?;
    let cfg = load_config(&app)?;
    let is_custom = cfg
        .library_dir
        .as_ref()
        .map(|s| !s.trim().is_empty())
        .unwrap_or(false);
    let current = resolve_library_dir(&app)?;
    Ok(LibraryConfigResponse {
        library_dir: current.to_string_lossy().to_string(),
        default_dir: default_dir.to_string_lossy().to_string(),
        is_custom,
    })
}

#[tauri::command]
fn set_library_dir(app: AppHandle, path: String) -> Result<LibraryConfigResponse, String> {
    let trimmed = path.trim();
    let mut cfg = load_config(&app)?;
    if trimmed.is_empty() {
        cfg.library_dir = None;
    } else {
        let target = PathBuf::from(trimmed);
        fs::create_dir_all(target.join("albums"))
            .map_err(|e| format!("Não foi possível criar a pasta escolhida: {e}"))?;
        cfg.library_dir = Some(target.to_string_lossy().to_string());
    }
    save_config(&app, &cfg)?;
    get_library_config(app)
}

#[tauri::command]
async fn pick_library_folder(app: AppHandle) -> Result<Option<String>, String> {
    let current = resolve_library_dir(&app).ok();
    let (tx, rx) = std::sync::mpsc::channel();
    let mut builder = app.dialog().file().set_title("Escolher pasta da biblioteca Music Shelf");
    if let Some(dir) = current {
        if dir.exists() {
            builder = builder.set_directory(dir);
        }
    }
    builder.pick_folder(move |folder| {
        let _ = tx.send(folder.map(|f| f.to_string()));
    });
    rx.recv().map_err(|e| format!("Erro ao aguardar seleção de pasta: {e}"))
}

#[tauri::command]
fn open_library_folder(app: AppHandle) -> Result<(), String> {
    let dir = resolve_library_dir(&app)?;
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .arg(&dir)
            .spawn()
            .map_err(|e| format!("Não foi possível abrir o Explorer: {e}"))?;
    }
    Ok(())
}

#[tauri::command]
async fn list_albums(app: AppHandle) -> Result<Vec<Value>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let lib_dir = resolve_library_dir(&app)?;
        let albums_dir = lib_dir.join("albums");
        let mut albums: Vec<Value> = Vec::new();

        if let Ok(entries) = fs::read_dir(&albums_dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if !path.is_dir() {
                    continue;
                }
                let meta_path = path.join("album.json");
                if !meta_path.exists() {
                    continue;
                }
                if let Ok(raw) = fs::read_to_string(&meta_path) {
                    if let Ok(mut album) = serde_json::from_str::<Value>(&raw) {
                        if let Some(cover_file) = album.get("coverFile").and_then(|v| v.as_str()) {
                            let cover_path = path.join(cover_file);
                            if cover_path.exists() {
                                let size = fs::metadata(&cover_path).map(|m| m.len()).unwrap_or(0);
                                album["coverPath"] = json!(cover_path.to_string_lossy().to_string());
                                album["coverSize"] = json!(size);
                            }
                        }
                        if let Some(tracks) = album.get_mut("tracks").and_then(|v| v.as_array_mut()) {
                            for track in tracks.iter_mut() {
                                if let Some(audio_file) = track.get("audioFile").and_then(|v| v.as_str()) {
                                    let audio_path = path.join(audio_file);
                                    if audio_path.exists() {
                                        let size = fs::metadata(&audio_path).map(|m| m.len()).unwrap_or(0);
                                        track["audioPath"] = json!(audio_path.to_string_lossy().to_string());
                                        track["audioSize"] = json!(size);
                                    }
                                }
                            }
                        }
                        albums.push(album);
                    }
                }
            }
        }

        albums.sort_by_key(|a| a.get("createdAt").and_then(|v| v.as_u64()).unwrap_or(0));
        Ok(albums)
    })
    .await
    .map_err(|e| format!("Erro interno ao listar álbuns: {e}"))?
}

#[tauri::command]
async fn write_album_file(app: AppHandle, request: tauri::ipc::Request<'_>) -> Result<WrittenFileInfo, String> {
    let album_id = request
        .headers()
        .get("x-album-id")
        .and_then(|v| v.to_str().ok())
        .ok_or_else(|| "Cabeçalho x-album-id ausente.".to_string())?
        .to_string();
    let file_name = request
        .headers()
        .get("x-file-name")
        .and_then(|v| v.to_str().ok())
        .ok_or_else(|| "Cabeçalho x-file-name ausente.".to_string())?
        .to_string();

    let safe_album = sanitize_segment(&album_id)?;
    let safe_file = sanitize_segment(&file_name)?;

    let bytes: Vec<u8> = match request.body() {
        tauri::ipc::InvokeBody::Raw(data) => data.to_vec(),
        _ => return Err("Corpo binário esperado.".to_string()),
    };

    tauri::async_runtime::spawn_blocking(move || {
        let lib_dir = resolve_library_dir(&app)?;
        let album_dir = lib_dir.join("albums").join(safe_album);
        fs::create_dir_all(&album_dir).map_err(|e| format!("Erro ao criar pasta do álbum: {e}"))?;

        let target_path = album_dir.join(safe_file);
        let size = bytes.len() as u64;
        fs::write(&target_path, &bytes).map_err(|e| format!("Erro ao gravar arquivo: {e}"))?;

        Ok(WrittenFileInfo {
            path: target_path.to_string_lossy().to_string(),
            size,
        })
    })
    .await
    .map_err(|e| format!("Erro interno ao gravar arquivo: {e}"))?
}

#[tauri::command]
async fn save_album_meta(app: AppHandle, album: Value) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let album_id = album
            .get("id")
            .and_then(|v| v.as_str())
            .ok_or_else(|| "ID do álbum ausente.".to_string())?;
        let safe_album = sanitize_segment(album_id)?;

        let lib_dir = resolve_library_dir(&app)?;
        let album_dir = lib_dir.join("albums").join(safe_album);
        fs::create_dir_all(&album_dir).map_err(|e| format!("Erro ao criar pasta do álbum: {e}"))?;

        let meta_path = album_dir.join("album.json");
        let raw = serde_json::to_string_pretty(&album)
            .map_err(|e| format!("Erro ao serializar metadados do álbum: {e}"))?;
        fs::write(&meta_path, raw).map_err(|e| format!("Erro ao salvar album.json: {e}"))?;

        // Clean up orphaned files in album_dir not referenced by album.json
        let mut referenced: HashSet<String> = HashSet::new();
        referenced.insert("album.json".to_string());
        if let Some(cover_file) = album.get("coverFile").and_then(|v| v.as_str()) {
            referenced.insert(cover_file.to_string());
        }
        if let Some(tracks) = album.get("tracks").and_then(|v| v.as_array()) {
            for track in tracks {
                if let Some(audio_file) = track.get("audioFile").and_then(|v| v.as_str()) {
                    referenced.insert(audio_file.to_string());
                }
            }
        }
        if let Ok(entries) = fs::read_dir(&album_dir) {
            for entry in entries.flatten() {
                let p = entry.path();
                if p.is_file() {
                    if let Some(name) = p.file_name().and_then(|n| n.to_str()) {
                        if !referenced.contains(name) {
                            let _ = fs::remove_file(&p);
                        }
                    }
                }
            }
        }

        Ok(())
    })
    .await
    .map_err(|e| format!("Erro interno ao salvar metadados: {e}"))?
}

#[tauri::command]
async fn delete_album_folder(app: AppHandle, album_id: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let safe_album = sanitize_segment(&album_id)?;
        let lib_dir = resolve_library_dir(&app)?;
        let album_dir = lib_dir.join("albums").join(safe_album);
        if album_dir.exists() {
            fs::remove_dir_all(&album_dir).map_err(|e| format!("Erro ao remover pasta do álbum: {e}"))?;
        }
        Ok(())
    })
    .await
    .map_err(|e| format!("Erro interno ao remover álbum: {e}"))?
}

fn meta_json_path(lib_dir: &Path) -> PathBuf {
    lib_dir.join("meta.json")
}

#[tauri::command]
fn get_meta_value(app: AppHandle, key: String) -> Result<Value, String> {
    let lib_dir = resolve_library_dir(&app)?;
    let path = meta_json_path(&lib_dir);
    if !path.exists() {
        return Ok(Value::Null);
    }
    let raw = fs::read_to_string(&path).map_err(|e| format!("Erro ao ler meta.json: {e}"))?;
    let map: serde_json::Map<String, Value> = serde_json::from_str(&raw).unwrap_or_default();
    Ok(map.get(&key).cloned().unwrap_or(Value::Null))
}

#[tauri::command]
fn set_meta_value(app: AppHandle, key: String, value: Value) -> Result<(), String> {
    let lib_dir = resolve_library_dir(&app)?;
    let path = meta_json_path(&lib_dir);
    let mut map: serde_json::Map<String, Value> = if path.exists() {
        fs::read_to_string(&path)
            .ok()
            .and_then(|raw| serde_json::from_str(&raw).ok())
            .unwrap_or_default()
    } else {
        serde_json::Map::new()
    };
    map.insert(key, value);
    let raw = serde_json::to_string_pretty(&map)
        .map_err(|e| format!("Erro ao serializar meta.json: {e}"))?;
    fs::write(&path, raw).map_err(|e| format!("Erro ao salvar meta.json: {e}"))
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct TrackPropertiesResponse {
    file_type: String,
    file_path: String,
    file_size: u64,
    added_timestamp_ms: Option<u64>,
    bitrate_kbps: Option<u32>,
    sample_rate_hz: Option<u32>,
    channels: Option<u8>,
    duration_secs: Option<f64>,
}

fn format_file_type(ft: FileType, ext_fallback: &str) -> String {
    match ft {
        FileType::Flac => "FLAC (Áudio sem perda)".to_string(),
        FileType::Mpeg => "MP3 (MPEG Audio)".to_string(),
        FileType::Wav => "WAV (Áudio PCM)".to_string(),
        FileType::Mp4 => "M4A / MP4 (AAC / ALAC)".to_string(),
        FileType::Vorbis => "OGG (Vorbis)".to_string(),
        FileType::Opus => "OPUS (Ogg Opus)".to_string(),
        FileType::Aiff => "AIFF (Áudio sem perda)".to_string(),
        FileType::Aac => "AAC (Advanced Audio Coding)".to_string(),
        FileType::WavPack => "WavPack (WV)".to_string(),
        FileType::Ape => "APE (Monkey's Audio)".to_string(),
        _ => {
            if ext_fallback.is_empty() {
                "Arquivo de Áudio".to_string()
            } else {
                ext_fallback.to_uppercase()
            }
        }
    }
}

#[tauri::command]
async fn get_track_properties(path: String) -> Result<TrackPropertiesResponse, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let p = PathBuf::from(&path);
        if !p.exists() {
            return Err("Arquivo de áudio não encontrado no disco.".to_string());
        }

        let meta = fs::metadata(&p).map_err(|e| format!("Erro ao ler metadados do arquivo: {e}"))?;
        let file_size = meta.len();

        let added_timestamp_ms = meta
            .created()
            .or_else(|_| meta.modified())
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as u64);

        let ext = p
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("")
            .to_lowercase();

        let mut file_type = if ext.is_empty() {
            "Arquivo de Áudio".to_string()
        } else {
            ext.to_uppercase()
        };
        let mut bitrate_kbps: Option<u32> = None;
        let mut sample_rate_hz: Option<u32> = None;
        let mut channels: Option<u8> = None;
        let mut duration_secs: Option<f64> = None;

        if let Ok(probe) = Probe::open(&p) {
            if let Ok(tagged) = probe.read() {
                file_type = format_file_type(tagged.file_type(), &ext);
                let props = tagged.properties();
                bitrate_kbps = props.audio_bitrate().or_else(|| props.overall_bitrate());
                sample_rate_hz = props.sample_rate();
                channels = props.channels();
                let dur = props.duration().as_secs_f64();
                if dur > 0.0 {
                    duration_secs = Some(dur);
                }
            }
        }

        Ok(TrackPropertiesResponse {
            file_type,
            file_path: p.to_string_lossy().to_string(),
            file_size,
            added_timestamp_ms,
            bitrate_kbps,
            sample_rate_hz,
            channels,
            duration_secs,
        })
    })
    .await
    .map_err(|e| format!("Erro interno ao ler propriedades da faixa: {e}"))?
}

#[tauri::command]
fn reveal_file_in_explorer(path: String) -> Result<(), String> {
    let p = PathBuf::from(&path);
    #[cfg(target_os = "windows")]
    {
        if p.exists() {
            std::process::Command::new("explorer")
                .arg(format!("/select,{}", p.to_string_lossy()))
                .spawn()
                .map_err(|e| format!("Não foi possível abrir o Explorer: {e}"))?;
        }
    }
    Ok(())
}

#[cfg(target_os = "windows")]
extern "system" {
    fn SetThreadExecutionState(esFlags: u32) -> u32;
}

#[cfg(target_os = "windows")]
fn sleep_guard_sender() -> &'static std::sync::mpsc::Sender<bool> {
    use std::sync::{mpsc, OnceLock};
    use std::time::Duration;

    static SENDER: OnceLock<mpsc::Sender<bool>> = OnceLock::new();
    SENDER.get_or_init(|| {
        let (tx, rx) = mpsc::channel::<bool>();
        std::thread::spawn(move || {
            const ES_CONTINUOUS: u32 = 0x8000_0000;
            const ES_SYSTEM_REQUIRED: u32 = 0x0000_0001;
            const ES_AWAYMODE_REQUIRED: u32 = 0x0000_0040;

            let mut preventing = false;
            loop {
                let msg = if preventing {
                    match rx.recv_timeout(Duration::from_secs(30)) {
                        Ok(val) => Some(val),
                        Err(mpsc::RecvTimeoutError::Timeout) => None,
                        Err(mpsc::RecvTimeoutError::Disconnected) => break,
                    }
                } else {
                    match rx.recv() {
                        Ok(val) => Some(val),
                        Err(_) => break,
                    }
                };

                if let Some(val) = msg {
                    preventing = val;
                }

                unsafe {
                    if preventing {
                        SetThreadExecutionState(
                            ES_CONTINUOUS | ES_SYSTEM_REQUIRED | ES_AWAYMODE_REQUIRED,
                        );
                    } else {
                        SetThreadExecutionState(ES_CONTINUOUS);
                    }
                }
            }

            unsafe {
                SetThreadExecutionState(ES_CONTINUOUS);
            }
        });
        tx
    })
}

#[tauri::command]
fn set_prevent_sleep(prevent: bool) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        sleep_guard_sender()
            .send(prevent)
            .map_err(|e| format!("Falha ao atualizar prevenção de suspensão: {e}"))?;
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = prevent;
    }
    Ok(())
}

#[tauri::command]
fn set_taskbar_playing(app: AppHandle, playing: bool) -> Result<(), String> {
    windows_media::update_taskbar_play_state(&app, playing);
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    windows_media::register_app_user_model_id();
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            windows_media::init_taskbar_buttons(app.handle());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_library_config,
            set_library_dir,
            pick_library_folder,
            open_library_folder,
            list_albums,
            write_album_file,
            save_album_meta,
            delete_album_folder,
            get_meta_value,
            set_meta_value,
            set_prevent_sleep,
            set_taskbar_playing,
            get_track_properties,
            reveal_file_in_explorer
        ])
        .run(tauri::generate_context!())
        .expect("error while running Music Shelf");
}
