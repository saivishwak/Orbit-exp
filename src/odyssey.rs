use crate::metrics::MetricsStore;
use autoagents_llm::{backends::openai::OpenAI, builder::LLMBuilder, models::ModelsProvider};
use chrono::{DateTime, Utc};
use keyring::{Entry, Error as KeyringError};
use log::{info, warn};
use odyssey_rs_bundle::BundleInstallSummary;
use odyssey_rs_manifest::BundleLoader;
use odyssey_rs_protocol::{
    ApprovalDecision, BundleRef, EventMsg, EventPayload, ExecutionRequest, ModelSpec, SessionSpec,
    Task, TurnContextOverride,
};
use odyssey_rs_runtime::{OdysseyRuntime, RuntimeConfigFile, RuntimeError};
use regex::Regex;
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::sync::Arc;
use parking_lot::Mutex as ParkingMutex;
use tokio::sync::broadcast;
use uuid::Uuid;

#[derive(Debug, thiserror::Error)]
pub enum OdysseyError {
    #[error("{0}")]
    Store(#[from] rusqlite::Error),

    #[error("{0}")]
    Runtime(#[from] RuntimeError),

    #[error("{0}")]
    Secret(String),

    #[error("{0}")]
    Serialization(#[from] serde_json::Error),

    #[error("{0}")]
    Validation(String),

    #[error("{0}")]
    Io(#[from] std::io::Error),

    #[error("{0}")]
    Other(String),
}

impl serde::Serialize for OdysseyError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        serializer.serialize_str(&self.to_string())
    }
}

const OPENAI_PROVIDER_ID: &str = "openai";
const LLAMACPP_PROVIDER_ID: &str = "llama_cpp";
const DEFAULT_OPENAI_MODEL: &str = "gpt-4o";
const MASKED_SECRET_SENTINEL: char = '*';
const ODYSSEY_SECRET_SERVICE: &str = "io.liquidos.odyseya-pp";
const OPENAI_API_KEY_SECRET_ID: &str = "openai_api_key";

#[derive(Debug, Clone, Serialize)]
pub struct AppInfo {
    pub version: String,
    pub started_at: DateTime<Utc>,
    pub uptime_seconds: i64,
    pub default_channel_id: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct InstalledAgentSummary {
    pub key: String,
    pub bundle_ref: String,
    pub bundle_id: String,
    pub bundle_version: String,
    pub bundle_namespace: String,
    pub agent_id: String,
    pub display_name: String,
    pub description: Option<String>,
    pub model: AgentModelSummary,
    pub is_default: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct AgentModelSummary {
    pub provider: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct ChannelSummary {
    pub id: String,
    pub name: String,
    pub chat_provider: Option<String>,
    pub chat_model: Option<String>,
    pub default_agent_bundle_ref: Option<String>,
    pub default_agent_id: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct ThreadSummary {
    pub id: String,
    pub channel_id: String,
    pub title: String,
    pub thread_kind: ThreadKind,
    pub member_count: usize,
    pub default_member_id: String,
    pub default_member_name: String,
    pub created_at: String,
    pub updated_at: String,
    pub last_message_at: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct ThreadDetail {
    pub id: String,
    pub channel_id: String,
    pub title: String,
    pub thread_kind: ThreadKind,
    pub default_member_id: String,
    pub created_at: String,
    pub updated_at: String,
    pub last_message_at: String,
    pub members: Vec<ThreadMember>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ThreadMember {
    pub id: String,
    pub thread_id: String,
    pub bundle_ref: String,
    pub agent_id: String,
    pub display_name: String,
    pub runtime_session_id: String,
    pub is_default: bool,
    #[serde(skip_serializing)]
    pub applied_model_provider: Option<String>,
    #[serde(skip_serializing)]
    pub applied_model_name: Option<String>,
    #[serde(skip_serializing)]
    pub applied_model_config_fingerprint: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ThreadMessage {
    pub id: String,
    pub thread_id: String,
    pub role: ThreadMessageRole,
    pub content: String,
    pub created_at: String,
    pub member_id: Option<String>,
    pub author_name: Option<String>,
    pub agent_id: Option<String>,
    pub bundle_ref: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct SendThreadMessageResponse {
    pub thread_id: String,
    pub target_member_ids: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct LlmPreferenceSettings {
    #[serde(rename = "LLMProvider")]
    pub llm_provider: String,
    #[serde(rename = "LLMModel")]
    pub llm_model: Option<String>,
    #[serde(rename = "OpenAiKey")]
    pub open_ai_key: bool,
    #[serde(rename = "OpenAiModelPref")]
    pub open_ai_model_pref: String,
    #[serde(rename = "LlamaCppModels")]
    pub llama_cpp_models: Vec<LlamaCppModelConfig>,
    #[serde(rename = "LlamaCppHfRepoId")]
    pub llama_cpp_hf_repo_id: String,
    #[serde(rename = "LlamaCppHfFilename")]
    pub llama_cpp_hf_filename: String,
    #[serde(rename = "LlamaCppModelName")]
    pub llama_cpp_model_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct LlamaCppModelConfig {
    pub hf_repo_id: String,
    pub hf_filename: String,
    pub model_name: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct ProviderModelSummary {
    pub id: String,
    pub organization: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct OdysseyEventEnvelope {
    pub id: String,
    pub thread_id: String,
    pub session_id: String,
    pub created_at: String,
    pub member: OdysseyEventMember,
    pub payload: EventPayload,
}

#[derive(Debug, Clone, Serialize)]
pub struct OdysseyEventMember {
    pub id: String,
    pub thread_id: String,
    pub bundle_ref: String,
    pub agent_id: String,
    pub display_name: String,
    pub is_default: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ThreadKind {
    Single,
    Group,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ThreadMessageRole {
    User,
    Assistant,
    System,
}

#[derive(Debug, Deserialize)]
pub struct CreateChannelInput {
    pub name: String,
}

#[derive(Debug, Deserialize)]
pub struct RenameChannelInput {
    pub channel_id: String,
    pub name: String,
}

#[derive(Debug, Deserialize)]
pub struct CreateThreadInput {
    pub channel_id: String,
    pub title: Option<String>,
    pub members: Vec<CreateThreadMemberInput>,
    pub default_member_key: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct AddThreadMembersInput {
    pub thread_id: String,
    pub members: Vec<CreateThreadMemberInput>,
}

#[derive(Debug, Deserialize)]
pub struct CreateThreadMemberInput {
    pub bundle_ref: String,
    pub agent_id: String,
    pub display_name: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct SendThreadMessageInput {
    pub thread_id: String,
    pub text: String,
    #[serde(default)]
    pub chat_provider: Option<String>,
    #[serde(default)]
    pub chat_model: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateLlmPreferencesInput {
    #[serde(rename = "LLMProvider")]
    pub llm_provider: Option<String>,
    #[serde(rename = "OpenAiKey")]
    pub open_ai_key: Option<String>,
    #[serde(rename = "OpenAiModelPref")]
    pub open_ai_model_pref: Option<String>,
    #[serde(rename = "LlamaCppModels")]
    pub llama_cpp_models: Option<Vec<LlamaCppModelConfig>>,
    #[serde(rename = "LlamaCppHfRepoId")]
    pub llama_cpp_hf_repo_id: Option<String>,
    #[serde(rename = "LlamaCppHfFilename")]
    pub llama_cpp_hf_filename: Option<String>,
    #[serde(rename = "LlamaCppModelName")]
    pub llama_cpp_model_name: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct ListProviderModelsInput {
    pub provider: String,
    #[serde(default)]
    pub api_key: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateChannelLlmPreferenceInput {
    pub channel_id: String,
    #[serde(default)]
    pub chat_provider: Option<String>,
    #[serde(default)]
    pub chat_model: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateChannelDefaultAgentInput {
    pub channel_id: String,
    #[serde(default)]
    pub default_agent_bundle_ref: Option<String>,
    #[serde(default)]
    pub default_agent_id: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct ResolvePermissionInput {
    pub request_id: String,
    pub decision: ApprovalDecision,
}

#[derive(Debug, Clone, Serialize)]
pub struct AppMetrics {
    pub channels_total: usize,
    pub threads_total: usize,
    pub runtime_sessions_total: usize,
    pub messages_total: usize,
    pub turns_started: u64,
    pub turns_completed: u64,
    pub tool_calls: u64,
    pub exec_commands: u64,
    pub permission_requests: u64,
    pub errors: u64,
    pub last_event_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone)]
struct ListenerMember {
    id: String,
    thread_id: String,
    bundle_ref: String,
    agent_id: String,
    display_name: String,
    runtime_session_id: String,
    is_default: bool,
}

#[derive(Debug, Clone)]
struct ThreadRecord {
    id: String,
    channel_id: String,
    title: String,
    thread_kind: ThreadKind,
    default_member_id: String,
    created_at: String,
    updated_at: String,
    last_message_at: String,
}

#[derive(Debug, Clone, Default)]
struct StoredLlmSettings {
    llm_provider: Option<String>,
    open_ai_key: Option<String>,
    open_ai_model_pref: Option<String>,
    llama_cpp_models: Vec<LlamaCppModelConfig>,
    llama_cpp_hf_repo_id: Option<String>,
    llama_cpp_hf_filename: Option<String>,
    llama_cpp_model_name: Option<String>,
}

impl StoredLlmSettings {
    fn effective_provider(&self) -> String {
        self.llm_provider
            .clone()
            .unwrap_or_else(|| OPENAI_PROVIDER_ID.to_string())
    }

    fn effective_openai_model(&self) -> String {
        self.open_ai_model_pref
            .clone()
            .unwrap_or_else(|| DEFAULT_OPENAI_MODEL.to_string())
    }

    fn llama_cpp_models(&self) -> Vec<LlamaCppModelConfig> {
        if !self.llama_cpp_models.is_empty() {
            return self.llama_cpp_models.clone();
        }

        match (
            self.llama_cpp_hf_repo_id
                .as_deref()
                .map(str::trim)
                .filter(|value| !value.is_empty()),
            self.llama_cpp_hf_filename
                .as_deref()
                .map(str::trim)
                .filter(|value| !value.is_empty()),
            self.llama_cpp_model_name
                .as_deref()
                .map(str::trim)
                .filter(|value| !value.is_empty()),
        ) {
            (Some(hf_repo_id), Some(hf_filename), Some(model_name)) => vec![LlamaCppModelConfig {
                hf_repo_id: hf_repo_id.to_string(),
                hf_filename: hf_filename.to_string(),
                model_name: model_name.to_string(),
            }],
            _ => vec![],
        }
    }

    fn default_llama_cpp_model_name(&self) -> Option<String> {
        let configured_models = self.llama_cpp_models();
        let selected_name = self
            .llama_cpp_model_name
            .as_deref()
            .map(str::trim)
            .filter(|value| !value.is_empty());

        if let Some(selected_name) = selected_name
            && configured_models
                .iter()
                .any(|model| model.model_name == selected_name)
        {
            return Some(selected_name.to_string());
        }

        configured_models
            .first()
            .map(|model| model.model_name.clone())
    }

    fn default_llama_cpp_model(&self) -> Option<LlamaCppModelConfig> {
        let configured_models = self.llama_cpp_models();
        let selected_name = self.default_llama_cpp_model_name();

        if let Some(selected_name) = selected_name
            && let Some(model) = configured_models
                .iter()
                .find(|model| model.model_name == selected_name)
        {
            return Some(model.clone());
        }

        configured_models.first().cloned()
    }

    fn llama_cpp_model_by_name(&self, model_name: &str) -> Option<LlamaCppModelConfig> {
        let target_name = model_name.trim();
        if target_name.is_empty() {
            return None;
        }

        self.llama_cpp_models()
            .into_iter()
            .find(|model| model.model_name == target_name)
    }

    fn public_settings(&self) -> LlmPreferenceSettings {
        let llm_provider = self.effective_provider();
        let llama_cpp_models = self.llama_cpp_models();
        let default_llama_cpp_model = self.default_llama_cpp_model();
        let llm_model = match llm_provider.as_str() {
            OPENAI_PROVIDER_ID => Some(self.effective_openai_model()),
            LLAMACPP_PROVIDER_ID => self.default_llama_cpp_model_name(),
            _ => None,
        };

        LlmPreferenceSettings {
            llm_provider,
            llm_model,
            open_ai_key: self
                .open_ai_key
                .as_deref()
                .map(str::trim)
                .map(|value| !value.is_empty())
                .unwrap_or(false),
            open_ai_model_pref: self.effective_openai_model(),
            llama_cpp_models,
            llama_cpp_hf_repo_id: default_llama_cpp_model
                .as_ref()
                .map(|model| model.hf_repo_id.clone())
                .unwrap_or_default(),
            llama_cpp_hf_filename: default_llama_cpp_model
                .as_ref()
                .map(|model| model.hf_filename.clone())
                .unwrap_or_default(),
            llama_cpp_model_name: default_llama_cpp_model
                .map(|model| model.model_name)
                .unwrap_or_default(),
        }
    }
}

fn runtime_default_model_from_settings(settings: &StoredLlmSettings) -> ModelSpec {
    match settings.effective_provider().as_str() {
        OPENAI_PROVIDER_ID => ModelSpec {
            provider: OPENAI_PROVIDER_ID.to_string(),
            name: settings.effective_openai_model(),
            config: settings
                .open_ai_key
                .as_deref()
                .map(str::trim)
                .filter(|value| !value.is_empty())
                .map(|api_key| json!({ "api_key": api_key })),
        },
        LLAMACPP_PROVIDER_ID => ModelSpec {
            provider: LLAMACPP_PROVIDER_ID.to_string(),
            name: settings
                .default_llama_cpp_model()
                .as_ref()
                .map(|model| model.model_name.clone())
                .unwrap_or_default(),
            config: settings.default_llama_cpp_model().map(|model| {
                json!({
                    "hf_repo_id": model.hf_repo_id,
                    "hf_filename": model.hf_filename,
                })
            }),
        },
        provider => ModelSpec {
            provider: provider.to_string(),
            name: settings.effective_openai_model(),
            config: None,
        },
    }
}

#[derive(Debug, Clone)]
struct SecretStore {
    service_name: &'static str,
}

impl Default for SecretStore {
    fn default() -> Self {
        Self {
            service_name: ODYSSEY_SECRET_SERVICE,
        }
    }
}

impl SecretStore {
    fn openai_api_key_entry(&self) -> Result<Entry, OdysseyError> {
        Entry::new(self.service_name, OPENAI_API_KEY_SECRET_ID)
            .map_err(|err| OdysseyError::Secret(format!("failed to initialize secure credential storage: {err}")))
    }

    fn get_openai_api_key(&self) -> Result<Option<String>, OdysseyError> {
        let entry = self.openai_api_key_entry()?;
        match entry.get_password() {
            Ok(secret) => {
                let secret = secret.trim().to_string();
                if secret.is_empty() {
                    Ok(None)
                } else {
                    Ok(Some(secret))
                }
            }
            Err(KeyringError::NoEntry) => Ok(None),
            Err(err) => Err(OdysseyError::Secret(format!(
                "failed to read OpenAI API key from secure credential storage: {err}"
            ))),
        }
    }

    fn set_openai_api_key(&self, value: Option<&str>) -> Result<(), OdysseyError> {
        let entry = self.openai_api_key_entry()?;
        match value.map(str::trim).filter(|value| !value.is_empty()) {
            Some(secret) => entry
                .set_password(secret)
                .map_err(|err| OdysseyError::Secret(format!("failed to store OpenAI API key securely: {err}"))),
            None => match entry.delete_credential() {
                Ok(()) | Err(KeyringError::NoEntry) => Ok(()),
                Err(err) => Err(OdysseyError::Secret(format!(
                    "failed to remove OpenAI API key from secure credential storage: {err}"
                ))),
            },
        }
    }
}

#[derive(Debug, Clone)]
struct OpenAiRemoteModel {
    id: String,
    owned_by: String,
}

#[derive(Clone)]
pub struct OdysseyService {
    runtime: Arc<OdysseyRuntime>,
    store: Arc<OdysseyStore>,
    metrics: MetricsStore,
    events: broadcast::Sender<OdysseyEventEnvelope>,
    active_listeners: Arc<ParkingMutex<HashSet<String>>>,
    mention_regex: Arc<Regex>,
}

impl OdysseyService {
    pub fn new(
        runtime: Arc<OdysseyRuntime>,
        store: Arc<OdysseyStore>,
        metrics: MetricsStore,
    ) -> Result<Self, OdysseyError> {
        let (events, _) = broadcast::channel(2048);
        let mention_regex = Regex::new(r"@([A-Za-z0-9._-]+)")
            .map_err(|err| OdysseyError::Other(err.to_string()))?;
        Ok(Self {
            runtime,
            store,
            metrics,
            events,
            active_listeners: Arc::new(ParkingMutex::new(HashSet::new())),
            mention_regex: Arc::new(mention_regex),
        })
    }

    pub fn subscribe(&self) -> broadcast::Receiver<OdysseyEventEnvelope> {
        self.events.subscribe()
    }

    pub fn restore_runtime_listeners(&self) -> Result<(), OdysseyError> {
        for member in self.store.list_members_for_listener_bootstrap()? {
            self.ensure_member_listener(member)?;
        }
        Ok(())
    }

    pub fn list_installed_agents(&self) -> Result<Vec<InstalledAgentSummary>, OdysseyError> {
        let mut installed = Vec::new();
        for bundle in self
            .runtime
            .bundle_store()
            .list_installed()
            .map_err(|err| OdysseyError::Other(err.to_string()))?
        {
            installed.extend(load_bundle_agents(&bundle)?);
        }
        installed.sort_by(|left, right| {
            left.bundle_namespace
                .cmp(&right.bundle_namespace)
                .then(left.bundle_id.cmp(&right.bundle_id))
                .then(left.agent_id.cmp(&right.agent_id))
        });
        Ok(installed)
    }

    pub fn list_channels(&self) -> Result<Vec<ChannelSummary>, OdysseyError> {
        self.store.list_channels()
    }

    pub fn create_channel(&self, input: CreateChannelInput) -> Result<ChannelSummary, OdysseyError> {
        self.store.create_channel(input.name.trim())
    }

    pub fn rename_channel(&self, input: RenameChannelInput) -> Result<ChannelSummary, OdysseyError> {
        self.store
            .rename_channel(input.channel_id.trim(), input.name.trim())
    }

    pub fn llm_preferences(&self) -> Result<LlmPreferenceSettings, OdysseyError> {
        self.store.llm_preferences()
    }

    pub fn update_llm_preferences(
        &self,
        input: UpdateLlmPreferencesInput,
    ) -> Result<LlmPreferenceSettings, OdysseyError> {
        self.store.update_llm_preferences(input)
    }

    pub async fn list_provider_models(
        &self,
        input: ListProviderModelsInput,
    ) -> Result<Vec<ProviderModelSummary>, OdysseyError> {
        let provider = input.provider.trim().to_ascii_lowercase();

        match provider.as_str() {
            OPENAI_PROVIDER_ID => {
                let stored = self.store.stored_llm_settings()?;
                list_openai_models(input.api_key, stored.open_ai_key).await
            }
            LLAMACPP_PROVIDER_ID => {
                let stored = self.store.stored_llm_settings()?;
                Ok(list_llama_cpp_models(&stored))
            }
            _ => Err(OdysseyError::Validation(format!("unsupported provider: {provider}"))),
        }
    }

    pub fn update_channel_llm_preferences(
        &self,
        input: UpdateChannelLlmPreferenceInput,
    ) -> Result<ChannelSummary, OdysseyError> {
        self.store.update_channel_llm_preferences(input)
    }

    pub fn update_channel_default_agent(
        &self,
        input: UpdateChannelDefaultAgentInput,
    ) -> Result<ChannelSummary, OdysseyError> {
        self.store.update_channel_default_agent(input)
    }

    pub async fn delete_channel(&self, channel_id: &str) -> Result<(), OdysseyError> {
        let threads = self.store.list_threads(channel_id)?;
        for thread in threads {
            self.delete_thread(&thread.id).await?;
        }
        self.store.delete_channel(channel_id)
    }

    pub fn list_threads(&self, channel_id: &str) -> Result<Vec<ThreadSummary>, OdysseyError> {
        self.store.list_threads(channel_id)
    }

    pub fn get_thread(&self, thread_id: &str) -> Result<ThreadDetail, OdysseyError> {
        self.store.get_thread(thread_id)
    }

    pub fn list_thread_messages(&self, thread_id: &str) -> Result<Vec<ThreadMessage>, OdysseyError> {
        self.store.list_thread_messages(thread_id)
    }

    pub async fn create_thread(&self, input: CreateThreadInput) -> Result<ThreadDetail, OdysseyError> {
        let channel_id = input.channel_id.trim();
        if channel_id.is_empty() {
            return Err(OdysseyError::Validation("channel_id is required".into()));
        }
        if input.members.is_empty() {
            return Err(OdysseyError::Validation("at least one agent is required".into()));
        }

        let title = input
            .title
            .as_deref()
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(ToOwned::to_owned);

        let members = normalize_thread_members(input.members)?;
        let default_key = input
            .default_member_key
            .unwrap_or_else(|| members[0].key.clone());

        let thread_id = Uuid::new_v4().to_string();
        let created_at = Utc::now().to_rfc3339();
        let mut persisted_members = Vec::with_capacity(members.len());
        let session_model = self.resolve_channel_turn_context(channel_id)?;
        info!(
            "creating thread thread_id={} channel_id={} members={} {}",
            thread_id,
            channel_id,
            members.len(),
            format_model_for_log(&session_model)
        );

        for member in members {
            let member_id = Uuid::new_v4().to_string();
            info!(
                "creating member session thread_id={} member_id={} agent_id={} bundle_ref={} {}",
                thread_id,
                member_id,
                member.agent_id,
                member.bundle_ref,
                format_model_for_log(&session_model)
            );
            let session = self
                .runtime
                .create_session(SessionSpec {
                    bundle_ref: BundleRef::from(member.bundle_ref.clone()),
                    agent_id: Some(member.agent_id.clone()),
                    model: Some(session_model.clone()),
                    sandbox: None,
                    metadata: json!({
                        "thread_id": thread_id,
                        "member_id": member_id,
                        "agent_id": member.agent_id,
                    }),
                })
                ?;
            let persisted = ThreadMember {
                id: member_id.clone(),
                thread_id: thread_id.clone(),
                bundle_ref: member.bundle_ref,
                agent_id: member.agent_id,
                display_name: member.display_name,
                runtime_session_id: session.id.to_string(),
                is_default: member.key == default_key,
                applied_model_provider: Some(session_model.provider.clone()),
                applied_model_name: Some(session_model.name.clone()),
                applied_model_config_fingerprint: model_config_fingerprint(&session_model.config)?,
            };
            persisted_members.push(persisted);
        }

        if !persisted_members.iter().any(|member| member.is_default) {
            return Err(OdysseyError::Validation("default member must match one of the selected agents".into()));
        }

        let default_member = persisted_members
            .iter()
            .find(|member| member.is_default)
            .ok_or_else(|| OdysseyError::Validation("default member must match one of the selected agents".into()))?;
        let thread = ThreadDetail {
            id: thread_id.clone(),
            channel_id: channel_id.to_string(),
            title: title.unwrap_or_else(|| default_thread_title(&persisted_members)),
            thread_kind: if persisted_members.len() > 1 {
                ThreadKind::Group
            } else {
                ThreadKind::Single
            },
            default_member_id: default_member.id.clone(),
            created_at: created_at.clone(),
            updated_at: created_at.clone(),
            last_message_at: created_at,
            members: persisted_members.clone(),
        };

        self.store.insert_thread(&thread)?;

        for member in &persisted_members {
            self.ensure_member_listener(ListenerMember {
                id: member.id.clone(),
                thread_id: member.thread_id.clone(),
                bundle_ref: member.bundle_ref.clone(),
                agent_id: member.agent_id.clone(),
                display_name: member.display_name.clone(),
                runtime_session_id: member.runtime_session_id.clone(),
                is_default: member.is_default,
            })?;
        }

        Ok(thread)
    }

    pub async fn add_thread_members(
        &self,
        input: AddThreadMembersInput,
    ) -> Result<ThreadDetail, OdysseyError> {
        let thread_id = input.thread_id.trim();
        if thread_id.is_empty() {
            return Err(OdysseyError::Validation("thread_id is required".into()));
        }
        if input.members.is_empty() {
            return Err(OdysseyError::Validation("at least one agent is required".into()));
        }

        let thread = self.store.get_thread(thread_id)?;
        let members = normalize_thread_members(input.members)?;
        let existing_keys: HashSet<_> = thread
            .members
            .iter()
            .map(|member| member_key(&member.bundle_ref, &member.agent_id))
            .collect();
        let existing_agent_ids: HashSet<_> = thread
            .members
            .iter()
            .map(|member| member.agent_id.clone())
            .collect();

        for member in &members {
            if existing_keys.contains(&member.key) {
                return Err(OdysseyError::Validation(format!("duplicate thread member: {}", member.key)));
            }
            if existing_agent_ids.contains(&member.agent_id) {
                return Err(OdysseyError::Validation(format!(
                    "duplicate agent_id in thread roster is not supported: {}",
                    member.agent_id
                )));
            }
        }

        let session_model = self.resolve_channel_turn_context(&thread.channel_id)?;
        let created_at = Utc::now().to_rfc3339();
        let mut persisted_members = Vec::with_capacity(members.len());
        info!(
            "adding thread members thread_id={} channel_id={} members={} {}",
            thread.id,
            thread.channel_id,
            members.len(),
            format_model_for_log(&session_model)
        );

        for member in members {
            let member_id = Uuid::new_v4().to_string();
            info!(
                "creating added member session thread_id={} member_id={} agent_id={} bundle_ref={} {}",
                thread.id,
                member_id,
                member.agent_id,
                member.bundle_ref,
                format_model_for_log(&session_model)
            );
            let session = self
                .runtime
                .create_session(SessionSpec {
                    bundle_ref: BundleRef::from(member.bundle_ref.clone()),
                    agent_id: Some(member.agent_id.clone()),
                    model: Some(session_model.clone()),
                    sandbox: None,
                    metadata: json!({
                        "thread_id": thread.id,
                        "member_id": member_id,
                        "agent_id": member.agent_id,
                    }),
                })
                ?;

            persisted_members.push(ThreadMember {
                id: member_id,
                thread_id: thread.id.clone(),
                bundle_ref: member.bundle_ref,
                agent_id: member.agent_id,
                display_name: member.display_name,
                runtime_session_id: session.id.to_string(),
                is_default: false,
                applied_model_provider: Some(session_model.provider.clone()),
                applied_model_name: Some(session_model.name.clone()),
                applied_model_config_fingerprint: model_config_fingerprint(&session_model.config)?,
            });
        }

        self.store
            .insert_thread_members(&thread.id, &persisted_members, &created_at)?;

        for member in &persisted_members {
            self.ensure_member_listener(ListenerMember {
                id: member.id.clone(),
                thread_id: member.thread_id.clone(),
                bundle_ref: member.bundle_ref.clone(),
                agent_id: member.agent_id.clone(),
                display_name: member.display_name.clone(),
                runtime_session_id: member.runtime_session_id.clone(),
                is_default: member.is_default,
            })?;
        }

        self.store.get_thread(&thread.id)
    }

    pub async fn delete_thread(&self, thread_id: &str) -> Result<(), OdysseyError> {
        let members = self.store.list_thread_members(thread_id)?;
        for member in &members {
            self.runtime
                .delete_session(parse_uuid(&member.runtime_session_id)?)
                .await
                ?;
        }
        self.store.delete_thread(thread_id)
    }

    pub async fn send_thread_message(
        &self,
        input: SendThreadMessageInput,
    ) -> Result<SendThreadMessageResponse, OdysseyError> {
        let text = input.text.trim();
        if text.is_empty() {
            return Err(OdysseyError::Validation("message cannot be empty".into()));
        }

        let thread = self.store.get_thread(input.thread_id.trim())?;
        let mentioned_agent_ids = self.extract_mentions(text);
        let member_by_agent: HashMap<_, _> = thread
            .members
            .iter()
            .map(|member| (member.agent_id.clone(), member.clone()))
            .collect();

        let mut targets = Vec::new();
        if mentioned_agent_ids.is_empty() {
            let default_member = thread
                .members
                .iter()
                .find(|member| member.id == thread.default_member_id)
                .ok_or_else(|| OdysseyError::Validation("thread default member is missing".into()))?;
            targets.push(default_member.clone());
        } else {
            for agent_id in mentioned_agent_ids {
                if let Some(member) = member_by_agent.get(&agent_id) {
                    targets.push(member.clone());
                }
            }
            if targets.is_empty() {
                let default_member = thread
                    .members
                    .iter()
                    .find(|member| member.id == thread.default_member_id)
                    .ok_or_else(|| OdysseyError::Validation("thread default member is missing".into()))?;
                targets.push(default_member.clone());
            }
        }

        let user_message = ThreadMessage {
            id: Uuid::new_v4().to_string(),
            thread_id: thread.id.clone(),
            role: ThreadMessageRole::User,
            content: text.to_string(),
            created_at: Utc::now().to_rfc3339(),
            member_id: None,
            author_name: Some("You".to_string()),
            agent_id: None,
            bundle_ref: None,
        };
        self.store.insert_thread_message(&user_message)?;

        let selected_model = if input.chat_provider.is_some() || input.chat_model.is_some() {
            self.resolve_requested_turn_context(
                input.chat_provider.as_deref(),
                input.chat_model.as_deref(),
            )?
        } else {
            self.resolve_channel_turn_context(&thread.channel_id)?
        };
        info!(
            "sending thread message thread_id={} channel_id={} targets={} request_provider={:?} request_model={:?} {}",
            thread.id,
            thread.channel_id,
            targets.len(),
            input.chat_provider,
            input.chat_model,
            format_model_for_log(&selected_model)
        );

        let turn_context = Some(TurnContextOverride {
            cwd: None,
            model: Some(selected_model.clone()),
        });

        for member in &targets {
            let current_session_id = parse_uuid(&member.runtime_session_id)?;
            let mut runtime_session_id = member.runtime_session_id.clone();
            let session_exists = self.runtime.get_session(current_session_id).is_ok();
            let should_rotate_session =
                !session_exists || !thread_member_matches_model(member, &selected_model)?;
            info!(
                "thread target session check thread_id={} member_id={} agent_id={} session_id={} session_exists={} stored_binding=\"{}\" selected_binding=\"{}\" rotate={}",
                thread.id,
                member.id,
                member.agent_id,
                member.runtime_session_id,
                session_exists,
                format_member_binding_for_log(member),
                format_model_for_log(&selected_model),
                should_rotate_session
            );

            if should_rotate_session {
                let session = self
                    .runtime
                    .create_session(SessionSpec {
                        bundle_ref: BundleRef::from(member.bundle_ref.clone()),
                        agent_id: Some(member.agent_id.clone()),
                        model: Some(selected_model.clone()),
                        sandbox: None,
                        metadata: json!({
                            "thread_id": thread.id,
                            "member_id": member.id,
                            "agent_id": member.agent_id,
                        }),
                    })
                    ?;
                runtime_session_id = session.id.to_string();
                info!(
                    "rotated thread member session thread_id={} member_id={} agent_id={} old_session_id={} new_session_id={} {}",
                    thread.id,
                    member.id,
                    member.agent_id,
                    member.runtime_session_id,
                    runtime_session_id,
                    format_model_for_log(&selected_model)
                );
                self.store.update_thread_member_runtime_binding(
                    &member.id,
                    &runtime_session_id,
                    &selected_model,
                )?;
                self.ensure_member_listener(ListenerMember {
                    id: member.id.clone(),
                    thread_id: member.thread_id.clone(),
                    bundle_ref: member.bundle_ref.clone(),
                    agent_id: member.agent_id.clone(),
                    display_name: member.display_name.clone(),
                    runtime_session_id: runtime_session_id.clone(),
                    is_default: member.is_default,
                })?;
                if session_exists {
                    self.runtime
                        .delete_session(current_session_id)
                        .await
                        ?;
                }
            }
            self.runtime
                .submit(ExecutionRequest {
                    request_id: Uuid::new_v4(),
                    session_id: parse_uuid(&runtime_session_id)?,
                    input: Task::new(text.to_string()),
                    turn_context: turn_context.clone(),
                })
                .await
                ?;
            info!(
                "submitted thread turn thread_id={} member_id={} agent_id={} session_id={} {}",
                thread.id,
                member.id,
                member.agent_id,
                runtime_session_id,
                format_model_for_log(&selected_model)
            );
        }

        self.store.touch_thread(&thread.id)?;

        Ok(SendThreadMessageResponse {
            thread_id: thread.id,
            target_member_ids: targets.into_iter().map(|member| member.id).collect(),
        })
    }

    pub fn resolve_permission(&self, input: ResolvePermissionInput) -> Result<bool, OdysseyError> {
        self.runtime
            .resolve_approval(parse_uuid(&input.request_id)?, input.decision)
            .map_err(OdysseyError::from)
    }

    pub fn metrics(&self) -> Result<AppMetrics, OdysseyError> {
        let counts = self.store.counts()?;
        let snapshot = self.metrics.snapshot();
        Ok(AppMetrics {
            channels_total: counts.channels_total,
            threads_total: counts.threads_total,
            runtime_sessions_total: self.runtime.list_sessions(None).len(),
            messages_total: counts.messages_total,
            turns_started: snapshot.turns_started,
            turns_completed: snapshot.turns_completed,
            tool_calls: snapshot.tool_calls,
            exec_commands: snapshot.exec_commands,
            permission_requests: snapshot.permission_requests,
            errors: snapshot.errors,
            last_event_at: snapshot.last_event_at,
        })
    }

    fn resolve_channel_turn_context(&self, channel_id: &str) -> Result<ModelSpec, OdysseyError> {
        let channel = self.store.get_channel(channel_id)?;
        info!(
            "resolving channel turn context channel_id={} chat_provider={:?} chat_model={:?}",
            channel.id, channel.chat_provider, channel.chat_model
        );
        self.resolve_requested_turn_context(
            channel.chat_provider.as_deref(),
            channel.chat_model.as_deref(),
        )
    }

    fn resolve_requested_turn_context(
        &self,
        provider_override: Option<&str>,
        model_override: Option<&str>,
    ) -> Result<ModelSpec, OdysseyError> {
        let settings = self.store.stored_llm_settings()?;
        let provider = provider_override
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(ToOwned::to_owned)
            .unwrap_or_else(|| settings.effective_provider());
        let model_override = model_override
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(ToOwned::to_owned);
        let model_override_for_log = model_override.clone();

        let resolved = match provider.as_str() {
            OPENAI_PROVIDER_ID => {
                let api_key = settings
                    .open_ai_key
                    .as_deref()
                    .map(str::trim)
                    .filter(|value| !value.is_empty())
                    .map(ToOwned::to_owned)
                    .ok_or_else(|| OdysseyError::Validation(
                        "OpenAI provider is not configured. Add an API key in Settings > Provider Configuration."
                            .into()
                    ))?;

                Ok(ModelSpec {
                    provider,
                    name: model_override.unwrap_or_else(|| settings.effective_openai_model()),
                    config: Some(json!({ "api_key": api_key })),
                })
            }
            LLAMACPP_PROVIDER_ID => {
                let model_name = model_override
                    .or_else(|| settings.default_llama_cpp_model_name())
                    .ok_or_else(|| OdysseyError::Validation(
                        "llama_cpp model name is not configured. Set it in Settings > Provider Configuration."
                            .into()
                    ))?;
                let configured_model = settings
                    .llama_cpp_model_by_name(&model_name)
                    .ok_or_else(|| OdysseyError::Validation(format!(
                            "llama_cpp model `{model_name}` is not configured. Update it in Settings > Provider Configuration."
                    )))?;

                Ok(ModelSpec {
                    provider,
                    name: configured_model.model_name,
                    config: Some(json!({
                        "hf_repo_id": configured_model.hf_repo_id,
                        "hf_filename": configured_model.hf_filename,
                    })),
                })
            }
            _ => Err(OdysseyError::Validation(format!("unsupported workspace LLM provider: {provider}"))),
        }?;

        info!(
            "resolved turn context provider_override={:?} model_override={:?} {}",
            provider_override,
            model_override_for_log.as_deref(),
            format_model_for_log(&resolved)
        );

        Ok(resolved)
    }

    fn ensure_member_listener(&self, member: ListenerMember) -> Result<(), OdysseyError> {
        {
            let mut active = self.active_listeners.lock();
            if !active.insert(member.runtime_session_id.clone()) {
                return Ok(());
            }
        }

        let receiver = self
            .runtime
            .subscribe_session(parse_uuid(&member.runtime_session_id)?)
            ?;
        let store = self.store.clone();
        let metrics = self.metrics.clone();
        let sender = self.events.clone();
        let runtime_session_id = member.runtime_session_id.clone();
        let listener_set = self.active_listeners.clone();

        tauri::async_runtime::spawn(async move {
            run_member_listener(
                receiver,
                store,
                metrics,
                sender,
                member,
                runtime_session_id.clone(),
            )
            .await;
            listener_set.lock().remove(&runtime_session_id);
        });

        Ok(())
    }

    fn extract_mentions(&self, text: &str) -> Vec<String> {
        let mut seen = HashSet::new();
        let mut mentions = Vec::new();
        for capture in self.mention_regex.captures_iter(text) {
            let Some(agent_id) = capture.get(1).map(|value| value.as_str().to_string()) else {
                continue;
            };
            if seen.insert(agent_id.clone()) {
                mentions.push(agent_id);
            }
        }
        mentions
    }
}

async fn run_member_listener(
    mut receiver: broadcast::Receiver<EventMsg>,
    store: Arc<OdysseyStore>,
    metrics: MetricsStore,
    sender: broadcast::Sender<OdysseyEventEnvelope>,
    member: ListenerMember,
    runtime_session_id: String,
) {
    loop {
        match receiver.recv().await {
            Ok(event) => {
                metrics.record_event(&event.payload, event.created_at);

                match &event.payload {
                    EventPayload::TurnCompleted { message, .. } => {
                        let stored = ThreadMessage {
                            id: Uuid::new_v4().to_string(),
                            thread_id: member.thread_id.clone(),
                            role: ThreadMessageRole::Assistant,
                            content: message.clone(),
                            created_at: event.created_at.to_rfc3339(),
                            member_id: Some(member.id.clone()),
                            author_name: Some(member.display_name.clone()),
                            agent_id: Some(member.agent_id.clone()),
                            bundle_ref: Some(member.bundle_ref.clone()),
                        };
                        if let Err(err) = store.insert_thread_message(&stored) {
                            warn!("failed to persist thread message: {err}");
                        }
                    }
                    EventPayload::Error { message, .. } => {
                        let stored = ThreadMessage {
                            id: event.id.to_string(),
                            thread_id: member.thread_id.clone(),
                            role: ThreadMessageRole::System,
                            content: message.clone(),
                            created_at: event.created_at.to_rfc3339(),
                            member_id: Some(member.id.clone()),
                            author_name: Some(member.display_name.clone()),
                            agent_id: Some(member.agent_id.clone()),
                            bundle_ref: Some(member.bundle_ref.clone()),
                        };
                        if let Err(err) = store.insert_thread_message(&stored) {
                            warn!("failed to persist runtime error message: {err}");
                        }
                    }
                    _ => {}
                }

                let envelope = OdysseyEventEnvelope {
                    id: event.id.to_string(),
                    thread_id: member.thread_id.clone(),
                    session_id: runtime_session_id.clone(),
                    created_at: event.created_at.to_rfc3339(),
                    member: OdysseyEventMember {
                        id: member.id.clone(),
                        thread_id: member.thread_id.clone(),
                        bundle_ref: member.bundle_ref.clone(),
                        agent_id: member.agent_id.clone(),
                        display_name: member.display_name.clone(),
                        is_default: member.is_default,
                    },
                    payload: event.payload,
                };

                if let Err(err) = sender.send(envelope) {
                    warn!("failed to forward odyssey event: {}", err);
                }
            }
            Err(broadcast::error::RecvError::Closed) => break,
            Err(broadcast::error::RecvError::Lagged(skipped)) => {
                warn!(
                    "odyssey member listener lagged (session_id={}, skipped={})",
                    runtime_session_id, skipped
                );
            }
        }
    }
}

#[derive(Debug, Clone)]
struct NormalizedThreadMember {
    key: String,
    bundle_ref: String,
    agent_id: String,
    display_name: String,
}

fn normalize_thread_members(
    members: Vec<CreateThreadMemberInput>,
) -> Result<Vec<NormalizedThreadMember>, OdysseyError> {
    let mut seen_keys = HashSet::new();
    let mut seen_agent_ids = HashSet::new();
    let mut normalized = Vec::with_capacity(members.len());

    for member in members {
        let bundle_ref = member.bundle_ref.trim().to_string();
        let agent_id = member.agent_id.trim().to_string();
        if bundle_ref.is_empty() || agent_id.is_empty() {
            return Err(OdysseyError::Validation("thread members require both bundle_ref and agent_id".into()));
        }
        let key = member_key(&bundle_ref, &agent_id);
        if !seen_keys.insert(key.clone()) {
            return Err(OdysseyError::Validation(format!("duplicate thread member: {key}")));
        }
        if !seen_agent_ids.insert(agent_id.clone()) {
            return Err(OdysseyError::Validation(format!(
                "duplicate agent_id in thread roster is not supported: {agent_id}"
            )));
        }
        normalized.push(NormalizedThreadMember {
            key,
            bundle_ref,
            agent_id: agent_id.clone(),
            display_name: member
                .display_name
                .unwrap_or_else(|| agent_id.replace('-', " ")),
        });
    }

    Ok(normalized)
}

fn default_thread_title(members: &[ThreadMember]) -> String {
    if members.len() == 1 {
        return format!("{} thread", members[0].display_name);
    }
    let names = members
        .iter()
        .map(|member| member.display_name.clone())
        .collect::<Vec<_>>();
    format!("{} group", names.join(", "))
}

fn load_bundle_agents(bundle: &BundleInstallSummary) -> Result<Vec<InstalledAgentSummary>, OdysseyError> {
    let descriptor = BundleLoader::new(bundle.path.as_path())
        .load_project()
        .map_err(|err| OdysseyError::Other(err.to_string()))?;
    let default_agent_id = descriptor.default_agent_id().map(ToOwned::to_owned);

    Ok(descriptor
        .agents
        .into_iter()
        .map(|agent| InstalledAgentSummary {
            key: member_key(
                &format!("{}/{}@{}", bundle.namespace, bundle.id, bundle.version),
                &agent.id,
            ),
            bundle_ref: format!("{}/{}@{}", bundle.namespace, bundle.id, bundle.version),
            bundle_id: bundle.id.clone(),
            bundle_version: bundle.version.clone(),
            bundle_namespace: bundle.namespace.clone(),
            agent_id: agent.id.clone(),
            display_name: agent.name,
            description: if agent.description.trim().is_empty() {
                None
            } else {
                Some(agent.description)
            },
            model: AgentModelSummary {
                provider: agent.model.provider,
                name: agent.model.name,
            },
            is_default: default_agent_id
                .as_deref()
                .map(|value| value == agent.id)
                .unwrap_or(false),
        })
        .collect())
}

fn member_key(bundle_ref: &str, agent_id: &str) -> String {
    format!("{bundle_ref}::{agent_id}")
}

fn parse_uuid(value: &str) -> Result<Uuid, OdysseyError> {
    Uuid::parse_str(value).map_err(|err| OdysseyError::Other(err.to_string()))
}

fn format_model_for_log(model: &ModelSpec) -> String {
    let config_state = match model_config_fingerprint(&model.config) {
        Ok(Some(fingerprint)) => fingerprint,
        Ok(None) => "none".to_string(),
        Err(_) => "error".to_string(),
    };

    format!(
        "provider={} model={} config_fingerprint={}",
        model.provider, model.name, config_state
    )
}

fn format_member_binding_for_log(member: &ThreadMember) -> String {
    format!(
        "provider={} model={} config_fingerprint={}",
        member
            .applied_model_provider
            .as_deref()
            .unwrap_or("unknown"),
        member.applied_model_name.as_deref().unwrap_or("unknown"),
        member
            .applied_model_config_fingerprint
            .as_deref()
            .unwrap_or("none")
    )
}

fn table_has_column(connection: &Connection, table: &str, column: &str) -> Result<bool, OdysseyError> {
    fn is_valid_identifier(s: &str) -> bool {
        let mut chars = s.chars();
        match chars.next() {
            Some(c) if c.is_ascii_alphabetic() || c == '_' => {}
            _ => return false,
        }
        chars.all(|c| c.is_ascii_alphanumeric() || c == '_')
    }

    if !is_valid_identifier(table) || !is_valid_identifier(column) {
        return Err(OdysseyError::Validation(format!(
            "invalid SQL identifier: table={table}, column={column}"
        )));
    }

    let mut statement = connection.prepare(&format!("PRAGMA table_info({table})"))?;
    let rows = statement.query_map([], |row| row.get::<_, String>(1))?;

    for existing in rows {
        if existing? == column {
            return Ok(true);
        }
    }

    Ok(false)
}

fn model_config_fingerprint(config: &Option<Value>) -> Result<Option<String>, OdysseyError> {
    let Some(config) = config else {
        return Ok(None);
    };
    let serialized = serde_json::to_vec(config)
        .map_err(|err| OdysseyError::Other(format!("failed to serialize applied model config: {err}")))?;
    let mut hasher = Sha256::new();
    hasher.update(serialized);
    Ok(Some(format!("{:x}", hasher.finalize())))
}

fn thread_member_matches_model(member: &ThreadMember, model: &ModelSpec) -> Result<bool, OdysseyError> {
    Ok(
        member.applied_model_provider.as_deref() == Some(model.provider.as_str())
            && member.applied_model_name.as_deref() == Some(model.name.as_str())
            && member.applied_model_config_fingerprint == model_config_fingerprint(&model.config)?,
    )
}

#[derive(Debug, Clone)]
pub struct OdysseyStore {
    db_path: PathBuf,
    secret_store: SecretStore,
}

#[derive(Debug)]
struct StoreCounts {
    channels_total: usize,
    threads_total: usize,
    messages_total: usize,
}

impl OdysseyStore {
    pub fn new(root: impl Into<PathBuf>) -> Result<Self, OdysseyError> {
        let root = root.into();
        std::fs::create_dir_all(&root)?;
        let store = Self {
            db_path: root.join("odyssey.sqlite"),
            secret_store: SecretStore::default(),
        };
        let connection = store.connection()?;
        store.init_schema(&connection)?;
        store.ensure_default_channel(&connection)?;
        Ok(store)
    }

    fn connection(&self) -> Result<Connection, OdysseyError> {
        let connection = Connection::open(&self.db_path)?;
        connection.pragma_update(None, "journal_mode", "WAL")?;
        connection.pragma_update(None, "foreign_keys", "ON")?;
        Ok(connection)
    }

    fn odyssey_root(&self) -> Result<PathBuf, OdysseyError> {
        self.db_path
            .parent()
            .map(PathBuf::from)
            .ok_or_else(|| OdysseyError::Other("failed to resolve Oddyssey root".into()))
    }

    fn runtime_config_path(&self) -> Result<PathBuf, OdysseyError> {
        Ok(self.odyssey_root()?.join("config.yml"))
    }

    fn load_runtime_config_file(&self) -> Result<RuntimeConfigFile, OdysseyError> {
        let config_path = self.runtime_config_path()?;
        if !config_path.exists() {
            return Ok(RuntimeConfigFile::default());
        }

        let raw = std::fs::read_to_string(&config_path).map_err(|err| {
            OdysseyError::Other(format!(
                "failed to read Oddyssey runtime config at {}: {}",
                config_path.display(),
                err
            ))
        })?;

        serde_yaml::from_str::<RuntimeConfigFile>(&raw).map_err(|err| {
            OdysseyError::Other(format!(
                "failed to parse Oddyssey runtime config at {}: {}",
                config_path.display(),
                err
            ))
        })
    }

    pub fn sync_runtime_config_file(&self) -> Result<(), OdysseyError> {
        let settings = self.stored_llm_settings()?;
        let mut config = self.load_runtime_config_file()?;
        config.default_model = Some(runtime_default_model_from_settings(&settings));
        config.model = None;
        config.model_provider = None;
        config.model_config = None;

        let config_path = self.runtime_config_path()?;
        if let Some(parent) = config_path.parent() {
            std::fs::create_dir_all(parent).map_err(|err| {
                OdysseyError::Other(format!(
                    "failed to create Oddyssey runtime config directory at {}: {}",
                    parent.display(),
                    err
                ))
            })?;
        }

        let serialized = serde_yaml::to_string(&config).map_err(|err| {
            OdysseyError::Other(format!(
                "failed to serialize Oddyssey runtime config at {}: {}",
                config_path.display(),
                err
            ))
        })?;
        if let Some(default_model) = config.default_model.as_ref() {
            info!(
                "syncing runtime config path={} {}",
                config_path.display(),
                format_model_for_log(default_model)
            );
        }
        std::fs::write(&config_path, serialized).map_err(|err| {
            OdysseyError::Other(format!(
                "failed to write Oddyssey runtime config at {}: {}",
                config_path.display(),
                err
            ))
        })
    }

    fn init_schema(&self, connection: &Connection) -> Result<(), OdysseyError> {
        connection
            .execute_batch(
                r#"
                CREATE TABLE IF NOT EXISTS channels (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    default_agent_bundle_ref TEXT,
                    default_agent_id TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS system_settings (
                    key TEXT PRIMARY KEY,
                    value TEXT
                );

                CREATE TABLE IF NOT EXISTS channel_llm_preferences (
                    channel_id TEXT PRIMARY KEY REFERENCES channels(id) ON DELETE CASCADE,
                    chat_provider TEXT,
                    chat_model TEXT
                );

                CREATE TABLE IF NOT EXISTS threads (
                    id TEXT PRIMARY KEY,
                    channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
                    title TEXT NOT NULL,
                    thread_kind TEXT NOT NULL,
                    default_member_id TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    last_message_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS thread_members (
                    id TEXT PRIMARY KEY,
                    thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
                    bundle_ref TEXT NOT NULL,
                    agent_id TEXT NOT NULL,
                    display_name TEXT NOT NULL,
                    runtime_session_id TEXT NOT NULL,
                    is_default INTEGER NOT NULL DEFAULT 0,
                    applied_model_provider TEXT,
                    applied_model_name TEXT,
                    applied_model_config_fingerprint TEXT
                );

                CREATE TABLE IF NOT EXISTS thread_messages (
                    id TEXT PRIMARY KEY,
                    thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
                    role TEXT NOT NULL,
                    content TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    member_id TEXT,
                    author_name TEXT,
                    agent_id TEXT,
                    bundle_ref TEXT
                );

                CREATE INDEX IF NOT EXISTS idx_threads_channel_id ON threads(channel_id, last_message_at DESC);
                CREATE INDEX IF NOT EXISTS idx_thread_members_thread_id ON thread_members(thread_id);
                CREATE INDEX IF NOT EXISTS idx_thread_messages_thread_id ON thread_messages(thread_id, created_at ASC);
                "#,
            )
            ?;

        self.ensure_channel_default_agent_columns(connection)?;
        self.ensure_thread_member_model_columns(connection)
    }

    fn ensure_channel_default_agent_columns(&self, connection: &Connection) -> Result<(), OdysseyError> {
        for (column, definition) in [
            ("default_agent_bundle_ref", "TEXT"),
            ("default_agent_id", "TEXT"),
        ] {
            if table_has_column(connection, "channels", column)? {
                continue;
            }

            connection
                .execute(
                    &format!("ALTER TABLE channels ADD COLUMN {column} {definition}"),
                    [],
                )
                ?;
        }

        Ok(())
    }

    fn ensure_thread_member_model_columns(&self, connection: &Connection) -> Result<(), OdysseyError> {
        for (column, definition) in [
            ("applied_model_provider", "TEXT"),
            ("applied_model_name", "TEXT"),
            ("applied_model_config_fingerprint", "TEXT"),
        ] {
            if table_has_column(connection, "thread_members", column)? {
                continue;
            }

            connection
                .execute(
                    &format!("ALTER TABLE thread_members ADD COLUMN {column} {definition}"),
                    [],
                )
                ?;
        }

        Ok(())
    }

    fn ensure_default_channel(&self, connection: &Connection) -> Result<(), OdysseyError> {
        let existing: Option<String> = connection
            .query_row("SELECT id FROM channels LIMIT 1", [], |row| row.get(0))
            .optional()
            ?;
        if existing.is_some() {
            return Ok(());
        }
        let now = Utc::now().to_rfc3339();
        connection
            .execute(
                "INSERT INTO channels (id, name, created_at, updated_at) VALUES (?1, ?2, ?3, ?4)",
                params![Uuid::new_v4().to_string(), "General", now, now],
            )
            ?;
        Ok(())
    }

    pub fn list_channels(&self) -> Result<Vec<ChannelSummary>, OdysseyError> {
        let connection = self.connection()?;
        let mut statement = connection
            .prepare(
                "SELECT c.id, c.name, p.chat_provider, p.chat_model, c.created_at, c.updated_at,
                        c.default_agent_bundle_ref, c.default_agent_id
                 FROM channels c
                 LEFT JOIN channel_llm_preferences p ON p.channel_id = c.id
                 ORDER BY c.updated_at DESC, c.created_at DESC",
            )
            ?;
        let rows = statement
            .query_map([], |row| {
                Ok(ChannelSummary {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    chat_provider: row.get(2)?,
                    chat_model: row.get(3)?,
                    created_at: row.get(4)?,
                    updated_at: row.get(5)?,
                    default_agent_bundle_ref: row.get(6)?,
                    default_agent_id: row.get(7)?,
                })
            })
            ?;
        Ok(rows.collect::<Result<Vec<_>, _>>()?)
    }

    pub fn create_channel(&self, name: &str) -> Result<ChannelSummary, OdysseyError> {
        if name.is_empty() {
            return Err(OdysseyError::Validation("channel name cannot be empty".into()));
        }
        let connection = self.connection()?;
        let now = Utc::now().to_rfc3339();
        let channel = ChannelSummary {
            id: Uuid::new_v4().to_string(),
            name: name.to_string(),
            chat_provider: None,
            chat_model: None,
            default_agent_bundle_ref: None,
            default_agent_id: None,
            created_at: now.clone(),
            updated_at: now,
        };
        connection
            .execute(
                "INSERT INTO channels (
                    id, name, default_agent_bundle_ref, default_agent_id, created_at, updated_at
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                params![
                    channel.id,
                    channel.name,
                    channel.default_agent_bundle_ref,
                    channel.default_agent_id,
                    channel.created_at,
                    channel.updated_at
                ],
            )
            ?;
        Ok(channel)
    }

    pub fn rename_channel(&self, channel_id: &str, name: &str) -> Result<ChannelSummary, OdysseyError> {
        if name.is_empty() {
            return Err(OdysseyError::Validation("channel name cannot be empty".into()));
        }
        let connection = self.connection()?;
        let updated_at = Utc::now().to_rfc3339();
        let changed = connection
            .execute(
                "UPDATE channels SET name = ?2, updated_at = ?3 WHERE id = ?1",
                params![channel_id, name, updated_at],
            )
            ?;
        if changed == 0 {
            return Err(OdysseyError::Validation("channel not found".into()));
        }
        self.get_channel(channel_id)
    }

    pub fn delete_channel(&self, channel_id: &str) -> Result<(), OdysseyError> {
        let connection = self.connection()?;
        let changed = connection
            .execute("DELETE FROM channels WHERE id = ?1", params![channel_id])
            ?;
        if changed == 0 {
            return Err(OdysseyError::Validation("channel not found".into()));
        }
        self.ensure_default_channel(&connection)?;
        Ok(())
    }

    pub fn get_channel(&self, channel_id: &str) -> Result<ChannelSummary, OdysseyError> {
        let connection = self.connection()?;
        Ok(connection
            .query_row(
                "SELECT c.id, c.name, p.chat_provider, p.chat_model, c.created_at, c.updated_at,
                        c.default_agent_bundle_ref, c.default_agent_id
                 FROM channels c
                 LEFT JOIN channel_llm_preferences p ON p.channel_id = c.id
                 WHERE c.id = ?1",
                params![channel_id],
                |row| {
                    Ok(ChannelSummary {
                        id: row.get(0)?,
                        name: row.get(1)?,
                        chat_provider: row.get(2)?,
                        chat_model: row.get(3)?,
                        created_at: row.get(4)?,
                        updated_at: row.get(5)?,
                        default_agent_bundle_ref: row.get(6)?,
                        default_agent_id: row.get(7)?,
                    })
                },
            )?)
    }

    pub fn llm_preferences(&self) -> Result<LlmPreferenceSettings, OdysseyError> {
        Ok(self.stored_llm_settings()?.public_settings())
    }

    fn stored_llm_settings(&self) -> Result<StoredLlmSettings, OdysseyError> {
        let connection = self.connection()?;
        let mut statement = connection
            .prepare("SELECT key, value FROM system_settings")
            ?;
        let rows = statement
            .query_map([], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
            })
            ?;

        let mut settings = StoredLlmSettings::default();
        for row in rows {
            let (key, value) = row?;
            match key.as_str() {
                "llm_provider" => settings.llm_provider = Some(value),
                "openai_model_pref" => settings.open_ai_model_pref = Some(value),
                "llama_cpp_models" => {
                    settings.llama_cpp_models = deserialize_llama_cpp_models(&value)?
                }
                "llama_cpp_hf_repo_id" => settings.llama_cpp_hf_repo_id = Some(value),
                "llama_cpp_hf_filename" => settings.llama_cpp_hf_filename = Some(value),
                "llama_cpp_model_name" => settings.llama_cpp_model_name = Some(value),
                _ => {}
            }
        }

        settings.open_ai_key = self.secret_store.get_openai_api_key()?;
        Ok(settings)
    }

    pub fn update_llm_preferences(
        &self,
        input: UpdateLlmPreferencesInput,
    ) -> Result<LlmPreferenceSettings, OdysseyError> {
        let existing = self.stored_llm_settings()?;
        let provider = input
            .llm_provider
            .as_deref()
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(ToOwned::to_owned)
            .or_else(|| existing.llm_provider.clone())
            .unwrap_or_else(|| OPENAI_PROVIDER_ID.to_string());

        match provider.as_str() {
            OPENAI_PROVIDER_ID => {
                let next_key = match input
                    .open_ai_key
                    .as_deref()
                    .map(str::trim)
                    .filter(|value| !value.is_empty())
                {
                    Some(value) if is_masked_secret(value) => existing.open_ai_key.clone(),
                    Some(value) => Some(value.to_string()),
                    None => existing.open_ai_key.clone(),
                };

                if next_key
                    .as_deref()
                    .map(str::trim)
                    .filter(|value| !value.is_empty())
                    .is_none()
                {
                    return Err(OdysseyError::Validation("OpenAI API key is required".into()));
                }

                let open_ai_model_pref = input
                    .open_ai_model_pref
                    .as_deref()
                    .map(str::trim)
                    .filter(|value| !value.is_empty())
                    .map(ToOwned::to_owned)
                    .or_else(|| existing.open_ai_model_pref.clone())
                    .unwrap_or_else(|| DEFAULT_OPENAI_MODEL.to_string());

                let mut connection = self.connection()?;
                let tx = connection
                    .transaction()
                    ?;

                if existing.open_ai_key.as_deref() != next_key.as_deref() {
                    self.secret_store
                        .set_openai_api_key(next_key.as_deref())
                        .map_err(|err| OdysseyError::Other(format!("{err}. The provider configuration was not updated.")))?;

                    let persisted_key = self.secret_store.get_openai_api_key().map_err(|err| OdysseyError::Other(format!("{err}. The provider configuration was not updated.")))?;
                    if persisted_key.as_deref() != next_key.as_deref() {
                        let _ = self
                            .secret_store
                            .set_openai_api_key(existing.open_ai_key.as_deref());
                        return Err(OdysseyError::Other(
                            "failed to verify the OpenAI API key in secure credential storage. The provider configuration was not updated."
                                .into(),
                        ));
                    }
                }

                upsert_system_setting(&tx, "llm_provider", Some(provider.as_str()))?;
                upsert_system_setting(&tx, "openai_model_pref", Some(open_ai_model_pref.as_str()))?;

                if let Err(err) = tx.commit() {
                    if existing.open_ai_key.as_deref() != next_key.as_deref() {
                        let _ = self
                            .secret_store
                            .set_openai_api_key(existing.open_ai_key.as_deref());
                    }
                    return Err(OdysseyError::Store(err));
                }
            }
            LLAMACPP_PROVIDER_ID => {
                let legacy_hf_repo_id = input
                    .llama_cpp_hf_repo_id
                    .as_deref()
                    .map(str::trim)
                    .filter(|value| !value.is_empty())
                    .map(ToOwned::to_owned);
                let legacy_hf_filename = input
                    .llama_cpp_hf_filename
                    .as_deref()
                    .map(str::trim)
                    .filter(|value| !value.is_empty())
                    .map(ToOwned::to_owned);
                let legacy_model_name = input
                    .llama_cpp_model_name
                    .as_deref()
                    .map(str::trim)
                    .filter(|value| !value.is_empty())
                    .map(ToOwned::to_owned);

                let configured_models = match input.llama_cpp_models {
                    Some(models) => normalize_llama_cpp_models(models)?,
                    None => match (
                        legacy_hf_repo_id.clone(),
                        legacy_hf_filename.clone(),
                        legacy_model_name.clone(),
                    ) {
                        (Some(hf_repo_id), Some(hf_filename), Some(model_name)) => {
                            normalize_llama_cpp_models(vec![LlamaCppModelConfig {
                                hf_repo_id,
                                hf_filename,
                                model_name,
                            }])?
                        }
                        (None, None, None) => existing.llama_cpp_models(),
                        _ => {
                            return Err(OdysseyError::Validation(
                                "Model name, HuggingFace repo ID, and filename are required for llama_cpp"
                                    .into(),
                            ))
                        }
                    },
                };

                if configured_models.is_empty() {
                    return Err(OdysseyError::Validation(
                        "At least one llama_cpp model configuration is required".into()
                    ));
                }

                let default_model_name = input
                    .llama_cpp_model_name
                    .as_deref()
                    .map(str::trim)
                    .filter(|value| !value.is_empty())
                    .map(ToOwned::to_owned)
                    .or_else(|| existing.default_llama_cpp_model_name())
                    .unwrap_or_else(|| configured_models[0].model_name.clone());
                let default_model = configured_models
                    .iter()
                    .find(|model| model.model_name == default_model_name)
                    .cloned()
                    .unwrap_or_else(|| configured_models[0].clone());
                let serialized_models =
                    serde_json::to_string(&configured_models)?;

                let mut connection = self.connection()?;
                let tx = connection
                    .transaction()
                    ?;

                upsert_system_setting(&tx, "llm_provider", Some(LLAMACPP_PROVIDER_ID))?;
                upsert_system_setting(&tx, "llama_cpp_models", Some(serialized_models.as_str()))?;
                upsert_system_setting(
                    &tx,
                    "llama_cpp_hf_repo_id",
                    Some(default_model.hf_repo_id.as_str()),
                )?;
                upsert_system_setting(
                    &tx,
                    "llama_cpp_hf_filename",
                    Some(default_model.hf_filename.as_str()),
                )?;
                upsert_system_setting(
                    &tx,
                    "llama_cpp_model_name",
                    Some(default_model.model_name.as_str()),
                )?;

                tx.commit()?;
            }
            _ => return Err(OdysseyError::Validation(format!("unsupported LLM provider: {provider}"))),
        }

        self.sync_runtime_config_file()?;
        self.llm_preferences()
    }

    pub fn update_channel_llm_preferences(
        &self,
        input: UpdateChannelLlmPreferenceInput,
    ) -> Result<ChannelSummary, OdysseyError> {
        let channel_id = input.channel_id.trim();
        if channel_id.is_empty() {
            return Err(OdysseyError::Validation("channel_id is required".into()));
        }

        // Ensure the channel exists before mutating preferences.
        let _ = self.get_channel(channel_id)?;

        let provider = input
            .chat_provider
            .as_deref()
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(ToOwned::to_owned);
        let model = input
            .chat_model
            .as_deref()
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(ToOwned::to_owned);

        match (&provider, &model) {
            (Some(selected_provider), Some(_))
                if selected_provider == OPENAI_PROVIDER_ID
                    || selected_provider == LLAMACPP_PROVIDER_ID => {}
            (Some(selected_provider), Some(_)) => {
                return Err(OdysseyError::Validation(format!(
                    "unsupported workspace LLM provider: {selected_provider}"
                )));
            }
            (None, None) => {}
            _ => {
                return Err(OdysseyError::Validation(
                    "workspace LLM preferences require both chat_provider and chat_model"
                        .into(),
                ));
            }
        }

        let mut connection = self.connection()?;
        let tx = connection
            .transaction()
            ?;

        match (provider.as_deref(), model.as_deref()) {
            (Some(chat_provider), Some(chat_model)) => {
                tx.execute(
                    "INSERT INTO channel_llm_preferences (channel_id, chat_provider, chat_model)
                     VALUES (?1, ?2, ?3)
                     ON CONFLICT(channel_id) DO UPDATE SET
                         chat_provider = excluded.chat_provider,
                         chat_model = excluded.chat_model",
                    params![channel_id, chat_provider, chat_model],
                )
                ?;
            }
            (None, None) => {
                tx.execute(
                    "DELETE FROM channel_llm_preferences WHERE channel_id = ?1",
                    params![channel_id],
                )
                ?;
            }
            _ => unreachable!("validated channel preference payload"),
        }

        tx.execute(
            "UPDATE channels SET updated_at = ?2 WHERE id = ?1",
            params![channel_id, Utc::now().to_rfc3339()],
        )
        ?;

        tx.commit()?;
        self.get_channel(channel_id)
    }

    pub fn update_channel_default_agent(
        &self,
        input: UpdateChannelDefaultAgentInput,
    ) -> Result<ChannelSummary, OdysseyError> {
        let channel_id = input.channel_id.trim();
        if channel_id.is_empty() {
            return Err(OdysseyError::Validation("channel_id is required".into()));
        }

        let _ = self.get_channel(channel_id)?;

        let bundle_ref = input
            .default_agent_bundle_ref
            .as_deref()
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(ToOwned::to_owned);
        let agent_id = input
            .default_agent_id
            .as_deref()
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(ToOwned::to_owned);

        match (&bundle_ref, &agent_id) {
            (Some(_), Some(_)) | (None, None) => {}
            _ => {
                return Err(OdysseyError::Validation(
                    "workspace default agent requires both bundle_ref and agent_id".into(),
                ));
            }
        }

        let connection = self.connection()?;
        connection
            .execute(
                "UPDATE channels
                 SET default_agent_bundle_ref = ?2,
                     default_agent_id = ?3,
                     updated_at = ?4
                 WHERE id = ?1",
                params![
                    channel_id,
                    bundle_ref.as_deref(),
                    agent_id.as_deref(),
                    Utc::now().to_rfc3339(),
                ],
            )
            ?;

        self.get_channel(channel_id)
    }

    pub fn insert_thread(&self, thread: &ThreadDetail) -> Result<(), OdysseyError> {
        let mut connection = self.connection()?;
        let tx = connection
            .transaction()
            ?;

        tx.execute(
            "INSERT INTO threads (
                id, channel_id, title, thread_kind, default_member_id, created_at, updated_at, last_message_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![
                thread.id,
                thread.channel_id,
                thread.title,
                serialize_thread_kind(&thread.thread_kind),
                thread.default_member_id,
                thread.created_at,
                thread.updated_at,
                thread.last_message_at
            ],
        )
        ?;

        for member in &thread.members {
            tx.execute(
                "INSERT INTO thread_members (
                    id, thread_id, bundle_ref, agent_id, display_name, runtime_session_id, is_default,
                    applied_model_provider, applied_model_name, applied_model_config_fingerprint
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
                params![
                    member.id,
                    member.thread_id,
                    member.bundle_ref,
                    member.agent_id,
                    member.display_name,
                    member.runtime_session_id,
                    if member.is_default { 1 } else { 0 },
                    member.applied_model_provider.as_deref(),
                    member.applied_model_name.as_deref(),
                    member.applied_model_config_fingerprint.as_deref(),
                ],
            )
            ?;
        }

        tx.execute(
            "UPDATE channels SET updated_at = ?2 WHERE id = ?1",
            params![thread.channel_id, Utc::now().to_rfc3339()],
        )
        ?;
        Ok(tx.commit()?)
    }

    pub fn list_threads(&self, channel_id: &str) -> Result<Vec<ThreadSummary>, OdysseyError> {
        let connection = self.connection()?;
        let mut statement = connection
            .prepare(
                r#"
                SELECT
                    t.id,
                    t.channel_id,
                    t.title,
                    t.thread_kind,
                    t.default_member_id,
                    t.created_at,
                    t.updated_at,
                    t.last_message_at,
                    COUNT(m.id) AS member_count,
                    COALESCE(MAX(CASE WHEN m.is_default = 1 THEN m.display_name END), '')
                FROM threads t
                LEFT JOIN thread_members m ON m.thread_id = t.id
                WHERE t.channel_id = ?1
                GROUP BY t.id
                ORDER BY t.last_message_at DESC, t.created_at DESC
                "#,
            )
            ?;
        let rows = statement
            .query_map(params![channel_id], |row| {
                Ok(ThreadSummary {
                    id: row.get(0)?,
                    channel_id: row.get(1)?,
                    title: row.get(2)?,
                    thread_kind: parse_thread_kind(row.get::<_, String>(3)?.as_str()),
                    default_member_id: row.get(4)?,
                    created_at: row.get(5)?,
                    updated_at: row.get(6)?,
                    last_message_at: row.get(7)?,
                    member_count: row.get::<_, i64>(8)? as usize,
                    default_member_name: row.get(9)?,
                })
            })
            ?;
        Ok(rows.collect::<Result<Vec<_>, _>>()?)
    }

    pub fn get_thread(&self, thread_id: &str) -> Result<ThreadDetail, OdysseyError> {
        let connection = self.connection()?;
        let record = connection
            .query_row(
                "SELECT id, channel_id, title, thread_kind, default_member_id, created_at, updated_at, last_message_at
                 FROM threads WHERE id = ?1",
                params![thread_id],
                |row| {
                    Ok(ThreadRecord {
                        id: row.get(0)?,
                        channel_id: row.get(1)?,
                        title: row.get(2)?,
                        thread_kind: parse_thread_kind(row.get::<_, String>(3)?.as_str()),
                        default_member_id: row.get(4)?,
                        created_at: row.get(5)?,
                        updated_at: row.get(6)?,
                        last_message_at: row.get(7)?,
                    })
                },
            )
            ?;
        let members = self.list_thread_members(thread_id)?;
        Ok(ThreadDetail {
            id: record.id,
            channel_id: record.channel_id,
            title: record.title,
            thread_kind: record.thread_kind,
            default_member_id: record.default_member_id,
            created_at: record.created_at,
            updated_at: record.updated_at,
            last_message_at: record.last_message_at,
            members,
        })
    }

    pub fn list_thread_members(&self, thread_id: &str) -> Result<Vec<ThreadMember>, OdysseyError> {
        let connection = self.connection()?;
        let mut statement = connection
            .prepare(
                "SELECT id, thread_id, bundle_ref, agent_id, display_name, runtime_session_id, is_default,
                        applied_model_provider, applied_model_name, applied_model_config_fingerprint
                 FROM thread_members
                 WHERE thread_id = ?1
                 ORDER BY is_default DESC, display_name ASC",
            )
            ?;
        let rows = statement
            .query_map(params![thread_id], |row| {
                Ok(ThreadMember {
                    id: row.get(0)?,
                    thread_id: row.get(1)?,
                    bundle_ref: row.get(2)?,
                    agent_id: row.get(3)?,
                    display_name: row.get(4)?,
                    runtime_session_id: row.get(5)?,
                    is_default: row.get::<_, i64>(6)? == 1,
                    applied_model_provider: row.get(7)?,
                    applied_model_name: row.get(8)?,
                    applied_model_config_fingerprint: row.get(9)?,
                })
            })
            ?;
        Ok(rows.collect::<Result<Vec<_>, _>>()?)
    }

    pub fn update_thread_member_runtime_binding(
        &self,
        member_id: &str,
        runtime_session_id: &str,
        model: &ModelSpec,
    ) -> Result<(), OdysseyError> {
        let config_fingerprint = model_config_fingerprint(&model.config)?;
        let connection = self.connection()?;
        connection
            .execute(
                "UPDATE thread_members
                 SET runtime_session_id = ?2,
                     applied_model_provider = ?3,
                     applied_model_name = ?4,
                     applied_model_config_fingerprint = ?5
                 WHERE id = ?1",
                params![
                    member_id,
                    runtime_session_id,
                    model.provider.as_str(),
                    model.name.as_str(),
                    config_fingerprint.as_deref(),
                ],
            )
            ?;
        Ok(())
    }

    pub fn insert_thread_members(
        &self,
        thread_id: &str,
        members: &[ThreadMember],
        updated_at: &str,
    ) -> Result<(), OdysseyError> {
        let mut connection = self.connection()?;
        let tx = connection
            .transaction()
            ?;
        let channel_id: Option<String> = tx
            .query_row(
                "SELECT channel_id FROM threads WHERE id = ?1",
                params![thread_id],
                |row| row.get(0),
            )
            .optional()
            ?;
        let Some(channel_id) = channel_id else {
            return Err(OdysseyError::Validation("thread not found".into()));
        };

        for member in members {
            tx.execute(
                "INSERT INTO thread_members (
                    id, thread_id, bundle_ref, agent_id, display_name, runtime_session_id, is_default,
                    applied_model_provider, applied_model_name, applied_model_config_fingerprint
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
                params![
                    member.id,
                    member.thread_id,
                    member.bundle_ref,
                    member.agent_id,
                    member.display_name,
                    member.runtime_session_id,
                    if member.is_default { 1 } else { 0 },
                    member.applied_model_provider.as_deref(),
                    member.applied_model_name.as_deref(),
                    member.applied_model_config_fingerprint.as_deref(),
                ],
            )
            ?;
        }

        let member_count = tx
            .query_row(
                "SELECT COUNT(*) FROM thread_members WHERE thread_id = ?1",
                params![thread_id],
                |row| row.get::<_, i64>(0),
            )
            ? as usize;
        let thread_kind = if member_count > 1 {
            ThreadKind::Group
        } else {
            ThreadKind::Single
        };

        tx.execute(
            "UPDATE threads
             SET thread_kind = ?2, updated_at = ?3
             WHERE id = ?1",
            params![thread_id, serialize_thread_kind(&thread_kind), updated_at],
        )
        ?;
        tx.execute(
            "UPDATE channels SET updated_at = ?2 WHERE id = ?1",
            params![channel_id, updated_at],
        )
        ?;
        Ok(tx.commit()?)
    }

    fn list_members_for_listener_bootstrap(&self) -> Result<Vec<ListenerMember>, OdysseyError> {
        let connection = self.connection()?;
        let mut statement = connection
            .prepare(
                "SELECT id, thread_id, bundle_ref, agent_id, display_name, runtime_session_id, is_default
                 FROM thread_members",
            )
            ?;
        let rows = statement
            .query_map([], |row| {
                Ok(ListenerMember {
                    id: row.get(0)?,
                    thread_id: row.get(1)?,
                    bundle_ref: row.get(2)?,
                    agent_id: row.get(3)?,
                    display_name: row.get(4)?,
                    runtime_session_id: row.get(5)?,
                    is_default: row.get::<_, i64>(6)? == 1,
                })
            })
            ?;
        Ok(rows.collect::<Result<Vec<_>, _>>()?)
    }

    pub fn insert_thread_message(&self, message: &ThreadMessage) -> Result<(), OdysseyError> {
        let mut connection = self.connection()?;
        let tx = connection
            .transaction()
            ?;
        tx.execute(
            "INSERT INTO thread_messages (
                id, thread_id, role, content, created_at, member_id, author_name, agent_id, bundle_ref
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![
                message.id,
                message.thread_id,
                serialize_thread_role(&message.role),
                message.content,
                message.created_at,
                message.member_id,
                message.author_name,
                message.agent_id,
                message.bundle_ref
            ],
        )
        ?;
        tx.execute(
            "UPDATE threads SET updated_at = ?2, last_message_at = ?2 WHERE id = ?1",
            params![message.thread_id, message.created_at],
        )
        ?;
        let channel_id: String = tx
            .query_row(
                "SELECT channel_id FROM threads WHERE id = ?1",
                params![message.thread_id],
                |row| row.get(0),
            )
            ?;
        tx.execute(
            "UPDATE channels SET updated_at = ?2 WHERE id = ?1",
            params![channel_id, message.created_at],
        )
        ?;
        Ok(tx.commit()?)
    }

    pub fn list_thread_messages(&self, thread_id: &str) -> Result<Vec<ThreadMessage>, OdysseyError> {
        let connection = self.connection()?;
        let mut statement = connection
            .prepare(
                "SELECT id, thread_id, role, content, created_at, member_id, author_name, agent_id, bundle_ref
                 FROM thread_messages
                 WHERE thread_id = ?1
                 ORDER BY created_at ASC, id ASC",
            )
            ?;
        let rows = statement
            .query_map(params![thread_id], |row| {
                Ok(ThreadMessage {
                    id: row.get(0)?,
                    thread_id: row.get(1)?,
                    role: parse_thread_role(row.get::<_, String>(2)?.as_str()),
                    content: row.get(3)?,
                    created_at: row.get(4)?,
                    member_id: row.get(5)?,
                    author_name: row.get(6)?,
                    agent_id: row.get(7)?,
                    bundle_ref: row.get(8)?,
                })
            })
            ?;
        Ok(rows.collect::<Result<Vec<_>, _>>()?)
    }

    pub fn touch_thread(&self, thread_id: &str) -> Result<(), OdysseyError> {
        let now = Utc::now().to_rfc3339();
        let connection = self.connection()?;
        connection
            .execute(
                "UPDATE threads SET updated_at = ?2, last_message_at = ?2 WHERE id = ?1",
                params![thread_id, now],
            )
            ?;
        Ok(())
    }

    pub fn delete_thread(&self, thread_id: &str) -> Result<(), OdysseyError> {
        let connection = self.connection()?;
        let changed = connection
            .execute("DELETE FROM threads WHERE id = ?1", params![thread_id])
            ?;
        if changed == 0 {
            return Err(OdysseyError::Validation("thread not found".into()));
        }
        Ok(())
    }

    fn counts(&self) -> Result<StoreCounts, OdysseyError> {
        let connection = self.connection()?;
        let (channels_total, threads_total, messages_total) = connection.query_row(
            "SELECT
                (SELECT COUNT(*) FROM channels),
                (SELECT COUNT(*) FROM threads),
                (SELECT COUNT(*) FROM thread_messages)",
            [],
            |row| {
                Ok((
                    row.get::<_, i64>(0)? as usize,
                    row.get::<_, i64>(1)? as usize,
                    row.get::<_, i64>(2)? as usize,
                ))
            },
        )?;
        Ok(StoreCounts {
            channels_total,
            threads_total,
            messages_total,
        })
    }
}

fn upsert_system_setting(
    tx: &rusqlite::Transaction<'_>,
    key: &str,
    value: Option<&str>,
) -> Result<(), OdysseyError> {
    match value {
        Some(next_value) => tx
            .execute(
                "INSERT INTO system_settings (key, value) VALUES (?1, ?2)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                params![key, next_value],
            )
            ?,
        None => tx
            .execute("DELETE FROM system_settings WHERE key = ?1", params![key])
            ?,
    };

    Ok(())
}

fn is_masked_secret(value: &str) -> bool {
    let trimmed = value.trim();
    !trimmed.is_empty() && trimmed.chars().all(|ch| ch == MASKED_SECRET_SENTINEL)
}

fn deserialize_llama_cpp_models(value: &str) -> Result<Vec<LlamaCppModelConfig>, OdysseyError> {
    if value.trim().is_empty() {
        return Ok(vec![]);
    }

    let models = serde_json::from_str::<Vec<LlamaCppModelConfig>>(value)
        .map_err(|err| OdysseyError::Other(format!("failed to parse llama_cpp model configurations: {err}")))?;
    normalize_llama_cpp_models(models)
}

fn normalize_llama_cpp_models(
    models: Vec<LlamaCppModelConfig>,
) -> Result<Vec<LlamaCppModelConfig>, OdysseyError> {
    let mut seen_model_names = HashSet::new();
    let mut normalized = Vec::with_capacity(models.len());

    for model in models {
        let normalized_model = LlamaCppModelConfig {
            hf_repo_id: model.hf_repo_id.trim().to_string(),
            hf_filename: model.hf_filename.trim().to_string(),
            model_name: model.model_name.trim().to_string(),
        };

        if normalized_model.model_name.is_empty() {
            return Err(OdysseyError::Validation("Each llama_cpp model requires a model name".into()));
        }
        if normalized_model.hf_repo_id.is_empty() {
            return Err(OdysseyError::Validation(format!(
                "llama_cpp model `{}` requires a HuggingFace repo ID",
                normalized_model.model_name
            )));
        }
        if normalized_model.hf_filename.is_empty() {
            return Err(OdysseyError::Validation(format!(
                "llama_cpp model `{}` requires a HuggingFace filename",
                normalized_model.model_name
            )));
        }
        if !seen_model_names.insert(normalized_model.model_name.clone()) {
            return Err(OdysseyError::Validation(format!(
                "Duplicate llama_cpp model name: {}",
                normalized_model.model_name
            )));
        }

        normalized.push(normalized_model);
    }

    Ok(normalized)
}

fn list_llama_cpp_models(settings: &StoredLlmSettings) -> Vec<ProviderModelSummary> {
    let mut configured = settings
        .llama_cpp_models()
        .into_iter()
        .map(|model| ProviderModelSummary {
            id: model.model_name.clone(),
            organization: "Configured models".to_string(),
            name: model.model_name,
        })
        .collect::<Vec<_>>();

    configured.sort_by(|left, right| left.name.cmp(&right.name));
    configured
}

async fn list_openai_models(
    api_key_override: Option<String>,
    stored_api_key: Option<String>,
) -> Result<Vec<ProviderModelSummary>, OdysseyError> {
    let api_key_override = api_key_override
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty() && !is_masked_secret(value))
        .map(ToOwned::to_owned);
    let api_key = api_key_override
        .or(stored_api_key)
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty());

    let Some(api_key) = api_key else {
        return Ok(default_openai_models());
    };

    let discovered = match runtime_openai_models(&api_key).await {
        Ok(models) => models,
        Err(err) => {
            warn!("failed to load OpenAI models through Oddyssey runtime: {err}");
            return Ok(default_openai_models());
        }
    };

    if discovered.is_empty() {
        return Ok(default_openai_models());
    }

    Ok(discovered)
}

async fn runtime_openai_models(api_key: &str) -> Result<Vec<ProviderModelSummary>, OdysseyError> {
    let provider = LLMBuilder::<OpenAI>::new()
        .api_key(api_key)
        .model(DEFAULT_OPENAI_MODEL)
        .build()
        .map_err(|err| OdysseyError::Other(format!("failed to initialize OpenAI provider: {err}")))?;
    let response = provider
        .list_models(None)
        .await
        .map_err(|err| OdysseyError::Other(format!("failed to load OpenAI models: {err}")))?;

    let discovered = response
        .get_models_raw()
        .into_iter()
        .map(|entry| {
            let raw = entry.get_raw();
            OpenAiRemoteModel {
                id: entry.get_id(),
                owned_by: raw
                    .get("owned_by")
                    .and_then(|value| value.as_str())
                    .unwrap_or_default()
                    .to_string(),
            }
        })
        .collect();

    Ok(map_openai_models(discovered))
}

fn map_openai_models(models: Vec<OpenAiRemoteModel>) -> Vec<ProviderModelSummary> {
    let mut seen = HashSet::new();
    let mut discovered = Vec::new();

    for model in &models {
        let id = model.id.trim();
        if id.is_empty() {
            continue;
        }

        let is_general_model = ((id.contains("gpt") && !id.starts_with("ft:"))
            || id.starts_with('o'))
            && !id.contains("vision")
            && !id.contains("instruct")
            && !id.contains("audio")
            && !id.contains("realtime")
            && !id.contains("image")
            && !id.contains("moderation")
            && !id.contains("transcribe");

        if is_general_model && seen.insert(id.to_string()) {
            discovered.push(ProviderModelSummary {
                id: id.to_string(),
                organization: "OpenAi".to_string(),
                name: id.to_string(),
            });
        }
    }

    for model in models {
        let id = model.id.trim();
        if id.is_empty() {
            continue;
        }

        if model.owned_by.contains("openai") || model.owned_by == "system" {
            continue;
        }

        if seen.insert(id.to_string()) {
            discovered.push(ProviderModelSummary {
                id: id.to_string(),
                organization: "Your Fine-Tunes".to_string(),
                name: id.to_string(),
            });
        }
    }

    discovered.sort_by(|left, right| {
        left.organization
            .cmp(&right.organization)
            .then(left.name.cmp(&right.name))
    });
    discovered
}

fn default_openai_models() -> Vec<ProviderModelSummary> {
    ["gpt-4o", "gpt-4.1", "gpt-4.1-mini", "o3", "o4-mini"]
        .into_iter()
        .map(|model| ProviderModelSummary {
            id: model.to_string(),
            organization: "OpenAi".to_string(),
            name: model.to_string(),
        })
        .collect()
}

fn serialize_thread_kind(kind: &ThreadKind) -> &'static str {
    match kind {
        ThreadKind::Single => "single",
        ThreadKind::Group => "group",
    }
}

fn parse_thread_kind(value: &str) -> ThreadKind {
    match value {
        "group" => ThreadKind::Group,
        _ => ThreadKind::Single,
    }
}

fn serialize_thread_role(role: &ThreadMessageRole) -> &'static str {
    match role {
        ThreadMessageRole::User => "user",
        ThreadMessageRole::Assistant => "assistant",
        ThreadMessageRole::System => "system",
    }
}

fn parse_thread_role(value: &str) -> ThreadMessageRole {
    match value {
        "assistant" => ThreadMessageRole::Assistant,
        "system" => ThreadMessageRole::System,
        _ => ThreadMessageRole::User,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use rusqlite::Connection;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_root(name: &str) -> PathBuf {
        let unique = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("system time before unix epoch")
            .as_nanos();
        std::env::temp_dir().join(format!("odyssey-tests-{name}-{unique}"))
    }

    fn sample_thread(root: &PathBuf) -> (OdysseyStore, ThreadDetail) {
        let store = OdysseyStore::new(root).expect("create store");
        let now = Utc::now().to_rfc3339();
        let channel_id = store
            .list_channels()
            .expect("list channels")
            .into_iter()
            .next()
            .expect("default channel")
            .id;
        let thread_id = Uuid::new_v4().to_string();
        let thread = ThreadDetail {
            id: thread_id.clone(),
            channel_id,
            title: "Thread".to_string(),
            thread_kind: ThreadKind::Single,
            default_member_id: "member-default".to_string(),
            created_at: now.clone(),
            updated_at: now.clone(),
            last_message_at: now,
            members: vec![ThreadMember {
                id: "member-default".to_string(),
                thread_id,
                bundle_ref: "bundle/default@1.0.0".to_string(),
                agent_id: "default-agent".to_string(),
                display_name: "Default Agent".to_string(),
                runtime_session_id: "session-default".to_string(),
                is_default: true,
                applied_model_provider: None,
                applied_model_name: None,
                applied_model_config_fingerprint: None,
            }],
        };
        store.insert_thread(&thread).expect("insert thread");
        (store, thread)
    }

    #[test]
    fn insert_thread_members_keeps_default_and_updates_thread_kind() {
        let root = temp_root("insert-members");
        let (store, thread) = sample_thread(&root);
        let updated_at = Utc::now().to_rfc3339();

        store
            .insert_thread_members(
                &thread.id,
                &[ThreadMember {
                    id: "member-added".to_string(),
                    thread_id: thread.id.clone(),
                    bundle_ref: "bundle/research@1.0.0".to_string(),
                    agent_id: "research-agent".to_string(),
                    display_name: "Research Agent".to_string(),
                    runtime_session_id: "session-added".to_string(),
                    is_default: false,
                    applied_model_provider: Some("openai".to_string()),
                    applied_model_name: Some("gpt-5.4".to_string()),
                    applied_model_config_fingerprint: Some("fingerprint".to_string()),
                }],
                &updated_at,
            )
            .expect("insert thread members");

        let updated_thread = store.get_thread(&thread.id).expect("get thread");
        assert_eq!(updated_thread.default_member_id, thread.default_member_id);
        assert!(matches!(updated_thread.thread_kind, ThreadKind::Group));
        assert_eq!(updated_thread.members.len(), 2);
        assert_eq!(
            updated_thread
                .members
                .iter()
                .filter(|member| member.is_default)
                .count(),
            1
        );
        assert_eq!(updated_thread.last_message_at, thread.last_message_at);
        let added_member = updated_thread
            .members
            .iter()
            .find(|member| member.agent_id == "research-agent")
            .expect("added member");
        assert_eq!(
            added_member.applied_model_provider.as_deref(),
            Some("openai")
        );
        assert_eq!(added_member.applied_model_name.as_deref(), Some("gpt-5.4"));
        assert_eq!(
            added_member.applied_model_config_fingerprint.as_deref(),
            Some("fingerprint")
        );

        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn update_thread_member_runtime_binding_persists_applied_model_fingerprint() {
        let root = temp_root("update-binding");
        let (store, thread) = sample_thread(&root);
        let model = ModelSpec {
            provider: OPENAI_PROVIDER_ID.to_string(),
            name: "gpt-5.4".to_string(),
            config: Some(json!({ "api_key": "sk-test" })),
        };

        store
            .update_thread_member_runtime_binding(
                &thread.default_member_id,
                "7c8b1c53-12e8-4482-9d21-1ff8d83c12ef",
                &model,
            )
            .expect("update binding");

        let updated_thread = store.get_thread(&thread.id).expect("get thread");
        let member = updated_thread
            .members
            .iter()
            .find(|member| member.id == thread.default_member_id)
            .expect("default member");

        assert_eq!(member.applied_model_provider.as_deref(), Some("openai"));
        assert_eq!(member.applied_model_name.as_deref(), Some("gpt-5.4"));
        assert_eq!(
            member.applied_model_config_fingerprint,
            model_config_fingerprint(&model.config).expect("fingerprint"),
        );

        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn update_channel_default_agent_persists_workspace_preference() {
        let root = temp_root("update-channel-default-agent");
        let store = OdysseyStore::new(&root).expect("create store");
        let channel = store
            .list_channels()
            .expect("list channels")
            .into_iter()
            .next()
            .expect("default channel");

        let updated = store
            .update_channel_default_agent(UpdateChannelDefaultAgentInput {
                channel_id: channel.id.clone(),
                default_agent_bundle_ref: Some("local/code-act@0.1.0".to_string()),
                default_agent_id: Some("code-act".to_string()),
            })
            .expect("update default agent");

        assert_eq!(
            updated.default_agent_bundle_ref.as_deref(),
            Some("local/code-act@0.1.0")
        );
        assert_eq!(updated.default_agent_id.as_deref(), Some("code-act"));

        let cleared = store
            .update_channel_default_agent(UpdateChannelDefaultAgentInput {
                channel_id: channel.id,
                default_agent_bundle_ref: None,
                default_agent_id: None,
            })
            .expect("clear default agent");

        assert_eq!(cleared.default_agent_bundle_ref, None);
        assert_eq!(cleared.default_agent_id, None);

        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn thread_member_matches_model_detects_provider_and_config_changes() {
        let model = ModelSpec {
            provider: OPENAI_PROVIDER_ID.to_string(),
            name: "gpt-5.4".to_string(),
            config: Some(json!({ "api_key": "sk-test" })),
        };
        let matching_member = ThreadMember {
            id: "member".to_string(),
            thread_id: "thread".to_string(),
            bundle_ref: "bundle/default@1.0.0".to_string(),
            agent_id: "agent".to_string(),
            display_name: "Agent".to_string(),
            runtime_session_id: "session".to_string(),
            is_default: true,
            applied_model_provider: Some(OPENAI_PROVIDER_ID.to_string()),
            applied_model_name: Some("gpt-5.4".to_string()),
            applied_model_config_fingerprint: model_config_fingerprint(&model.config)
                .expect("fingerprint"),
        };

        assert!(thread_member_matches_model(&matching_member, &model).expect("match"));
        assert!(
            !thread_member_matches_model(
                &ThreadMember {
                    applied_model_provider: Some(LLAMACPP_PROVIDER_ID.to_string()),
                    ..matching_member.clone()
                },
                &model,
            )
            .expect("provider mismatch")
        );
        assert!(
            !thread_member_matches_model(
                &ThreadMember {
                    applied_model_config_fingerprint: model_config_fingerprint(&Some(json!({
                        "api_key": "sk-other"
                    })))
                    .expect("fingerprint"),
                    ..matching_member.clone()
                },
                &model,
            )
            .expect("config mismatch")
        );
        assert!(
            !thread_member_matches_model(
                &ThreadMember {
                    applied_model_provider: None,
                    applied_model_name: None,
                    applied_model_config_fingerprint: None,
                    ..matching_member
                },
                &model,
            )
            .expect("missing binding")
        );
    }

    #[test]
    fn odyssey_store_adds_thread_member_model_columns_for_legacy_db() {
        let root = temp_root("legacy-thread-member-columns");
        std::fs::create_dir_all(&root).expect("create temp root");
        let connection = Connection::open(root.join("odyssey.sqlite")).expect("open sqlite");
        connection
            .execute_batch(
                r#"
                CREATE TABLE channels (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE system_settings (
                    key TEXT PRIMARY KEY,
                    value TEXT
                );

                CREATE TABLE channel_llm_preferences (
                    channel_id TEXT PRIMARY KEY REFERENCES channels(id) ON DELETE CASCADE,
                    chat_provider TEXT,
                    chat_model TEXT
                );

                CREATE TABLE threads (
                    id TEXT PRIMARY KEY,
                    channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
                    title TEXT NOT NULL,
                    thread_kind TEXT NOT NULL,
                    default_member_id TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    last_message_at TEXT NOT NULL
                );

                CREATE TABLE thread_members (
                    id TEXT PRIMARY KEY,
                    thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
                    bundle_ref TEXT NOT NULL,
                    agent_id TEXT NOT NULL,
                    display_name TEXT NOT NULL,
                    runtime_session_id TEXT NOT NULL,
                    is_default INTEGER NOT NULL DEFAULT 0
                );

                CREATE TABLE thread_messages (
                    id TEXT PRIMARY KEY,
                    thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
                    role TEXT NOT NULL,
                    content TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    member_id TEXT,
                    author_name TEXT,
                    agent_id TEXT,
                    bundle_ref TEXT
                );
                "#,
            )
            .expect("create legacy schema");
        drop(connection);

        let store = OdysseyStore::new(&root).expect("create store");
        let connection = store.connection().expect("open migrated db");

        assert!(
            table_has_column(&connection, "channels", "default_agent_bundle_ref")
                .expect("default agent bundle column check")
        );
        assert!(
            table_has_column(&connection, "channels", "default_agent_id")
                .expect("default agent id column check")
        );
        assert!(
            table_has_column(&connection, "thread_members", "applied_model_provider")
                .expect("provider column check")
        );
        assert!(
            table_has_column(&connection, "thread_members", "applied_model_name")
                .expect("name column check")
        );
        assert!(
            table_has_column(
                &connection,
                "thread_members",
                "applied_model_config_fingerprint",
            )
            .expect("fingerprint column check")
        );

        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn normalize_thread_members_rejects_duplicate_agent_ids() {
        let error = normalize_thread_members(vec![
            CreateThreadMemberInput {
                bundle_ref: "bundle/default@1.0.0".to_string(),
                agent_id: "shared-agent".to_string(),
                display_name: None,
            },
            CreateThreadMemberInput {
                bundle_ref: "bundle/research@1.0.0".to_string(),
                agent_id: "shared-agent".to_string(),
                display_name: None,
            },
        ])
        .expect_err("duplicate agent ids should fail");

        assert!(error.to_string().contains("duplicate agent_id in thread roster is not supported"));
    }

    #[test]
    fn runtime_default_model_from_settings_uses_openai_key_config() {
        let model = runtime_default_model_from_settings(&StoredLlmSettings {
            llm_provider: Some(OPENAI_PROVIDER_ID.to_string()),
            open_ai_key: Some("sk-test".to_string()),
            open_ai_model_pref: Some("gpt-5.4".to_string()),
            ..StoredLlmSettings::default()
        });

        assert_eq!(model.provider, OPENAI_PROVIDER_ID);
        assert_eq!(model.name, "gpt-5.4");
        assert_eq!(model.config, Some(json!({ "api_key": "sk-test" })));
    }

    #[test]
    fn runtime_default_model_from_settings_uses_llamacpp_config() {
        let model = runtime_default_model_from_settings(&StoredLlmSettings {
            llm_provider: Some(LLAMACPP_PROVIDER_ID.to_string()),
            llama_cpp_hf_repo_id: Some("unsloth/Qwen3.5-9B-GGUF".to_string()),
            llama_cpp_hf_filename: Some("Qwen3.5-9B-Q4_0.gguf".to_string()),
            llama_cpp_model_name: Some("qwen3.5-9b".to_string()),
            ..StoredLlmSettings::default()
        });

        assert_eq!(model.provider, LLAMACPP_PROVIDER_ID);
        assert_eq!(model.name, "qwen3.5-9b");
        assert_eq!(
            model.config,
            Some(json!({
                "hf_repo_id": "unsloth/Qwen3.5-9B-GGUF",
                "hf_filename": "Qwen3.5-9B-Q4_0.gguf"
            }))
        );
    }

    #[test]
    fn stored_llm_settings_prefers_selected_llamacpp_model_from_configured_list() {
        let settings = StoredLlmSettings {
            llm_provider: Some(LLAMACPP_PROVIDER_ID.to_string()),
            llama_cpp_models: vec![
                LlamaCppModelConfig {
                    hf_repo_id: "repo/first".to_string(),
                    hf_filename: "first.gguf".to_string(),
                    model_name: "first".to_string(),
                },
                LlamaCppModelConfig {
                    hf_repo_id: "repo/second".to_string(),
                    hf_filename: "second.gguf".to_string(),
                    model_name: "second".to_string(),
                },
            ],
            llama_cpp_model_name: Some("second".to_string()),
            ..StoredLlmSettings::default()
        };

        let model = runtime_default_model_from_settings(&settings);

        assert_eq!(model.provider, LLAMACPP_PROVIDER_ID);
        assert_eq!(model.name, "second");
        assert_eq!(
            model.config,
            Some(json!({
                "hf_repo_id": "repo/second",
                "hf_filename": "second.gguf"
            }))
        );
    }

    #[test]
    fn normalize_llama_cpp_models_rejects_duplicate_names() {
        let error = normalize_llama_cpp_models(vec![
            LlamaCppModelConfig {
                hf_repo_id: "repo/one".to_string(),
                hf_filename: "one.gguf".to_string(),
                model_name: "shared".to_string(),
            },
            LlamaCppModelConfig {
                hf_repo_id: "repo/two".to_string(),
                hf_filename: "two.gguf".to_string(),
                model_name: "shared".to_string(),
            },
        ])
        .expect_err("duplicate names should fail");

        assert!(error.to_string().contains("Duplicate llama_cpp model name"));
    }
}
