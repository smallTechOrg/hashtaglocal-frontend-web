"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { adminFetch } from "../lib/api";
import { ADMIN_API } from "../lib/constants";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertTriangle,
  CircleAlert,
  Info,
  Loader2,
  Megaphone,
  Pencil,
  PlayCircle,
  Plus,
  Power,
  RefreshCw,
  Smartphone,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";

// ---- Types (snake_case, as the backend sends them) ----

type Kind = "UPDATE" | "INFO" | "WARNING" | "ALERT";
type Platform = "ALL" | "ANDROID" | "IOS";
type State = "OFF" | "SCHEDULED" | "LIVE" | "ENDED";

interface Banner {
  id: number;
  kind: Kind;
  title: string;
  message: string;
  show_update_button: boolean;
  button_label: string | null;
  dismissible: boolean;
  min_version: string | null;
  max_version: string | null;
  platform: Platform;
  starts_at: string | null;
  ends_at: string | null;
  /** Only one banner is active at a time. */
  is_active: boolean;
  state: State;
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
  showUpdateButton: boolean;
  buttonLabel: string;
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
  showUpdateButton: false,
  buttonLabel: "",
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
  ENDED: "bg-amber-700 text-white",
  OFF: "bg-zinc-800 text-zinc-400",
};

/** A banner whose start time is ahead and is waiting for it (not active yet). */
function isWaiting(b: Banner): boolean {
  return b.state === "SCHEDULED" && !b.is_active;
}

/** Turning this banner on makes it wait, because its start time is still ahead. */
function startsLater(b: Banner): boolean {
  return !!b.starts_at && new Date(b.starts_at) > new Date();
}

