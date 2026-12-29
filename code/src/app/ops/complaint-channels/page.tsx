"use client";

import { useCallback, useEffect, useState } from "react";
import { adminFetch } from "../lib/api";
import { ADMIN_API } from "../lib/constants";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ExternalLink, Loader2, MessageCircle, Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";

// ---- Types (snake_case, as the backend sends them) ----

type Platform = "WHATSAPP" | "TWITTER" | "EMAIL";

interface Channel {
  id: number;
  locality_id: number;
  locality_hashtag: string;
  locality_name: string;
  authority: string;
  platform: Platform;
  address: string;
  /** Empty = every issue type. */
  issue_types: string[];
  active: boolean;
  created_at: string | null;
  updated_at: string | null;
}

interface Form {
  localityHashtag: string;
  authority: string;
  platform: Platform;
  address: string;
  issueTypes: string[];
  active: boolean;
}

const EMPTY_FORM: Form = {
  localityHashtag: "",
  authority: "",
  platform: "WHATSAPP",
  address: "",
  issueTypes: [],
  active: true,
};

const PLATFORMS: { value: Platform; label: string; placeholder: string; hint: string }[] = [
  {
    value: "WHATSAPP",
    label: "WhatsApp",
    placeholder: "e.g. 96899 00002",
    hint: "An Indian mobile number: 10 digits starting with 6, 7, 8 or 9, with or without +91. Spaces and dashes are fine.",
  },
  {
    value: "TWITTER",
    label: "X (Twitter)",
    placeholder: "e.g. @PMCPune",
    hint: "The handle. The app doesn't offer X yet; channels saved now will be ready when it does.",
  },
  {
    value: "EMAIL",
    label: "Email",
    placeholder: "e.g. complaints@city.gov.in",
    hint: "The app doesn't offer email yet; channels saved now will be ready when it does.",
  },
];

/** Same ids and order as the app's issue types. */
const ISSUE_TYPES: { id: string; label: string }[] = [
  { id: "POTHOLE", label: "Potholes" },
  { id: "WASTE", label: "Waste" },
  { id: "FOOTPATH", label: "Footpath" },
  { id: "POLLUTION", label: "Pollution" },
  { id: "HYGIENE", label: "Hygiene" },
  { id: "SAFETY", label: "Safety" },
  { id: "OTHER", label: "Other" },
];

const inputClass = "h-8 text-sm bg-zinc-800 border-zinc-700 text-zinc-200";
const labelClass = "text-xs text-zinc-400 mb-1 block";
const iconBtn = "h-7 px-2 text-zinc-400 hover:bg-zinc-800";

// ---- Helpers ----

/** The backend's reason: {"message"} here, or the global {"error": {"message", "errors": [...]}}. */
async function errorMessage(res: Response): Promise<string> {
  try {
    const body = await res.json();
    const fields: string[] = (body?.error?.errors ?? [])
      .map((e: { message?: string }) => e?.message)
      .filter(Boolean);
    if (fields.length > 0) return fields.join("; ");
    return body?.message ?? body?.error?.message ?? `${res.status}`;
  } catch {
    return `${res.status}`;
  }
}

/** A failed request that never got an answer (offline, session expired). */
function thrownMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * The number as the backend will save it (919689900002), or null when it isn't an Indian mobile
 * number. Same rule as the backend: drops 00 or a domestic 0 in front and a 0 after +91, adds 91
 * to 10 digits, then needs 91 and 10 digits starting with 6 to 9. That refuses toll-free 1800
 * numbers (wa.me would open them as US numbers), other countries and landlines.
 */
function whatsAppNumber(raw: string): string | null {
  let digits = raw.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  if (digits.length === 13 && digits.startsWith("910")) digits = "91" + digits.slice(3);
  if (digits.length === 10) digits = "91" + digits;
  return /^91[6-9]\d{9}$/.test(digits) ? digits : null;
}

/** 919689900002 -> +91 96899 00002; @handle for X. */
function displayAddress(c: Pick<Channel, "platform" | "address">): string {
  if (c.platform === "TWITTER") return `@${c.address}`;
  if (c.platform === "WHATSAPP" && /^91\d{10}$/.test(c.address)) {
    return `+91 ${c.address.slice(2, 7)} ${c.address.slice(7)}`;
  }
  return c.platform === "WHATSAPP" ? `+${c.address}` : c.address;
}

