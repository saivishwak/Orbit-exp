#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod metrics;
mod odyssey;

use anyhow::{Context, Result};
use chrono::{DateTime, Utc};
use directories::BaseDirs;
use metrics::MetricsStore;
use odyssey::{
    AddThreadMembersInput, AppInfo, AppMetrics, ChannelSummary, CreateChannelInput,
    CreateThreadInput, InstalledAgentSummary, ListProviderModelsInput, LlmPreferenceSettings,
    OdysseyError, OdysseyService, OdysseyStore, ProviderModelSummary, RenameChannelInput,
    ResolvePermissionInput, SendThreadMessageInput, SendThreadMessageResponse, ThreadDetail,
    ThreadMessage, ThreadSummary, UpdateChannelDefaultAgentInput, UpdateChannelLlmPreferenceInput,
    UpdateLlmPreferencesInput,
};
use odyssey_rs_runtime::{OdysseyRuntime, RuntimeConfig};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use tauri::Emitter;

#[derive(Clone)]
struct AppState {
    odyssey: Arc<OdysseyService>,
    started_at: DateTime<Utc>,
}

#[tauri::command]
async fn odyssey_get_info(state: tauri::State<'_, AppState>) -> Result<AppInfo, OdysseyError> {
    let uptime_seconds = (Utc::now() - state.started_at).num_seconds();
    let default_channel_id = state
        .odyssey
        .list_channels()?
        .into_iter()
        .next()
        .map(|channel| channel.id);

    Ok(AppInfo {
        version: env!("CARGO_PKG_VERSION").to_string(),
        started_at: state.started_at,
        uptime_seconds,
        default_channel_id,
    })
}

#[tauri::command]
async fn odyssey_get_metrics(
    state: tauri::State<'_, AppState>,
) -> Result<AppMetrics, OdysseyError> {
    state.odyssey.metrics()
}

#[tauri::command]
async fn odyssey_list_installed_agents(
    state: tauri::State<'_, AppState>,
) -> Result<Vec<InstalledAgentSummary>, OdysseyError> {
    state.odyssey.list_installed_agents()
}

#[tauri::command]
async fn odyssey_list_channels(
    state: tauri::State<'_, AppState>,
) -> Result<Vec<ChannelSummary>, OdysseyError> {
    state.odyssey.list_channels()
}

#[tauri::command]
async fn odyssey_create_channel(
    state: tauri::State<'_, AppState>,
    input: CreateChannelInput,
) -> Result<ChannelSummary, OdysseyError> {
    state.odyssey.create_channel(input)
}

#[tauri::command]
async fn odyssey_rename_channel(
    state: tauri::State<'_, AppState>,
    input: RenameChannelInput,
) -> Result<ChannelSummary, OdysseyError> {
    state.odyssey.rename_channel(input)
}

#[tauri::command]
async fn odyssey_delete_channel(
    state: tauri::State<'_, AppState>,
    channel_id: String,
) -> Result<(), OdysseyError> {
    state.odyssey.delete_channel(&channel_id).await
}

#[tauri::command]
async fn odyssey_list_threads(
    state: tauri::State<'_, AppState>,
    channel_id: String,
) -> Result<Vec<ThreadSummary>, OdysseyError> {
    state.odyssey.list_threads(&channel_id)
}

#[tauri::command]
async fn odyssey_get_thread(
    state: tauri::State<'_, AppState>,
    thread_id: String,
) -> Result<ThreadDetail, OdysseyError> {
    state.odyssey.get_thread(&thread_id)
}

#[tauri::command]
async fn odyssey_create_thread(
    state: tauri::State<'_, AppState>,
    input: CreateThreadInput,
) -> Result<ThreadDetail, OdysseyError> {
    state.odyssey.create_thread(input).await
}

#[tauri::command]
async fn odyssey_add_thread_members(
    state: tauri::State<'_, AppState>,
    input: AddThreadMembersInput,
) -> Result<ThreadDetail, OdysseyError> {
    state.odyssey.add_thread_members(input).await
}

#[tauri::command]
async fn odyssey_delete_thread(
    state: tauri::State<'_, AppState>,
    thread_id: String,
) -> Result<(), OdysseyError> {
    state.odyssey.delete_thread(&thread_id).await
}

