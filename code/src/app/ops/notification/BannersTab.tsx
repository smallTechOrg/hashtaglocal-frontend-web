"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { adminFetch } from "../lib/api";
import { ADMIN_API } from "../lib/constants";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CircleAlert,
  Copy,
  Info,
  Loader2,
  Megaphone,
  Pencil,
  Plus,
  Power,
  RefreshCw,
  Send,
  Smartphone,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";

// ---- Types (snake_case, as the backend sends them) ----

type Kind = "UPDATE" | "INFO" | "WARNING" | "ALERT";
type Platform = "ALL" | "ANDROID" | "IOS";
type State = "DRAFT" | "SCHEDULED" | "LIVE" | "ENDED";
type View = "running" | "others";

interface Banner {
  id: number;
  kind: Kind;
  title: string;
  message: string;
  button_label: string | null;
  button_url: string | null;
  dismissible: boolean;
  min_version: string | null;
  max_version: string | null;
  platform: Platform;
  starts_at: string | null;
  ends_at: string | null;
  display_order: number;
  status: "DRAFT" | "PUBLISHED" | "ENDED";
  state: State;
  seen_count: number;
  dismissed_count: number;
  clicked_count: number;
}

interface Reach {
  users: number;
  total_users: number;
  latest_version: string | null;
}

interface Form {
  kind: Kind;
  title: string;
  message: string;
  buttonLabel: string;
  buttonUrl: string;
  dismissible: boolean;
  minVersion: string;
  maxVersion: string;
  platform: Platform;
  /** datetime-local values, in the browser's time zone */
  startsAt: string;
  endsAt: string;
}

/** A yes / no question in the Ops confirm modal. */
interface Confirm {
  title: string;
  body: string;
  action: string;
  tone: "green" | "red";
  run: () => void;
}

const EMPTY_FORM: Form = {
  kind: "UPDATE",
  title: "",
  message: "",
  buttonLabel: "",
  buttonUrl: "",
  dismissible: true,
  minVersion: "",
  maxVersion: "",
  platform: "ALL",
  startsAt: "",
  endsAt: "",
};

// ---- Look ----

const KINDS: { kind: Kind; label: string; hint: string }[] = [
  { kind: "UPDATE", label: "Update", hint: "A new app version is out." },
  { kind: "INFO", label: "Info", hint: "News, such as a feature coming soon." },
  { kind: "WARNING", label: "Warning", hint: "Something planned, such as maintenance." },
  { kind: "ALERT", label: "Alert", hint: "Something wrong now, such as server trouble." },
];

/** Kind as an outline badge (like Type on Events), tinted with the kind's colour in the app. */
const KIND_TEXT: Record<Kind, string> = {
  UPDATE: "text-blue-400",
  INFO: "text-emerald-400",
  WARNING: "text-amber-400",
  ALERT: "text-red-400",
};

/** Solid status badges, as on Events. */
const STATE_STYLES: Record<State, string> = {
  LIVE: "bg-emerald-600 text-white",
  SCHEDULED: "bg-blue-600 text-white",
  DRAFT: "bg-zinc-700 text-zinc-200",
  ENDED: "bg-zinc-800 text-zinc-400",
};

const STATE_LABEL: Record<State, string> = {
  LIVE: "LIVE",
  SCHEDULED: "SCHEDULED",
  DRAFT: "DRAFT",
  ENDED: "ENDED",
};

/** The app's banner colours (light), for the preview. */
const PREVIEW: Record<Kind, { bg: string; border: string; fg: string; Icon: typeof Info }> = {
  UPDATE: { bg: "#eff6ff", border: "#bfdbfe", fg: "#2563eb", Icon: Smartphone },
  INFO: { bg: "#f0fdf4", border: "#bbf7d0", fg: "#16a34a", Icon: Megaphone },
  WARNING: { bg: "#fffbeb", border: "#fde68a", fg: "#d97706", Icon: AlertTriangle },
  ALERT: { bg: "#fef2f2", border: "#fecaca", fg: "#dc2626", Icon: CircleAlert },
};

