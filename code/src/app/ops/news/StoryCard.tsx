"use client";

import { useEffect, useRef, useState } from "react";
import { newsCategory } from "../../components/explorer/layerConfig";
import { isWebLink } from "../../utils/links";
import { formatDateRange, formatPlainDate, todayIso } from "../../utils/plainDate";
import { adminJson } from "../lib/api";
import { ADMIN_API } from "../lib/constants";
import { NewsStory } from "../lib/newsTypes";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AlertTriangle, BadgeCheck, Check, ExternalLink, Loader2, Pencil, X } from "lucide-react";
import { toast } from "sonner";

const VERDICTS = {
  KEEP: { label: "Keep", style: "bg-emerald-600 text-white" },
  UNSURE: { label: "Unsure", style: "bg-amber-600 text-white" },
  DROP: { label: "Drop", style: "bg-zinc-700 text-zinc-200" },
};

const labelClass = "text-xs uppercase tracking-wider text-zinc-500 mb-1";

function SourceLink({ url, children }: { url: string; children: React.ReactNode }) {
  if (!isWebLink(url)) return <span className="text-zinc-300">{children} (bad link)</span>;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      title={url}
      className="inline-flex items-center gap-1 text-sky-400 hover:text-sky-300 hover:underline"
    >
      {children}
      <ExternalLink className="w-3 h-3 shrink-0" />
    </a>
  );
}