/** Where Ops can check a channel answers. */
function testLink(c: Pick<Channel, "platform" | "address">): string | null {
  if (c.platform === "WHATSAPP") return `https://wa.me/${c.address}`;
  if (c.platform === "TWITTER") return `https://x.com/${c.address}`;
  return null;
}

function platformLabel(p: Platform): string {
  return PLATFORMS.find((x) => x.value === p)?.label ?? p;
}

function toInput(form: Form) {
  return {
    locality_hashtag: form.localityHashtag.trim(),
    authority: form.authority.trim(),
    platform: form.platform,
    address: form.address.trim(),
    issue_types: form.issueTypes,
    active: form.active,
  };
}

function toForm(c: Channel): Form {
  return {
    localityHashtag: c.locality_hashtag,
    authority: c.authority,
    platform: c.platform,
    address: c.platform === "TWITTER" ? `@${c.address}` : c.address,
    issueTypes: c.issue_types,
    active: c.active,
  };
}

// ---- Page ----

export default function ComplaintChannelsPage() {
  const [channels, setChannels] = useState<Channel[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [form, setForm] = useState<Form | null>(null);
  const [editing, setEditing] = useState<Channel | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [deleting, setDeleting] = useState<Channel | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminFetch(ADMIN_API.complaintChannels, { signal });
      if (!res.ok) throw new Error(await errorMessage(res));
      setChannels(await res.json());
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      const message = err instanceof Error ? err.message : String(err);
      setError(message);
      toast.error(`Couldn't load complaint channels: ${message}`);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load, reloadKey]);

  function openNew() {
    setEditing(null);
    setForm(EMPTY_FORM);
  }

  function openEdit(c: Channel) {
    setEditing(c);
    setForm(toForm(c));
  }

  function closeForm() {
    setForm(null);
    setEditing(null);
  }

  async function handleSave() {
    if (!form) return;
    if (form.platform === "WHATSAPP" && !whatsAppNumber(form.address)) {
      toast.error("Couldn't save: the WhatsApp number must be an Indian mobile number");
      return;
    }
    setSaving(true);
    try {
      const res = await adminFetch(
        editing ? ADMIN_API.complaintChannel(editing.id) : ADMIN_API.complaintChannels,
        {
          method: editing ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(toInput(form)),
        },
      );
      if (!res.ok) {
        toast.error(`Couldn't save: ${await errorMessage(res)}`);
        return;
      }
      toast.success(editing ? "Channel saved" : "Channel added");
      closeForm();
      setReloadKey((k) => k + 1);
    } catch (err: unknown) {
      toast.error(`Couldn't save: ${thrownMessage(err)}`);
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(c: Channel) {
    setBusyId(c.id);
    try {
      const res = await adminFetch(ADMIN_API.complaintChannel(c.id), {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(toInput({ ...toForm(c), active: !c.active })),
      });
      if (!res.ok) {
        toast.error(`Couldn't change it: ${await errorMessage(res)}`);
        return;
      }
      const saved: Channel = await res.json();
      setChannels((list) => list.map((x) => (x.id === saved.id ? saved : x)));
      toast.success(saved.active ? "The app offers it again" : "The app no longer offers it");
    } catch (err: unknown) {
      toast.error(`Couldn't change it: ${thrownMessage(err)}`);
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(c: Channel) {
    setBusyId(c.id);
    try {
      const res = await adminFetch(ADMIN_API.complaintChannel(c.id), { method: "DELETE" });
      if (!res.ok) {
        toast.error(`Couldn't delete: ${await errorMessage(res)}`);
        return;
      }
      setChannels((list) => list.filter((x) => x.id !== c.id));
      toast.success("Channel deleted");
    } catch (err: unknown) {
      toast.error(`Couldn't delete: ${thrownMessage(err)}`);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="p-4 space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-lg font-semibold text-zinc-200 flex items-center gap-2">
          <MessageCircle className="w-5 h-5" /> Complaint channels
        </h1>
        <Button onClick={openNew} size="sm" className="bg-emerald-700 hover:bg-emerald-600 text-white text-xs">
          <Plus className="w-4 h-4" /> Add channel
        </Button>
        <Button onClick={() => setReloadKey((k) => k + 1)} variant="ghost" size="sm" className="text-zinc-400">
          <RefreshCw className="w-4 h-4" />
        </Button>
        <span className="ml-auto text-xs text-zinc-500">
          {channels.length} {channels.length === 1 ? "channel" : "channels"}
        </span>
      </div>

      <p className="text-sm text-zinc-500 max-w-3xl">
        Where each locality takes complaints. On an open issue in that locality, the app shows{" "}
        <span className="text-zinc-300">Escalate on WhatsApp</span>, which opens a chat with this number and
        the report typed in. A channel limited to some issue types is used for those types ahead of the
        locality&apos;s general one. Turn a channel off to stop the app offering it.
      </p>

      {loading ? (
        <div className="flex flex-col items-center justify-center min-h-[50vh] gap-3">
          <Loader2 className="w-8 h-8 text-white animate-spin" />
          <p className="text-zinc-400 text-sm">Loading complaint channels…</p>
        </div>
      ) : error ? (
        <div className="flex flex-col items-center justify-center min-h-[50vh] gap-3">
          <MessageCircle className="w-12 h-12 text-red-400" />
          <p className="text-zinc-300 font-medium">Couldn&apos;t load the complaint channels</p>
          <p className="text-zinc-500 text-sm">{error}</p>
          <Button onClick={() => setReloadKey((k) => k + 1)} size="sm" className="bg-zinc-700 hover:bg-zinc-600 text-white text-xs">
            Retry
          </Button>
        </div>
      ) : channels.length === 0 ? (
        <div className="flex flex-col items-center justify-center min-h-[50vh] gap-3">
          <MessageCircle className="w-12 h-12 text-zinc-500" />
          <p className="text-zinc-400 font-medium">No complaint channels yet</p>
          <Button onClick={openNew} size="sm" className="bg-emerald-700 hover:bg-emerald-600 text-white text-xs">
            <Plus className="w-4 h-4" /> Add channel
          </Button>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-zinc-800">
          <table className="w-full text-sm text-left">
            <thead className="bg-zinc-900 text-zinc-400 text-xs uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3">Locality</th>
                <th className="px-4 py-3">Authority</th>
                <th className="px-4 py-3">Platform</th>
                <th className="px-4 py-3">Number / handle</th>
                <th className="px-4 py-3">Issue types</th>
                <th className="px-4 py-3">In the app</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800">
              {channels.map((c) => {
                const link = testLink(c);
                return (
                  <tr key={c.id} className={`bg-zinc-950 hover:bg-zinc-900/60 transition ${c.active ? "" : "opacity-60"}`}>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="text-zinc-200">{c.locality_name}</span>
                      <p className="text-xs text-zinc-600">{c.locality_hashtag}</p>
                    </td>
                    <td className="px-4 py-3 text-zinc-300">{c.authority}</td>
                    <td className="px-4 py-3 whitespace-nowrap text-zinc-400">{platformLabel(c.platform)}</td>
                    <td className="px-4 py-3 whitespace-nowrap text-zinc-200 font-mono text-xs">
                      {displayAddress(c)}
                      {link && (
                        <a href={link} target="_blank" rel="noopener noreferrer" title="Open it to check it answers"
                          className="inline-flex ml-2 text-zinc-500 hover:text-zinc-300 align-middle">
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {c.issue_types.length === 0 ? (
                        <span className="text-zinc-500">All types</span>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {c.issue_types.map((t) => (
                            <span key={t} className="px-2 py-0.5 rounded bg-zinc-800 text-xs text-zinc-300">
                              {ISSUE_TYPES.find((x) => x.id === t)?.label ?? t}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={c.active}
                        aria-label={c.active ? "Offered in the app; turn off" : "Not offered; turn on"}
                        disabled={busyId === c.id}
                        onClick={() => toggleActive(c)}
                        className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors disabled:opacity-50 ${
                          c.active ? "bg-emerald-600" : "bg-zinc-700"
                        }`}
                      >
                        <span className={`inline-block h-4 w-4 rounded-full bg-white transition-transform ${c.active ? "translate-x-4" : "translate-x-0.5"}`} />
                      </button>
                      <span className="ml-2 text-xs text-zinc-500">{c.active ? "On" : "Off"}</span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-right">
                      <Button size="sm" variant="ghost" onClick={() => openEdit(c)} title="Edit" className={iconBtn}>
                        <Pencil className="w-3.5 h-3.5" />
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setDeleting(c)} title="Delete"
                        disabled={busyId === c.id} className={`${iconBtn} hover:text-red-400`}>
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {form && (
        <ChannelFormModal
          form={form}
          setForm={setForm}
          editing={editing}
          saving={saving}
          onCancel={closeForm}
          onSave={handleSave}
        />
      )}

      {deleting && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl w-full max-w-sm p-6">
            <h2 className="text-base font-semibold text-zinc-200 mb-2">Delete this channel?</h2>
            <p className="text-sm text-zinc-400 mb-5">
              {deleting.locality_name}: {platformLabel(deleting.platform)} {displayAddress(deleting)}. The app stops
              offering it. To pause it instead, turn it off.
            </p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setDeleting(null)} className="text-zinc-400">
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  handleDelete(deleting);
                  setDeleting(null);
                }}
                className="bg-red-700 hover:bg-red-600 text-white"
              >
                Delete
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Add / edit modal ─────────────────────────────────────────────────────────

function ChannelFormModal({
  form,
  setForm,
  editing,
  saving,
  onCancel,
  onSave,
}: {
  form: Form;
  setForm: (f: Form) => void;
  editing: Channel | null;
  saving: boolean;
  onCancel: () => void;
  onSave: () => void;
}) {
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm({ ...form, [key]: value });
  const platform = PLATFORMS.find((p) => p.value === form.platform) ?? PLATFORMS[0];
  // Shown once something is typed; an empty field is left to "required".
  const numberInvalid =
    form.platform === "WHATSAPP" && form.address.trim() !== "" && whatsAppNumber(form.address) === null;

  function toggleType(id: string) {
    set(
      "issueTypes",
      form.issueTypes.includes(id) ? form.issueTypes.filter((t) => t !== id) : [...form.issueTypes, id],
    );
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl w-full max-w-lg p-6 my-auto">
        <h2 className="text-base font-semibold text-zinc-200 mb-4">{editing ? "Edit channel" : "Add channel"}</h2>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSave();
          }}
          className="space-y-3"
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Locality hashtag *</label>
              <Input required maxLength={100} value={form.localityHashtag}
                onChange={(e) => set("localityHashtag", e.target.value)}
                placeholder="e.g. #pune" className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Authority *</label>
              <Input required maxLength={80} value={form.authority}
                onChange={(e) => set("authority", e.target.value)}
                placeholder="e.g. PMC" className={inputClass} />
            </div>
          </div>
          <p className="text-xs text-zinc-500 -mt-1">
            The authority is shown in the app: &ldquo;PMC takes complaints on WhatsApp&rdquo;.
          </p>

          <div className="grid grid-cols-[140px_1fr] gap-3">
            <div>
              <label className={labelClass}>Platform *</label>
              <select value={form.platform} onChange={(e) => set("platform", e.target.value as Platform)}
                className="h-8 w-full rounded-md border border-zinc-700 bg-zinc-800 px-2 text-sm text-zinc-200 focus:outline-none focus:ring-1 focus:ring-zinc-500">
                {PLATFORMS.map((p) => (
                  <option key={p.value} value={p.value}>{p.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>{form.platform === "WHATSAPP" ? "Number *" : form.platform === "TWITTER" ? "Handle *" : "Address *"}</label>
              <Input required maxLength={255} value={form.address}
                onChange={(e) => set("address", e.target.value)}
                placeholder={platform.placeholder} className={inputClass} />
            </div>
          </div>
          {numberInvalid ? (
            <p className="text-xs text-red-400 -mt-1">
              Not an Indian mobile number. It needs 10 digits starting with 6, 7, 8 or 9; toll-free
              1800 numbers and landlines can&rsquo;t be used.
            </p>
          ) : (
            <p className="text-xs text-zinc-500 -mt-1">{platform.hint}</p>
          )}

          <div>
            <label className={labelClass}>Issue types</label>
            <div className="flex flex-wrap gap-2">
              {ISSUE_TYPES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={form.issueTypes.includes(t.id)}
                  onClick={() => toggleType(t.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                    form.issueTypes.includes(t.id)
                      ? "bg-emerald-700 border-emerald-600 text-white"
                      : "bg-zinc-800 border-zinc-700 text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <p className="text-xs text-zinc-500 mt-1.5">
              {form.issueTypes.length === 0
                ? "None picked: it takes every issue type."
                : "Only these types. For them it is used ahead of the locality's general channel."}
            </p>
          </div>

          <label className="flex items-center gap-2 text-sm text-zinc-300">
            <input type="checkbox" checked={form.active} onChange={(e) => set("active", e.target.checked)} />
            Offer it in the app
          </label>
          <p className="text-xs text-zinc-500 -mt-1">
            Off: the app stops offering it. If the locality has another active line on the same
            platform for these issue types, the app offers that one instead.
          </p>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" size="sm" onClick={onCancel} className="text-zinc-400">
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={saving || numberInvalid} className="bg-emerald-700 hover:bg-emerald-600 text-white">
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              {editing ? "Save" : "Add"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
