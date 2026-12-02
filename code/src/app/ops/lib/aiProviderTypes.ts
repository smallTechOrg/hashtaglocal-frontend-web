// Types for the /admin/ai-provider API. Every AI feature goes through router0, smallTech's
// OpenAI-compatible LLM gateway. The key lives on the server (Secret Manager) and is never sent to
// the browser; the model can be tested and changed from the Ops Dashboard.

export interface AiModelChange {
  /** null when reverted to the server default (ROUTER0_MODEL). */
  model: string | null;
  previous_model: string | null;
  changed_by: number | null;
  changed_by_name: string | null;
  changed_at: string | null;
}

export interface AiProviderStatus {
  /** Always "router0". */
  provider: string;
  /** router0's OpenAI-compatible base URL. */
  endpoint: string;
  /** The model every AI feature uses now. */
  model: string;
  /** "database" when set here, "env" when it is the server default (ROUTER0_MODEL). */
  model_source: "database" | "env";
  /** The server default, ROUTER0_MODEL. */
  env_model: string;
  /** False when the server has no router0 key, so every AI feature is off. */
  configured: boolean;
  /** Latest model changes, newest first. */
  history: AiModelChange[];
}

export interface AiConnectionTestResult {
  success: boolean;
  name: string | null;
  endpoint: string;
  /** The model that was tested. */
  model: string;
  latency_ms: number;
  message: string;
  /** Start of the model's reply, on success. */
  sample: string | null;
  /** e.g. MODEL_UNAVAILABLE; null on success. */
  failure: string | null;
}
