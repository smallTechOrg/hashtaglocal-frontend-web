"use client";

// News review: nothing the filter finds is public until it is approved here. Dropped pages stay
// listed, so a story the filter wrongly left out can be brought back.

import { useCallback, useEffect, useRef, useState } from "react";
import { adminJson } from "../lib/api";
import { ADMIN_API } from "../lib/constants";
import { NewsStory, NewsStoryPage } from "../lib/newsTypes";
import StoryCard from "./StoryCard";
import StoryForm from "./StoryForm";
import { Button } from "@/components/ui/button";
import { ChevronLeft, ChevronRight, Loader2, PartyPopper, Play, Plus, RefreshCw } from "lucide-react";
import { toast } from "sonner";

const PAGE_SIZE = 50;

const VIEWS = [
  { status: "PENDING", label: "Pending", empty: "All caught up. No stories to review." },
  { status: "APPROVED", label: "Approved", empty: "No approved stories yet" },
  { status: "DROPPED", label: "Dropped", empty: "The filter has not dropped anything yet" },
  { status: "REJECTED", label: "Rejected", empty: "No rejected stories yet" },
];

export default function NewsPage() {
  const [view, setView] = useState(VIEWS[0]);
  const [page, setPage] = useState(0);
  const [loaded, setLoaded] = useState<(NewsStoryPage & { status: string; page: number }) | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Shown on the Pending tab, also while another tab is open.
  const [pendingCount, setPendingCount] = useState<number | null>(null);
  const latestCount = useRef(0);
  const [reloadKey, setReloadKey] = useState(0);
  // What was decided about stories on this list, by "status-id". Their cards stay in place until the
  // list is loaded again: if they left, the next card would move under the pointer.
  const [decisions, setDecisions] = useState<Record<string, string>>({});

  const [running, setRunning] = useState(false);
  /** null: closed; "new": add; a story: edit. */
  const [editing, setEditing] = useState<NewsStory | "new" | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    adminJson<NewsStoryPage>(ADMIN_API.newsStories(view.status, page, PAGE_SIZE), {
      signal: controller.signal,
    })
      .then((result) => {
        if (controller.signal.aborted) return;
        setLoaded({ ...result, status: view.status, page });
        setDecisions({});
        if (view.status === "PENDING") {
          latestCount.current++; // a count that is still on its way is older
          setPendingCount(result.total);
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        const message = err instanceof Error ? err.message : String(err);
        setError(message);
        toast.error(message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [view, page, reloadKey]);

  // Reloading the list on screen keeps its cards, so a half-written note is not lost.
  const data = loaded?.status === view.status && loaded.page === page ? loaded : null;

  function show(nextView: (typeof VIEWS)[number], nextPage = 0) {
    setView(nextView);
    setPage(nextPage);
    setReloadKey((k) => k + 1);
  }

  const decisionOn = (story: NewsStory) => decisions[`${view.status}-${story.id}`] ?? null;
  const decided = data?.stories.filter(decisionOn).length ?? 0;
  const moreWaiting =
    view.status === "PENDING" && data !== null && (pendingCount ?? 0) > data.total - decided;

  const countPending = useCallback(() => {
    const request = ++latestCount.current;
    const set = (count: number | null) => {
      if (request === latestCount.current) setPendingCount(count);
    };
    adminJson<NewsStoryPage>(ADMIN_API.newsStories("PENDING", 0, 1))
      .then((result) => set(result.total))
      .catch(() => set(null)); // a wrong number is worse than none
  }, []);

  function handleDone(story: NewsStory, decision: string) {
    setDecisions((prev) => ({ ...prev, [`${view.status}-${story.id}`]: decision }));
    if (view.status === "PENDING") setPendingCount((count) => count && count - 1);
    countPending(); // rejecting a newer version can bring the older one back
  }

  /** formOpen: the form that saved was not closed before the answer came. */
  function handleSaved(saved: NewsStory, formOpen: boolean) {
    setLoaded(
      (prev) =>
        prev && { ...prev, stories: prev.stories.map((s) => (s.id === saved.id ? saved : s)) },
    );
    if (!formOpen) return;
    setEditing(null);
    if (editing === "new") show(VIEWS[1]); // an added story is approved at once
  }

  // The backend answers when the run is done, which can take many minutes.
  async function handleRun() {
    setRunning(true);
    try {
      await adminJson(ADMIN_API.runNews, { method: "POST" });
      toast.success("Search finished. New stories are in Pending.");
      countPending(); // the list stays as it is: someone may be working in it
    } catch (err) {
      toast.error(
        // fetch itself failed: the connection broke, not the run.
        err instanceof TypeError
          ? "Lost the connection. The search may still be running; reload in a few minutes."
          : err instanceof Error ? err.message : "The search did not run",
      );
    } finally {
      setRunning(false);
    }
  }

  const lastPage = Math.max(0, Math.ceil((data?.total ?? 0) / PAGE_SIZE) - 1);

  return (
    <div className="px-4 py-6 max-w-7xl mx-auto">
      <div className="flex flex-wrap items-center gap-3 mb-5">
        <h1 className="text-lg font-semibold text-zinc-200 mr-auto">News</h1>

        <div className="flex items-center gap-1 bg-zinc-800 rounded-lg p-1">
          {VIEWS.map((v) => (
            <button
              key={v.status}
              onClick={() => show(v)}
              aria-pressed={view === v}
              className={`px-2 sm:px-3 py-1 text-xs whitespace-nowrap rounded-md transition ${
                view === v ? "bg-zinc-700 text-white" : "text-zinc-400 hover:text-white"
              }`}
            >
              {v.label}
              {v.status === "PENDING" && pendingCount !== null && ` (${pendingCount})`}
            </button>
          ))}
        </div>

        <Button
          onClick={handleRun}
          disabled={running}
          size="sm"
          title="Search for news now, instead of waiting for the daily run"
          className="bg-zinc-700 hover:bg-zinc-600 text-white text-xs"
        >
          {running ? <Loader2 className="animate-spin" /> : <Play />}
          {running ? "Running…" : "Run now"}
        </Button>
        <Button
          onClick={() => setEditing("new")}
          size="sm"
          className="bg-zinc-700 hover:bg-zinc-600 text-white text-xs"
        >
          <Plus /> Add story
        </Button>
        <Button
          onClick={() => show(view, page)}
          disabled={loading}
          variant="ghost"
          size="sm"
          aria-label="Reload"
          className="text-zinc-400"
        >
          <RefreshCw className={loading ? "animate-spin" : ""} />
        </Button>
      </div>

      {running && (
        <p role="status" className="mb-4 text-sm leading-snug text-zinc-400">
          Searching and reading new pages. This can take many minutes. Keep this page open.
        </p>
      )}

      {editing && (
        <StoryForm
          key={editing === "new" ? "new" : editing.id}
          story={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={handleSaved}
        />
      )}

      {error && !data ? (
        <div className="flex flex-col items-center justify-center min-h-[60vh] gap-3">
          <p className="text-zinc-300 font-medium">Couldn&apos;t load the stories</p>
          <p className="text-zinc-500 text-sm">{error}</p>
          <Button onClick={() => show(view, page)} size="sm" className="bg-zinc-700 hover:bg-zinc-600 text-white text-xs">
            Retry
          </Button>
        </div>
      ) : !data ? (
        <div className="flex flex-col items-center justify-center min-h-[60vh] gap-3">
          <Loader2 className="w-8 h-8 text-white animate-spin" />
          <p className="text-zinc-400 text-sm">Loading stories…</p>
        </div>
      ) : data.stories.length === 0 ? (
        <div className="flex flex-col items-center justify-center min-h-[60vh] gap-3">
          {data.total > 0 || moreWaiting ? (
            // This page is past the end by now, or a run found new stories.
            <Button onClick={() => show(view)} size="sm" className="bg-zinc-700 hover:bg-zinc-600 text-white">
              Show the next stories ({moreWaiting ? pendingCount : data.total})
            </Button>
          ) : (
            <>
              <PartyPopper className="w-12 h-12 text-zinc-500" />
              <p className="text-zinc-400 font-medium">{view.empty}</p>
            </>
          )}
        </div>
      ) : (
        // No clicks while it loads: another story could take the place of the one under the pointer.
        <div inert={loading} className={`space-y-3 transition-opacity ${loading ? "opacity-50" : ""}`}>
          {data.stories.map((story) => (
            <StoryCard
              key={story.id}
              story={story}
              decision={decisionOn(story)}
              onEdit={() => setEditing(story)}
              onDone={(decision) => handleDone(story, decision)}
            />
          ))}
          {(decided > 0 || moreWaiting) && (
            <Button onClick={() => show(view, page)} size="sm" className="bg-zinc-700 hover:bg-zinc-600 text-white">
              <RefreshCw /> {moreWaiting ? "Show the new stories" : "Clear the decided stories"}
            </Button>
          )}
        </div>
      )}

      {/* After decisions, "next" loads this page again: the stories that follow have moved up to it. */}
      {lastPage > 0 && (
        <div className="flex items-center justify-end gap-2 mt-4 text-xs text-zinc-400">
          <Button variant="ghost" size="sm" aria-label="Previous page" disabled={page === 0} onClick={() => show(view, page - 1)}>
            <ChevronLeft />
          </Button>
          <span>Page {page + 1} of {lastPage + 1}</span>
          <Button variant="ghost" size="sm" aria-label="Next page" disabled={page >= lastPage} onClick={() => show(view, decided > 0 ? page : page + 1)}>
            <ChevronRight />
          </Button>
        </div>
      )}
    </div>
  );
}
