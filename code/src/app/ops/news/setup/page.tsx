"use client";

// News setup: what each channel looks for, its searches, and which sources may be shown.

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { formatTimeAgo } from "../../../components/explorer/layerConfig";
import Modal from "../../components/Modal";
import Toggle from "../../components/Toggle";
import { adminJson } from "../../lib/api";
import { ADMIN_API } from "../../lib/constants";
import { useMounted } from "../../lib/useMounted";
import {
  NewsChannel,
  NewsSearch,
  NewsSearchInput,
  NewsSourceSettings,
} from "../../lib/newsTypes";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

const STATUS_STYLES = {
  ok: "bg-emerald-600 text-white",
  partial: "bg-amber-600 text-white",
  error: "bg-red-600 text-white",
};

const inputClass = "h-8 text-sm bg-zinc-800 border-zinc-700 text-zinc-200";
const labelClass = "text-xs text-zinc-400 mb-1 block";
const headClass = "bg-zinc-900 text-zinc-400 text-xs uppercase tracking-wider";
const iconClass = "h-7 px-2 text-zinc-400 hover:bg-zinc-800";

/**
 * Sends a change, then loads everything again. False when it failed; the error is a toast. The body
 * holds only what changes: the rest of the page may be old, and must not undo what others saved.
 */
type Send = (url: string, method: string, body?: unknown) => Promise<boolean>;

export default function NewsSetupPage() {
  const [channels, setChannels] = useState<NewsChannel[] | null>(null);
  const [sources, setSources] = useState<NewsSourceSettings[]>([]);
  const [showAllSources, setShowAllSources] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const latestLoad = useRef<AbortController | null>(null);

  // Only the latest load counts: an older answer would undo a newer change on screen.
  const load = useCallback(async () => {
    latestLoad.current?.abort();
    const { signal } = (latestLoad.current = new AbortController());
    setError(null);
    try {
      const [channelList, sourceList] = await Promise.all([
        adminJson<NewsChannel[]>(ADMIN_API.newsChannels, { signal }),
        adminJson<NewsSourceSettings[]>(ADMIN_API.newsSources, { signal }),
      ]);
      if (signal.aborted) return;
      setChannels(channelList);
      setSources(sourceList);
    } catch (err) {
      if (signal.aborted) return;
      const message = err instanceof Error ? err.message : String(err);
      setError(message);
      toast.error(message);
    }
  }, []);

  useEffect(() => {
    load();
    return () => latestLoad.current?.abort();
  }, [load]);

  const send: Send = async (url, method, body) => {
    try {
      await adminJson(url, { method, body });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save");
      return false;
    }
    await load();
    return true;
  };

  // A search also finds many sites that never give a story; they only hide the ones that do.
  const usedSources = sources.filter((s) => s.story_count > 0 || s.official || !s.show_in_app);
  const unusedCount = sources.length - usedSources.length;

  // Once loaded, the page stays: a brief someone is writing must not be lost with a failed reload.
  if (error && !channels) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-3">
        <p className="text-zinc-300 font-medium">Couldn&apos;t load the news setup</p>
        <p className="text-zinc-500 text-sm">{error}</p>
        <Button onClick={() => load()} size="sm" className="bg-zinc-700 hover:bg-zinc-600 text-white text-xs">
          Retry
        </Button>
      </div>
    );
  }
  if (!channels) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-3">
        <Loader2 className="w-8 h-8 text-white animate-spin" />
        <p className="text-zinc-400 text-sm">Loading the news setup…</p>
      </div>
    );
  }

  return (
    <div className="px-4 py-6 max-w-6xl mx-auto space-y-10">
      {error && (
        <p role="alert" className="flex flex-wrap items-center gap-3 text-sm text-amber-300">
          This page may be out of date: the last reload failed.
          <Button onClick={() => load()} size="sm" className="bg-zinc-700 hover:bg-zinc-600 text-white text-xs">
            Reload
          </Button>
        </p>
      )}
      {channels.map((channel) => (
        <ChannelSection key={channel.id} channel={channel} send={send} />
      ))}

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-zinc-200">Sources</h2>
        <p className="text-sm leading-snug text-zinc-400">
          Websites and social media accounts that stories came from. A story from a social media
          account that is not official is always marked Unsure. Turning a source off in the app hides its link and
          every story that has no other source.
        </p>
        <div className="overflow-x-auto rounded-lg border border-zinc-800">
          <table className="w-full text-sm text-left">
            <thead className={headClass}>
              <tr>
                <th className="px-4 py-3">Source</th>
                <th className="px-4 py-3">Stories</th>
                <th className="px-4 py-3">Official</th>
                <th className="px-4 py-3">Show in the app</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800">
              {(showAllSources ? sources : usedSources).map((source) => (
                <SourceRow key={source.id} source={source} send={send} />
              ))}
            </tbody>
          </table>
        </div>
        {unusedCount > 0 && (
          <button
            type="button"
            onClick={() => setShowAllSources(!showAllSources)}
            className="text-sm text-sky-400 hover:text-sky-300 cursor-pointer"
          >
            {showAllSources ? "Hide sources without stories" : `Show ${unusedCount} more without stories`}
          </button>
        )}
      </section>
    </div>
  );
}

