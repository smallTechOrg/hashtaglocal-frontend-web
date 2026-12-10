"use client";

// Quiz automation: generate AI quizzes, review them, watch the queue, and see rejections.
// Talks to the backend /admin/quiz review API.

import { useCallback, useEffect, useState } from "react";
import { adminFetch } from "../lib/api";
import { ADMIN_API } from "../lib/constants";
import { API_PATHS } from "../../constants/api";
import { AdminLocalityOption } from "../lib/types";
import { utcToIst } from "../lib/quizTime";
import { QuizPromptsOverview } from "../lib/quizPromptTypes";
import {
  QueuedCount,
  QuizRejectReason,
  QuizRejectSubReason,
  QuizReviewItem,
  REJECT_REASONS,
  REJECT_SUB_REASONS,
} from "../lib/quizReviewTypes";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import PromptsTab from "./PromptsTab";
import ScheduledTab from "./ScheduledTab";
import QuizPromptLabel from "./QuizPromptLabel";

type Tab = "generate" | "pending" | "queued" | "scheduled" | "rejected" | "prompts";

const TABS: [Tab, string][] = [
  ["generate", "Generate"],
  ["pending", "Pending"],
  ["queued", "Queued"],
  ["scheduled", "Scheduled"],
  ["rejected", "Rejected"],
  ["prompts", "Prompts"],
];

/** Queued-count at or above this is healthy (green); 1 up to it is low (amber); 0 is empty (red). */
const QUEUE_HEALTHY_AT = 7;

const JSON_HEADERS = { "Content-Type": "application/json" };

/** Reads the backend's { data } envelope, or throws with the server's message. */
async function readData<T>(res: Response): Promise<T> {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body?.error?.message ?? body?.message ?? `Request failed (${res.status})`);
  }
  return body.data as T;
}

function errorText(e: unknown, fallback: string): string {
  return e instanceof Error ? e.message : fallback;
}

/** How many hashtags are generated at the same time. */
const GENERATE_PARALLEL = 4;

/** Where this browser remembers which hashtags are ticked on the Generate tab. */
const SELECTION_KEY = "ops.quizGeneration.selectedHashtags";

/** Where this browser remembers the hashtags added to the generation list from "All hashtags". */
const ADDED_KEY = "ops.quizGeneration.addedHashtags";

/** A list of hashtags saved in this browser; empty when missing or unreadable. */
function readSaved(key: string): string[] {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(key) ?? "[]");
    return Array.isArray(saved) ? saved.filter((tag): tag is string => typeof tag === "string") : [];
  } catch {
    return [];
  }
}

function writeSaved(key: string, tags: Set<string>) {
  try {
    window.localStorage.setItem(key, JSON.stringify([...tags]));
  } catch {
    // Storage blocked or full: the list just is not remembered.
  }
}

function byHashtag(a: { hashtag: string }, b: { hashtag: string }): number {
  return a.hashtag.localeCompare(b.hashtag);
}

function reasonLabel(value: QuizRejectReason | null): string {
  return REJECT_REASONS.find((r) => r.value === value)?.label ?? "";
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** Colour-coded count: red when empty, amber when low, green when healthy. */
function QueueChip({ count, label }: { count: number; label?: string }) {
  const tone =
    count === 0
      ? "bg-red-900/40 text-red-400 border-red-800"
      : count < QUEUE_HEALTHY_AT
        ? "bg-amber-900/40 text-amber-400 border-amber-800"
        : "bg-emerald-900/40 text-emerald-400 border-emerald-800";
  return (
    <span className={`text-xs font-medium tabular-nums px-2 py-px rounded-md border whitespace-nowrap ${tone}`}>
      {label ? `${label}: ` : ""}
      {count}
    </span>
  );
}

export default function QuizGenerationPage() {
  const [tab, setTab] = useState<Tab>("generate");
  const [pending, setPending] = useState<QuizReviewItem[]>([]);
  const [loadingPending, setLoadingPending] = useState(true);

  const loadPending = useCallback(async () => {
    setLoadingPending(true);
    try {
      setPending(await readData<QuizReviewItem[]>(await adminFetch(ADMIN_API.pendingQuizzes)));
    } catch (e) {
      toast.error(errorText(e, "Could not load pending quizzes"));
    } finally {
      setLoadingPending(false);
    }
  }, []);

  useEffect(() => {
    loadPending();
  }, [loadPending]);

  // A link such as /ops/quiz-generation#scheduled opens that tab.
  useEffect(() => {
    const fromLink = TABS.find(([key]) => key === window.location.hash.slice(1));
    if (fromLink) setTab(fromLink[0]);
  }, []);

  function openTab(key: Tab) {
    setTab(key);
    window.history.replaceState(null, "", `#${key}`);
  }

  return (
    <div className={`px-4 py-6 max-w-7xl mx-auto ${tab === "pending" && pending.length > 0 ? "pb-28" : ""}`}>
      <div className="flex flex-wrap items-center gap-3 mb-5">
        <h1 className="text-lg font-semibold text-zinc-200 mr-auto">Quiz generation</h1>
      </div>

      {/* overflow-y-hidden: the tabs' -mb-px underline overlaps the border by 1px, which would
          otherwise show a tiny vertical scrollbar (overflow-x-auto makes overflow-y auto too). */}
      <div role="tablist" className="flex gap-1 mb-5 border-b border-zinc-800 overflow-x-auto overflow-y-hidden">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            onClick={() => openTab(key)}
            className={`px-4 py-2 text-sm -mb-px border-b-2 transition whitespace-nowrap ${
              tab === key ? "border-emerald-500 text-white" : "border-transparent text-zinc-400 hover:text-white"
            }`}
          >
            {label}
            {key === "pending" && (
              <span className="ml-1 rounded-full bg-emerald-900/40 px-2 text-xs tabular-nums text-emerald-400">
                {pending.length}
              </span>
            )}
          </button>
        ))}
      </div>

      {tab === "generate" && <GenerateTab onGenerated={loadPending} />}
      {tab === "pending" && <PendingTab pending={pending} loading={loadingPending} onChanged={loadPending} />}
      {tab === "queued" && <QueuedTab />}
      {tab === "scheduled" && <ScheduledTab />}
      {tab === "rejected" && <RejectedTab />}
      {tab === "prompts" && <PromptsTab />}
    </div>
  );
}

