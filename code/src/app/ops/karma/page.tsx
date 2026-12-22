"use client";

import { useEffect, useState, useCallback } from "react";
import { adminFetch } from "../lib/api";
import { ADMIN_API } from "../lib/constants";
import { AdminKarmaPage } from "../lib/types";
import { Button } from "@/components/ui/button";
import { Loader2, RefreshCw, Award, ChevronLeft, ChevronRight } from "lucide-react";
import { toast } from "sonner";

const PAGE_SIZE = 50;

const STATUS_STYLE: Record<string, string> = {
  EARNED: "text-green-400",
  PENDING: "text-amber-400",
  REVOKED: "text-red-400",
};

/** The backend sends a zone-less UTC timestamp (Cloud Run runs in UTC), same as the AI Provider page. */
function fmtTime(iso: string): string {
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}

export default function KarmaPage() {
  const [data, setData] = useState<AdminKarmaPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  // Bumped by the refresh button so the reload goes through the effect and is aborted with it.
  const [reloadKey, setReloadKey] = useState(0);

  // The input is what's typed; the filter is applied on Enter / Apply, so each keystroke
  // doesn't fire a request.
  const [userInput, setUserInput] = useState("");
  const [userFilter, setUserFilter] = useState<number | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      setData(null);
      try {
        const res = await adminFetch(ADMIN_API.karmaTransactions(userFilter, page, PAGE_SIZE), {
          signal,
        });
        if (!res.ok) throw new Error(`${res.status}`);
        const json = await res.json();
        setData(json.data ?? null);
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        const message = err instanceof Error ? err.message : String(err);
        setError(message);
        toast.error(`Failed to load karma log: ${message}`);
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [userFilter, page],
  );

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load, reloadKey]);

  function applyFilter() {
    const trimmed = userInput.trim();
    const id = trimmed === "" ? null : Number(trimmed);
    if (id !== null && (!/^\d+$/.test(trimmed) || !Number.isSafeInteger(id) || id <= 0)) {
      toast.error("User id must be a positive number");
      return;
    }
    setPage(0);
    setUserFilter(id);
  }

  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const lastPage = Math.max(0, Math.ceil(total / PAGE_SIZE) - 1);

  return (
    <div className="p-4 space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-lg font-semibold text-zinc-200 flex items-center gap-2">
          <Award className="w-5 h-5" /> Karma log
        </h1>

        <input
          type="text"
          inputMode="numeric"
          placeholder="User id"
          value={userInput}
          onChange={(e) => setUserInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && applyFilter()}
          className="h-8 w-28 rounded-md border border-zinc-700 bg-zinc-800 px-3 text-sm text-zinc-200 focus:outline-none focus:ring-1 focus:ring-zinc-500"
        />
        <Button onClick={applyFilter} size="sm" className="bg-zinc-700 hover:bg-zinc-600 text-white text-xs">
          Apply
        </Button>

        <Button onClick={() => setReloadKey((k) => k + 1)} variant="ghost" size="sm" className="text-zinc-400">
          <RefreshCw className="w-4 h-4" />
        </Button>

        <span className="ml-auto text-xs text-zinc-500">{total} transactions</span>
      </div>

      {loading ? (
        <div className="flex flex-col items-center justify-center min-h-[60vh] gap-3">
          <Loader2 className="w-8 h-8 text-white animate-spin" />
          <p className="text-zinc-400 text-sm">Loading karma log…</p>
        </div>
      ) : error ? (
        <div className="flex flex-col items-center justify-center min-h-[60vh] gap-3">
          <Award className="w-12 h-12 text-red-400" />
          <p className="text-zinc-300 font-medium">Couldn&apos;t load the karma log</p>
          <p className="text-zinc-500 text-sm">{error}</p>
          <Button onClick={() => setReloadKey((k) => k + 1)} size="sm" className="bg-zinc-700 hover:bg-zinc-600 text-white text-xs">
            Retry
          </Button>
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center justify-center min-h-[60vh] gap-3">
          <Award className="w-12 h-12 text-zinc-500" />
          <p className="text-zinc-400 font-medium">No karma transactions</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-zinc-800">
          <table className="w-full text-sm text-left">
            <thead className="bg-zinc-900 text-zinc-400 text-xs uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3">When</th>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Points</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3" title="The issue action this karma came from">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800">
              {items.map((t) => (
                <tr key={t.id} className="bg-zinc-950 hover:bg-zinc-900/60 transition">
                  <td className="px-4 py-3 whitespace-nowrap text-zinc-400">{fmtTime(t.created_at)}</td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <span className="text-zinc-200">{t.username ?? "—"}</span>
                    <p className="text-xs text-zinc-600">#{t.user_id}</p>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-zinc-300">{t.type}</td>
                  <td className="px-4 py-3 whitespace-nowrap text-zinc-200">+{t.points}</td>
                  <td className={`px-4 py-3 whitespace-nowrap ${STATUS_STYLE[t.status] ?? "text-zinc-400"}`}>
                    {t.status}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-zinc-500">
                    {t.reference_action_id ?? "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex items-center justify-end gap-2 text-xs text-zinc-400">
        <Button
          variant="ghost"
          size="sm"
          disabled={page === 0 || loading}
          onClick={() => setPage((p) => Math.max(0, p - 1))}
          className="text-zinc-400"
        >
          <ChevronLeft className="w-4 h-4" />
        </Button>
        <span>
          Page {page + 1} of {lastPage + 1}
        </span>
        <Button
          variant="ghost"
          size="sm"
          disabled={page >= lastPage || loading}
          onClick={() => setPage((p) => p + 1)}
          className="text-zinc-400"
        >
          <ChevronRight className="w-4 h-4" />
        </Button>
      </div>
    </div>
  );
}
