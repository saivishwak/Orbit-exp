use chrono::{DateTime, Utc};
use odyssey_rs_protocol::EventPayload;
use parking_lot::Mutex;
use std::sync::Arc;

#[derive(Debug, Default, Clone)]
pub struct MetricsSnapshot {
    pub turns_started: u64,
    pub turns_completed: u64,
    pub tool_calls: u64,
    pub exec_commands: u64,
    pub permission_requests: u64,
    pub errors: u64,
    pub last_event_at: Option<DateTime<Utc>>,
}

#[derive(Clone, Debug, Default)]
pub struct MetricsStore {
    inner: Arc<Mutex<MetricsSnapshot>>,
}

impl MetricsStore {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn record_event(&self, payload: &EventPayload, created_at: DateTime<Utc>) {
        let mut snapshot = self.inner.lock();
        snapshot.last_event_at = Some(created_at);
        match payload {
            EventPayload::TurnStarted { .. } => snapshot.turns_started += 1,
            EventPayload::TurnCompleted { .. } => snapshot.turns_completed += 1,
            EventPayload::ToolCallStarted { .. } => snapshot.tool_calls += 1,
            EventPayload::ExecCommandBegin { .. } => snapshot.exec_commands += 1,
            EventPayload::PermissionRequested { .. } => snapshot.permission_requests += 1,
            EventPayload::Error { .. } => snapshot.errors += 1,
            EventPayload::AgentMessageDelta { .. }
            | EventPayload::ReasoningDelta { .. }
            | EventPayload::ReasoningSectionBreak { .. }
            | EventPayload::ToolCallDelta { .. }
            | EventPayload::ToolCallFinished { .. }
            | EventPayload::ExecCommandOutputDelta { .. }
            | EventPayload::ExecCommandEnd { .. }
            | EventPayload::ApprovalResolved { .. }
            | EventPayload::PlanUpdate { .. } => {}
        }
    }

    pub fn snapshot(&self) -> MetricsSnapshot {
        self.inner.lock().clone()
    }
}
