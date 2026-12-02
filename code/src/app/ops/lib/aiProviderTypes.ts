// Types for the /admin/ai-provider API. Every AI feature goes through router0, smallTech's
// OpenAI-compatible LLM gateway. The connection is read-only here: the key lives on the server
// (Secret Manager) and is never sent to the browser.

export interface AiProviderStatus {
  /** Always "router0". */
  provider: string;
  /** router0's OpenAI-compatible base URL. */
  endpoint: string;
  model: string;
  /** False when the server has no router0 key, so every AI feature is off. */
  configured: boolean;
}

export interface AiConnectionTestResult {
  success: boolean;
  name: string | null;
  endpoint: string;
  model: string;
  latency_ms: number;
  message: string;
}
