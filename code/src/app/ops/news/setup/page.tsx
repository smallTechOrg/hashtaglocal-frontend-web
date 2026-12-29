"use client";

// News setup: which localities have news, the searches and brief that all of them share, and which
// sources may be shown.

import { FormEvent, Fragment, useCallback, useEffect, useRef, useState } from "react";
import { NEWS_SUBFILTERS, formatTimeAgo } from "../../../components/explorer/layerConfig";
import { NewsCategory } from "../../../models/news";
import Modal from "../../components/Modal";
import Toggle from "../../components/Toggle";
import { adminJson } from "../../lib/api";
import { ADMIN_API } from "../../lib/constants";
import { useMounted } from "../../lib/useMounted";
import {
  NewsLocality,
  NewsLocalityOption,
  NewsSearch,
  NewsSearchInput,
  NewsSetup,
  NewsSourceSettings,
} from "../../lib/newsTypes";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loader2, Pencil, Play, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

const STATUS_STYLES = {
  ok: "bg-emerald-600 text-white",
  partial: "bg-amber-600 text-white",
  error: "bg-red-600 text-white",
};

/** Stands for the locality's name in a search. */
const LOCALITY = "{locality}";

const SEARCH_GROUPS = NEWS_SUBFILTERS.map(({ value, label }) => ({
  value,
  label: value === NewsCategory.OTHER ? "Several topics" : label,
}));

const inputClass = "h-8 text-sm bg-zinc-800 border-zinc-700 text-zinc-200";
const labelClass = "text-xs text-zinc-400 mb-1 block";
const selectClass =
  "h-8 w-full rounded-md border border-zinc-700 bg-zinc-800 px-2 text-sm text-zinc-200 focus:outline-none focus:ring-1 focus:ring-zinc-500";
const headClass = "bg-zinc-900 text-zinc-400 text-xs uppercase tracking-wider";
const iconClass = "h-7 px-2 text-zinc-400 hover:bg-zinc-800";

/**
 * Sends a change, then loads everything again. False when it failed; the error is a toast. The body
 * holds only what changes: the rest of the page may be old, and must not undo what others saved.
 */
type Send = (url: string, method: string, body?: unknown) => Promise<boolean>;

