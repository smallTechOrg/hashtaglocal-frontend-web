"use client";

// The AI connection every AI feature uses (quizzes, bulletin texts, feed moderation): router0,
// smallTech's OpenAI-compatible LLM gateway. The backend /admin/ai-provider API (ADMIN only,
// enforced by the backend) reports the endpoint, the model and whether a key is configured. The
// model can be changed here: type a model id, Test it (one real router0 call), then Save. Save
// only works after a successful Test of exactly that id, and the backend tests it again before
// storing it. The change reaches every server within about 30 seconds, no redeploy. The key itself
// stays on the server.

import { useCallback, useEffect, useState } from "react";
import { adminFetch } from "../lib/api";
import { ADMIN_API } from "../lib/constants";
import { AiConnectionTestResult, AiProviderStatus } from "../lib/aiProviderTypes";
import { Button } from "@/components/ui/button";
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw, XCircle } from "lucide-react";
import { toast } from "sonner";

/** Reads the backend's { data } envelope, or throws with the server's message. */
async function readData<T>(res: Response): Promise<T> {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 403) throw new Error("Only administrators can view the AI connection.");
    const detail = body?.error?.errors?.[0]?.message;
    throw new Error(detail ?? body?.error?.message ?? body?.message ?? `Request failed (${res.status})`);
  }
  return body.data as T;
}

function errorText(e: unknown, fallback: string): string {
  return e instanceof Error ? e.message : fallback;
}

/** The backend sends a zone-less UTC timestamp (Cloud Run runs in UTC). */
function formatWhen(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}

const JSON_HEADERS = { "Content-Type": "application/json" };

