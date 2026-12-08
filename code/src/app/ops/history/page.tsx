"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import { adminFetch } from "../lib/api";
import { ADMIN_API } from "../lib/constants";
import {
  ReviewedAction,
  AdminIssueDetail,
  AdminLocalityOption,
  BbmpDraftState,
  GovPortalComplaint,
  GovPortalReportFormValues,
} from "../lib/types";
import { getGovPortalMetadataForHashtags } from "../lib/govPortalMetadata";
import { fetchReportDraft, linkComplaint, reportComplaint } from "../lib/govPortalReport";
import GovPortalReportPanel from "../components/GovPortalReportPanel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Loader2,
  RefreshCw,
  Filter,
  CheckCircle2,
  XCircle,
  Clock,
  User,
  Hash,
  ChevronDown,
  MapPin,
  AlertCircle,
  ImageIcon,
  Landmark,
  Send,
  Link2,
  Search,
} from "lucide-react";
import { toast } from "sonner";

const ACTION_COLORS: Record<string, string> = {
  REPORT: "bg-blue-600 text-white",
  VERIFY: "bg-amber-600 text-white",
  RESOLVE: "bg-emerald-600 text-white",
};

const STATUS_COLORS: Record<string, string> = {
  OPEN: "bg-green-900 text-green-300 border border-green-700",
  ONHOLD: "bg-yellow-900 text-yellow-300 border border-yellow-700",
  RESOLVED: "bg-zinc-700 text-zinc-300 border border-zinc-600",
  REJECTED: "bg-red-900 text-red-300 border border-red-700",
  PENDING: "bg-orange-900 text-orange-300 border border-orange-700",
};

