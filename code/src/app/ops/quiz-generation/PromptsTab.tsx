"use client";

// Prompts dashboard: which generator prompt performs best, and view / edit / create prompts.
// Talks to the backend /admin/quiz-prompts API.

import { useCallback, useEffect, useState } from "react";
import { adminFetch } from "../lib/api";
import { ADMIN_API } from "../lib/constants";
import {
  QuizPrompt,
  QuizPromptsOverview,
  QuizRejectionReason,
} from "../lib/quizPromptTypes";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  AlertTriangle,
  Eye,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  Trophy,
  X,
} from "lucide-react";
import { toast } from "sonner";

const JSON_HEADERS = { "Content-Type": "application/json" };

/** What a prompt can ask the backend to fill in. The base prompt only needs {locality}. */
const ADD_ONS = [
  {
    key: "{rejectedQuizzes}",
    label: "Rejected quizzes",
    text: "{rejectedQuizzes}",
  },
  {
    key: "{requestId}",
    label: "Random UUID",
    text: "Request ID: {requestId}",
  },
  {
    key: "{topicBank}",
    label: "Topic bank",
    text: "Pick one topic from this bank:\n{topicBank}",
  },
];

/** Adds the add-on's paragraph above the reply instructions, or removes it. */
function setAddOn(
  template: string,
  addOn: (typeof ADD_ONS)[number],
  on: boolean,
) {
  const parts = template.split("\n\n").filter((p) => !p.includes(addOn.key));
  if (on) {
    const reply = parts.findIndex((p) => p.startsWith("Reply with ONLY"));
    parts.splice(reply < 0 ? parts.length : reply, 0, addOn.text);
  }
  return parts.join("\n\n");
}

/** Reads the backend's { data } envelope, or throws with the server's message. */
async function readData<T>(res: Response): Promise<T> {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      body?.error?.message ?? body?.message ?? `Request failed (${res.status})`,
    );
  }
  return body.data as T;
}

function errorText(e: unknown, fallback: string): string {
  return e instanceof Error ? e.message : fallback;
}

const pct = (r: number | null | undefined) =>
  r == null ? "—" : `${Math.round(r * 100)}%`;