#[tauri::command]
async fn odyssey_list_thread_messages(
    state: tauri::State<'_, AppState>,
    thread_id: String,
) -> Result<Vec<ThreadMessage>, OdysseyError> {
    state.odyssey.list_thread_messages(&thread_id)
}

#[tauri::command]
async fn odyssey_send_thread_message(
    state: tauri::State<'_, AppState>,
    input: SendThreadMessageInput,
) -> Result<SendThreadMessageResponse, OdysseyError> {
    state.odyssey.send_thread_message(input).await
}

#[tauri::command]
async fn odyssey_resolve_permission(
    state: tauri::State<'_, AppState>,
    input: ResolvePermissionInput,
) -> Result<bool, OdysseyError> {
    state.odyssey.resolve_permission(input)
}

#[tauri::command]
async fn odyssey_get_llm_preferences(
    state: tauri::State<'_, AppState>,
) -> Result<LlmPreferenceSettings, OdysseyError> {
    state.odyssey.llm_preferences()
}

#[tauri::command]
async fn odyssey_update_llm_preferences(
    state: tauri::State<'_, AppState>,
    input: UpdateLlmPreferencesInput,
) -> Result<LlmPreferenceSettings, OdysseyError> {
    state.odyssey.update_llm_preferences(input)
}

#[tauri::command]
async fn odyssey_list_provider_models(
    state: tauri::State<'_, AppState>,
    input: ListProviderModelsInput,
) -> Result<Vec<ProviderModelSummary>, OdysseyError> {
    state.odyssey.list_provider_models(input).await
}

#[tauri::command]
async fn odyssey_update_channel_llm_preferences(
    state: tauri::State<'_, AppState>,
    input: UpdateChannelLlmPreferenceInput,
) -> Result<ChannelSummary, OdysseyError> {
    state.odyssey.update_channel_llm_preferences(input)
}

#[tauri::command]
async fn odyssey_update_channel_default_agent(
    state: tauri::State<'_, AppState>,
    input: UpdateChannelDefaultAgentInput,
) -> Result<ChannelSummary, OdysseyError> {
    state.odyssey.update_channel_default_agent(input)
}

fn prepare_odyssey_root(cwd: &Path) -> Result<PathBuf> {
    let home_dir = BaseDirs::new()
        .context("failed to resolve home directory")?
        .home_dir()
        .to_path_buf();
    let odyssey_root = home_dir.join(".odyssey");
    migrate_legacy_odyssey_root(&cwd.join(".odyssey"), &odyssey_root)?;
    Ok(odyssey_root)
}

fn migrate_legacy_odyssey_root(legacy_root: &Path, odyssey_root: &Path) -> Result<()> {
    if legacy_root == odyssey_root
        || !legacy_root.exists()
        || has_existing_odyssey_state(odyssey_root)
    {
        return Ok(());
    }

    if let Some(parent) = odyssey_root.parent() {
        std::fs::create_dir_all(parent).with_context(|| {
            format!(
                "failed to create Oddyssey root parent directory at {}",
                parent.display()
            )
        })?;
    }

    match std::fs::rename(legacy_root, odyssey_root) {
        Ok(()) => Ok(()),
        Err(rename_error) => {
            log::warn!(
                "failed to move legacy Oddyssey root from {} to {}: {}; copying instead",
                legacy_root.display(),
                odyssey_root.display(),
                rename_error
            );
            copy_dir_all(legacy_root, odyssey_root)
        }
    }
}

fn has_existing_odyssey_state(root: &Path) -> bool {
    root.join("odyssey.sqlite").exists() || root.join("runtime").exists()
}