function formatTime(dateStr: string | null) {
  if (!dateStr) return "—";
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return "just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

type IssueCache = Record<number, AdminIssueDetail | "loading" | "error">;

/** The portals' names as the Ops pages show them. */
const PORTAL_LABEL: Record<string, string> = { SMARTONEBLR: "BBMP" };

/** Colours of a filed complaint by its portal status: sky while open, green once closed. */
function complaintTone(status: string) {
  return status === "CLOSED"
    ? { chip: "bg-emerald-950 text-emerald-200 border border-emerald-800", dot: "bg-emerald-400" }
    : { chip: "bg-sky-950 text-sky-300 border border-sky-700", dot: "bg-sky-400" };
}

function formatDateTime(dateStr: string) {
  return new Date(dateStr).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function formatDate(dateStr: string) {
  return new Date(dateStr).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/**
 * A History row's gov portal state: the latest complaint's tracking ID and status, or how many were
 * filed. Nothing for an issue with no complaint.
 */
function PortalChip({ complaints }: { complaints: GovPortalComplaint[] }) {
  const latest = complaints[complaints.length - 1];
  if (!latest) return null;
  const tone = complaintTone(latest.status);
  const portal = PORTAL_LABEL[latest.portal_name] ?? latest.portal_name;
  const filed = complaints.length > 1 ? `Filed ×${complaints.length}` : `#${latest.tracking_id}`;
  return (
    <span className={`inline-flex flex-shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs ${tone.chip}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} />
      {portal} · {filed} · {latest.status}
    </span>
  );
}

/** An issue's complaints, newest first, as the portal's tracking last saw them. */
function ComplaintTimeline({ complaints }: { complaints: GovPortalComplaint[] }) {
  return (
    <ol className="px-3.5 pt-1.5 pb-2.5">
      {[...complaints].reverse().map((c) => {
        const tone = complaintTone(c.status);
        const officer = [
          c.meta_data?.staff_name && `Officer: ${c.meta_data.staff_name}`,
          c.meta_data?.remarks && `“${c.meta_data.remarks}”`,
        ]
          .filter(Boolean)
          .join(" · ");
        return (
          <li
            key={c.tracking_id}
            className="grid grid-cols-[116px_18px_minmax(0,1fr)] gap-2.5 border-b border-zinc-800/60 py-2 last:border-b-0"
          >
            <span className="text-xs text-zinc-400">{formatDateTime(c.created_at)}</span>
            <span className={`mt-1 h-2.5 w-2.5 rounded-full ring-[3px] ring-[#111113] ${tone.dot}`} />
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full px-2 py-px text-[11px] font-semibold ${tone.chip}`}>Filed</span>
                {c.portal_track_link ? (
                  <a
                    href={c.portal_track_link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-mono text-xs text-zinc-200 hover:underline"
                  >
                    #{c.tracking_id}
                  </a>
                ) : (
                  <span className="font-mono text-xs text-zinc-200">#{c.tracking_id}</span>
                )}
                <span className="text-xs text-zinc-400">{c.status} on portal</span>
              </div>
              {officer && <span className="text-xs text-zinc-400">{officer}</span>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Links a complaint filed on BBMP by hand (on SmartOne, or through another environment) to an
 * issue: History then shows it and the tracking job reads its status. Nothing is sent to BBMP.
 * With issueId the form is for that issue; without, the operator types the issue number too.
 */
function LinkComplaintForm({
  issueId,
  onLinked,
  onClose,
}: {
  issueId?: number;
  onLinked: (issueId: number) => void;
  onClose: () => void;
}) {
  const [issueText, setIssueText] = useState("");
  const [complaint, setComplaint] = useState("");
  const [linking, setLinking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const targetIssue = issueId ?? (/^\d+$/.test(issueText.trim()) ? Number(issueText.trim()) : null);
  const complaintOk = /^\d+$/.test(complaint.trim());

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (targetIssue === null || !complaintOk) return;
    setLinking(true);
    setError(null);
    try {
      const trackingId = await linkComplaint(targetIssue, complaint);
      toast.success(`Complaint #${trackingId} linked to issue #${targetIssue}`);
      onLinked(targetIssue);
      setComplaint("");
      if (issueId === undefined) setIssueText("");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLinking(false);
    }
  };

  return (
    <form
      onSubmit={submit}
      className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-3 py-3"
    >
      <p className="mb-2 text-xs text-zinc-400">
        Link a BBMP complaint that was filed by hand. Nothing is sent to BBMP; its status is tracked
        like the complaints Ops files.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {issueId === undefined && (
          <Input
            value={issueText}
            onChange={(e) => setIssueText(e.target.value)}
            placeholder="Issue #"
            inputMode="numeric"
            aria-label="Issue number"
            className="h-8 w-28 border-zinc-700 bg-zinc-950 text-sm text-zinc-200"
          />
        )}
        <Input
          value={complaint}
          onChange={(e) => setComplaint(e.target.value)}
          placeholder="BBMP complaint #"
          inputMode="numeric"
          aria-label="BBMP complaint number"
          autoFocus={issueId !== undefined}
          className="h-8 w-44 border-zinc-700 bg-zinc-950 text-sm text-zinc-200"
        />
        <Button
          type="submit"
          size="sm"
          disabled={linking || targetIssue === null || !complaintOk}
          className="h-8 bg-zinc-200 text-zinc-900 hover:bg-white"
        >
          {linking ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <Link2 className="w-3.5 h-3.5 mr-1" />}
          Link
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={onClose}
          disabled={linking}
          className="h-8 border-zinc-700 text-zinc-300 hover:bg-zinc-800"
        >
          Cancel
        </Button>
      </div>
      {error && <p className="mt-2 text-xs text-red-300">Link failed: {error}</p>}
    </form>
  );
}

/**
 * An issue's gov portal complaints, and a way to report it (again): for example when the portal has
 * left a complaint open for months. Only OPEN issues in a locality with a gov portal can be reported.
 */
function GovPortalSection({
  issue,
  onIssueChanged,
}: {
  issue: AdminIssueDetail;
  onIssueChanged: (issueId: number) => void;
}) {
  const { localityKey, metadata } = getGovPortalMetadataForHashtags(
    issue.location?.locality?.hashtags,
  );
  const complaints = issue.gov_portal_data ?? [];
  const portalName = localityKey === "bengaluru" ? "BBMP" : "gov portal";
  const portalTitle = localityKey === "bengaluru" ? "BBMP · SmartOne BLR" : "Gov portal";
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<BbmpDraftState | undefined>(undefined);
  const [reporting, setReporting] = useState(false);
  const [trackingId, setTrackingId] = useState<number | null>(null);
  const [outcomeUnknown, setOutcomeUnknown] = useState<string | null>(null);
  // The last attempt's error while this page is open: failed attempts are not saved
  const [failure, setFailure] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [linkOpen, setLinkOpen] = useState(false);

  const loadDraft = useCallback(async () => {
    setDraft({ status: "loading" });
    try {
      setDraft({ status: "ready", draft: await fetchReportDraft(issue.id) });
    } catch (err) {
      setDraft({ status: "failed", message: err instanceof Error ? err.message : String(err) });
    }
  }, [issue.id]);

  const start = () => {
    setOpen(true);
    setTrackingId(null);
    setOutcomeUnknown(null);
    setFailure(null);
    setAttempt((n) => n + 1);
    if (!draft || draft.status === "failed") loadDraft();
  };

  const report = async (values: GovPortalReportFormValues, force: boolean) => {
    setReporting(true);
    try {
      const outcome = await reportComplaint(issue.id, values, { force });
      if (outcome.ok) {
        setOutcomeUnknown(null);
        setFailure(null);
        setTrackingId(outcome.trackingId);
        toast.success(`Issue #${issue.id} reported. Tracking ID: ${outcome.trackingId}`);
        onIssueChanged(issue.id);
        return;
      }
      if (outcome.kind === "outcome_unknown") {
        setOutcomeUnknown(outcome.message);
        toast.error("The complaint may have been filed: check the portal", { duration: 5000 });
        return;
      }
      setFailure(outcome.message);
      toast.error(`Report failed: ${outcome.message}`, { duration: 6000 });
    } finally {
      setReporting(false);
    }
  };

  const canReport = Boolean(metadata) && issue.status === "OPEN";
  // A complaint filed by hand can be linked to any issue in a locality with a gov portal
  if (complaints.length === 0 && !metadata) return null;
  const latest = complaints[complaints.length - 1];
  const reported = complaints.length === 1 ? "once" : `${complaints.length} times`;

  return (
    <div className="mt-3 rounded-lg border border-zinc-800 bg-[#111113]">
      <div className="flex flex-wrap items-center gap-2.5 border-b border-zinc-800 px-3.5 py-3">
        <Landmark className="h-4 w-4 text-zinc-400" />
        <div className="mr-auto flex flex-col gap-0.5">
          <span className="text-sm font-semibold text-zinc-200">{portalTitle}</span>
          <span className="text-xs text-zinc-400">
            {latest
              ? `Reported ${reported} · last filed ${formatDate(latest.created_at)}${
                  latest.updated_at ? ` · tracked ${formatTime(latest.updated_at)}` : ""
                }`
              : `Not reported to ${portalName}`}
          </span>
        </div>
        {canReport && !open && (
          <Button
            size="sm"
            variant={latest ? "outline" : "default"}
            onClick={start}
            className={
              latest
                ? "h-8 border-zinc-700 text-zinc-300 hover:bg-zinc-800"
                : "h-8 bg-zinc-200 text-zinc-900 hover:bg-white"
            }
          >
            <Send className="w-3.5 h-3.5 mr-1" />
            {latest ? `Report to ${portalName} again` : `Report to ${portalName}`}
          </Button>
        )}
        {metadata && !linkOpen && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setLinkOpen(true)}
            title={`Link a ${portalName} complaint that was filed by hand`}
            className="h-8 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
          >
            <Link2 className="w-3.5 h-3.5 mr-1" />
            Link complaint
          </Button>
        )}
      </div>

      {linkOpen && (
        <div className="m-3">
          <LinkComplaintForm
            issueId={issue.id}
            onLinked={onIssueChanged}
            onClose={() => setLinkOpen(false)}
          />
        </div>
      )}

      {failure && (
        <p className="mx-3.5 mt-3 rounded-md border border-red-900 bg-red-950/40 px-3 py-2 text-xs text-red-200">
          Report failed: {failure}
        </p>
      )}

      {complaints.length > 0 && <ComplaintTimeline complaints={complaints} />}

      {open && metadata && (
        <div className="m-3 rounded-lg border border-zinc-800 bg-zinc-900/60 px-3 py-3">
          {complaints.length > 0 && trackingId === null && (
            <p className="mb-2 text-xs text-amber-400">
              This files another complaint for this issue on {portalName}, next to the{" "}
              {complaints.length === 1 ? "one" : complaints.length} above.
            </p>
          )}
          <GovPortalReportPanel
            issue={issue}
            metadata={metadata}
            localityKey={localityKey}
            draft={draft}
            onRetryDraft={() => loadDraft()}
            onReport={report}
            reporting={reporting}
            trackingId={trackingId}
            outcomeUnknown={outcomeUnknown}
            resetKey={`${issue.id}-${attempt}`}
            title={complaints.length > 0 ? `Report to ${portalName} again` : `Report to ${portalName}`}
            reportLabel={complaints.length > 0 ? "Report again" : `Report to ${portalName}`}
            extraButtons={
              <Button
                size="sm"
                variant="outline"
                onClick={() => setOpen(false)}
                disabled={reporting}
                className="border-zinc-700 text-zinc-300 hover:bg-zinc-800"
              >
                {trackingId !== null ? "Close" : "Cancel"}
              </Button>
            }
          />
        </div>
      )}
    </div>
  );
}

/** The issue's reviewed actions on this page, newest first. */
function ReviewHistory({ reviews }: { reviews: ReviewedAction[] }) {
  if (reviews.length === 0) return null;
  return (
    <div className="mt-3">
      <p className="mb-1 text-[11px] uppercase tracking-wider text-zinc-500">Review history</p>
      <ul className="flex flex-col gap-1 text-xs text-zinc-400">
        {reviews.map((r) => (
          <li key={r.action_id}>
            <span className={ACTION_TEXT[r.action] ?? "text-zinc-300"}>{r.action}</span> by @
            {r.submitted_by_username} ·{" "}
            <span className={r.approval_status === "APPROVED" ? "text-emerald-400" : "text-red-400"}>
              {r.approval_status.toLowerCase()}
            </span>
            {r.approved_by_username ? ` by ${r.approved_by_username}` : ""}
            {r.approved_at ? ` · ${formatDate(r.approved_at)}` : ""}
          </li>
        ))}
      </ul>
    </div>
  );
}

const ACTION_TEXT: Record<string, string> = {
  REPORT: "text-blue-300",
  VERIFY: "text-amber-400",
  RESOLVE: "text-emerald-400",
};

function IssueDetailPanel({
  issue,
  reviews,
  onIssueChanged,
}: {
  issue: AdminIssueDetail;
  reviews: ReviewedAction[];
  onIssueChanged: (issueId: number) => void;
}) {
  const [selectedPhoto, setSelectedPhoto] = useState(0);
  const photos = issue.media_urls ?? [];

  return (
    <div className="mt-3 pt-3 border-t border-zinc-800">

      {/* Photos — matches ReviewCard exactly */}
      {photos.length > 0 ? (
        <div className="mb-3">
          <div className="relative rounded-lg overflow-hidden bg-zinc-800 h-48">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={photos[selectedPhoto]?.url ?? photos[selectedPhoto]?.url_thumbnail}
              alt="Issue photo"
              className="w-full h-full object-cover"
            />
            {photos.length > 1 && (
              <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex gap-1">
                {photos.map((_, i) => (
                  <button
                    key={i}
                    onClick={() => setSelectedPhoto(i)}
                    className={`w-2 h-2 rounded-full transition ${i === selectedPhoto ? "bg-white" : "bg-white/40"}`}
                  />
                ))}
              </div>
            )}
          </div>
          {photos.length > 1 && (
            <div className="flex gap-1.5 mt-2 overflow-x-auto">
              {photos.map((p, i) => (
                <button
                  key={i}
                  onClick={() => setSelectedPhoto(i)}
                  className={`flex-shrink-0 w-12 h-12 rounded overflow-hidden border-2 transition ${
                    i === selectedPhoto ? "border-white" : "border-zinc-700 opacity-60"
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.url_thumbnail ?? p.url} alt="" className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="mb-3 rounded-lg bg-zinc-800 h-24 flex items-center justify-center">
          <ImageIcon className="w-8 h-8 text-zinc-600" />
          <span className="text-zinc-600 text-sm ml-2">No media</span>
        </div>
      )}

      {/* Description */}
      <p className="text-sm text-zinc-300 mb-2">
        {issue.description || <span className="text-zinc-600 italic">No description</span>}
      </p>

      {/* Meta row — type, location, reporter */}
      <div className="flex flex-wrap gap-3 text-xs text-zinc-500">
        {issue.type && (
          <span className="capitalize">{issue.type.toLowerCase().replace("_", " ")}</span>
        )}
        {issue.location && (
          <span className="flex items-center gap-1">
            <MapPin className="w-3 h-3" />
            {issue.location.colloquial_name ?? issue.location.address ?? "Unknown"}
          </span>
        )}
        {issue.user?.username && (
          <span className="flex items-center gap-1">
            <User className="w-3 h-3" />
            {issue.user.username}
          </span>
        )}
        {issue.location?.lat != null && (
          <a
            href={`https://maps.google.com/?q=${issue.location.lat},${issue.location.lng}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-blue-400 hover:underline"
          >
            {issue.location.lat.toFixed(5)}, {issue.location.lng.toFixed(5)}
          </a>
        )}
      </div>

      {/* Stats */}
      <div className="flex gap-4 mt-2 text-xs text-zinc-500">
        <span>Verifications: {issue.verify_count ?? 0}</span>
        <span>Issue #{issue.id}</span>
        {issue.status && (
          <Badge className={`text-[10px] px-1.5 py-0 ${STATUS_COLORS[issue.status] ?? "bg-zinc-700 text-zinc-300"}`}>
            {issue.status}
          </Badge>
        )}
      </div>

      <ReviewHistory reviews={reviews} />

      <GovPortalSection issue={issue} onIssueChanged={onIssueChanged} />
    </div>
  );
}

/** Rows shown at first, and added by each Load more. */
const PAGE_SIZE = 20;

/** The issue in an API answer: GET /api/v1/issue/{id} wraps it in data.issue. */
function readIssue(json: { data?: { issue?: AdminIssueDetail } | AdminIssueDetail }): AdminIssueDetail {
  const data = json.data as { issue?: AdminIssueDetail } | undefined;
  return (data?.issue ?? json.data ?? json) as AdminIssueDetail;
}

export default function HistoryPage() {
  const [actions, setActions] = useState<ReviewedAction[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionFilter, setActionFilter] = useState<string | null>(null);
  const [outcomeFilter, setOutcomeFilter] = useState<string | null>(null);
  const [reportedOnly, setReportedOnly] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [issueCache, setIssueCache] = useState<IssueCache>({});
  // Issue # search: the digits typed; an issue not in the list is loaded on its own
  const [query, setQuery] = useState("");
  const [searched, setSearched] = useState<AdminIssueDetail | "loading" | "error" | null>(null);
  // Locality filter: the issues the app's feed lists for the picked locality
  const [localities, setLocalities] = useState<AdminLocalityOption[]>([]);
  const [locality, setLocality] = useState("");
  const [localityIds, setLocalityIds] = useState<Set<number> | "loading" | "error" | null>(null);
  const [visible, setVisible] = useState(PAGE_SIZE);

  const fetchHistory = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminFetch(ADMIN_API.recentActions);
      if (!res.ok) throw new Error(`Failed: ${res.status}`);
      const json = await res.json();
      setActions(json.data ?? []);
    } catch (err) {
      toast.error(`Failed to load history: ${err}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  useEffect(() => {
    (async () => {
      try {
        const res = await adminFetch(ADMIN_API.quizLocalities);
        if (!res.ok) throw new Error(`${res.status}`);
        const json = await res.json();
        setLocalities(json.data ?? []);
      } catch {
        // the filter then offers All localities only
      }
    })();
  }, []);

  useEffect(() => {
    if (!locality) {
      setLocalityIds(null);
      return;
    }
    let cancelled = false;
    setLocalityIds("loading");
    (async () => {
      try {
        const res = await adminFetch(ADMIN_API.issuesInLocality(locality));
        if (!res.ok) throw new Error(`${res.status}`);
        const json = await res.json();
        const issues: { id: number }[] = json.data?.issues ?? [];
        if (!cancelled) setLocalityIds(new Set(issues.map((i) => i.id)));
      } catch {
        if (!cancelled) setLocalityIds("error");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [locality]);

  const toggleRow = useCallback(async (action: ReviewedAction) => {
    const id = action.action_id;
    if (expandedId === id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(id);
    const issueId = action.issue_id;
    if (issueCache[issueId]) return;

    setIssueCache((prev) => ({ ...prev, [issueId]: "loading" }));
    try {
      const res = await adminFetch(ADMIN_API.issue(issueId));
      if (!res.ok) throw new Error(`${res.status}`);
      const json = await res.json();
      const issue = readIssue(json);
      setIssueCache((prev) => ({ ...prev, [issueId]: issue }));
    } catch {
      setIssueCache((prev) => ({ ...prev, [issueId]: "error" }));
    }
  }, [expandedId, issueCache]);

  // Reload one issue in place (after a report), keeping what is shown until the new copy arrives
  const refreshIssue = useCallback(async (issueId: number) => {
    try {
      const res = await adminFetch(ADMIN_API.issue(issueId));
      if (!res.ok) return;
      const json = await res.json();
      const issue = readIssue(json);
      setIssueCache((prev) => ({ ...prev, [issueId]: issue }));
      setSearched((prev) => (prev && typeof prev === "object" && prev.id === issueId ? issue : prev));
      // The issue's rows show its complaints too
      setActions((prev) =>
        prev.map((a) =>
          a.issue_id === issueId ? { ...a, gov_portal_data: issue.gov_portal_data ?? [] } : a,
        ),
      );
    } catch {
      // keep the copy shown
    }
  }, []);

  const issueQuery = query.trim().replace(/^#/, "");
  const issueNumber = /^\d+$/.test(issueQuery) ? Number(issueQuery) : null;

  const filtered = actions.filter((a) => {
    if (actionFilter && a.action !== actionFilter) return false;
    if (outcomeFilter && a.approval_status !== outcomeFilter) return false;
    if (reportedOnly && !a.gov_portal_data?.length) return false;
    if (issueNumber !== null && a.issue_id !== issueNumber) return false;
    if (localityIds instanceof Set && !localityIds.has(a.issue_id)) return false;
    return true;
  });

  // Each issue's reviewed actions, newest first (the list comes newest first)
  const reviewsByIssue = useMemo(() => {
    const map: Record<number, ReviewedAction[]> = {};
    for (const a of actions) (map[a.issue_id] ??= []).push(a);
    return map;
  }, [actions]);

  // A filter change starts the list again from the top
  useEffect(() => {
    setVisible(PAGE_SIZE);
  }, [actionFilter, outcomeFilter, reportedOnly, issueQuery, locality]);

  // An issue number with no row here: load that issue on its own (never reviewed, or older)
  const inList = issueNumber !== null && actions.some((a) => a.issue_id === issueNumber);
  useEffect(() => {
    if (issueNumber === null || inList) {
      setSearched(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearched("loading");
      try {
        const res = await adminFetch(ADMIN_API.issue(issueNumber));
        if (!res.ok) throw new Error(`${res.status}`);
        const issue = readIssue(await res.json());
        if (!cancelled) setSearched(issue);
      } catch {
        if (!cancelled) setSearched("error");
      }
    }, 400);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [issueNumber, inList]);

  const shown = filtered.slice(0, visible);
  const localityName = localities.find((l) => l.hashtag === locality)?.hashtag ?? locality;

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[80vh]">
        <Loader2 className="w-8 h-8 text-zinc-600 animate-spin" />
      </div>
    );
  }

  return (
    <div className="px-4 py-6 max-w-4xl mx-auto">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <h1 className="text-lg font-semibold text-zinc-200 mr-auto">
          All Issues{" "}
          <span className="font-normal text-zinc-500">
            · {filtered.length} reviewed actions{locality ? ` in ${localityName}` : ""}
          </span>
        </h1>
        <label className="flex items-center gap-1.5 text-xs text-zinc-400">
          Locality
          <select
            value={locality}
            onChange={(e) => setLocality(e.target.value)}
            className="h-8 rounded-md border border-zinc-700 bg-zinc-900 px-2 text-sm text-zinc-200"
          >
            <option value="">All localities</option>
            {localities.map((l) => (
              <option key={l.id} value={l.hashtag}>
                {l.hashtag}
              </option>
            ))}
          </select>
        </label>
        <div className="relative">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Issue #"
            inputMode="numeric"
            aria-label="Find issue by number"
            className="h-8 w-28 border-zinc-700 bg-zinc-900 pl-7 text-sm text-zinc-200"
          />
        </div>
        {!linkOpen && (
          <Button
            onClick={() => setLinkOpen(true)}
            variant="outline"
            size="sm"
            className="border-zinc-700 text-zinc-300 hover:bg-zinc-800"
          >
            <Link2 className="w-3.5 h-3.5 mr-1" />
            Link complaint
          </Button>
        )}
        <Button onClick={fetchHistory} variant="ghost" size="sm" className="text-zinc-400">
          <RefreshCw className="w-4 h-4" />
        </Button>
      </div>

      {linkOpen && (
        <div className="mb-4">
          <LinkComplaintForm onLinked={refreshIssue} onClose={() => setLinkOpen(false)} />
        </div>
      )}

      {/* Filters row */}
      <div className="flex flex-wrap items-center gap-4 mb-4">
        <div className="flex items-center gap-1">
          <Filter className="w-3.5 h-3.5 text-zinc-500" />
          {[null, "REPORT", "VERIFY", "RESOLVE"].map((f) => (
            <button
              key={f ?? "all"}
              onClick={() => setActionFilter(f)}
              className={`px-2 py-1 text-xs rounded transition ${
                actionFilter === f ? "bg-zinc-700 text-white" : "text-zinc-400 hover:bg-zinc-800"
              }`}
            >
              {f ?? "All"}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1">
          {[null, "APPROVED", "REJECTED"].map((f) => (
            <button
              key={f ?? "outcome-all"}
              onClick={() => setOutcomeFilter(f)}
              className={`flex items-center gap-1 px-2 py-1 text-xs rounded transition ${
                outcomeFilter === f
                  ? f === "APPROVED"
                    ? "bg-emerald-700 text-white"
                    : f === "REJECTED"
                    ? "bg-red-700 text-white"
                    : "bg-zinc-700 text-white"
                  : "text-zinc-400 hover:bg-zinc-800"
              }`}
            >
              {f === "APPROVED" && <CheckCircle2 className="w-3 h-3" />}
              {f === "REJECTED" && <XCircle className="w-3 h-3" />}
              {f ?? "All outcomes"}
            </button>
          ))}
        </div>

        <button
          onClick={() => setReportedOnly((on) => !on)}
          aria-pressed={reportedOnly}
          title="Issues with a complaint filed on the govt portal. Bengaluru (BBMP) only for now."
          className={`flex items-center gap-1.5 px-2.5 py-1 text-xs rounded border transition ${
            reportedOnly
              ? "border-sky-700 bg-sky-950 text-sky-300"
              : "border-zinc-700 text-zinc-400 hover:bg-zinc-800"
          }`}
        >
          <Landmark className="w-3 h-3" />
          Reported to govt
        </button>
      </div>

      {locality && (
        <p className="mb-3 text-xs text-zinc-500">
          {localityIds === "loading"
            ? `Loading the issues of ${localityName}…`
            : localityIds === "error"
            ? `Could not load the issues of ${localityName}; showing every locality.`
            : `Issues the app lists for ${localityName}: rejected issues and those before Feb 2026 are not included.`}
        </p>
      )}

      {/* An issue number not in this list, loaded on its own */}
      {issueNumber !== null && !inList && searched !== null && (
        <div className="mb-4 rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-3">
          {searched === "loading" && (
            <div className="flex items-center gap-2 text-xs text-zinc-500">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Loading issue #{issueNumber}…
            </div>
          )}
          {searched === "error" && (
            <div className="flex items-center gap-2 text-xs text-red-400">
              <AlertCircle className="w-3.5 h-3.5" />
              Issue #{issueNumber} was not found.
            </div>
          )}
          {searched && typeof searched === "object" && (
            <>
              <p className="text-xs text-zinc-400">
                Issue #{searched.id} has no reviewed action in this list.
              </p>
              <IssueDetailPanel issue={searched} reviews={[]} onIssueChanged={refreshIssue} />
            </>
          )}
        </div>
      )}

      {/* List */}
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 gap-2">
          <Clock className="w-8 h-8 text-zinc-600" />
          <p className="text-zinc-500 text-sm">
            {actions.length === 0 ? "No reviewed actions yet." : "No results match your filters."}
          </p>
          <button
            onClick={() => {
              setActionFilter(null);
              setOutcomeFilter(null);
              setReportedOnly(false);
              setQuery("");
              setLocality("");
            }}
            className="text-xs text-zinc-400 hover:text-white underline"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {shown.map((action) => {
            const approved = action.approval_status === "APPROVED";
            const isExpanded = expandedId === action.action_id;
            const cachedIssue = issueCache[action.issue_id];

            return (
              <div
                key={action.action_id}
                className="bg-zinc-900 border border-zinc-800 rounded-lg px-4 py-3"
              >
                {/* Row — clickable to expand */}
                <button
                  onClick={() => toggleRow(action)}
                  className="w-full flex items-center gap-3 text-left"
                >
                  {/* Outcome icon */}
                  <div className="flex-shrink-0">
                    {approved ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                    ) : (
                      <XCircle className="w-5 h-5 text-red-500" />
                    )}
                  </div>

                  {/* Action type badge */}
                  <Badge
                    className={`text-xs font-semibold flex-shrink-0 ${ACTION_COLORS[action.action] ?? "bg-zinc-700 text-white"}`}
                  >
                    {action.action}
                  </Badge>

                  {/* Outcome badge */}
                  <Badge
                    className={`text-xs font-semibold flex-shrink-0 ${
                      approved
                        ? "bg-emerald-900 text-emerald-300 border border-emerald-700"
                        : "bg-red-900 text-red-300 border border-red-700"
                    }`}
                  >
                    {action.approval_status}
                  </Badge>

                  {/* Issue + user */}
                  <div className="flex-1 min-w-0 flex items-center gap-3 flex-wrap">
                    <span className="flex items-center gap-1 text-xs text-zinc-400">
                      <Hash className="w-3 h-3" />
                      Issue {action.issue_id}
                    </span>
                    <span className="flex items-center gap-1 text-xs text-zinc-400">
                      <User className="w-3 h-3" />
                      {action.submitted_by_username}
                    </span>
                  </div>

                  <PortalChip complaints={action.gov_portal_data ?? []} />

                  {/* Timestamp */}
                  <div className="flex-shrink-0 text-right">
                    <p className="text-xs text-zinc-300">{formatTime(action.approved_at)}</p>
                    {action.approved_by_username && (
                      <p className="text-xs text-zinc-500">by {action.approved_by_username}</p>
                    )}
                  </div>

                  {/* Chevron — right side */}
                  <ChevronDown
                    className={`flex-shrink-0 w-4 h-4 text-zinc-500 transition-transform duration-200 ${
                      isExpanded ? "rotate-180" : ""
                    }`}
                  />
                </button>

                {/* Expandable issue detail */}
                {isExpanded && (
                  <div>
                    {cachedIssue === "loading" && (
                      <div className="mt-3 pt-3 border-t border-zinc-800 flex items-center gap-2 text-xs text-zinc-500">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Loading issue details…
                      </div>
                    )}
                    {cachedIssue === "error" && (
                      <div className="mt-3 pt-3 border-t border-zinc-800 flex items-center gap-2 text-xs text-red-400">
                        <AlertCircle className="w-3.5 h-3.5" />
                        Failed to load issue details.
                      </div>
                    )}
                    {cachedIssue && cachedIssue !== "loading" && cachedIssue !== "error" && (
                      <IssueDetailPanel
                        issue={cachedIssue}
                        reviews={reviewsByIssue[action.issue_id] ?? []}
                        onIssueChanged={refreshIssue}
                      />
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {filtered.length > 0 && (
        <div className="mt-4 flex items-center justify-center gap-3 text-xs text-zinc-400">
          {shown.length < filtered.length && (
            <Button
              onClick={() => setVisible((n) => n + PAGE_SIZE)}
              variant="outline"
              size="sm"
              className="border-zinc-700 text-zinc-300 hover:bg-zinc-800"
            >
              Load more
            </Button>
          )}
          <span>
            Showing {shown.length} of {filtered.length}
          </span>
        </div>
      )}
    </div>
  );
}