const fieldClass =
  "w-full h-8 rounded-md border border-zinc-700 bg-zinc-800 px-3 text-sm text-zinc-200 focus:outline-none focus:ring-1 focus:ring-zinc-500";
const inputClass = "h-8 text-sm bg-zinc-800 border-zinc-700 text-zinc-200";
const labelClass = "text-xs text-zinc-400 mb-1 block";
const iconBtn = "h-7 px-2 text-zinc-400 hover:bg-zinc-800";

// ---- Helpers ----

async function errorMessage(res: Response): Promise<string> {
  try {
    const body = await res.json();
    return body?.error?.message ?? body?.message ?? `${res.status}`;
  } catch {
    return `${res.status}`;
  }
}

/** ISO instant -> datetime-local value in the browser's zone. */
function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** datetime-local value -> ISO instant, or null when empty. */
function toIso(local: string): string | null {
  return local ? new Date(local).toISOString() : null;
}

function formatDate(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

function platformText(p: Platform): string {
  return p === "ALL" ? "All phones" : p === "ANDROID" ? "Android" : "iPhone";
}

function versionText(b: { min_version: string | null; max_version: string | null }): string {
  if (b.min_version && b.max_version) return `${b.min_version} up to ${b.max_version}`;
  if (b.max_version) return `Older than ${b.max_version}`;
  if (b.min_version) return `${b.min_version} and newer`;
  return "Every version";
}

function toForm(b: Banner, copy: boolean): Form {
  return {
    kind: b.kind,
    title: b.title,
    message: b.message,
    buttonLabel: b.button_label ?? "",
    buttonUrl: b.button_url ?? "",
    dismissible: b.dismissible,
    minVersion: b.min_version ?? "",
    maxVersion: b.max_version ?? "",
    platform: b.platform,
    startsAt: copy ? "" : toLocalInput(b.starts_at),
    endsAt: copy ? "" : toLocalInput(b.ends_at),
  };
}

// ---- Component ----

/** Notification → In-app banners: the list, and the modal to write or edit one. */
export default function BannersTab() {
  const [banners, setBanners] = useState<Banner[]>([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<View>("running");
  const [form, setForm] = useState<Form | null>(null);
  const [editing, setEditing] = useState<Banner | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  /** A draft waiting for the admin to say whether it goes first or after the live banners. */
  const [askOrder, setAskOrder] = useState<Banner | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await adminFetch(ADMIN_API.banners);
      if (!res.ok) throw new Error(await errorMessage(res));
      setBanners(await res.json());
    } catch (err) {
      toast.error(`Failed to load banners: ${err}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  /** Live and scheduled banners, in the order the app shows them. */
  const running = useMemo(
    () =>
      banners
        .filter((b) => b.state === "LIVE" || b.state === "SCHEDULED")
        .sort((a, b) => a.display_order - b.display_order || a.id - b.id),
    [banners],
  );
  const others = useMemo(
    () => banners.filter((b) => b.state === "DRAFT" || b.state === "ENDED"),
    [banners],
  );
  const rows = view === "running" ? running : others;

  function openNew() {
    setEditing(null);
    setForm({ ...EMPTY_FORM });
  }

  function openEdit(b: Banner) {
    setEditing(b);
    setForm(toForm(b, false));
  }

  function openCopy(b: Banner) {
    setEditing(null);
    setForm(toForm(b, true));
  }

  function closeForm() {
    setForm(null);
    setEditing(null);
  }

  /** Saves the form; returns the saved banner, or null on error. */
  async function save(): Promise<Banner | null> {
    if (!form) return null;
    const body = {
      kind: form.kind,
      title: form.title,
      message: form.message,
      button_label: form.buttonLabel || null,
      button_url: form.buttonUrl || null,
      dismissible: form.dismissible,
      min_version: form.minVersion || null,
      max_version: form.maxVersion || null,
      platform: form.platform,
      starts_at: toIso(form.startsAt),
      ends_at: toIso(form.endsAt),
    };
    const res = await adminFetch(editing ? ADMIN_API.banner(editing.id) : ADMIN_API.banners, {
      method: editing ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      toast.error(`Failed to save banner: ${await errorMessage(res)}`);
      return null;
    }
    return res.json();
  }

  async function handleSave(publishAfter: boolean) {
    if (!form || !form.title.trim() || !form.message.trim()) {
      toast.error("Title and message are required");
      return;
    }
    const wasEditing = editing !== null;
    setSaving(true);
    try {
      const saved = await save();
      if (!saved) return;
      closeForm();
      await load();
      if (publishAfter) startPublish(saved);
      else toast.success(wasEditing ? "Banner saved" : "Saved as a draft");
    } finally {
      setSaving(false);
    }
  }

  /** Publishes, first asking where it goes when other banners are live or scheduled. */
  function startPublish(b: Banner) {
    if (running.some((r) => r.id !== b.id)) {
      setAskOrder(b);
      return;
    }
    setConfirm({
      title: "Publish banner?",
      body: `"${b.title}" shows in the app ${b.starts_at ? "from " + formatDate(b.starts_at) : "now"}.`,
      action: "Publish",
      tone: "green",
      run: () => publish(b, false),
    });
  }

  async function publish(b: Banner, showFirst: boolean) {
    setAskOrder(null);
    setBusyId(b.id);
    try {
      const res = await adminFetch(ADMIN_API.bannerPublish(b.id), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ show_first: showFirst }),
      });
      if (!res.ok) throw new Error(await errorMessage(res));
      toast.success("Banner published");
      setView("running");
    } catch (err) {
      toast.error(`Failed to publish: ${err}`);
    } finally {
      setBusyId(null);
      await load();
    }
  }

  function askTurnOff(b: Banner) {
    setConfirm({
      title: "Turn off banner?",
      body: `"${b.title}" stops showing the next time the app refreshes. It moves to Drafts & Ended.`,
      action: "Turn off",
      tone: "red",
      run: () => run(b, ADMIN_API.bannerEnd(b.id), "POST", "Banner turned off"),
    });
  }

  function askDelete(b: Banner) {
    setConfirm({
      title: "Delete draft?",
      body: `"${b.title}" is deleted. This can't be undone.`,
      action: "Delete",
      tone: "red",
      run: () => run(b, ADMIN_API.banner(b.id), "DELETE", "Draft deleted"),
    });
  }

  async function run(b: Banner, url: string, method: string, done: string) {
    setBusyId(b.id);
    try {
      const res = await adminFetch(url, { method });
      if (!res.ok) throw new Error(await errorMessage(res));
      toast.success(done);
    } catch (err) {
      toast.error(`Failed: ${err}`);
    } finally {
      setBusyId(null);
      await load();
    }
  }

  async function move(index: number, delta: -1 | 1) {
    const ids = running.map((b) => b.id);
    const target = index + delta;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    try {
      const res = await adminFetch(ADMIN_API.bannerOrder, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      });
      if (!res.ok) throw new Error(await errorMessage(res));
      setBanners(await res.json());
    } catch (err) {
      toast.error(`Failed to change the order: ${err}`);
    }
  }

  return (
    <div className="px-4 py-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-3 mb-5">
        <h1 className="text-lg font-semibold text-zinc-200 mr-auto">
          {view === "running"
            ? `Live & Scheduled (${running.length})`
            : `Drafts & Ended (${others.length})`}
        </h1>

        {/* View toggle */}
        <div className="flex items-center gap-1 bg-zinc-800 rounded-lg p-1">
          <button
            onClick={() => setView("running")}
            className={`px-3 py-1 text-xs rounded-md transition ${
              view === "running" ? "bg-zinc-700 text-white" : "text-zinc-400 hover:text-white"
            }`}
          >
            Live & Scheduled
          </button>
          <button
            onClick={() => setView("others")}
            className={`px-3 py-1 text-xs rounded-md transition ${
              view === "others" ? "bg-zinc-700 text-white" : "text-zinc-400 hover:text-white"
            }`}
          >
            Drafts & Ended
          </button>
        </div>

        <Button onClick={openNew} size="sm" className="bg-zinc-700 hover:bg-zinc-600 text-white text-xs">
          <Plus className="w-3 h-3 mr-1" />
          Create Banner
        </Button>

        <Button onClick={() => load()} variant="ghost" size="sm" className="text-zinc-400">
          <RefreshCw className="w-4 h-4" />
        </Button>
      </div>

      {view === "running" && running.length > 1 && (
        <p className="text-xs text-zinc-500 mb-3">
          When more than one applies to a phone, the app shows the top one first; the next appears
          after the user closes it. Use the arrows to change the order.
        </p>
      )}

      {loading ? (
        <div className="flex flex-col items-center justify-center min-h-[60vh] gap-3">
          <Loader2 className="w-8 h-8 text-white animate-spin" />
          <p className="text-zinc-400 text-sm">Loading banners…</p>
        </div>
      ) : rows.length === 0 ? (
        <div className="flex flex-col items-center justify-center min-h-[60vh] gap-3">
          <Megaphone className="w-12 h-12 text-zinc-500" />
          <p className="text-zinc-400 font-medium">
            {view === "running" ? "No banner is live or scheduled" : "No drafts or ended banners yet"}
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-zinc-800">
          <table className="w-full text-sm text-left">
            <thead className="bg-zinc-900 text-zinc-400 text-xs uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3">Banner</th>
                <th className="px-4 py-3">Kind</th>
                <th className="px-4 py-3">Platform</th>
                <th className="px-4 py-3">App version</th>
                <th className="px-4 py-3">Starts</th>
                <th className="px-4 py-3">Ends</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Seen / Closed</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800">
              {rows.map((b, i) => {
                const busy = busyId === b.id;
                return (
                  <tr key={b.id} className="bg-zinc-950 hover:bg-zinc-900/60 transition">
                    {/* Banner */}
                    <td className="px-4 py-3 max-w-xs">
                      <p className="font-medium text-zinc-200 truncate">{b.title}</p>
                      <p className="text-xs text-zinc-500 line-clamp-2">{b.message}</p>
                      {!b.dismissible && (
                        <span className="mt-1 inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-medium bg-amber-500/15 text-amber-400">
                          Users can&apos;t close it
                        </span>
                      )}
                    </td>

                    {/* Kind */}
                    <td className="px-4 py-3">
                      <Badge variant="outline" className={`text-xs border-zinc-700 ${KIND_TEXT[b.kind]}`}>
                        {KINDS.find((k) => k.kind === b.kind)?.label}
                      </Badge>
                    </td>

                    <td className="px-4 py-3 whitespace-nowrap text-zinc-400">{platformText(b.platform)}</td>
                    <td className="px-4 py-3 whitespace-nowrap text-zinc-400">{versionText(b)}</td>
                    <td className="px-4 py-3 whitespace-nowrap text-zinc-400">
                      {b.starts_at ? formatDate(b.starts_at) : "When published"}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-zinc-400">
                      {b.ends_at ? formatDate(b.ends_at) : "—"}
                    </td>

                    {/* Status */}
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${STATE_STYLES[b.state]}`}>
                        {STATE_LABEL[b.state]}
                      </span>
                    </td>

                    {/* Seen / closed */}
                    <td className="px-4 py-3 whitespace-nowrap text-zinc-400">
                      {b.state === "DRAFT" ? "—" : `${b.seen_count} / ${b.dismissed_count}`}
                      {b.clicked_count > 0 && (
                        <span className="block text-xs text-zinc-500">{b.clicked_count} tapped</span>
                      )}
                    </td>

                    {/* Actions */}
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1">
                        {busy ? (
                          <Loader2 className="w-3 h-3 animate-spin text-zinc-400" />
                        ) : b.state === "DRAFT" ? (
                          <>
                            <Button size="sm" variant="ghost" onClick={() => openEdit(b)} title="Edit banner"
                              className={`${iconBtn} hover:text-blue-400`}>
                              <Pencil className="w-3 h-3" />
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => askDelete(b)} title="Delete draft"
                              className={`${iconBtn} hover:text-red-400`}>
                              <Trash2 className="w-3 h-3" />
                            </Button>
                            <Button size="sm" onClick={() => startPublish(b)}
                              className="h-7 px-3 bg-emerald-700 hover:bg-emerald-600 text-white text-xs">
                              <Send className="w-3 h-3" />
                              <span className="ml-1">Publish</span>
                            </Button>
                          </>
                        ) : b.state === "ENDED" ? (
                          <Button size="sm" variant="ghost" onClick={() => openCopy(b)} title="Use again as a new draft"
                            className={`${iconBtn} hover:text-blue-400 text-xs`}>
                            <Copy className="w-3 h-3" />
                            <span className="ml-1">Use again</span>
                          </Button>
                        ) : (
                          <>
                            <Button size="sm" variant="ghost" onClick={() => move(i, -1)} disabled={i === 0}
                              title="Show earlier" className={`${iconBtn} hover:text-white`}>
                              <ArrowUp className="w-3 h-3" />
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => move(i, 1)} disabled={i === running.length - 1}
                              title="Show later" className={`${iconBtn} hover:text-white`}>
                              <ArrowDown className="w-3 h-3" />
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => openEdit(b)} title="Edit banner"
                              className={`${iconBtn} hover:text-blue-400`}>
                              <Pencil className="w-3 h-3" />
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => askTurnOff(b)}
                              className="h-7 px-3 text-zinc-400 hover:text-red-400 hover:bg-zinc-800 text-xs">
                              <Power className="w-3 h-3" />
                              <span className="ml-1">Turn off</span>
                            </Button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* ── Create / edit modal ── */}
      {form && (
        <BannerFormModal
          form={form}
          setForm={setForm}
          editing={editing}
          saving={saving}
          onCancel={closeForm}
          onSave={handleSave}
        />
      )}

      {/* ── Confirmation ── */}
      {confirm && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl w-full max-w-sm p-6">
            <h2 className="text-base font-semibold text-zinc-200 mb-2">{confirm.title}</h2>
            <p className="text-sm text-zinc-400 mb-5">{confirm.body}</p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setConfirm(null)} className="text-zinc-400">
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  confirm.run();
                  setConfirm(null);
                }}
                className={confirm.tone === "green"
                  ? "bg-emerald-700 hover:bg-emerald-600 text-white"
                  : "bg-red-700 hover:bg-red-600 text-white"}
              >
                {confirm.action}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ── Which banner first ── */}
      {askOrder && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl w-full max-w-md p-6">
            <h2 className="text-base font-semibold text-zinc-200 mb-2">Which banner should users see first?</h2>
            <p className="text-sm text-zinc-400 mb-3">
              {running.length === 1 ? "This banner is" : "These banners are"} already live or scheduled. The
              app shows one at a time; the next appears after the user closes the first.
            </p>
            <ul className="space-y-1.5 mb-3">
              {running.map((r) => (
                <li key={r.id} className="flex items-center gap-2 text-sm text-zinc-300">
                  <Badge variant="outline" className={`text-xs border-zinc-700 ${KIND_TEXT[r.kind]}`}>
                    {KINDS.find((k) => k.kind === r.kind)?.label}
                  </Badge>
                  <span className="truncate">{r.title}</span>
                </li>
              ))}
            </ul>
            <p className="text-xs text-zinc-500 mb-5">
              New: <span className="text-zinc-300">{askOrder.title}</span>
            </p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setAskOrder(null)} className="text-zinc-400">
                Cancel
              </Button>
              <Button type="button" size="sm" onClick={() => publish(askOrder, false)}
                className="bg-zinc-700 hover:bg-zinc-600 text-white">
                Show after them
              </Button>
              <Button type="button" size="sm" onClick={() => publish(askOrder, true)}
                className="bg-emerald-700 hover:bg-emerald-600 text-white">
                Show this first
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Create / edit modal ───────────────────────────────────────────────────────

function BannerFormModal({
  form,
  setForm,
  editing,
  saving,
  onCancel,
  onSave,
}: {
  form: Form;
  setForm: (f: Form) => void;
  editing: Banner | null;
  saving: boolean;
  onCancel: () => void;
  onSave: (publishAfter: boolean) => void;
}) {
  const [reach, setReach] = useState<Reach | null>(null);
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm({ ...form, [key]: value });

  // Reach estimate, refreshed as the audience changes.
  useEffect(() => {
    let cancelled = false;
    const t = setTimeout(async () => {
      try {
        const res = await adminFetch(
          ADMIN_API.bannerReach({ minVersion: form.minVersion, maxVersion: form.maxVersion, platform: form.platform }),
        );
        if (res.ok && !cancelled) setReach(await res.json());
      } catch {
        // no estimate
      }
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [form.minVersion, form.maxVersion, form.platform]);

  const canPublish = editing === null || editing.state === "DRAFT";

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl w-full max-w-3xl p-6 my-auto">
        <h2 className="text-base font-semibold text-zinc-200 mb-4">{editing ? "Edit Banner" : "Create Banner"}</h2>

        <div className="grid gap-6 md:grid-cols-[1fr_260px]">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onSave(false);
            }}
            className="space-y-3"
          >
            <div>
              <label className={labelClass}>Kind *</label>
              <div className="flex flex-wrap gap-2">
                {KINDS.map((k) => (
                  <button
                    key={k.kind}
                    type="button"
                    // Alerts default to "can't close"; the others to "can close".
                    onClick={() => setForm({ ...form, kind: k.kind, dismissible: k.kind !== "ALERT" })}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                      form.kind === k.kind
                        ? "bg-emerald-700 border-emerald-600 text-white"
                        : "bg-zinc-800 border-zinc-700 text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    {k.label}
                  </button>
                ))}
              </div>
              <p className="text-xs text-zinc-500 mt-1.5">{KINDS.find((k) => k.kind === form.kind)?.hint}</p>
            </div>

            <div>
              <label className={labelClass}>Title *</label>
              <Input required maxLength={80} value={form.title} onChange={(e) => set("title", e.target.value)}
                placeholder="e.g. New version available" className={inputClass} />
            </div>

            <div>
              <label className={labelClass}>Message *</label>
              <textarea required rows={3} maxLength={300} value={form.message}
                onChange={(e) => set("message", e.target.value)}
                placeholder="e.g. Update to 1.0.24 for karma history and faster maps."
                className="w-full rounded-md border border-zinc-700 bg-zinc-800 px-3 py-2 text-sm text-zinc-200 focus:outline-none focus:ring-1 focus:ring-zinc-500" />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>Button text</label>
                <Input maxLength={30} value={form.buttonLabel} onChange={(e) => set("buttonLabel", e.target.value)}
                  placeholder={form.kind === "UPDATE" ? "Update now" : "Optional"} className={inputClass} />
              </div>
              <div>
                <label className={labelClass}>Button link</label>
                <Input type="url" value={form.buttonUrl} onChange={(e) => set("buttonUrl", e.target.value)}
                  placeholder={form.kind === "UPDATE" ? "Empty = store page" : "https://…"} className={inputClass} />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className={labelClass}>Versions older than</label>
                <Input value={form.maxVersion} onChange={(e) => set("maxVersion", e.target.value)}
                  placeholder={reach?.latest_version ? `e.g. ${reach.latest_version}` : "Any"} className={inputClass} />
              </div>
              <div>
                <label className={labelClass}>From version</label>
                <Input value={form.minVersion} onChange={(e) => set("minVersion", e.target.value)}
                  placeholder="Any" className={inputClass} />
              </div>
              <div>
                <label className={labelClass}>Platform</label>
                <select value={form.platform} onChange={(e) => set("platform", e.target.value as Platform)}
                  className={fieldClass}>
                  <option value="ALL">All phones</option>
                  <option value="ANDROID">Android</option>
                  <option value="IOS">iPhone</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>Start time</label>
                <input type="datetime-local" value={form.startsAt} onChange={(e) => set("startsAt", e.target.value)}
                  className={fieldClass} />
                <p className="text-[11px] text-zinc-500 mt-1">Empty = when published</p>
              </div>
              <div>
                <label className={labelClass}>End time</label>
                <input type="datetime-local" value={form.endsAt} onChange={(e) => set("endsAt", e.target.value)}
                  className={fieldClass} />
                <p className="text-[11px] text-zinc-500 mt-1">Empty = until turned off</p>
              </div>
            </div>

            <label className="flex items-center gap-2 text-sm text-zinc-300">
              <input type="checkbox" checked={form.dismissible} onChange={(e) => set("dismissible", e.target.checked)}
                className="h-4 w-4 accent-emerald-600 cursor-pointer" />
              Users can close it
            </label>

            <p className="text-xs text-zinc-500">
              {reach
                ? `Reaches about ${reach.users} of ${reach.total_users} users (from the app version each phone last reported).`
                : "Working out how many users this reaches…"}
            </p>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" size="sm" onClick={onCancel} className="text-zinc-400">
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={saving}
                className={editing ? "bg-blue-700 hover:bg-blue-600 text-white" : "bg-zinc-700 hover:bg-zinc-600 text-white"}>
                {saving && <Loader2 className="w-3 h-3 animate-spin mr-1" />}
                {editing ? "Save" : "Save Draft"}
              </Button>
              {canPublish && (
                <Button type="button" size="sm" disabled={saving} onClick={() => onSave(true)}
                  className="bg-emerald-700 hover:bg-emerald-600 text-white">
                  {saving ? <Loader2 className="w-3 h-3 animate-spin mr-1" /> : <Send className="w-3 h-3 mr-1" />}
                  Save & Publish
                </Button>
              )}
            </div>
          </form>

          <BannerPreview form={form} />
        </div>
      </div>
    </div>
  );
}

/** How the banner looks in the app, under the header. */
function BannerPreview({ form }: { form: Form }) {
  const p = PREVIEW[form.kind];
  const Icon = p.Icon;
  return (
    <div>
      <label className={labelClass}>Preview in the app</label>
      <div className="rounded-[24px] border border-zinc-700 bg-zinc-800 p-2">
        <div className="rounded-[18px] overflow-hidden bg-gray-50" style={{ fontFamily: "Nunito, Montserrat, sans-serif" }}>
          <div className="h-10 bg-white border-b border-gray-200 flex items-center px-3 text-sm text-gray-900">
            #local
          </div>
          <div className="p-2.5">
            <div className="rounded-xl border p-2.5 flex gap-2" style={{ background: p.bg, borderColor: p.border }}>
              <Icon className="w-4 h-4 shrink-0 mt-0.5" style={{ color: p.fg }} />
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-bold text-gray-900 break-words">{form.title || "Title"}</p>
                <p className="text-xs text-gray-700 mt-0.5 break-words">{form.message || "Message"}</p>
                {(form.buttonLabel || form.kind === "UPDATE") && (
                  <span className="inline-block mt-2 rounded-lg px-2.5 py-1 text-xs font-semibold text-white"
                    style={{ background: p.fg }}>
                    {form.buttonLabel || "Update now"}
                  </span>
                )}
              </div>
              {form.dismissible && <X className="w-3.5 h-3.5 text-gray-500 shrink-0" />}
            </div>
            <div className="mt-2.5 space-y-2">
              <div className="h-14 rounded-xl bg-white border border-gray-200" />
              <div className="h-14 rounded-xl bg-white border border-gray-200" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