/** One story with what the reviewer needs to decide, and the decision buttons. */
export default function StoryCard({
  story,
  decision,
  onEdit,
  onDone,
}: {
  story: NewsStory;
  /** What was just decided, such as "Approved"; it then has no buttons any more. */
  decision: string | null;
  onEdit: () => void;
  onDone: (decision: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState("");
  const decisionRef = useRef<HTMLParagraphElement>(null);

  // The button that had the focus is gone; go on from here, not from the top of the page.
  useEffect(() => {
    if (decision && document.activeElement === document.body) {
      decisionRef.current?.focus({ preventScroll: true });
    }
  }, [decision]);

  const approved = story.status === "APPROVED";
  const pending = story.status === "PENDING";
  const verdict = story.verdict && VERDICTS[story.verdict];
  // A story that was public may have been right, so the filter does not learn from taking it down.
  const whyLabel = approved ? "Why? (optional)" : "Why? The filter learns only from a reason (optional)";
  const when = formatDateRange(story.starts_on, story.ends_on);
  /** The filter left something out that the public must see, so it is written before approving. */
  const missing = [
    !story.headline && "headline",
    !story.summary && "summary",
    !story.hashtag && "hashtag",
  ].filter(Boolean);
  /** Why approving it is not enough to show it. */
  const hidden = !story.source.show_in_app
    ? story.other_sources.length > 0
      ? "Its main source is turned off in the app (see Setup). It only shows if another source is on."
      : "Its source is turned off in the app (see Setup)."
    : story.show_until < todayIso()
      ? "Its last day in the app has passed."
      : null;

  async function decide(url: string, done: string, message: string, body?: { note: string | null }) {
    setBusy(true);
    try {
      await adminJson(url, { method: "POST", body });
      toast.success(message);
      setRejecting(false);
      onDone(done);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "That did not work");
    } finally {
      setBusy(false);
    }
  }

  const approve = () =>
    decide(
      ADMIN_API.approveNewsStory(story.id),
      "Approved",
      `Approved. ${hidden ?? "It is in the app now."}`,
    );
  const reject = (e: React.FormEvent) => {
    e.preventDefault();
    const done = approved ? "Taken down" : "Rejected";
    decide(ADMIN_API.rejectNewsStory(story.id), done, done, { note: note.trim() || null });
  };

  return (
    <article
      aria-label={story.headline || story.source_title || "No headline"}
      className={`grid gap-5 lg:grid-cols-[3fr_2fr] rounded-lg border border-zinc-800 bg-zinc-900/50 p-4 transition-opacity ${
        decision ? "opacity-50" : ""
      }`}
    >
      <div className="min-w-0 flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-400">
          <Badge className={verdict ? verdict.style : "bg-blue-700 text-white"}>
            {verdict ? verdict.label : "Added by Ops"}
          </Badge>
          <Badge variant="outline" className="border-zinc-700 text-zinc-300">
            {newsCategory(story.category).label}
          </Badge>
          {story.hashtag && <span className="text-zinc-200">{story.hashtag}</span>}
          {story.place && <span>· {story.place}</span>}
        </div>

        <div className={story.replaces ? "grid gap-4 sm:grid-cols-2" : ""}>
          {story.replaces && (
            <div className="min-w-0 rounded-md border border-zinc-800 p-3">
              <p className={labelClass}>Old version, leaves when you approve</p>
              <p className="text-base leading-snug font-semibold text-zinc-400 break-words">{story.replaces.headline}</p>
              <p className="text-sm leading-snug text-zinc-500 mt-1 break-words">{story.replaces.summary}</p>
              <p className="text-xs text-zinc-500 mt-2">
                {formatDateRange(null, story.replaces.ends_on) || "No last day"}
              </p>
            </div>
          )}
          <div className={story.replaces ? "min-w-0 rounded-md border border-zinc-600 p-3" : ""}>
            {story.replaces && <p className={labelClass}>New version</p>}
            <h2 className="text-base leading-snug font-semibold text-zinc-100 break-words">
              {story.headline || <span className="text-zinc-500">{story.source_title || "No headline"}</span>}
            </h2>
            <p className="text-sm leading-snug text-zinc-300 mt-1 break-words">{story.summary}</p>
            <p className="text-xs text-zinc-400 mt-2">
              <span className="text-zinc-200">{when || "No dates"}</span>
              {approved ? " · in the app until " : " · if approved, in the app until "}
              {formatPlainDate(story.show_until)}
            </p>
          </div>
        </div>
        {missing.length > 0 && (
          <p className="text-xs text-amber-400">
            To show it, first fill in its {new Intl.ListFormat("en").format(missing as string[])}.
          </p>
        )}
        {hidden && <p className="text-xs text-amber-400">{hidden}</p>}

        {decision ? (
          <p ref={decisionRef} tabIndex={-1} className="flex h-8 items-center gap-1.5 text-sm text-zinc-200 outline-none">
            {decision === "Approved" ? <Check className="w-4 h-4" /> : <X className="w-4 h-4" />} {decision}
          </p>
        ) : rejecting ? (
          <form onSubmit={reject} className="flex flex-wrap items-center gap-2">
            <Input
              autoFocus
              value={note}
              onChange={(e) => setNote(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && setRejecting(false)}
              maxLength={500}
              aria-label={whyLabel}
              placeholder={whyLabel}
              className="h-8 flex-1 min-w-[12rem] text-sm bg-zinc-800 border-zinc-700 text-zinc-200"
            />
            <Button type="submit" size="sm" disabled={busy} className="bg-red-700 hover:bg-red-600 text-white">
              {busy && <Loader2 className="animate-spin" />}
              {approved ? "Take down" : "Reject"}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setRejecting(false)} className="text-zinc-400">
              Cancel
            </Button>
          </form>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {!approved && (
              <Button size="sm" onClick={approve} disabled={busy || missing.length > 0} className="bg-emerald-700 hover:bg-emerald-600 text-white">
                {busy ? <Loader2 className="animate-spin" /> : <Check />}
                {pending ? "Approve" : "Bring back"}
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={onEdit} disabled={busy} className="text-zinc-300">
              <Pencil /> Edit
            </Button>
            {(pending || approved) && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setRejecting(true)}
                disabled={busy}
                className="text-zinc-300 hover:text-red-400"
              >
                <X /> {approved ? "Take down" : "Reject"}
              </Button>
            )}
          </div>
        )}
      </div>

      <div className="min-w-0 flex flex-col gap-3">
        {story.checks.length > 0 && (
          <div className="flex gap-2 bg-amber-950/40 border border-amber-900 text-amber-300 rounded-lg p-3">
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
            <ul className="min-w-0 space-y-1 text-sm break-words">
              {story.checks.map((check, i) => <li key={i}>{check}</li>)}
            </ul>
          </div>
        )}
        {story.review_note && (
          <div>
            <p className={labelClass}>Note from Ops</p>
            <p className="text-sm leading-snug text-zinc-300 break-words">{story.review_note}</p>
          </div>
        )}
        {story.reason && (
          <div>
            <p className={labelClass}>
              {story.verdict === "DROP" ? "Why the filter left it out" : "Why the filter chose it"}
            </p>
            <p className="text-sm leading-snug text-zinc-300 break-words">{story.reason}</p>
          </div>
        )}
        {story.proof.length > 0 && (
          <div>
            <p className={labelClass}>Proof on the page</p>
            {story.proof.map((quote, i) => (
              <blockquote key={i} className="border-l-2 border-zinc-700 pl-3 mb-1.5 text-sm text-zinc-400 break-words">
                “{quote}”
              </blockquote>
            ))}
          </div>
        )}
        <div>
          <p className={labelClass}>Source</p>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-zinc-400">
            <SourceLink url={story.url}>{story.source.name}</SourceLink>
            {story.source.official && (
              <Badge className="bg-sky-700 text-white"><BadgeCheck /> Official</Badge>
            )}
            {story.published_on && <span className="text-xs">Published {formatPlainDate(story.published_on)}</span>}
          </p>
          {story.source_title && <p className="text-xs text-zinc-500 mt-1 break-words">{story.source_title}</p>}
          {story.other_sources.length > 0 && (
            <p className="flex flex-wrap gap-x-3 gap-y-1 mt-1 text-xs text-zinc-500">
              Also at
              {story.other_sources.map((s) => <SourceLink key={s.url} url={s.url}>{s.name}</SourceLink>)}
            </p>
          )}
        </div>
      </div>
    </article>
  );
}