function ChannelSection({ channel, send }: { channel: NewsChannel; send: Send }) {
  const [brief, setBrief] = useState(channel.brief);
  const [loadedBrief, setLoadedBrief] = useState(channel.brief);
  if (channel.brief !== loadedBrief) {
    // Someone else changed it. Take it over, unless there are edits here that are not saved yet.
    if (brief === loadedBrief) setBrief(channel.brief);
    setLoadedBrief(channel.brief);
  }
  const [busy, setBusy] = useState(false);
  /** null: closed; "new": add; a search: edit. */
  const [editing, setEditing] = useState<NewsSearch | "new" | null>(null);
  const [deleting, setDeleting] = useState<NewsSearch | null>(null);

  async function save(change: { brief?: string; enabled?: boolean }, message: string) {
    setBusy(true);
    if (await send(ADMIN_API.newsChannel(channel.id), "PATCH", change)) toast.success(message);
    setBusy(false);
  }

  async function toggleSearch(search: NewsSearch, enabled: boolean) {
    setBusy(true);
    await send(ADMIN_API.newsSearch(search.id), "PATCH", { enabled });
    setBusy(false);
  }

  async function deleteSearch() {
    if (!deleting) return;
    setBusy(true);
    if (await send(ADMIN_API.newsSearch(deleting.id), "DELETE")) {
      setDeleting((current) => (current === deleting ? null : current));
    }
    setBusy(false);
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-semibold text-zinc-200">{channel.hashtag}</h2>
        <Toggle
          checked={channel.enabled}
          disabled={busy}
          label={`Collect news for ${channel.hashtag}`}
          onChange={(enabled) =>
            save({ enabled }, `${channel.hashtag} is ${enabled ? "on" : "off"}`)
          }
        />
        <span className="text-xs text-zinc-400">
          {channel.enabled ? "On: searched every day" : "Off: not searched"}
        </span>
      </div>

      <p className="flex flex-wrap items-center gap-2 text-sm text-zinc-400">
        {channel.last_run_at ? (
          <>
            {channel.last_status && (
              <Badge className={STATUS_STYLES[channel.last_status]}>{channel.last_status}</Badge>
            )}
            <span>
              Last run {formatTimeAgo(channel.last_run_at)} · {channel.last_new_count ?? 0} new
              {channel.last_note && ` · ${channel.last_note}`}
            </span>
          </>
        ) : (
          "Not run yet"
        )}
      </p>

      <div>
        <label htmlFor={`brief-${channel.id}`} className={labelClass}>
          Brief: what belongs in the news and what does not. The filter reads this with every page.
        </label>
        <textarea
          id={`brief-${channel.id}`}
          rows={12}
          value={brief}
          onChange={(e) => setBrief(e.target.value)}
          className="w-full rounded-md border border-zinc-700 bg-zinc-800 px-3 py-2 text-sm text-zinc-200 focus:outline-none focus:ring-1 focus:ring-zinc-500"
        />
        <Button
          size="sm"
          disabled={busy || !brief.trim() || brief === channel.brief}
          onClick={() => save({ brief }, "Brief saved")}
          className="mt-1 bg-emerald-700 hover:bg-emerald-600 text-white"
        >
          Save brief
        </Button>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-zinc-200">Searches</h3>
          <Button size="sm" onClick={() => setEditing("new")} className="bg-zinc-700 hover:bg-zinc-600 text-white text-xs">
            <Plus /> Add search
          </Button>
        </div>
        <div className="overflow-x-auto rounded-lg border border-zinc-800">
          <table className="w-full text-sm text-left">
            <thead className={headClass}>
              <tr>
                <th className="px-4 py-3">Search</th>
                <th className="px-4 py-3">Last result</th>
                <th className="px-4 py-3">On</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800">
              {channel.searches.map((search) => (
                <tr key={search.id} className="bg-zinc-950 hover:bg-zinc-900/60 transition align-top">
                  <td className="px-4 py-3">
                    <span className="text-zinc-200">{search.query}</span>
                    <span className="block text-xs text-zinc-500">
                      {search.period === "DAY" ? "Last day" : "Last week"} ·{" "}
                      {search.sites.length > 0 ? `only ${search.sites.join(", ")}` : "whole web"}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-zinc-400">
                    {!search.last_run_at ? (
                      "Not run yet"
                    ) : search.last_error ? (
                      <span className="text-red-300 break-words">{search.last_error}</span>
                    ) : (
                      `${search.last_result_count ?? 0} pages`
                    )}
                    {search.last_run_at && (
                      <span className="block text-zinc-500">{formatTimeAgo(search.last_run_at)}</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <Toggle
                      checked={search.enabled}
                      disabled={busy}
                      label={`Run the search ${search.query}`}
                      onChange={(enabled) => toggleSearch(search, enabled)}
                    />
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <Button size="sm" variant="ghost" title="Edit search" onClick={() => setEditing(search)}
                      className={`${iconClass} hover:text-blue-400`}>
                      <Pencil className="size-3" />
                    </Button>
                    <Button size="sm" variant="ghost" title="Delete search" onClick={() => setDeleting(search)}
                      className={`${iconClass} hover:text-red-400`}>
                      <Trash2 className="size-3" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {editing && (
        <SearchForm
          key={editing === "new" ? "new" : editing.id}
          channelId={channel.id}
          search={editing === "new" ? null : editing}
          send={send}
          onClose={() => setEditing(null)}
        />
      )}
      {deleting && (
        <Modal title="Delete this search?" onClose={() => setDeleting(null)}>
          <p className="text-sm leading-snug text-zinc-400 mb-4">
            “{deleting.query}” will not run again. Stories it found stay. To pause it, turn it off
            instead.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" autoFocus onClick={() => setDeleting(null)} className="text-zinc-300">
              Cancel
            </Button>
            <Button size="sm" disabled={busy} onClick={deleteSearch} className="bg-red-800 hover:bg-red-700 text-white">
              {busy && <Loader2 className="animate-spin" />} Delete
            </Button>
          </div>
        </Modal>
      )}
    </section>
  );
}

/** Adds a search to a channel, or edits one. */
function SearchForm({
  channelId,
  search,
  send,
  onClose,
}: {
  channelId: number;
  search: NewsSearch | null;
  send: Send;
  onClose: () => void;
}) {
  const [query, setQuery] = useState(search?.query ?? "");
  const [sites, setSites] = useState(search?.sites.join(", ") ?? "");
  const [period, setPeriod] = useState(search?.period ?? "WEEK");
  const [saving, setSaving] = useState(false);
  const mounted = useMounted();

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    const change: Omit<NewsSearchInput, "enabled"> = {
      query: query.trim(),
      sites: sites.split(/[\s,]+/).filter(Boolean),
      period,
    };
    const saved = search
      ? await send(ADMIN_API.newsSearch(search.id), "PATCH", change)
      : await send(ADMIN_API.newsChannelSearches(channelId), "POST", { ...change, enabled: true });
    if (!mounted.current) return; // closed meanwhile, and maybe another form is open
    if (saved) onClose();
    else setSaving(false);
  }

  return (
    <Modal title={search ? "Edit search" : "Add search"} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3" autoComplete="off">
        <div>
          <label htmlFor="news-query" className={labelClass}>Search words *</label>
          <Input id="news-query" required autoFocus maxLength={300} value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Bengaluru road closed traffic diversion" className={inputClass} />
        </div>
        <div>
          <label htmlFor="news-sites" className={labelClass}>Only these sites, separated by commas</label>
          <Input id="news-sites" value={sites} onChange={(e) => setSites(e.target.value)}
            placeholder="Empty: the whole web" className={inputClass} />
        </div>
        <div>
          <label htmlFor="news-period" className={labelClass}>Look back</label>
          <select id="news-period" value={period}
            onChange={(e) => setPeriod(e.target.value as NewsSearchInput["period"])}
            className="h-8 w-full rounded-md border border-zinc-700 bg-zinc-800 px-2 text-sm text-zinc-200 focus:outline-none focus:ring-1 focus:ring-zinc-500">
            <option value="WEEK">The last week</option>
            <option value="DAY">Only the last day, for things like tomorrow’s power cuts</option>
          </select>
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="ghost" size="sm" onClick={onClose} className="text-zinc-400">
            Cancel
          </Button>
          <Button type="submit" size="sm" disabled={saving} className="bg-emerald-700 hover:bg-emerald-600 text-white">
            {saving && <Loader2 className="animate-spin" />}
            {search ? "Save" : "Add search"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function SourceRow({ source, send }: { source: NewsSourceSettings; send: Send }) {
  const [busy, setBusy] = useState(false);

  async function save(change: { official?: boolean; show_in_app?: boolean }) {
    setBusy(true);
    await send(ADMIN_API.newsSource(source.id), "PATCH", change);
    setBusy(false);
  }

  return (
    <tr className="bg-zinc-950 hover:bg-zinc-900/60 transition">
      <td className="px-4 py-3">
        <span className="text-zinc-200">{source.name}</span>
        <span className="block text-xs text-zinc-500 font-mono">{source.key}</span>
      </td>
      <td className="px-4 py-3 text-zinc-400">{source.story_count}</td>
      <td className="px-4 py-3">
        <Toggle checked={source.official} disabled={busy} label={`${source.key} is official`}
          onChange={(official) => save({ official })} />
      </td>
      <td className="px-4 py-3">
        <Toggle checked={source.show_in_app} disabled={busy} label={`Show ${source.key} in the app`}
          onChange={(show_in_app) => save({ show_in_app })} />
      </td>
    </tr>
  );
}