export default function NewsSetupPage() {
  const [setup, setSetup] = useState<NewsSetup | null>(null);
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
      const [newSetup, sourceList] = await Promise.all([
        adminJson<NewsSetup>(ADMIN_API.newsSetup, { signal }),
        adminJson<NewsSourceSettings[]>(ADMIN_API.newsSources, { signal }),
      ]);
      if (signal.aborted) return;
      setSetup(newSetup);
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
  if (error && !setup) {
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
  if (!setup) {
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
      <LocalitiesSection localities={setup.localities} send={send} reload={load} />
      <SearchesSection searches={setup.searches} example={setup.localities[0]?.name} send={send} />
      <BriefSection savedBrief={setup.brief} send={send} />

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

function LocalitiesSection({
  localities,
  send,
  reload,
}: {
  localities: NewsLocality[];
  send: Send;
  reload: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  /** The id of the locality that is being searched now; the backend runs one at a time. */
  const [running, setRunning] = useState<number | null>(null);

  async function toggle({ id, hashtag }: NewsLocality, enabled: boolean) {
    setBusy(true);
    if (await send(ADMIN_API.newsLocality(id), "PATCH", { enabled })) {
      toast.success(`${hashtag} is ${enabled ? "on" : "off"}`);
    }
    setBusy(false);
  }

  // The backend answers when the run is done, which can take many minutes.
  async function run({ id, hashtag }: NewsLocality) {
    setRunning(id);
    try {
      const after = await adminJson<NewsLocality>(ADMIN_API.runNews(id), { method: "POST" });
      if (after.last_status === "error") {
        toast.error(`${hashtag}: ${after.last_note}`);
      } else {
        toast.success(`${hashtag} is done: ${after.last_new_count} for review`);
      }
      await reload();
    } catch (err) {
      toast.error(
        // fetch itself failed: the connection broke, not the run.
        err instanceof TypeError
          ? "Lost the connection. The search may still be running; reload in a few minutes."
          : err instanceof Error ? err.message : "The search did not run",
      );
    } finally {
      setRunning(null);
    }
  }

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-zinc-200">Localities</h2>
        <Button size="sm" onClick={() => setAdding(true)} className="bg-zinc-700 hover:bg-zinc-600 text-white text-xs">
          <Plus /> Add locality
        </Button>
      </div>
      <p className="text-sm leading-snug text-zinc-400">
        News is collected every morning for the localities that are on. All of them use the searches
        and the brief below.
      </p>
      {running !== null && (
        <p role="status" className="text-sm leading-snug text-zinc-400">
          Searching and reading new pages. This can take many minutes. Keep this page open.
        </p>
      )}
      <div className="overflow-x-auto rounded-lg border border-zinc-800">
        <table className="w-full text-sm text-left">
          <thead className={headClass}>
            <tr>
              <th className="px-4 py-3">Locality</th>
              <th className="px-4 py-3">Last run</th>
              <th className="px-4 py-3">On</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800">
            {localities.map((locality) => (
              <tr key={locality.id} className="bg-zinc-950 hover:bg-zinc-900/60 transition align-top">
                <td className="px-4 py-3">
                  <span className="text-zinc-200">{locality.name}</span>
                  <span className="block text-xs text-zinc-500">{locality.hashtag}</span>
                </td>
                <td className="px-4 py-3 text-xs text-zinc-400">
                  {locality.last_run_at ? (
                    <>
                      {locality.last_status && (
                        <Badge className={`mr-2 ${STATUS_STYLES[locality.last_status]}`}>
                          {locality.last_status}
                        </Badge>
                      )}
                      {formatTimeAgo(locality.last_run_at)}
                      {locality.last_note && (
                        <span className="mt-1 block text-zinc-500">{locality.last_note}</span>
                      )}
                    </>
                  ) : (
                    "Not run yet"
                  )}
                </td>
                <td className="px-4 py-3">
                  <Toggle
                    checked={locality.enabled}
                    disabled={busy}
                    label={`Collect news for ${locality.hashtag}`}
                    onChange={(enabled) => toggle(locality, enabled)}
                  />
                </td>
                <td className="px-4 py-3 text-right">
                  <Button
                    size="sm"
                    disabled={running !== null}
                    aria-label={`Search news for ${locality.hashtag} now`}
                    title="Search now, instead of waiting for the morning"
                    onClick={() => run(locality)}
                    className="bg-zinc-700 hover:bg-zinc-600 text-white text-xs"
                  >
                    {running === locality.id ? <Loader2 className="animate-spin" /> : <Play />}
                    {running === locality.id ? "Running…" : "Run now"}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {adding && <LocalityPicker send={send} onClose={() => setAdding(false)} />}
    </section>
  );
}

const MAX_OPTIONS = 30;

/** Picks one of the app's localities; it needs nothing else to have news. */
function LocalityPicker({ send, onClose }: { send: Send; onClose: () => void }) {
  const [options, setOptions] = useState<NewsLocalityOption[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [saving, setSaving] = useState(false);
  const mounted = useMounted();

  useEffect(() => {
    const controller = new AbortController();
    adminJson<NewsLocalityOption[]>(ADMIN_API.newsLocalitiesAvailable, { signal: controller.signal })
      .then(setOptions)
      .catch((err) => {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : String(err));
      });
    return () => controller.abort();
  }, []);

  const wanted = filter.trim().replace(/^#/, "").toLowerCase();
  const found = (options ?? []).filter(
    (o) => o.name.toLowerCase().includes(wanted) || o.hashtag.toLowerCase().includes(wanted),
  );
  // "Kota" is what someone typing "kota" wants, not "Kotagiri".
  const isExact = (o: NewsLocalityOption) => o.name.toLowerCase() === wanted;
  const shown = [...found.filter(isExact), ...found.filter((o) => !isExact(o))].slice(0, MAX_OPTIONS);

  async function add(option: NewsLocalityOption) {
    setSaving(true);
    const saved = await send(ADMIN_API.newsLocalities, "POST", { locality_id: option.id });
    if (saved) toast.success(`${option.hashtag} is on. Its first news comes with the next morning run.`);
    if (!mounted.current) return;
    if (saved) onClose();
    else setSaving(false);
  }

  return (
    <Modal title="Add locality" onClose={onClose}>
      <label htmlFor="news-locality" className={labelClass}>Find a locality of the app</label>
      <Input id="news-locality" autoFocus autoComplete="off" value={filter}
        onChange={(e) => setFilter(e.target.value)} placeholder="Name or hashtag" className={inputClass} />
      {error ? (
        <p role="alert" className="mt-3 text-sm text-red-300">Could not load the localities: {error}</p>
      ) : !options ? (
        <p className="mt-3 flex items-center gap-2 text-sm text-zinc-400">
          <Loader2 className="size-4 animate-spin" /> Loading…
        </p>
      ) : (
        <>
          <ul className="mt-3 max-h-72 divide-y divide-zinc-800 overflow-y-auto rounded-md border border-zinc-800">
            {shown.map((option) => (
              <li key={option.id}>
                <button type="button" disabled={saving} onClick={() => add(option)}
                  className="flex w-full items-baseline justify-between gap-3 px-3 py-2 text-left text-sm text-zinc-200 hover:bg-zinc-800 disabled:opacity-50 cursor-pointer">
                  {option.name}
                  <span className="text-xs text-zinc-500">{option.hashtag}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-zinc-500">
            {found.length === 0
              ? "No locality of the app has this name, or it has news already."
              : found.length > shown.length
                ? `${found.length - shown.length} more; type to narrow it down.`
                : ""}
          </p>
        </>
      )}
    </Modal>
  );
}

function BriefSection({ savedBrief, send }: { savedBrief: string; send: Send }) {
  const [brief, setBrief] = useState(savedBrief);
  const [loadedBrief, setLoadedBrief] = useState(savedBrief);
  if (savedBrief !== loadedBrief) {
    // Someone else changed it. Take it over, unless there are edits here that are not saved yet.
    if (brief === loadedBrief) setBrief(savedBrief);
    setLoadedBrief(savedBrief);
  }
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    if (await send(ADMIN_API.newsBrief, "PUT", { brief })) toast.success("Brief saved");
    setBusy(false);
  }

  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold text-zinc-200">Brief</h2>
      <div>
        <label htmlFor="news-brief" className="mb-2 block text-sm leading-snug text-zinc-400">
          What belongs in the news of a locality and what does not. The filter reads this with every
          page.
        </label>
        <textarea
          id="news-brief"
          rows={18}
          maxLength={10000}
          value={brief}
          onChange={(e) => setBrief(e.target.value)}
          className="w-full rounded-md border border-zinc-700 bg-zinc-800 px-3 py-2 text-sm text-zinc-200 focus:outline-none focus:ring-1 focus:ring-zinc-500"
        />
        <Button
          size="sm"
          disabled={busy || !brief.trim() || brief === savedBrief}
          onClick={save}
          className="mt-1 bg-emerald-700 hover:bg-emerald-600 text-white"
        >
          Save brief
        </Button>
      </div>
    </section>
  );
}

function SearchesSection({
  searches,
  example,
  send,
}: {
  searches: NewsSearch[];
  /** The name of a locality, to show what is searched for. */
  example?: string;
  send: Send;
}) {
  const [busy, setBusy] = useState(false);
  /** null: closed; a category: add one to it; a search: edit. */
  const [editing, setEditing] = useState<NewsSearch | string | null>(null);
  const [deleting, setDeleting] = useState<NewsSearch | null>(null);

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
    <section className="space-y-3">
      <h2 className="text-lg font-semibold text-zinc-200">Searches</h2>
      <p className="text-sm leading-snug text-zinc-400">
        One list for every locality: {LOCALITY} becomes its name. A search is paid for once a day for
        each locality that is on, so add one only for what the others miss.
      </p>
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
            {SEARCH_GROUPS.map((group) => {
              const own = searches.filter((search) => search.category === group.value);
              return (
                <Fragment key={group.value}>
                  <tr className="bg-zinc-900/60">
                    <th scope="colgroup" colSpan={3} className="px-4 py-2 text-xs font-semibold text-zinc-300">
                      {group.label}
                      {own.length === 0 && (
                        <span className="ml-2 font-normal text-zinc-500">no search of its own</span>
                      )}
                    </th>
                    <td className="px-4 py-2 text-right">
                      <Button size="sm" variant="ghost" onClick={() => setEditing(group.value)}
                        aria-label={`Add a search for ${group.label}`} title="Add a search"
                        className={`${iconClass} hover:text-emerald-400`}>
                        <Plus className="size-3" /> Add
                      </Button>
                    </td>
                  </tr>
                  {own.map((search) => (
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
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      {editing && (
        <SearchForm
          key={typeof editing === "string" ? editing : editing.id}
          search={typeof editing === "string" ? null : editing}
          category={typeof editing === "string" ? editing : editing.category}
          example={example}
          send={send}
          onClose={() => setEditing(null)}
        />
      )}
      {deleting && (
        <Modal title="Delete this search?" onClose={() => setDeleting(null)}>
          <p className="text-sm leading-snug text-zinc-400 mb-4">
            “{deleting.query}” will not run again, for any locality. Stories it found stay. To pause
            it, turn it off instead.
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

/** Adds a search, or edits one. */
function SearchForm({
  search,
  category: firstCategory,
  example = "Bengaluru",
  send,
  onClose,
}: {
  search: NewsSearch | null;
  category: string;
  example?: string;
  send: Send;
  onClose: () => void;
}) {
  const [category, setCategory] = useState(firstCategory);
  const [query, setQuery] = useState(search?.query ?? `${LOCALITY} `);
  const [sites, setSites] = useState(search?.sites.join(", ") ?? "");
  const [period, setPeriod] = useState(search?.period ?? "WEEK");
  const [saving, setSaving] = useState(false);
  const mounted = useMounted();

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    const change: Omit<NewsSearchInput, "enabled"> = {
      category,
      query: query.trim(),
      sites: sites.split(/[\s,]+/).filter(Boolean),
      period,
    };
    const saved = search
      ? await send(ADMIN_API.newsSearch(search.id), "PATCH", change)
      : await send(ADMIN_API.newsSearches, "POST", { ...change, enabled: true });
    if (!mounted.current) return; // closed meanwhile, and maybe another form is open
    if (saved) onClose();
    else setSaving(false);
  }

  return (
    <Modal title={search ? "Edit search" : "Add search"} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3" autoComplete="off">
        <div>
          <label htmlFor="news-query" className={labelClass}>
            Search words, with {LOCALITY} for the name *
          </label>
          <Input id="news-query" required autoFocus maxLength={300} value={query}
            pattern=".*\{locality\}.*" title={`Must contain ${LOCALITY}`}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`${LOCALITY} road closed traffic diversion`} className={inputClass} />
          <p className="mt-1 text-xs text-zinc-500">
            For {example}: “{query.trim().replaceAll(LOCALITY, example)}”
          </p>
        </div>
        <div>
          <label htmlFor="news-search-category" className={labelClass}>Category</label>
          <select id="news-search-category" value={category} onChange={(e) => setCategory(e.target.value)}
            className={selectClass}>
            {SEARCH_GROUPS.map((group) => (
              <option key={group.value} value={group.value}>{group.label}</option>
            ))}
          </select>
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
            className={selectClass}>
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