const STATE_LABEL: Record<State, string> = {
  LIVE: "LIVE",
  SCHEDULED: "SCHEDULED",
  ENDED: "ACTIVE, ENDED",
  OFF: "OFF",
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

function toForm(b: Banner): Form {
  return {
    kind: b.kind,
    title: b.title,
    message: b.message,
    showUpdateButton: b.show_update_button,
    buttonLabel: b.button_label ?? "",
    dismissible: b.dismissible,
    minVersion: b.min_version ?? "",
    maxVersion: b.max_version ?? "",
    platform: b.platform,
    startsAt: toLocalInput(b.starts_at),
    endsAt: toLocalInput(b.ends_at),
  };
}

// ---- Component ----

/**
 * Notification → In-app banners: every banner, the active one first, and the modal to write or
 * edit one. Only one banner is active at a time: making one active turns the other off.
 */
export default function BannersTab() {
  const [banners, setBanners] = useState<Banner[]>([]);
  const [loading, setLoading] = useState(true);
  /** Why the last load failed, or null. A failed load must not look like an empty list. */
  const [loadError, setLoadError] = useState<string | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [editing, setEditing] = useState<Banner | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await adminFetch(ADMIN_API.banners);
      if (!res.ok) throw new Error(await errorMessage(res));
      setBanners(await res.json());
      setLoadError(null);
    } catch (err) {
      setLoadError(String(err));
      toast.error(`Failed to load banners: ${err}`);
    } finally {
      setLoading(false);
    }
  }, []);

  function retry() {
    setLoading(true);
    load();
  }

  useEffect(() => {
    load();
  }, [load]);

  const activeBanner = useMemo(() => banners.find((b) => b.is_active) ?? null, [banners]);
  /** The one banner waiting for its start time, if any (the active banner keeps showing until then). */
  const waitingBanner = useMemo(() => banners.find(isWaiting) ?? null, [banners]);
  /** The active banner first, then the waiting one, then the rest newest first (as the backend sends them). */
  const rows = useMemo(() => {
    const top = [activeBanner, waitingBanner].filter((b): b is Banner => b !== null);
    return [...top, ...banners.filter((b) => !top.some((t) => t.id === b.id))];
  }, [banners, activeBanner, waitingBanner],
  );

  function openNew() {
    setEditing(null);
    setForm({ ...EMPTY_FORM });
  }

  function openEdit(b: Banner) {
    setEditing(b);
    setForm(toForm(b));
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
      show_update_button: form.showUpdateButton,
      button_label: form.showUpdateButton ? form.buttonLabel || null : null,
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

  async function handleSave(activateAfter: boolean) {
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
      if (activateAfter) askActivate(saved);
      else toast.success(wasEditing ? "Banner saved" : "Banner saved, turned off");
    } finally {
      setSaving(false);
    }
  }

  /**
   * Turns a banner on. With a start time ahead it waits and the active banner keeps showing until
   * then; otherwise it replaces the active banner now.
   */
  function askActivate(b: Banner) {
    const replaces = activeBanner && activeBanner.id !== b.id ? activeBanner : null;
    if (startsLater(b)) {
      const replacesWaiting = waitingBanner && waitingBanner.id !== b.id ? waitingBanner : null;
      const when = formatDate(b.starts_at!);
      setConfirm({
        title: "Schedule this banner?",
        body:
          (replaces
            ? `"${replaces.title}" keeps showing until ${when}, then "${b.title}" replaces it.`
            : `"${b.title}" starts showing in the app on ${when}.`) +
          (replacesWaiting ? ` Only one banner can wait, so the scheduled "${replacesWaiting.title}" is cancelled.` : ""),
        action: "Schedule",
        tone: "green",
        run: () => run(b, ADMIN_API.bannerActivate(b.id), "POST", "Banner scheduled"),
      });
      return;
    }
    setConfirm({
      title: "Make this the active banner?",
      body: replaces
        ? `"${b.title}" shows in the app now. Only one banner is active at a time, so "${replaces.title}" is turned off.`
        : `"${b.title}" shows in the app now.`,
      action: replaces ? "Replace" : "Make active",
      tone: "green",
      run: () => run(b, ADMIN_API.bannerActivate(b.id), "POST", "Banner is now active"),
    });
  }

  function askCancelSchedule(b: Banner) {
    setConfirm({
      title: "Cancel the schedule?",
      body: `"${b.title}" will not start on ${formatDate(b.starts_at!)}. The banner is turned off; the active banner is not affected.`,
      action: "Cancel schedule",
      tone: "red",
      run: () => run(b, ADMIN_API.bannerDeactivate(b.id), "POST", "Schedule cancelled"),
    });
  }

  function askTurnOff(b: Banner) {
    setConfirm({
      title: "Turn off banner?",
      body:
        `"${b.title}" stops showing the next time the app refreshes. Turning it on again shows it to everyone again, including people who closed it. ` +
        (waitingBanner && waitingBanner.id !== b.id
          ? `"${waitingBanner.title}" is still scheduled and starts showing on ${formatDate(waitingBanner.starts_at!)}.`
          : "No banner is active until you make one active."),
      action: "Turn off",
      tone: "red",
      run: () => run(b, ADMIN_API.bannerDeactivate(b.id), "POST", "Banner turned off"),
    });
  }

  function askDelete(b: Banner) {
    setConfirm({
      title: "Delete banner?",
      body: `"${b.title}" is deleted. This can't be undone.`,
      action: "Delete",
      tone: "red",
      run: () => run(b, ADMIN_API.banner(b.id), "DELETE", "Banner deleted"),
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

  return (
    <div className="px-4 py-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-3 mb-2">
        <h1 className="text-lg font-semibold text-zinc-200 mr-auto">Banners{loadError && banners.length === 0 ? "" : ` (${banners.length})`}
        </h1>

        <Button onClick={openNew} size="sm" className="bg-zinc-700 hover:bg-zinc-600 text-white text-xs">
          <Plus className="w-3 h-3 mr-1" />
          Create Banner
        </Button>

        <Button onClick={() => load()} variant="ghost" size="sm" className="text-zinc-400">
          <RefreshCw className="w-4 h-4" />
        </Button>
      </div>

      <p className="text-xs text-zinc-500 mb-4">
        Only one banner is active at a time. Making another banner active turns the current one off. A banner with a
        start time ahead waits instead, and the active banner keeps showing until then (one banner can wait at a time).
      </p>

      {loadError && banners.length > 0 && (
        <div className="mb-3 flex items-center gap-3 rounded-md border border-red-900 bg-red-950/30 px-3 py-2 text-xs text-red-300">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span className="mr-auto">Couldn&apos;t refresh the list, so this may be out of date. {loadError}</span>
          <Button onClick={retry} size="sm" variant="ghost" className="h-6 text-red-300 hover:text-red-200">
            Retry
          </Button>
        </div>
      )}

      {loading ? (
        <div className="flex flex-col items-center justify-center min-h-[60vh] gap-3">
          <Loader2 className="w-8 h-8 text-white animate-spin" />
          <p className="text-zinc-400 text-sm">Loading banners…</p>
        </div>
      ) : loadError && rows.length === 0 ? (
        <div className="flex flex-col items-center justify-center min-h-[60vh] gap-3">
          <AlertTriangle className="w-12 h-12 text-red-400" />
          <p className="text-zinc-300 font-medium">Couldn&apos;t load banners</p>
          <p className="text-zinc-500 text-xs max-w-md text-center break-words">{loadError}</p>
          <Button onClick={retry} size="sm" className="bg-zinc-700 hover:bg-zinc-600 text-white text-xs">
            <RefreshCw className="w-3 h-3 mr-1" />
            Retry
          </Button>
        </div>
      ) : rows.length === 0 ? (
        <div className="flex flex-col items-center justify-center min-h-[60vh] gap-3">
          <Megaphone className="w-12 h-12 text-zinc-500" />
          <p className="text-zinc-400 font-medium">No banners yet</p>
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
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800">
              {rows.map((b) => {
                const busy = busyId === b.id;
                return (
                  <tr
                    key={b.id}
                    className={`transition ${b.state === "LIVE" ? "bg-emerald-950/30 hover:bg-emerald-950/50" : isWaiting(b) ? "bg-blue-950/30 hover:bg-blue-950/50" : "bg-zinc-950 hover:bg-zinc-900/60"}`}
                  >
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
                      {b.starts_at ? formatDate(b.starts_at) : "When made active"}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-zinc-400">
                      {b.ends_at ? formatDate(b.ends_at) : "—"}
                    </td>

                    {/* Status */}
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium whitespace-nowrap ${STATE_STYLES[b.state]}`}>
                        {STATE_LABEL[b.state]}
                      </span>
                    </td>

                    {/* Actions */}
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1">
                        {busy ? (
                          <Loader2 className="w-3 h-3 animate-spin text-zinc-400" />
                        ) : (
                          <>
                            <Button size="sm" variant="ghost" onClick={() => openEdit(b)} title="Edit banner"
                              className={`${iconBtn} hover:text-blue-400`}>
                              <Pencil className="w-3 h-3" />
                            </Button>
                            {b.is_active ? (
                              <Button size="sm" variant="ghost" onClick={() => askTurnOff(b)}
                                className="h-7 px-3 text-zinc-400 hover:text-red-400 hover:bg-zinc-800 text-xs">
                                <Power className="w-3 h-3" />
                                <span className="ml-1">Turn off</span>
                              </Button>
                            ) : isWaiting(b) ? (
                              <Button size="sm" variant="ghost" onClick={() => askCancelSchedule(b)}
                                className="h-7 px-3 text-zinc-400 hover:text-red-400 hover:bg-zinc-800 text-xs">
                                <Power className="w-3 h-3" />
                                <span className="ml-1">Cancel schedule</span>
                              </Button>
                            ) : (
                              <>
                                <Button size="sm" variant="ghost" onClick={() => askDelete(b)} title="Delete banner"
                                  className={`${iconBtn} hover:text-red-400`}>
                                  <Trash2 className="w-3 h-3" />
                                </Button>
                                <Button size="sm" onClick={() => askActivate(b)}
                                  className="h-7 px-3 bg-emerald-700 hover:bg-emerald-600 text-white text-xs">
                                  <PlayCircle className="w-3 h-3" />
                                  <span className="ml-1">{startsLater(b) ? "Schedule" : "Make active"}</span>
                                </Button>
                              </>
                            )}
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
  onSave: (activateAfter: boolean) => void;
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

  const canActivate = editing === null || (!editing.is_active && !isWaiting(editing));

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

            <div>
              <label className="flex items-center gap-2 text-sm text-zinc-300">
                <input type="checkbox" checked={form.showUpdateButton}
                  onChange={(e) => set("showUpdateButton", e.target.checked)} />
                Show an Update button
              </label>
              <p className="text-[11px] text-zinc-500 mt-1">
                The button opens the Play Store or App Store page.
              </p>
              {form.showUpdateButton && (
                <div className="mt-2">
                  <label className={labelClass}>Button text</label>
                  <Input maxLength={30} value={form.buttonLabel} onChange={(e) => set("buttonLabel", e.target.value)}
                    placeholder="Update now" className={inputClass} />
                </div>
              )}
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
                <p className="text-[11px] text-zinc-500 mt-1">Empty = when made active</p>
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
                {editing ? "Save" : "Save, turned off"}
              </Button>
              {canActivate && (
                <Button type="button" size="sm" disabled={saving} onClick={() => onSave(true)}
                  className="bg-emerald-700 hover:bg-emerald-600 text-white">
                  {saving ? <Loader2 className="w-3 h-3 animate-spin mr-1" /> : <PlayCircle className="w-3 h-3 mr-1" />}
                  Save & Make active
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
                {form.showUpdateButton && (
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