fn copy_dir_all(src: &Path, dst: &Path) -> Result<()> {
    std::fs::create_dir_all(dst)
        .with_context(|| format!("failed to create Oddyssey root at {}", dst.display()))?;

    for entry in std::fs::read_dir(src)
        .with_context(|| format!("failed to read legacy Oddyssey root at {}", src.display()))?
    {
        let entry = entry.with_context(|| {
            format!(
                "failed to read an entry from legacy Oddyssey root at {}",
                src.display()
            )
        })?;
        let entry_path = entry.path();
        let target_path = dst.join(entry.file_name());
        let file_type = entry.file_type().with_context(|| {
            format!(
                "failed to inspect legacy Oddyssey entry at {}",
                entry_path.display()
            )
        })?;

        if file_type.is_dir() {
            copy_dir_all(&entry_path, &target_path)?;
            let metadata = std::fs::metadata(&entry_path).with_context(|| {
                format!(
                    "failed to read legacy Oddyssey directory metadata at {}",
                    entry_path.display()
                )
            })?;
            std::fs::set_permissions(&target_path, metadata.permissions()).with_context(|| {
                format!(
                    "failed to preserve permissions on migrated Oddyssey directory at {}",
                    target_path.display()
                )
            })?;
            continue;
        }

        std::fs::copy(&entry_path, &target_path).with_context(|| {
            format!(
                "failed to copy legacy Oddyssey file from {} to {}",
                entry_path.display(),
                target_path.display()
            )
        })?;

        let metadata = std::fs::metadata(&entry_path).with_context(|| {
            format!(
                "failed to read legacy Oddyssey file metadata at {}",
                entry_path.display()
            )
        })?;
        std::fs::set_permissions(&target_path, metadata.permissions()).with_context(|| {
            format!(
                "failed to preserve permissions on migrated Oddyssey file at {}",
                target_path.display()
            )
        })?;
    }

    Ok(())
}

fn build_state() -> Result<AppState> {
    let cwd = std::env::current_dir().context("failed to resolve cwd")?;
    let odyssey_root = prepare_odyssey_root(&cwd)?;
    let runtime_root = odyssey_root.join("runtime");
    let store = Arc::new(OdysseyStore::new(odyssey_root).map_err(anyhow::Error::msg)?);
    store
        .sync_runtime_config_file()
        .map_err(anyhow::Error::msg)?;

    let mut config = RuntimeConfig::load().context("failed to load Oddyssey runtime config")?;
    config.session_root = runtime_root.join("sessions");
    config.sandbox_root = runtime_root.join("sandbox");
    config.worker_count = 4;
    config.queue_capacity = 128;
    log::info!(
        "starting Oddyssey runtime default provider={} model={}",
        config.default_model.provider,
        config.default_model.name
    );

    let runtime = Arc::new(OdysseyRuntime::new(config).context("failed to create runtime")?);
    let metrics = MetricsStore::new();
    let odyssey = Arc::new(
        OdysseyService::new(runtime.clone(), store, metrics.clone()).map_err(anyhow::Error::msg)?,
    );
    odyssey
        .restore_runtime_listeners()
        .map_err(anyhow::Error::msg)?;

    Ok(AppState {
        odyssey,
        started_at: Utc::now(),
    })
}

fn main() -> Result<()> {
    let _ = env_logger::builder()
        .filter_level(log::LevelFilter::Info)
        .format_timestamp_millis()
        .parse_default_env()
        .try_init();

    let state = build_state()?;

    tauri::Builder::default()
        .manage(state.clone())
        .setup(move |app| {
            let handle = app.handle().clone();
            let mut receiver = state.odyssey.subscribe();
            tauri::async_runtime::spawn(async move {
                loop {
                    match receiver.recv().await {
                        Ok(event) => {
                            if let Err(err) = handle.emit("odyssey_event", event) {
                                log::warn!("failed to emit odyssey event: {}", err);
                            }
                        }
                        Err(tokio::sync::broadcast::error::RecvError::Closed) => break,
                        Err(tokio::sync::broadcast::error::RecvError::Lagged(count)) => {
                            log::warn!("odyssey event listener lagged by {} events", count);
                            continue;
                        }
                    }
                }
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            odyssey_get_info,
            odyssey_get_metrics,
            odyssey_list_installed_agents,
            odyssey_list_channels,
            odyssey_create_channel,
            odyssey_rename_channel,
            odyssey_delete_channel,
            odyssey_list_threads,
            odyssey_get_thread,
            odyssey_create_thread,
            odyssey_add_thread_members,
            odyssey_delete_thread,
            odyssey_list_thread_messages,
            odyssey_send_thread_message,
            odyssey_resolve_permission,
            odyssey_get_llm_preferences,
            odyssey_update_llm_preferences,
            odyssey_list_provider_models,
            odyssey_update_channel_llm_preferences,
            odyssey_update_channel_default_agent
        ])
        .run(tauri::generate_context!())
        .context("error while running Oddyssey UI")?;

    Ok(())
}