/* ───────────── Generate ───────────── */

function GenerateTab({ onGenerated }: { onGenerated: () => void | Promise<void> }) {
  // Hashtags with saved users (active). They are always in the generation list.
  const [active, setActive] = useState<AdminLocalityOption[]>([]);
  // Every hashtag in HashtagLocal; null when it could not be loaded.
  const [all, setAll] = useState<AdminLocalityOption[] | null>([]);
  // Hashtags without saved users that ops added to the generation list, kept in this browser.
  const [added, setAdded] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [queued, setQueued] = useState<Record<string, number>>({});
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // False until the remembered lists are read, so an empty start never overwrites them.
  const [restored, setRestored] = useState(false);
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState<{ kind: "run" | "fail"; text: string }[]>([]);

  const loadQueued = useCallback(() => {
    return adminFetch(ADMIN_API.queuedCounts)
      .then((res) => readData<QueuedCount[]>(res))
      .then((rows) => setQueued(Object.fromEntries(rows.map((r) => [r.hashtag, r.queued]))))
      .catch((e) => toast.error(errorText(e, "Could not load queue counts")));
  }, []);

  useEffect(() => {
    // The full list is the public localities API (the map's), so no admin API is needed for it.
    const everyLocality = fetch(API_PATHS.polygons)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<AdminLocalityOption[]>;
      })
      .then((list) => list.map(({ id, name, hashtag }) => ({ id, name, hashtag })))
      .catch((e) => {
        toast.error(errorText(e, "Could not load all hashtags"));
        return null;
      });

    Promise.all([adminFetch(ADMIN_API.quizLocalities).then((res) => readData<AdminLocalityOption[]>(res)), everyLocality])
      .then(([saved, every]) => {
        const activeTags = new Set(saved.map((l) => l.hashtag));
        const listed = every && new Set(every.map((l) => l.hashtag));
        // An added hashtag that became active, or is no longer listed, drops out of "added".
        // If the full list failed to load, keep the added ones as they are.
        const addedTags = new Set(
          readSaved(ADDED_KEY).filter((tag) => !activeTags.has(tag) && (!listed || listed.has(tag))),
        );
        setActive([...saved].sort(byHashtag));
        setAll(every && [...every].sort(byHashtag));
        setAdded(addedTags);
        // Only ticks for hashtags in the generation list come back, so a stale one never does.
        setSelected(new Set(readSaved(SELECTION_KEY).filter((tag) => activeTags.has(tag) || addedTags.has(tag))));
        setRestored(true);
      })
      .catch((e) => toast.error(errorText(e, "Could not load hashtags")));
    loadQueued();
  }, [loadQueued]);

  useEffect(() => {
    if (!restored) return;
    writeSaved(SELECTION_KEY, selected);
    writeSaved(ADDED_KEY, added);
  }, [selected, added, restored]);

  const activeTags = active.map((l) => l.hashtag);
  const addedTags = [...added].sort();
  // The generation list: active hashtags, then the added ones.
  const generationTags = [...activeTags, ...addedTags];
  // On when every active hashtag is ticked.
  const allActiveSelected = activeTags.length > 0 && activeTags.every((tag) => selected.has(tag));

  // "All hashtags": the ones not already in the generation list, matching the search.
  const query = search.trim().toLowerCase().replace(/^#/, "");
  const available = (all ?? []).filter(
    (l) =>
      !activeTags.includes(l.hashtag) &&
      !added.has(l.hashtag) &&
      (!query || l.hashtag.toLowerCase().includes(query) || l.name?.toLowerCase().includes(query)),
  );

  // Any ticked hashtag is generated, active or added.
  function toggle(tag: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(tag)) next.delete(tag);
      else next.add(tag);
      return next;
    });
  }

  // Adding a hashtag also ticks it: it was added to be generated.
  function add(tag: string) {
    setAdded((prev) => new Set(prev).add(tag));
    setSelected((prev) => new Set(prev).add(tag));
  }

  function remove(tag: string) {
    setAdded((prev) => {
      const next = new Set(prev);
      next.delete(tag);
      return next;
    });
    setSelected((prev) => {
      const next = new Set(prev);
      next.delete(tag);
      return next;
    });
  }

  // Turning it on ticks every active hashtag; off clears only those. Ticked added ones stay.
  function toggleAllActive() {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const tag of activeTags) {
        if (allActiveSelected) next.delete(tag);
        else next.add(tag);
      }
      return next;
    });
  }

  function row(tag: string, isActive: boolean) {
    return (
      <label
        key={tag}
        className="flex items-center gap-3 px-4 py-3 border-b border-zinc-800 last:border-b-0 cursor-pointer"
      >
        <input
          type="checkbox"
          checked={selected.has(tag)}
          onChange={() => toggle(tag)}
          disabled={running}
          className="w-[18px] h-[18px] accent-emerald-600"
        />
        <span className={`font-semibold flex-1 min-w-0 truncate ${isActive ? "text-zinc-100" : "text-zinc-400"}`}>
          {tag}
        </span>
        {isActive ? (
          <QueueChip count={queued[tag] ?? 0} label="Queued" />
        ) : (
          <button
            type="button"
            onClick={(e) => {
              // Inside the label: keep the click from also toggling the checkbox.
              e.preventDefault();
              remove(tag);
            }}
            disabled={running}
            className="text-xs px-2 py-px rounded-md border border-zinc-700 bg-zinc-800 text-zinc-300 hover:text-white whitespace-nowrap disabled:opacity-40"
          >
            Remove
          </button>
        )}
      </label>
    );
  }

  async function generate() {
    const targets = generationTags.filter((tag) => selected.has(tag));
    setRunning(true);
    let done = 0;
    let created = 0;
    const failed: string[] = [];
    setStatus([{ kind: "run", text: `Generating… 0 of ${targets.length} done` }]);
    try {
      // A few hashtags at a time. Each request makes at most one quiz for its own locality.
      const queue = [...targets];
      const worker = async () => {
        for (let tag = queue.shift(); tag !== undefined; tag = queue.shift()) {
          try {
            const made = await readData<unknown[]>(
              await adminFetch(ADMIN_API.generateQuizzes(tag), { method: "POST" }),
            );
            created += made.length;
            if (made.length === 0) failed.push(tag);
          } catch {
            failed.push(tag);
          }
          done++;
          setStatus([{ kind: "run", text: `Generating… ${done} of ${targets.length} done` }]);
          await onGenerated();
        }
      };
      await Promise.all(Array.from({ length: Math.min(GENERATE_PARALLEL, targets.length) }, worker));
      const lines: { kind: "run" | "fail"; text: string }[] = [
        { kind: "run", text: `Done. ${plural(created, "quiz", "quizzes")} added to Pending.` },
      ];
      if (failed.length > 0) lines.push({ kind: "fail", text: `No quiz generated for ${failed.join(", ")}.` });
      setStatus(lines);
      if (created > 0) toast.success(`${plural(created, "quiz", "quizzes")} ready for review`);
      await loadQueued();
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="grid gap-4">
      <div className="rounded-lg border border-zinc-800 bg-zinc-900">
        <div className="flex items-center justify-between gap-2 px-4 py-3.5 border-b border-zinc-800">
          <h2 className="text-sm font-semibold text-zinc-200">Select hashtags</h2>
          {/* On when every active hashtag is ticked. */}
          <button
            type="button"
            role="switch"
            aria-checked={allActiveSelected}
            onClick={toggleAllActive}
            disabled={running || activeTags.length === 0}
            className="flex items-center gap-2 text-sm text-zinc-300 disabled:opacity-40"
          >
            Select all active
            <span
              className={`relative inline-block w-9 h-5 rounded-full transition-colors ${
                allActiveSelected ? "bg-emerald-600" : "bg-zinc-600"
              }`}
            >
              <span
                className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
                  allActiveSelected ? "translate-x-4" : ""
                }`}
              />
            </span>
          </button>
        </div>

        <div>
          <div className="px-4 py-2 border-b border-zinc-800 bg-zinc-950/60 text-xs text-zinc-500">
            <span className="font-semibold tracking-wide text-zinc-400">ACTIVE · {activeTags.length}</span>
            <span className="ml-2">has saved users</span>
          </div>
          {activeTags.map((tag) => row(tag, true))}
          {addedTags.length > 0 && (
            <>
              <div className="px-4 py-2 border-b border-zinc-800 bg-zinc-950/60 text-xs text-zinc-500">
                <span className="font-semibold tracking-wide text-zinc-400">ADDED · {addedTags.length}</span>
                <span className="ml-2">no saved users yet, added from All hashtags</span>
              </div>
              {addedTags.map((tag) => row(tag, false))}
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 border-t border-zinc-800">
          <span className="text-sm text-zinc-400">
            {plural(selected.size, "hashtag", "hashtags")} selected · 1 quiz each
          </span>
          <Button
            onClick={generate}
            disabled={running || selected.size === 0}
            className="bg-emerald-700 hover:bg-emerald-600 text-white h-8 text-sm disabled:opacity-40"
          >
            {running && <Loader2 className="w-4 h-4 animate-spin mr-1" />}
            Generate quizzes
          </Button>
        </div>

        {status.length > 0 && (
          <div className="px-4 pb-3.5 grid gap-1.5">
            {status.map((s, i) => (
              <p
                key={i}
                className={`text-sm rounded-lg px-3 py-2 ${
                  s.kind === "fail" ? "bg-red-900/40 text-red-400" : "bg-emerald-900/40 text-emerald-400"
                }`}
              >
                {s.text}
              </p>
            ))}
          </div>
        )}
      </div>

      {/* Every hashtag in HashtagLocal; Add puts one in the generation list above. */}
      <div className="rounded-lg border border-zinc-800 bg-zinc-900">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3.5 border-b border-zinc-800">
          <h2 className="text-sm font-semibold text-zinc-200">
            All hashtags
            {all && <span className="ml-2 font-normal text-zinc-500">{available.length} not in the list</span>}
          </h2>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search hashtags"
            aria-label="Search hashtags"
            className="h-8 w-56 rounded-md border border-zinc-700 bg-zinc-800 px-3 text-sm text-zinc-200 placeholder:text-zinc-500"
          />
        </div>
        {all === null ? (
          <p className="px-4 py-4 text-sm text-zinc-500">Could not load all hashtags.</p>
        ) : available.length === 0 ? (
          <p className="px-4 py-4 text-sm text-zinc-500">
            {query ? "No hashtags match." : "Every hashtag is already in the list."}
          </p>
        ) : (
          // Capped height: there can be many hashtags, so the list scrolls.
          <div className="max-h-96 overflow-y-auto">
            {available.map((l) => (
              <div
                key={l.hashtag}
                className="flex items-center gap-3 px-4 py-2.5 border-b border-zinc-800 last:border-b-0"
              >
                <span className="font-semibold text-zinc-300 min-w-0 truncate">{l.hashtag}</span>
                {l.name && <span className="text-sm text-zinc-500 flex-1 min-w-0 truncate">{l.name}</span>}
                <button
                  type="button"
                  onClick={() => add(l.hashtag)}
                  disabled={running}
                  className="ml-auto text-xs px-2 py-px rounded-md border border-emerald-800 bg-emerald-900/40 text-emerald-400 hover:text-emerald-300 whitespace-nowrap disabled:opacity-40"
                >
                  Add
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ───────────── Pending (approve all, reject with reason) ───────────── */

function PendingTab({
  pending,
  loading,
  onChanged,
}: {
  pending: QuizReviewItem[];
  loading: boolean;
  onChanged: () => void | Promise<void>;
}) {
  const [confirmingApprove, setConfirmingApprove] = useState(false);
  const [approving, setApproving] = useState(false);
  const [rejecting, setRejecting] = useState<QuizReviewItem | null>(null);
  // Quizzes whose rejection is in flight: the backend writes the replacement before it responds.
  const [regenerating, setRegenerating] = useState<Map<number, string>>(new Map());
  const [hashtag, setHashtag] = useState("");
  const [promptKey, setPromptKey] = useState("");

  // Dropdown options come from the pending list, so each one has at least one quiz behind it.
  const hashtagOptions = [...new Set(pending.map((q) => q.hashtag))].sort();
  const promptOptions = [
    ...new Map(
      pending
        .filter((q) => q.quiz_prompt_key)
        .map((q) => [q.quiz_prompt_key as string, q.quiz_prompt_name ?? q.quiz_prompt_key]),
    ),
  ].sort((a, b) => String(a[1]).localeCompare(String(b[1])));
  // A choice whose quizzes are all gone (e.g. just approved) falls back to "All", so the
  // dropdown never shows "All" while still hiding quizzes.
  const activeHashtag = hashtagOptions.includes(hashtag) ? hashtag : "";
  const activePrompt = promptOptions.some(([key]) => key === promptKey) ? promptKey : "";
  const shown = pending.filter(
    (q) =>
      (!activeHashtag || q.hashtag === activeHashtag) &&
      (!activePrompt || q.quiz_prompt_key === activePrompt),
  );

  async function approveAll() {
    // Only the quizzes on screen (after the filters) are approved. Anything else stays pending.
    setApproving(true);
    try {
      const approved = await readData<unknown[]>(
        await adminFetch(ADMIN_API.approveQuizzes, {
          method: "POST",
          headers: JSON_HEADERS,
          body: JSON.stringify({ quiz_ids: shown.map((q) => q.id) }),
        }),
      );
      toast.success(`${plural(approved.length, "quiz", "quizzes")} moved to Queued`);
      setConfirmingApprove(false);
      await onChanged();
    } catch (e) {
      toast.error(errorText(e, "Approve failed"));
    } finally {
      setApproving(false);
    }
  }

  async function reject(
    quiz: QuizReviewItem,
    reason: QuizRejectReason,
    subReason: QuizRejectSubReason | null,
    note: string,
  ) {
    setRejecting(null);
    setRegenerating((prev) => new Map(prev).set(quiz.id, quiz.hashtag));
    toast.success("Rejected. Generating a new quiz…");
    try {
      await readData<unknown>(
        await adminFetch(ADMIN_API.rejectQuiz(quiz.id), {
          method: "POST",
          headers: JSON_HEADERS,
          body: JSON.stringify({ reason, sub_reason: subReason, note: note.trim() || null }),
        }),
      );
      await onChanged();
    } catch (e) {
      toast.error(errorText(e, "Reject failed"));
    } finally {
      setRegenerating((prev) => {
        const next = new Map(prev);
        next.delete(quiz.id);
        return next;
      });
    }
  }

  if (loading && pending.length === 0) {
    return <p className="text-sm text-zinc-500">Loading…</p>;
  }

  if (pending.length === 0) {
    return (
      <div className="rounded-lg border border-zinc-800 bg-zinc-900 px-4 py-8 text-center text-zinc-400">
        No quizzes waiting for review. Go to Generate to create some.
      </div>
    );
  }

  const readyCount = shown.filter((q) => !regenerating.has(q.id)).length;
  const byTag = shown.reduce<Record<string, number>>((acc, q) => {
    acc[q.hashtag] = (acc[q.hashtag] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <div>
      <div className="flex flex-wrap justify-end gap-2 mb-4">
        <select
          value={activeHashtag}
          onChange={(e) => setHashtag(e.target.value)}
          aria-label="Filter by locality"
          className="h-8 rounded-md border border-zinc-700 bg-zinc-800 px-3 text-sm text-zinc-200"
        >
          <option value="">All localities</option>
          {hashtagOptions.map((tag) => (
            <option key={tag} value={tag}>
              {tag}
            </option>
          ))}
        </select>
        <select
          value={activePrompt}
          onChange={(e) => setPromptKey(e.target.value)}
          aria-label="Filter by prompt"
          className="h-8 rounded-md border border-zinc-700 bg-zinc-800 px-3 text-sm text-zinc-200"
        >
          <option value="">All prompts</option>
          {promptOptions.map(([key, name]) => (
            <option key={key} value={key}>
              {name}
            </option>
          ))}
        </select>
      </div>

      <div className="grid gap-4">
        {shown.length === 0 && (
          <div className="rounded-lg border border-zinc-800 bg-zinc-900 px-4 py-8 text-center text-zinc-400">
            No pending quizzes match these filters.
          </div>
        )}
        {shown.map((q) =>
          regenerating.has(q.id) ? (
            <div key={q.id} className="rounded-lg border border-zinc-800 bg-zinc-900 p-4">
              <div className="flex items-center gap-2.5 text-sm text-emerald-500">
                <Loader2 className="w-4 h-4 animate-spin" />
                Generating a new quiz for {regenerating.get(q.id)}…
              </div>
            </div>
          ) : (
            <article key={q.id} className="rounded-lg border border-zinc-800 bg-zinc-900 p-4 grid gap-3">
              <div className="flex items-baseline justify-between gap-3">
                <b className="text-sm text-emerald-500">{q.hashtag}</b>
                {q.quiz_prompt_name && (
                  <span className="text-xs text-zinc-400">
                    Prompt: {q.quiz_prompt_name}
                  </span>
                )}
              </div>
              <h3 className="text-base font-semibold text-zinc-100 [text-wrap:balance]">{q.question}</h3>
              <ul className="grid gap-2 sm:grid-cols-2">
                {q.options.map((o, i) => {
                  const correct = i + 1 === q.answer_option_index;
                  return (
                    <li
                      key={i}
                      className={`flex justify-between gap-2 rounded-lg border px-3 py-2 text-sm ${
                        correct
                          ? "border-emerald-500 bg-emerald-900/40 text-emerald-400 font-semibold"
                          : "border-zinc-800 text-zinc-300"
                      }`}
                    >
                      <span>{o}</span>
                      {correct && <span className="whitespace-nowrap">✓ Answer</span>}
                    </li>
                  );
                })}
              </ul>
              {q.explanation && (
                <p className="text-sm text-zinc-400 pl-3 border-l-2 border-zinc-800">{q.explanation}</p>
              )}
              <div className="flex justify-end">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setRejecting(q)}
                  className="border-red-800 bg-transparent text-red-400 hover:bg-red-900/40 hover:text-red-400"
                >
                  Reject
                </Button>
              </div>
            </article>
          ),
        )}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-zinc-800 bg-zinc-900">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <span className="text-sm text-zinc-400">
            {plural(readyCount, "quiz", "quizzes")} pending review
            {shown.length < pending.length && ` (filtered from ${pending.length})`}
          </span>
          <Button
            size="sm"
            disabled={readyCount === 0 || regenerating.size > 0}
            onClick={() => setConfirmingApprove(true)}
            className="bg-emerald-700 hover:bg-emerald-600 text-white disabled:opacity-40"
          >
            Approve all ({readyCount})
          </Button>
        </div>
      </div>

      {confirmingApprove && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div role="dialog" aria-modal="true" className="bg-zinc-900 border border-zinc-800 rounded-xl w-full max-w-md p-5 grid gap-3.5">
            <h2 className="text-lg font-semibold text-zinc-100">
              Approve {plural(shown.length, "quiz", "quizzes")}?
            </h2>
            <p className="text-sm text-zinc-400">
              These quizzes move to the queue. One is published per hashtag each day.
            </p>
            {/* Capped height so the dialog stays short with many hashtags; the list scrolls instead. */}
            <ul className="grid gap-1 text-sm text-zinc-200 max-h-48 overflow-y-auto rounded-lg border border-zinc-800 px-3 py-2 [color-scheme:dark]">
              {Object.entries(byTag).map(([tag, n]) => (
                <li key={tag} className="flex justify-between gap-3">
                  <span>{tag}</span>
                  <span>{plural(n, "quiz", "quizzes")}</span>
                </li>
              ))}
            </ul>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" className="text-zinc-300" onClick={() => setConfirmingApprove(false)}>
                Cancel
              </Button>
              <Button
                size="sm"
                disabled={approving}
                onClick={approveAll}
                className="bg-emerald-700 hover:bg-emerald-600 text-white disabled:opacity-40"
              >
                {approving && <Loader2 className="w-4 h-4 animate-spin mr-1" />}
                Approve all
              </Button>
            </div>
          </div>
        </div>
      )}

      {rejecting && (
        <RejectDialog
          quiz={rejecting}
          onClose={() => setRejecting(null)}
          onSubmit={(reason, subReason, note) => reject(rejecting, reason, subReason, note)}
        />
      )}
    </div>
  );
}

function RejectDialog({
  quiz,
  onClose,
  onSubmit,
}: {
  quiz: QuizReviewItem;
  onClose: () => void;
  onSubmit: (reason: QuizRejectReason, subReason: QuizRejectSubReason | null, note: string) => void;
}) {
  const [reason, setReason] = useState<QuizRejectReason | "">("");
  const [subReason, setSubReason] = useState<QuizRejectSubReason | "">("");
  const [note, setNote] = useState("");
  const subReasons = REJECT_SUB_REASONS.filter((r) => r.reason === reason);

  const needsNote = reason === "OTHER";
  const canSubmit = reason !== "" && (!needsNote || note.trim() !== "");

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <div role="dialog" aria-modal="true" className="bg-zinc-900 border border-zinc-800 rounded-xl w-full max-w-md p-5">
        <h2 className="text-lg font-semibold text-zinc-100 mb-1">Reject quiz</h2>
        <p className="text-sm text-zinc-400 mb-4">{quiz.question}</p>

        <label className="text-sm font-semibold text-zinc-200 block mb-1" htmlFor="reject-reason">
          Reason
        </label>
        <select
          id="reject-reason"
          value={reason}
          onChange={(e) => {
            setReason(e.target.value as QuizRejectReason | "");
            setSubReason("");
          }}
          className="w-full h-8 mb-3 rounded-md border border-zinc-700 bg-zinc-800 px-3 text-sm text-zinc-200"
        >
          <option value="">Select a reason</option>
          {REJECT_REASONS.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </select>

        {subReasons.length > 0 && (
          <>
            <label className="text-sm font-semibold text-zinc-200 block mb-1" htmlFor="reject-sub-reason">
              Detail <span className="font-normal text-zinc-400">(optional)</span>
            </label>
            <select
              id="reject-sub-reason"
              value={subReason}
              onChange={(e) => setSubReason(e.target.value as QuizRejectSubReason | "")}
              className="w-full h-8 mb-3 rounded-md border border-zinc-700 bg-zinc-800 px-3 text-sm text-zinc-200"
            >
              <option value="">No detail</option>
              {subReasons.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </>
        )}

        <label className="text-sm font-semibold text-zinc-200 block mb-1" htmlFor="reject-note">
          Note{" "}
          <span className="font-normal text-zinc-400">{needsNote ? "(required for Other)" : "(optional)"}</span>
        </label>
        <textarea
          id="reject-note"
          rows={3}
          maxLength={300}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Explain what is wrong with this quiz"
          className="w-full rounded-md border border-zinc-700 bg-zinc-800 px-3 py-2 text-sm text-zinc-200 mb-2"
        />
        <p className="text-sm text-zinc-400 mb-4">
          A new quiz will be generated for {quiz.hashtag} automatically.
        </p>

        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" className="text-zinc-300" onClick={onClose}>
            Cancel
          </Button>
          <Button
            size="sm"
            disabled={!canSubmit}
            onClick={() => reason && onSubmit(reason, subReason || null, note)}
            className="bg-red-800 hover:bg-red-700 text-white disabled:opacity-40"
          >
            Reject quiz
          </Button>
        </div>
      </div>
    </div>
  );
}

/* ───────────── Queued ───────────── */

function QueuedTab() {
  const [rows, setRows] = useState<QueuedCount[]>([]);
  const [loading, setLoading] = useState(true);
  const [quizzes, setQuizzes] = useState<QuizReviewItem[]>([]);
  const [loadingQuizzes, setLoadingQuizzes] = useState(true);
  const [hashtag, setHashtag] = useState("");
  const [promptKey, setPromptKey] = useState("");
  const prompts = useGeneratorPrompts();
  const shown = quizzes.filter(
    (q) => (!hashtag || q.hashtag === hashtag) && (!promptKey || q.quiz_prompt_key === promptKey),
  );
  const queuedByTag = Object.fromEntries(rows.map((r) => [r.hashtag, r.queued]));

  useEffect(() => {
    adminFetch(ADMIN_API.queuedCounts)
      .then((res) => readData<QueuedCount[]>(res))
      .then(setRows)
      .catch((e) => toast.error(errorText(e, "Could not load queue")))
      .finally(() => setLoading(false));
    adminFetch(ADMIN_API.queuedQuizzes)
      .then((res) => readData<QuizReviewItem[]>(res))
      .then(setQuizzes)
      .catch((e) => toast.error(errorText(e, "Could not load queued questions")))
      .finally(() => setLoadingQuizzes(false));
  }, []);

  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-900">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3.5 border-b border-zinc-800">
        <h2 className="text-sm font-semibold text-zinc-200">Queued quizzes</h2>
        <div className="flex flex-wrap gap-2">
          <select
            value={hashtag}
            onChange={(e) => setHashtag(e.target.value)}
            aria-label="Filter by hashtag"
            disabled={loading}
            className="h-8 rounded-md border border-zinc-700 bg-zinc-800 px-3 text-sm text-zinc-200"
          >
            <option value="">All hashtags</option>
            {/* The count per hashtag keeps empty queues (0) visible. */}
            {rows.map((r) => (
              <option key={r.locality_id} value={r.hashtag}>
                {r.hashtag} ({r.queued})
              </option>
            ))}
          </select>
          <PromptFilter value={promptKey} onChange={setPromptKey} prompts={prompts} />
        </div>
      </div>

      {loadingQuizzes ? (
        <p className="px-4 py-4 text-sm text-zinc-500">Loading…</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-zinc-400">
              <tr>
                <th className="px-4 py-2.5 font-medium">Hashtag</th>
                <th className="px-4 py-2.5 font-medium">Question</th>
                <th className="px-4 py-2.5 font-medium">Queued</th>
                <th className="px-4 py-2.5 font-medium">When (IST)</th>
              </tr>
            </thead>
            <tbody>
              {shown.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-6 text-zinc-400">
                    No queued quizzes match these filters.
                  </td>
                </tr>
              ) : (
                shown.map((q) => (
                  <tr key={q.id} className="border-t border-zinc-800 align-top">
                    <td className="px-4 py-2.5 text-zinc-100 font-semibold">{q.hashtag}</td>
                    <td className="px-4 py-2.5 text-zinc-200">
                      {q.question}
                      <QuizOptionList quiz={q} />
                      <QuizPromptLabel promptKey={q.quiz_prompt_key} promptName={q.quiz_prompt_name} className="mt-1.5" />
                    </td>
                    <td className="px-4 py-2.5">
                      {/* Total queued for this quiz's hashtag: red at 0, amber when low, green when healthy. */}
                      <QueueChip count={queuedByTag[q.hashtag] ?? 0} label="Queued" />
                    </td>
                    <td className="px-4 py-2.5 text-zinc-300 whitespace-nowrap">{utcToIst(q.reviewed_at)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** Every generator prompt (newest version per key) as [key, name], for the prompt filters. */
function useGeneratorPrompts(): [string, string][] {
  const [prompts, setPrompts] = useState<[string, string][]>([]);
  useEffect(() => {
    adminFetch(ADMIN_API.quizPrompts)
      .then((res) => readData<QuizPromptsOverview>(res))
      .then((data) =>
        setPrompts(
          data.prompts
            .map((p): [string, string] => [p.key, p.name])
            .sort((a, b) => a[1].localeCompare(b[1])),
        ),
      )
      .catch((e) => toast.error(errorText(e, "Could not load prompts")));
  }, []);
  return prompts;
}

function PromptFilter({
  value,
  onChange,
  prompts,
}: {
  value: string;
  onChange: (key: string) => void;
  prompts: [string, string][];
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label="Filter by prompt"
      className="h-8 rounded-md border border-zinc-700 bg-zinc-800 px-3 text-sm text-zinc-200"
    >
      <option value="">All prompts</option>
      {prompts.map(([key, name]) => (
        <option key={key} value={key}>
          {name}
        </option>
      ))}
    </select>
  );
}

/** A quiz's options A–D, the correct one in green with a tick. */
function QuizOptionList({ quiz }: { quiz: QuizReviewItem }) {
  return (
    <ol className="mt-1.5 grid gap-x-4 gap-y-0.5 sm:grid-cols-2 text-sm">
      {quiz.options.map((o, i) => {
        const correct = i + 1 === quiz.answer_option_index;
        return (
          <li key={i} className={correct ? "text-emerald-400 font-semibold" : "text-zinc-400"}>
            {String.fromCharCode(65 + i)}. {o}
            {correct && " ✓"}
          </li>
        );
      })}
    </ol>
  );
}

/* ───────────── Rejected history (reason filter) ───────────── */

/** The LLM's rejections have no reviewer. */
function rejectorOf(quiz: QuizReviewItem): "ADMIN" | "LLM" {
  return quiz.reviewed_by == null ? "LLM" : "ADMIN";
}

function RejectedTab() {
  const [localities, setLocalities] = useState<AdminLocalityOption[]>([]);
  const [hashtag, setHashtag] = useState("");
  const [reason, setReason] = useState("");
  const [rejectedBy, setRejectedBy] = useState<"" | "ADMIN" | "LLM">("");
  const [promptKey, setPromptKey] = useState("");
  const prompts = useGeneratorPrompts();
  const [rows, setRows] = useState<QuizReviewItem[]>([]);
  const [loading, setLoading] = useState(true);
  const shown = rows.filter(
    (r) => (!rejectedBy || rejectorOf(r) === rejectedBy) && (!promptKey || r.quiz_prompt_key === promptKey),
  );

  useEffect(() => {
    adminFetch(ADMIN_API.quizLocalities)
      .then((res) => readData<AdminLocalityOption[]>(res))
      .then(setLocalities)
      .catch((e) => toast.error(errorText(e, "Could not load hashtags")));
  }, []);

  useEffect(() => {
    setLoading(true);
    adminFetch(ADMIN_API.rejectedQuizzes(hashtag || null, reason || null))
      .then((res) => readData<QuizReviewItem[]>(res))
      .then(setRows)
      .catch((e) => toast.error(errorText(e, "Could not load rejected quizzes")))
      .finally(() => setLoading(false));
  }, [hashtag, reason]);

  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-900">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3.5 border-b border-zinc-800">
        <h2 className="text-sm font-semibold text-zinc-200">Rejected quizzes</h2>
        <div className="flex flex-wrap gap-2">
          <select
            value={rejectedBy}
            onChange={(e) => setRejectedBy(e.target.value as "" | "ADMIN" | "LLM")}
            aria-label="Filter by reviewer"
            className="h-8 rounded-md border border-zinc-700 bg-zinc-800 px-3 text-sm text-zinc-200"
          >
            <option value="">All reviewers</option>
            <option value="LLM">AI</option>
            <option value="ADMIN">Human</option>
          </select>
          <select
            value={hashtag}
            onChange={(e) => setHashtag(e.target.value)}
            aria-label="Filter by hashtag"
            className="h-8 rounded-md border border-zinc-700 bg-zinc-800 px-3 text-sm text-zinc-200"
          >
            <option value="">All hashtags</option>
            {localities.map((l) => (
              <option key={l.id} value={l.hashtag}>
                {l.hashtag}
              </option>
            ))}
          </select>
          <select
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            aria-label="Filter by reason"
            className="h-8 rounded-md border border-zinc-700 bg-zinc-800 px-3 text-sm text-zinc-200"
          >
            <option value="">All reasons</option>
            {REJECT_REASONS.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
          <PromptFilter value={promptKey} onChange={setPromptKey} prompts={prompts} />
        </div>
      </div>

      {loading ? (
        <p className="px-4 py-4 text-sm text-zinc-500">Loading…</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-zinc-400">
              <tr>
                <th className="px-4 py-2.5 font-medium">Hashtag</th>
                <th className="px-4 py-2.5 font-medium">Question</th>
                <th className="px-4 py-2.5 font-medium">Reason</th>
                <th className="px-4 py-2.5 font-medium">Sub-reason</th>
                <th className="px-4 py-2.5 font-medium">Rejected by</th>
                <th className="px-4 py-2.5 font-medium">When (IST)</th>
              </tr>
            </thead>
            <tbody>
              {shown.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-zinc-400">
                    No rejected quizzes match these filters.
                  </td>
                </tr>
              ) : (
                shown.map((r) => (
                  <tr key={r.id} className="border-t border-zinc-800 align-top">
                    <td className="px-4 py-2.5 text-zinc-100 font-semibold">{r.hashtag}</td>
                    <td className="px-4 py-2.5 text-zinc-200">
                      {r.question}
                      <QuizOptionList quiz={r} />
                      <QuizPromptLabel promptKey={r.quiz_prompt_key} promptName={r.quiz_prompt_name} className="mt-1.5" />
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="text-xs font-medium px-2 py-px rounded-md border bg-red-900/40 text-red-400 border-red-800 whitespace-nowrap">
                        {reasonLabel(r.rejection_reason)}
                      </span>
                      {r.rejection_note && <p className="text-sm text-zinc-400 mt-1">{r.rejection_note}</p>}
                    </td>
                    <td className="px-4 py-2.5 text-zinc-300 whitespace-nowrap">
                      {r.rejection_sub_reason
                        ? (REJECT_SUB_REASONS.find((x) => x.value === r.rejection_sub_reason)?.label ??
                          r.rejection_sub_reason)
                        : <span className="text-zinc-500">—</span>}
                    </td>
                    <td className="px-4 py-2.5 text-zinc-300">{rejectorOf(r) === "LLM" ? "AI" : "Human"}</td>
                    <td className="px-4 py-2.5 text-zinc-300 whitespace-nowrap">
                      {utcToIst(r.reviewed_at ?? r.created_at)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