/** "LOW_QUALITY" -> "Low quality" */
function reasonLabel(reason: string): string {
  const words = reason.toLowerCase().replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** "Rejected quizzes + Topic bank", or "Base prompt". */
function addOnSummary(template: string): string {
  const used = ADD_ONS.filter((a) => template.includes(a.key)).map(
    (a) => a.label,
  );
  return used.length === 0 ? "Base prompt" : used.join(" + ");
}

function AddOnBadges({ template }: { template: string }) {
  const used = ADD_ONS.filter((a) => template.includes(a.key));
  return (
    <div className="flex flex-wrap gap-1 mt-1">
      {(used.length === 0
        ? ["Base only"]
        : used.map((a) => `+ ${a.label}`)
      ).map((t) => (
        <Badge
          key={t}
          className="bg-zinc-800 text-zinc-300 border border-zinc-700"
        >
          {t}
        </Badge>
      ))}
    </div>
  );
}

const CARD = "rounded-lg border border-zinc-800 bg-zinc-900";
const FIELD =
  "w-full rounded-md border border-zinc-700 bg-zinc-800 px-3 py-2 text-sm text-zinc-200 focus:outline-none focus:ring-1 focus:ring-zinc-500";

function Tile({
  label,
  value,
  note,
}: {
  label: string;
  value: string;
  note: string;
}) {
  return (
    <div className={`${CARD} px-4 py-3`}>
      <p className="text-xs text-zinc-400">{label}</p>
      <p className="text-2xl font-semibold text-zinc-100 mt-1">{value}</p>
      <p className="text-xs text-zinc-500 mt-0.5">{note}</p>
    </div>
  );
}

export default function PromptsTab() {
  const [data, setData] = useState<QuizPromptsOverview | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [viewing, setViewing] = useState<QuizPrompt | null>(null);
  const [editing, setEditing] = useState<QuizPrompt | "new" | null>(null);

  const load = useCallback(async () => {
    try {
      setData(
        await readData<QuizPromptsOverview>(
          await adminFetch(ADMIN_API.quizPrompts),
        ),
      );
    } catch (e) {
      toast.error(errorText(e, "Could not load prompts"));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function toggleRotation(p: QuizPrompt) {
    if (p.active && data!.prompts.filter((x) => x.active).length === 1) {
      toast.error("Keep at least one prompt in rotation");
      return;
    }
    try {
      await readData(
        await adminFetch(ADMIN_API.quizPromptRotation(p.key), {
          method: "PUT",
          headers: JSON_HEADERS,
          body: JSON.stringify({ active: !p.active }),
        }),
      );
      await load();
    } catch (e) {
      toast.error(errorText(e, "Could not change the rotation"));
    }
  }

  async function deletePrompt(p: QuizPrompt) {
    if (p.active && data!.prompts.filter((x) => x.active).length === 1) {
      toast.error("Keep at least one prompt in rotation");
      return;
    }
    if (
      !window.confirm(
        `Delete ${p.name}? It leaves the rotation and this list. Quizzes it wrote are kept.`,
      )
    )
      return;
    try {
      await readData(
        await adminFetch(ADMIN_API.quizPrompt(p.key), { method: "DELETE" }),
      );
      toast.success(`${p.name} deleted`);
      setSelectedKey(null);
      await load();
    } catch (e) {
      toast.error(errorText(e, "Could not delete the prompt"));
    }
  }

  if (!data) return <p className="text-sm text-zinc-500">Loading…</p>;

  const generators = data.prompts;
  const inRotation = generators.filter((p) => p.active).length;
  const current =
    generators.find((p) => p.key === selectedKey) ?? generators[0];
  const decided = (p: QuizPrompt) =>
    (p.stats?.admin_approved ?? 0) + (p.stats?.admin_rejected ?? 0);

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-zinc-400">
          {inRotation === 0
            ? "No prompt in rotation · quizzes are written with the built-in prompt"
            : `${inRotation} ${inRotation === 1 ? "prompt" : "prompts"} in rotation · each is picked once, in random order, before a new cycle starts`}
        </p>
        <Button
          onClick={() => setEditing("new")}
          className="bg-emerald-700 hover:bg-emerald-600 text-white h-8 text-sm"
        >
          <Plus className="w-4 h-4" /> New prompt
        </Button>
      </div>

      {generators.length === 0 ? (
        <div className={`${CARD} px-4 py-6 text-sm text-zinc-400`}>
          No prompts yet. Quizzes are being written with the built-in prompt.
          Create one to start comparing prompts.
        </div>
      ) : (
        <div className="grid gap-4 items-start lg:grid-cols-[320px_1fr]">
          <div className={`${CARD} overflow-hidden`}>
            {generators.map((p) => {
              const overall = p.stats?.overall_rate ?? null;
              const enough = decided(p) >= data.min_decisions_for_best;
              return (
                <button
                  key={p.key}
                  type="button"
                  aria-pressed={current.key === p.key}
                  onClick={() => setSelectedKey(p.key)}
                  className={`w-full text-left px-4 py-3 border-b border-zinc-800 grid gap-1.5 transition ${
                    current.key === p.key
                      ? "bg-zinc-800"
                      : "hover:bg-zinc-800/50"
                  }`}
                >
                  <span className="flex justify-between gap-2 text-sm font-semibold text-zinc-100">
                    <span className="flex items-center gap-1.5">
                      {p.name}
                      {data.best_prompt_key === p.key && (
                        <Trophy
                          className="w-3.5 h-3.5 text-emerald-400"
                          aria-label="Best"
                        />
                      )}
                    </span>
                    <span className="tabular-nums">{pct(overall)}</span>
                  </span>
                  <span className="h-1.5 rounded-full bg-zinc-800 overflow-hidden block ring-1 ring-zinc-800">
                    <span
                      className={`block h-full rounded-full ${enough && p.active ? "bg-emerald-500" : "bg-zinc-600"}`}
                      style={{ width: `${(overall ?? 0) * 100}%` }}
                    />
                  </span>
                  <span className="text-xs text-zinc-500">
                    {addOnSummary(p.prompt_text)} · {p.stats?.generated ?? 0}{" "}
                    generated
                    {!p.active && !p.auto_removed && " · off"}
                    {p.auto_removed && (
                      <span className="text-amber-400">
                        {" "}
                        · removed: unreadable replies
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setEditing("new")}
              className="w-full px-4 py-3 text-sm text-emerald-500 hover:text-emerald-400 flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> New prompt
            </button>
          </div>

          <PromptDetails
            prompt={current}
            isBest={data.best_prompt_key === current.key}
            minDecisions={data.min_decisions_for_best}
            onToggleRotation={() => toggleRotation(current)}
            onEdit={() => setEditing(current)}
            onDelete={() => deletePrompt(current)}
          />
        </div>
      )}

      {data.prompts.length > 0 && <TopicBank prompt={current} onSaved={load} />}

      <div className={CARD}>
        <h2 className="text-sm font-semibold text-zinc-200 px-4 py-3.5 border-b border-zinc-800">
          Other quiz prompts
        </h2>
        {data.evaluator ? (
          <div className="flex items-center gap-3 px-4 py-3">
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-zinc-100">
                {data.evaluator.name}
                {data.evaluator.version > 1 && (
                  <span className="ml-2 text-xs font-normal text-zinc-500">
                    revision {data.evaluator.version}
                  </span>
                )}
              </p>
              <p className="text-xs text-zinc-500">
                Checks every generated quiz before an admin sees it
              </p>
            </div>
            <Button
              size="sm"
              variant="ghost"
              title="View"
              onClick={() => setViewing(data.evaluator)}
              className="h-7 px-2 text-zinc-400 hover:text-white hover:bg-zinc-800"
            >
              <Eye className="w-3 h-3" />
            </Button>
            <Button
              size="sm"
              variant="ghost"
              title="Edit"
              onClick={() => setEditing(data.evaluator)}
              className="h-7 px-2 text-zinc-400 hover:text-blue-400 hover:bg-zinc-800"
            >
              <Pencil className="w-3 h-3" />
            </Button>
          </div>
        ) : (
          <p className="px-4 py-3 text-sm text-zinc-500">
            No evaluation prompt in the database yet, so the built-in one is
            used.
          </p>
        )}
      </div>

      {viewing && (
        <ViewDialog
          prompt={viewing}
          onClose={() => setViewing(null)}
          onEdit={() => {
            setEditing(viewing);
            setViewing(null);
          }}
        />
      )}
      {editing && (
        <EditDialog
          prompt={editing === "new" ? null : editing}
          generators={generators}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await load();
          }}
        />
      )}
    </div>
  );
}

/** The topics one prompt picks from. Edited in place: no new revision, figures are kept. */
function TopicBank({
  prompt: p,
  onSaved,
}: {
  prompt: QuizPrompt;
  onSaved: () => Promise<void>;
}) {
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const uses = p.prompt_text.includes("{topicBank}");
  const topicList = p.topics
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);

  async function save(topics: string[]) {
    setSaving(true);
    try {
      await readData(
        await adminFetch(ADMIN_API.quizPrompt(p.key), {
          method: "PUT",
          headers: JSON_HEADERS,
          body: JSON.stringify({
            name: p.name,
            prompt_text: p.prompt_text,
            topics: topics.join(", "),
          }),
        }),
      );
      await onSaved();
    } catch (e) {
      toast.error(errorText(e, "Could not save the topics"));
    } finally {
      setSaving(false);
    }
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const incoming = draft
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    const known = new Set(topicList.map((t) => t.toLowerCase()));
    const fresh = incoming.filter(
      (t, i) =>
        !known.has(t.toLowerCase()) &&
        incoming.findIndex((x) => x.toLowerCase() === t.toLowerCase()) === i,
    );
    setDraft("");
    if (fresh.length > 0) await save([...topicList, ...fresh]);
  }

  return (
    <div className={CARD}>
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3.5 border-b border-zinc-800">
        <h2 className="text-sm font-semibold text-zinc-200">
          Topic bank · {p.name}
        </h2>
        <span className="text-sm text-zinc-400">
          {uses
            ? "Used when this prompt includes the topic bank"
            : "This prompt does not use the topic bank"}
        </span>
      </div>
      {uses ? (
        <div className="px-4 py-3.5 grid gap-3">
          <div className="flex flex-wrap gap-2">
            {topicList.length === 0 && (
              <span className="text-sm text-zinc-500">
                No topics yet, so the default topics are used.
              </span>
            )}
            {topicList.map((t) => (
              <span
                key={t}
                className="flex items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-sm text-zinc-200"
              >
                {t}
                <button
                  type="button"
                  aria-label={`Remove ${t}`}
                  disabled={saving}
                  onClick={() => save(topicList.filter((x) => x !== t))}
                  className="text-zinc-500 hover:text-red-400 disabled:opacity-40"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </span>
            ))}
          </div>
          <form onSubmit={add} className="flex gap-2">
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Add a topic (or several, comma separated)"
              aria-label="Add a topic"
              maxLength={100}
              className={`${FIELD} max-w-sm`}
            />
            <Button
              type="submit"
              size="sm"
              disabled={saving || draft.trim() === ""}
              className="h-auto bg-emerald-700 hover:bg-emerald-600 text-white"
            >
              <Plus className="w-4 h-4" /> Add
            </Button>
          </form>
        </div>
      ) : (
        <p className="px-4 py-3.5 text-sm text-zinc-500">
          Add the Topic bank to this prompt (Edit, then tick Topic bank) to give
          it topics.
        </p>
      )}
    </div>
  );
}

function PromptDetails({
  prompt: p,
  isBest,
  minDecisions,
  onToggleRotation,
  onEdit,
  onDelete,
}: {
  prompt: QuizPrompt;
  isBest: boolean;
  minDecisions: number;
  onToggleRotation: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const stats = p.stats!;
  const decided = stats.admin_approved + stats.admin_rejected;
  return (
    <div className={`${CARD} p-5 grid gap-4 min-w-0`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid gap-1 justify-items-start">
          <h2 className="text-lg font-semibold text-zinc-100">
            {p.name}
            {p.version > 1 && (
              <span className="ml-2 text-xs font-normal text-zinc-500">
                revision {p.version}
              </span>
            )}
          </h2>
          <AddOnBadges template={p.prompt_text} />
          {isBest && (
            <Badge className="bg-emerald-900/40 text-emerald-400 border border-emerald-800">
              <Trophy /> Best
            </Badge>
          )}
          {decided < minDecisions && (
            <Badge className="bg-zinc-800 text-zinc-400 border border-zinc-700">
              Not enough data to rank
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-4">
          <Button
            size="sm"
            variant="ghost"
            onClick={onToggleRotation}
            className="text-zinc-300 hover:bg-zinc-800 hover:text-white"
          >
            {p.active ? "Remove from rotation" : "Add to rotation"}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={onDelete}
            className="text-zinc-400 hover:bg-zinc-800 hover:text-red-400"
          >
            <Trash2 className="w-3 h-3" /> Delete
          </Button>
          <Button
            size="sm"
            onClick={onEdit}
            className="bg-emerald-700 hover:bg-emerald-600 text-white"
          >
            <Pencil className="w-3 h-3" /> Edit
          </Button>
        </div>
      </div>
      {p.auto_removed && (
        <p
          role="status"
          className="flex items-start gap-2 rounded-md border border-amber-800 bg-amber-900/30 px-3 py-2 text-sm text-amber-300"
        >
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          Removed from rotation automatically: 3 replies in a row could not be
          read as a quiz. Fix the prompt, then add it back.
        </p>
      )}
      <div className="grid gap-3 grid-cols-2 xl:grid-cols-4">
        <Tile
          label="Generated"
          value={String(stats.generated)}
          note="Every draft"
        />
        <Tile
          label="LLM approve rate"
          value={pct(stats.llm_approve_rate)}
          note={`${stats.llm_approved} approved · ${stats.llm_rejected} rejected${stats.unreadable > 0 ? ` · ${stats.unreadable} unreadable` : ""}`}
        />
        <Tile
          label="Admin approve rate"
          value={pct(stats.admin_approve_rate)}
          note={`${stats.admin_approved} approved · ${stats.admin_rejected} rejected`}
        />
        <Tile
          label="Pending"
          value={String(stats.pending)}
          note="waiting for admin"
        />
      </div>
      <RejectionReasons promptId={p.id} />
      <pre className="max-h-72 overflow-y-auto text-sm text-zinc-200 whitespace-pre-wrap leading-relaxed bg-zinc-800 rounded-md px-3 py-2.5 border border-zinc-700">
        {p.prompt_text}
      </pre>
      {p.version > 1 && <VersionHistory promptKey={p.key} currentId={p.id} />}
    </div>
  );
}

/** "Why the LLM rejected" and "Why admins rejected" for one prompt version. */
function RejectionReasons({ promptId }: { promptId: number }) {
  const [rows, setRows] = useState<QuizRejectionReason[] | null>(null);

  useEffect(() => {
    let current = true;
    setRows(null);
    adminFetch(ADMIN_API.quizPromptRejections(promptId))
      .then((res) => readData<QuizRejectionReason[]>(res))
      .then((data) => current && setRows(data))
      .catch(
        (e) =>
          current &&
          toast.error(errorText(e, "Could not load rejection reasons")),
      );
    return () => {
      current = false;
    };
  }, [promptId]);

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Reasons
        title="Why the LLM rejected"
        rows={rows?.filter((r) => r.rejected_by === "LLM") ?? null}
      />
      <Reasons
        title="Why admins rejected"
        rows={rows?.filter((r) => r.rejected_by === "ADMIN") ?? null}
      />
    </div>
  );
}

function Reasons({
  title,
  rows,
}: {
  title: string;
  rows: QuizRejectionReason[] | null;
}) {
  const total = rows?.reduce((t, r) => t + r.count, 0) ?? 0;
  return (
    <div className="rounded-md border border-zinc-800 px-3 py-2">
      <p className="text-xs text-zinc-400 mb-1">{title}</p>
      {rows === null && <p className="text-xs text-zinc-500">Loading…</p>}
      {rows?.length === 0 && <p className="text-xs text-zinc-500">None yet</p>}
      {rows?.map((r) => (
        <div
          key={r.reason}
          className="grid grid-cols-[100px_1fr_28px] items-center gap-2 py-0.5 text-xs text-zinc-300"
        >
          <span>{reasonLabel(r.reason)}</span>
          <span className="block h-2 rounded-full bg-zinc-800 overflow-hidden">
            <span
              className="block h-full rounded-full bg-red-500"
              style={{ width: `${(r.count / total) * 100}%` }}
            />
          </span>
          <span className="text-right tabular-nums">{r.count}</span>
        </div>
      ))}
    </div>
  );
}

/** The earlier versions of a prompt, with how each did. Only shown once it has been edited. */
function VersionHistory({
  promptKey,
  currentId,
}: {
  promptKey: string;
  currentId: number;
}) {
  const [versions, setVersions] = useState<QuizPrompt[]>([]);

  useEffect(() => {
    let current = true;
    adminFetch(ADMIN_API.quizPromptVersions(promptKey))
      .then((res) => readData<QuizPrompt[]>(res))
      .then(
        (data) =>
          current && setVersions(data.filter((v) => v.id !== currentId)),
      )
      .catch(() => current && setVersions([]));
    return () => {
      current = false;
    };
  }, [promptKey, currentId]);

  if (versions.length === 0) return null;
  return (
    <div className="text-sm text-zinc-400">
      {versions.map((v) => (
        <p key={v.id}>
          Revision {v.version}: {v.stats?.generated ?? 0} generated,{" "}
          {pct(v.stats?.overall_rate)} overall
        </p>
      ))}
    </div>
  );
}

function Modal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onKeyDown={(e) => e.key === "Escape" && onClose()}
        className="bg-zinc-900 border border-zinc-800 rounded-xl w-full max-w-2xl p-6 max-h-[90vh] overflow-y-auto"
      >
        <h2 className="text-base font-semibold text-zinc-200 mb-4">{title}</h2>
        {children}
      </div>
    </div>
  );
}

function ViewDialog({
  prompt: p,
  onClose,
  onEdit,
}: {
  prompt: QuizPrompt;
  onClose: () => void;
  onEdit: () => void;
}) {
  return (
    <Modal
      title={p.version > 1 ? `${p.name} (revision ${p.version})` : p.name}
      onClose={onClose}
    >
      <div className="grid gap-3">
        <pre className="max-h-64 overflow-y-auto text-sm text-zinc-200 whitespace-pre-wrap leading-relaxed bg-zinc-800 rounded-md px-3 py-2.5 border border-zinc-700">
          {p.prompt_text}
        </pre>
        <div className="flex justify-end gap-2">
          <Button
            variant="ghost"
            size="sm"
            className="text-zinc-300"
            onClick={onClose}
          >
            Close
          </Button>
          <Button
            size="sm"
            className="bg-emerald-700 hover:bg-emerald-600 text-white"
            onClick={onEdit}
          >
            <Pencil className="w-3 h-3" /> Edit
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function EditDialog({
  prompt,
  generators,
  onClose,
  onSaved,
}: {
  prompt: QuizPrompt | null;
  generators: QuizPrompt[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [name, setName] = useState(prompt?.name ?? "");
  const [topicsText, setTopicsText] = useState(prompt?.topics ?? "");
  const [text, setText] = useState(
    prompt?.prompt_text ?? generators[0]?.prompt_text ?? "",
  );
  const [saving, setSaving] = useState(false);
  const isEvaluator = prompt?.type === "EVALUATOR";
  const missing = [
    !text.includes("{locality}") && "{locality}",
    isEvaluator && !text.includes("{quiz}") && "{quiz}",
  ].filter(Boolean) as string[];
  const newVersion =
    prompt !== null && text.trim() !== prompt.prompt_text.trim();

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await readData(
        await adminFetch(
          prompt ? ADMIN_API.quizPrompt(prompt.key) : ADMIN_API.quizPrompts,
          {
            method: prompt ? "PUT" : "POST",
            headers: JSON_HEADERS,
            body: JSON.stringify({
              name: name.trim(),
              prompt_text: text,
              topics: topicsText,
            }),
          },
        ),
      );
      toast.success(prompt ? "Prompt saved" : "Prompt created");
      await onSaved();
    } catch (err) {
      toast.error(errorText(err, "Could not save the prompt"));
      setSaving(false);
    }
  }

  return (
    <Modal
      title={prompt ? `Edit ${prompt.name}` : "New prompt"}
      onClose={onClose}
    >
      <form onSubmit={save} className="grid gap-3">
        <label className="text-xs text-zinc-400 grid gap-1">
          Name *
          <input
            required
            maxLength={40}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Promptv1.2"
            className={FIELD}
          />
        </label>
        {prompt === null && generators.length > 0 && (
          <label className="text-xs text-zinc-400 grid gap-1">
            Start from
            <select
              className={FIELD}
              defaultValue={generators[0].key}
              onChange={(e) =>
                setText(
                  generators.find((g) => g.key === e.target.value)
                    ?.prompt_text ?? "",
                )
              }
            >
              {generators.map((g) => (
                <option key={g.key} value={g.key}>
                  Copy of {g.name}
                </option>
              ))}
              <option value="">Blank</option>
            </select>
          </label>
        )}
        {!isEvaluator && (
          <fieldset className="rounded-md border border-zinc-800 px-3 py-2.5">
            <legend className="px-1 text-xs text-zinc-400">
              Add to the base prompt (any combination)
            </legend>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {ADD_ONS.map((a) => (
                <label
                  key={a.key}
                  className="flex items-center gap-2 text-sm text-zinc-300"
                >
                  <input
                    type="checkbox"
                    checked={text.includes(a.key)}
                    onChange={(e) =>
                      setText((t) => setAddOn(t, a, e.target.checked))
                    }
                    className="accent-emerald-600"
                  />
                  {a.label}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {!isEvaluator && text.includes("{topicBank}") && (
          <label className="text-xs text-zinc-400 grid gap-1">
            Topic bank (comma separated, empty uses the default topics)
            <input
              value={topicsText}
              onChange={(e) => setTopicsText(e.target.value)}
              placeholder="History, Food, Festivals"
              className={FIELD}
            />
          </label>
        )}
        <label className="text-xs text-zinc-400 grid gap-1">
          Prompt *
          <textarea
            required
            rows={12}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className={`${FIELD} font-mono`}
          />
        </label>
        {missing.length > 0 && (
          <p className="text-xs text-red-400">
            The prompt must contain {missing.join(" and ")}.
          </p>
        )}
        {newVersion && (
          <p className="text-xs text-amber-400">
            Saving creates revision {prompt!.version + 1}. Its figures start
            from zero, and revision {prompt!.version} stays in history.
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-zinc-300"
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            size="sm"
            disabled={saving || missing.length > 0}
            className="bg-emerald-700 hover:bg-emerald-600 text-white"
          >
            {saving && <Loader2 className="w-3 h-3 animate-spin" />}
            {prompt ? "Save changes" : "Create prompt"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
