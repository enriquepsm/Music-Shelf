use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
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
            set_meta_value
        ])
        .run(tauri::generate_context!())
        .expect("error while running Music Shelf");
}