export default function AiProviderPage() {
  const [status, setStatus] = useState<AiProviderStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [model, setModel] = useState("");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testResult, setTestResult] = useState<AiConnectionTestResult | null>(null);

  const applyStatus = useCallback((s: AiProviderStatus) => {
    setStatus(s);
    setModel(s.model);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    setTestResult(null);
    try {
      applyStatus(await readData<AiProviderStatus>(await adminFetch(ADMIN_API.aiProvider)));
    } catch (e) {
      setLoadError(errorText(e, "Could not load the AI connection"));
    } finally {
      setLoading(false);
    }
    // Suggestions only; the page works without them.
    try {
      const models = await readData<string[]>(await adminFetch(ADMIN_API.aiProviderModels));
      setSuggestions(Array.isArray(models) ? models : []);
    } catch {
      setSuggestions([]);
    }
  }, [applyStatus]);

  useEffect(() => {
    load();
  }, [load]);

  const trimmed = model.trim();
  const busy = loading || testing || saving;
  const testedOk = !!testResult?.success && testResult.model === trimmed;
  const isCurrent = !!status && trimmed === status.model;
  const canSave = testedOk && !isCurrent && !busy;

  async function handleTest() {
    setTesting(true);
    setTestResult(null);
    try {
      setTestResult(
        await readData<AiConnectionTestResult>(
          await adminFetch(ADMIN_API.aiProviderTest, {
            method: "POST",
            headers: JSON_HEADERS,
            body: JSON.stringify({ model: trimmed }),
          }),
        ),
      );
    } catch (err) {
      toast.error(errorText(err, "Test failed"));
    } finally {
      setTesting(false);
    }
  }

  async function handleSave() {
    setSaving(true);
    try {
      applyStatus(
        await readData<AiProviderStatus>(
          await adminFetch(ADMIN_API.aiProviderModel, {
            method: "PUT",
            headers: JSON_HEADERS,
            body: JSON.stringify({ model: trimmed }),
          }),
        ),
      );
      setTestResult(null);
      toast.success(`AI model set to ${trimmed}`);
    } catch (err) {
      toast.error(errorText(err, "Could not save the model"));
    } finally {
      setSaving(false);
    }
  }

  async function handleUseDefault() {
    if (!status) return;
    if (!window.confirm(`Go back to the server default model, ${status.env_model}?`)) return;
    setSaving(true);
    try {
      applyStatus(
        await readData<AiProviderStatus>(
          await adminFetch(ADMIN_API.aiProviderModel, { method: "DELETE" }),
        ),
      );
      setTestResult(null);
      toast.success("Using the server default model");
    } catch (err) {
      toast.error(errorText(err, "Could not change the model"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="px-4 py-6 max-w-2xl mx-auto space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold text-zinc-200">AI provider</h1>
        <button
          onClick={load}
          disabled={busy}
          aria-label="Reload"
          className="text-zinc-500 hover:text-zinc-300 transition"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
        </button>
      </div>
      <p className="text-sm text-zinc-400">
        Quizzes, bulletin texts and feed moderation all use router0, smallTech&apos;s LLM gateway.
        The key is set on the server. The model can be changed here: Test it, then Save.
      </p>

      {loading && !status ? (
        <div className="flex items-center gap-2 text-zinc-500 text-sm py-8">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading…
        </div>
      ) : loadError ? (
        <div className="bg-red-950/40 border border-red-900 text-red-300 text-sm rounded-xl p-4">
          {loadError}
        </div>
      ) : status ? (
        <>
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 text-sm space-y-2">
            <p className="text-zinc-200">
              Using <span className="font-medium">{status.provider}</span> /{" "}
              <span className="font-medium">{status.model}</span>
            </p>
            <p className="text-xs text-zinc-500">
              {status.model_source === "database"
                ? `Set here. Server default: ${status.env_model}`
                : "Server default (ROUTER0_MODEL)"}
            </p>
            <p className="text-xs text-zinc-500 break-all">{status.endpoint}</p>
          </div>

          {!status.configured && (
            <div className="flex gap-2 bg-amber-950/40 border border-amber-900 text-amber-300 text-sm rounded-xl p-4">
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>
                AI is off: the server has no router0 key. Quizzes can&apos;t be generated, bulletins
                use the plain weather line and posts go to human review. Ask a developer to add the
                key.
              </span>
            </div>
          )}

          <div className="space-y-2">
            <label htmlFor="ai-model" className="block text-sm text-zinc-300">
              Model
            </label>
            <input
              id="ai-model"
              type="text"
              value={model}
              onChange={(e) => {
                setModel(e.target.value);
                setTestResult(null);
              }}
              list="ai-model-suggestions"
              autoComplete="off"
              spellCheck={false}
              placeholder="e.g. gemini-4-argon"
              className="w-full rounded-md border border-zinc-700 bg-zinc-800 px-3 py-2 text-sm text-zinc-200 font-mono focus:outline-none focus:ring-1 focus:ring-zinc-500"
            />
            {suggestions.length > 0 && (
              <datalist id="ai-model-suggestions">
                {suggestions.map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
            )}
            <p className="text-xs text-zinc-500">
              Any router0 model id.
              {suggestions.length > 0 && ` router0 offers ${suggestions.length} for this key.`} Save
              is enabled after a successful Test of exactly this id.
            </p>
          </div>

          {testResult && (
            <div
              className={`flex gap-2 text-sm rounded-lg p-3 border ${
                testResult.success
                  ? "bg-emerald-950/40 border-emerald-900 text-emerald-300"
                  : "bg-red-950/40 border-red-900 text-red-300"
              }`}
            >
              {testResult.success ? (
                <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
              ) : (
                <XCircle className="w-4 h-4 mt-0.5 shrink-0" />
              )}
              <span className="break-words min-w-0">
                {testResult.message}
                <span className="text-xs opacity-70"> ({testResult.latency_ms} ms)</span>
                {testResult.sample && (
                  <span className="block text-xs opacity-80 mt-1">
                    Reply: &ldquo;{testResult.sample}&rdquo;
                  </span>
                )}
              </span>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={handleTest}
              disabled={busy || !trimmed}
              className="border-zinc-700 bg-transparent text-zinc-200 hover:bg-zinc-800 hover:text-white disabled:opacity-40"
            >
              {testing && <Loader2 className="w-4 h-4 animate-spin" />}
              Test
            </Button>
            <Button
              type="button"
              onClick={handleSave}
              disabled={!canSave}
              title={
                isCurrent
                  ? "This is the model in use"
                  : testedOk
                    ? undefined
                    : "Test this model successfully first"
              }
              className="bg-white text-zinc-900 hover:bg-zinc-200 font-medium disabled:opacity-40"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              Save
            </Button>
            {status.model_source === "database" && (
              <Button
                type="button"
                variant="ghost"
                onClick={handleUseDefault}
                disabled={busy}
                className="text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                Use server default ({status.env_model})
              </Button>
            )}
          </div>

          {(status.history ?? []).length > 0 && (
            <div className="space-y-2 pt-2">
              <h2 className="text-sm font-medium text-zinc-300">Recent changes</h2>
              <ul className="text-xs text-zinc-400 space-y-1">
                {(status.history ?? []).map((c, i) => (
                  <li key={i} className="break-words">
                    {formatWhen(c.changed_at)}:{" "}
                    <span className="font-mono">{c.previous_model ?? "?"}</span> →{" "}
                    <span className="font-mono">{c.model ?? `server default`}</span>
                    {" by "}
                    {c.changed_by_name ?? `user ${c.changed_by ?? "?"}`}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
