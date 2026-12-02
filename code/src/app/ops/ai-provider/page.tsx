"use client";

// The AI connection every AI feature uses (quizzes, bulletin texts, feed moderation): router0,
// smallTech's OpenAI-compatible LLM gateway. Read-only: the backend /admin/ai-provider API (ADMIN
// only, enforced by the backend) reports the endpoint, the model and whether a key is configured,
// and can send one test call. The key itself stays on the server.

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

export default function AiProviderPage() {
  const [status, setStatus] = useState<AiProviderStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<AiConnectionTestResult | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      setStatus(await readData<AiProviderStatus>(await adminFetch(ADMIN_API.aiProvider)));
    } catch (e) {
      setLoadError(errorText(e, "Could not load the AI connection"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function handleTest() {
    setTesting(true);
    setTestResult(null);
    try {
      setTestResult(
        await readData<AiConnectionTestResult>(
          await adminFetch(ADMIN_API.aiProviderTest, { method: "POST" }),
        ),
      );
    } catch (err) {
      toast.error(errorText(err, "Test failed"));
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="px-4 py-6 max-w-2xl mx-auto space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold text-zinc-200">AI provider</h1>
        <button
          onClick={load}
          disabled={loading || testing}
          aria-label="Reload"
          className="text-zinc-500 hover:text-zinc-300 transition"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
        </button>
      </div>
      <p className="text-sm text-zinc-400">
        Quizzes, bulletin texts and feed moderation all use router0, smallTech&apos;s LLM gateway.
        The key and model are set on the server, not here.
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
              </span>
            </div>
          )}

          <Button
            type="button"
            variant="outline"
            onClick={handleTest}
            disabled={testing}
            className="border-zinc-700 bg-transparent text-zinc-200 hover:bg-zinc-800 hover:text-white disabled:opacity-40"
          >
            {testing && <Loader2 className="w-4 h-4 animate-spin" />}
            Test
          </Button>
        </>
      ) : null}
    </div>
  );
}
