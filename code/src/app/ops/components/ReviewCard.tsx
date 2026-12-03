"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Check,
  X,
  MapPin,
  Clock,
  User,
  ArrowRight,
  ImageIcon,
  Loader2,
  BarChart3,
  Maximize2,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Pencil,
  Send,
} from "lucide-react";
import {
  PendingAction,
  AdminIssueDetail,
  UserSummary,
  TransitionInfo,
  GovPortalReportFormValues,
  GovPortalDecision,
  BbmpDraftState,
  BbmpReportDraft,
  getTransitionInfo,
} from "../lib/types";
import { useState, useRef, useCallback, useEffect } from "react";
import { GovPortalLocalityMetadata } from "../lib/govPortalMetadata";

interface ReviewCardProps {
  action: PendingAction;
  issue: AdminIssueDetail | null;
  issueLoading: boolean;
  userSummary: UserSummary | null;
  onApprove: (actionId: number) => void;
  onReject: (actionId: number) => void;
  onReportGovPortal: (values: GovPortalReportFormValues) => void;
  reportingGovPortal: boolean;
  govPortalLocalityKey?: string;
  govPortalMetadata?: GovPortalLocalityMetadata;
  govPortalDecision: GovPortalDecision | null;
  govPortalTrackingId: number | null;
  /** The AI's draft of the complaint (category, sub-category, description); undefined before it is asked for */
  govPortalDraft?: BbmpDraftState;
  onRetryGovPortalDraft: (issueId: number) => void;
  onGovPortalDecisionChange: (decision: GovPortalDecision | null) => void;
  canModerateAction: boolean;
  processing: boolean;
}

/** The report form as the issue and the AI draft fill it; the reviewer may change any of it. */
function initialGovForm(
  issue: AdminIssueDetail | null,
  metadata: GovPortalLocalityMetadata | undefined,
  draft: BbmpReportDraft | null,
): GovPortalReportFormValues {
  return {
    portal: metadata?.portals[0] ?? "",
    category: draft?.category ?? "",
    subCategory: draft?.sub_category ?? "",
    description: draft?.description ?? issue?.description ?? "",
    mediaUrl: issue?.media_urls?.[0]?.url ?? "",
    latitude: issue?.location?.lat?.toString() ?? "",
    longitude: issue?.location?.lng?.toString() ?? "",
    username: "",
    password: "",
  };
}

const ACTION_COLORS: Record<string, string> = {
  REPORT: "bg-blue-600 text-white",
  VERIFY: "bg-amber-600 text-white",
  RESOLVE: "bg-emerald-600 text-white",
};

const STATUS_COLORS: Record<string, string> = {
  ONHOLD: "bg-zinc-600 text-zinc-200",
  OPEN: "bg-blue-600 text-white",
  PENDING: "bg-amber-600 text-white",
  RESOLVED: "bg-emerald-600 text-white",
  REJECTED: "bg-red-600 text-white",
};

function formatTime(dateStr: string) {
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

/**
 * Full-screen photo viewer. While open it takes every key press first (capture phase) so the review
 * page's shortcuts don't fire behind it: on that page ↑ approves and ↓ rejects. Here ←/→ change
 * photo and Esc closes.
 */
function PhotoViewer({
  urls,
  index,
  onIndexChange,
  onClose,
}: {
  urls: string[];
  index: number;
  onIndexChange: (i: number) => void;
  onClose: () => void;
}) {
  const count = urls.length;
  const go = useCallback(
    (step: number) => onIndexChange((index + step + count) % count),
    [index, count, onIndexChange],
  );

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      e.stopPropagation();
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft" && count > 1) go(-1);
      else if (e.key === "ArrowRight" && count > 1) go(1);
      else return;
      e.preventDefault();
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [go, onClose, count]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Photo viewer"
      className="fixed inset-0 z-50 bg-black/95 flex items-center justify-center"
      onClick={onClose}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={urls[index]}
        alt={`Issue photo ${index + 1} of ${count}`}
        className="max-w-[95vw] max-h-[90vh] object-contain"
        onClick={(e) => e.stopPropagation()}
      />
      <button
        type="button"
        onClick={onClose}
        aria-label="Close"
        className="absolute top-4 right-4 rounded-full bg-zinc-800/80 p-2 text-zinc-100 hover:bg-zinc-700"
      >
        <X className="w-5 h-5" />
      </button>
      {count > 1 && (
        <>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              go(-1);
            }}
            aria-label="Previous photo"
            className="absolute left-4 top-1/2 -translate-y-1/2 rounded-full bg-zinc-800/80 p-2 text-zinc-100 hover:bg-zinc-700"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              go(1);
            }}
            aria-label="Next photo"
            className="absolute right-4 top-1/2 -translate-y-1/2 rounded-full bg-zinc-800/80 p-2 text-zinc-100 hover:bg-zinc-700"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
          <span className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-md bg-zinc-800/80 px-2.5 py-1 text-sm text-zinc-200">
            {index + 1} / {count}
          </span>
        </>
      )}
    </div>
  );
}

export default function ReviewCard({
  action,
  issue,
  issueLoading,
  userSummary,
  onApprove,
  onReject,
  onReportGovPortal,
  reportingGovPortal,
  govPortalLocalityKey,
  govPortalMetadata,
  govPortalDecision,
  govPortalTrackingId,
  govPortalDraft,
  onRetryGovPortalDraft,
  onGovPortalDecisionChange,
  canModerateAction,
  processing,
}: ReviewCardProps) {
  const transition: TransitionInfo = getTransitionInfo(
    action.action,
    issue?.status ?? "UNKNOWN",
  );

  // --- Swipe handling ---
  const cardRef = useRef<HTMLDivElement>(null);
  const [swipeX, setSwipeX] = useState(0);
  const [swiping, setSwiping] = useState(false);
  const touchStartX = useRef(0);

  const onTouchStart = useCallback(
    (e: React.TouchEvent) => {
      if (processing || !canModerateAction) return;
      touchStartX.current = e.touches[0].clientX;
      setSwiping(true);
    },
    [processing, canModerateAction],
  );

  const onTouchMove = useCallback(
    (e: React.TouchEvent) => {
      if (!swiping) return;
      const diff = e.touches[0].clientX - touchStartX.current;
      setSwipeX(diff);
    },
    [swiping],
  );

  const onTouchEnd = useCallback(() => {
    setSwiping(false);
    const THRESHOLD = 100;
    if (swipeX > THRESHOLD && !processing && canModerateAction) {
      onApprove(action.action_id);
    } else if (swipeX < -THRESHOLD && !processing && canModerateAction) {
      onReject(action.action_id);
    }
    setSwipeX(0);
  }, [
    swipeX,
    processing,
    canModerateAction,
    onApprove,
    onReject,
    action.action_id,
  ]);

  // Swipe color indicator
  const swipeBg =
    swipeX > 50
      ? "rgba(34,197,94,0.15)"
      : swipeX < -50
        ? "rgba(239,68,68,0.15)"
        : "transparent";

  // Selected photo for preview
  const [selectedPhoto, setSelectedPhoto] = useState(0);
  // issue.media_urls holds media from every action on the issue in no guaranteed order,
  // so put the photo submitted with THIS action (e.g. the verification photo) first.
  // Signed URLs differ per request, so de-duplicate on the object path (before "?").
  const stripQuery = (u?: string) => (u ?? "").split("?")[0];
  const actionMedia = action.media ?? null;
  const photos = actionMedia
    ? [
        {
          url: actionMedia.url,
          url_thumbnail: actionMedia.url_thumbnail,
          type: actionMedia.type ?? "image",
          description: actionMedia.description ?? null,
        },
        ...(issue?.media_urls ?? []).filter(
          (p) => stripQuery(p.url) !== stripQuery(actionMedia.url),
        ),
      ]
    : issue?.media_urls ?? [];

  const [viewerOpen, setViewerOpen] = useState(false);

  // Reset selected photo (and close the full-screen viewer) when issue or action changes
  useEffect(() => {
    setSelectedPhoto(0);
    setViewerOpen(false);
  }, [issue?.id, action.action_id]);

  // Gov portal report: the AI drafts it, the reviewer reports with one click; the form (Edit) is optional
  const [showGovPortalForm, setShowGovPortalForm] = useState(false);
  const metadata = govPortalMetadata;
  // Only Bengaluru has a gov portal integration today
  const portalName = govPortalLocalityKey === "bengaluru" ? "BBMP" : "gov portal";
  const draft = govPortalDraft?.status === "ready" ? govPortalDraft.draft : null;
  const [govFormValues, setGovFormValues] = useState<GovPortalReportFormValues>(() =>
    initialGovForm(issue, metadata, draft),
  );
  // Set once the reviewer changes the form, so a draft that arrives later never overwrites it
  const [govFormEdited, setGovFormEdited] = useState(false);

  useEffect(() => {
    setGovFormEdited(false);
    setShowGovPortalForm(false);
  }, [issue?.id, action.action_id]);

  useEffect(() => {
    if (!govFormEdited) setGovFormValues(initialGovForm(issue, metadata, draft));
  }, [issue, metadata, draft, govFormEdited]);

  // Open the form when one click cannot report: no draft, no category picked, or no stored login
  useEffect(() => {
    if (
      govPortalDraft?.status === "failed" ||
      (draft && (!draft.category || !draft.sub_category || !draft.login_configured))
    ) {
      setShowGovPortalForm(true);
    }
  }, [govPortalDraft?.status, draft]);

  const subCategoryOptions = metadata?.subcategories[govFormValues.category] ?? [];

  const handleGovFormChange = (
    field: keyof GovPortalReportFormValues,
    value: string,
  ) => {
    setGovFormEdited(true);
    setGovFormValues((prev) =>
      // A new category clears the sub-category: the reviewer picks one of its own
      field === "category"
        ? { ...prev, category: value, subCategory: "" }
        : { ...prev, [field]: value },
    );
  };

  const typedUsername = govFormValues.username.trim() !== "";
  const typedPassword = govFormValues.password !== "";
  const halfLogin = typedUsername !== typedPassword;
  // Without a stored login (the draft says so) the reviewer must type one
  const needsLogin = draft !== null && !draft.login_configured && !typedUsername;
  const govReportReady =
    Boolean(govFormValues.portal && govFormValues.category && govFormValues.subCategory) &&
    !halfLogin &&
    !needsLogin;
  const govReportMissing =
    !govFormValues.category || !govFormValues.subCategory
      ? "Pick a category and sub-category under Edit."
      : halfLogin
        ? draft && !draft.login_configured
          ? `Enter both the ${portalName} username and password.`
          : `Enter both the ${portalName} username and password, or neither to use the saved login.`
        : needsLogin
          ? `No ${portalName} login is saved on the server: enter one under Edit.`
          : null;

  const handleGovPortalSubmit = () => {
    if (!govReportReady || reportingGovPortal || govPortalTrackingId !== null) return;
    onGovPortalDecisionChange("YES");
    onReportGovPortal(govFormValues);
  };

  const moderationBlockedMessage =
    metadata && !canModerateAction
      ? govPortalDecision === "YES"
        ? `Wait for the ${portalName} tracking ID, or choose Don't report, before approving or rejecting.`
        : `Report to ${portalName} or choose Don't report before approving or rejecting.`
      : null;

  return (
    <div
      ref={cardRef}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      style={{
        transform: `translateX(${swipeX}px) rotate(${swipeX * 0.02}deg)`,
        background: swipeBg,
        transition: swiping
          ? "none"
          : "transform 0.3s ease, background 0.3s ease",
      }}
      className="bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden max-w-lg w-full mx-auto"
    >
      {/* Header: action type + timing */}
      <div className="px-4 pt-4 pb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Badge
            className={ACTION_COLORS[action.action] ?? "bg-zinc-600 text-white"}
          >
            {action.action}
          </Badge>
          {issue && (
            <Badge
              variant="outline"
              className={STATUS_COLORS[issue.status] ?? ""}
            >
              {issue.status}
            </Badge>
          )}
        </div>
        <span className="text-xs text-zinc-500 flex items-center gap-1">
          <Clock className="w-3 h-3" />
          {formatTime(action.created_at)}
        </span>
      </div>

      {/* Issue content */}
      <div className="px-4 pb-3">
        {issueLoading ? (
          <div className="flex items-center justify-center h-40">
            <Loader2 className="w-6 h-6 text-zinc-600 animate-spin" />
          </div>
        ) : issue ? (
          <>
            {/* Photos */}
            {photos.length > 0 && (
              <div className="mb-3">
                {/* Whole photo, not cropped (object-contain), so reviewers can tell what it shows.
                    Click to open it full screen. */}
                <div className="relative rounded-lg overflow-hidden bg-zinc-950 h-80 sm:h-[420px]">
                  <button
                    type="button"
                    onClick={() => setViewerOpen(true)}
                    className="group w-full h-full cursor-zoom-in"
                    aria-label="Open photo full screen"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={
                        photos[selectedPhoto]?.url ??
                        photos[selectedPhoto]?.url_thumbnail
                      }
                      alt="Issue photo"
                      className="w-full h-full object-contain"
                    />
                    <span className="absolute top-2 right-2 flex items-center gap-1 rounded-md bg-black/60 px-2 py-1 text-xs text-zinc-200 opacity-80 group-hover:opacity-100">
                      <Maximize2 className="w-3.5 h-3.5" />
                      Full screen
                    </span>
                  </button>
                  {photos.length > 1 && (
                    <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex gap-1">
                      {photos.map((_, i) => (
                        <button
                          key={i}
                          onClick={() => setSelectedPhoto(i)}
                          className={`w-2 h-2 rounded-full transition ${
                            i === selectedPhoto ? "bg-white" : "bg-white/40"
                          }`}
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
                        className={`flex-shrink-0 w-16 h-16 rounded overflow-hidden border-2 transition ${
                          i === selectedPhoto
                            ? "border-white"
                            : "border-zinc-700 opacity-60"
                        }`}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={p.url_thumbnail ?? p.url}
                          alt=""
                          className="w-full h-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                )}
                {viewerOpen && (
                  <PhotoViewer
                    urls={photos.map((p) => p.url ?? p.url_thumbnail ?? "")}
                    index={selectedPhoto}
                    onIndexChange={setSelectedPhoto}
                    onClose={() => setViewerOpen(false)}
                  />
                )}
              </div>
            )}

            {photos.length === 0 && (
              <div className="mb-3 rounded-lg bg-zinc-800 h-24 flex items-center justify-center">
                <ImageIcon className="w-8 h-8 text-zinc-600" />
                <span className="text-zinc-600 text-sm ml-2">No media</span>
              </div>
            )}

            {/* Description */}
            <p className="text-sm text-zinc-300 mb-2">{issue.description}</p>

            {/* Meta: type, location, reporter */}
            <div className="flex flex-wrap gap-3 text-xs text-zinc-500">
              <span className="flex items-center gap-1 capitalize">
                {issue.type.toLowerCase().replace("_", " ")}
              </span>
              <span className="flex items-center gap-1">
                <MapPin className="w-3 h-3" />
                {issue.location?.colloquial_name ??
                  issue.location?.address ??
                  "Unknown"}
              </span>
              <span className="flex items-center gap-1">
                <User className="w-3 h-3" />
                {action.submitted_by_username}
              </span>
            </div>

            {/* Issue stats */}
            <div className="flex gap-4 mt-2 text-xs text-zinc-500">
              <span>Verifications: {issue.verify_count}</span>
              <span>Issue #{issue.id}</span>
            </div>

            {/* User stats panel */}
            {userSummary && (
              <div className="mt-3 p-2.5 rounded-lg bg-zinc-800/60 border border-zinc-700/50">
                <div className="flex items-center gap-1.5 text-xs text-zinc-400 mb-2">
                  <BarChart3 className="w-3 h-3" />
                  <span className="font-medium">Submitter stats</span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div>
                    <div className="text-base font-semibold text-zinc-200">
                      {userSummary.issue_count.total}
                    </div>
                    <div className="text-[10px] text-zinc-500">Reported</div>
                  </div>
                  <div>
                    <div className="text-base font-semibold text-emerald-400">
                      {userSummary.issue_count.resolved}
                    </div>
                    <div className="text-[10px] text-zinc-500">Resolved</div>
                  </div>
                  <div>
                    <div className="text-base font-semibold text-amber-400">
                      {userSummary.issue_count.verify}
                    </div>
                    <div className="text-[10px] text-zinc-500">Verified</div>
                  </div>
                  <div>
                    <div className="text-base font-semibold text-blue-400">
                      {userSummary.issue_count.open}
                    </div>
                    <div className="text-[10px] text-zinc-500">Open</div>
                  </div>
                  <div>
                    <div className="text-base font-semibold text-zinc-400">
                      {userSummary.issue_count.onhold}
                    </div>
                    <div className="text-[10px] text-zinc-500">On Hold</div>
                  </div>
                  <div>
                    <div className="text-base font-semibold text-teal-400">
                      {userSummary.issue_count.resolved_others}
                    </div>
                    <div className="text-[10px] text-zinc-500">Helped Resolve</div>
                  </div>
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="h-24 flex items-center justify-center text-zinc-600 text-sm">
            Failed to load issue details
          </div>
        )}
      </div>

      {/* Transition preview */}
      <div className="px-4 pb-3 border-t border-zinc-800 pt-3">
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="flex items-center gap-1.5 text-emerald-400">
            <Check className="w-3 h-3" />
            <span>{transition.approve.label}</span>
            <ArrowRight className="w-3 h-3 text-zinc-600" />
            <Badge
              className={`text-[10px] px-1.5 py-0 ${STATUS_COLORS[transition.approve.toStatus] ?? "bg-zinc-600"}`}
            >
              {transition.approve.toStatus}
            </Badge>
          </div>
          <div className="flex items-center gap-1.5 text-red-400">
            <X className="w-3 h-3" />
            <span>{transition.reject.label}</span>
            <ArrowRight className="w-3 h-3 text-zinc-600" />
            <Badge
              className={`text-[10px] px-1.5 py-0 ${STATUS_COLORS[transition.reject.toStatus] ?? "bg-zinc-600"}`}
            >
              {transition.reject.toStatus}
            </Badge>
          </div>
        </div>
      </div>

      {/* Action buttons */}
      <div className="grid grid-cols-2 border-t border-zinc-800">
        <Button
          variant="ghost"
          onClick={() => onReject(action.action_id)}
          disabled={processing || !canModerateAction}
          className="rounded-none h-14 text-red-400 hover:bg-red-500/10 hover:text-red-300 text-base font-medium"
        >
          {processing ? (
            <Loader2 className="w-5 h-5 animate-spin" />
          ) : (
            <>
              <X className="w-5 h-5 mr-1" />
              Reject
            </>
          )}
        </Button>
        <Button
          variant="ghost"
          onClick={() => onApprove(action.action_id)}
          disabled={processing || !canModerateAction}
          className="rounded-none h-14 text-emerald-400 hover:bg-emerald-500/10 hover:text-emerald-300 text-base font-medium border-l border-zinc-800"
        >
          {processing ? (
            <Loader2 className="w-5 h-5 animate-spin" />
          ) : (
            <>
              <Check className="w-5 h-5 mr-1" />
              Approve
            </>
          )}
        </Button>
      </div>

      {moderationBlockedMessage && (
        <div className="border-t border-zinc-800 px-4 py-2 text-xs text-amber-400 bg-amber-500/5">
          {moderationBlockedMessage}
        </div>
      )}

      {/* Gov portal reporting: the AI's draft, one click to report; Edit is optional */}
      {metadata && (
        <div className="border-t border-zinc-800 px-4 py-3 bg-zinc-900/60 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium text-zinc-200">Report to {portalName}?</p>
            <p className="text-xs text-zinc-500 capitalize">Locality: {govPortalLocalityKey}</p>
          </div>

          {govPortalTrackingId !== null ? (
            <div className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
              Reported to {portalName}. Tracking ID: {govPortalTrackingId}
            </div>
          ) : (
            <div className="rounded-md border border-zinc-800 bg-zinc-950/60 px-3 py-2 text-xs space-y-1.5">
              <div className="flex items-center gap-1.5 text-zinc-500">
                <Sparkles className="w-3 h-3" />
                {govPortalDraft?.status === "loading" ? (
                  <span className="flex items-center gap-1.5">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    AI is drafting the complaint from the photo&hellip;
                  </span>
                ) : govPortalDraft?.status === "failed" ? (
                  <span className="text-amber-400">
                    AI draft failed: {govPortalDraft.message}{" "}
                    {issue && (
                      <button
                        type="button"
                        onClick={() => onRetryGovPortalDraft(issue.id)}
                        className="underline hover:text-amber-300"
                      >
                        Try again
                      </button>
                    )}
                  </span>
                ) : draft ? (
                  <span>
                    {govFormEdited ? "AI draft, edited" : "AI draft"}
                    {draft.generated_by && <span className="text-zinc-600"> &middot; {draft.generated_by}</span>}
                  </span>
                ) : (
                  <span>Waiting for the issue&hellip;</span>
                )}
              </div>

              {govFormValues.category ? (
                <p className="text-zinc-200">
                  {govFormValues.category}
                  {govFormValues.subCategory && (
                    <span className="text-zinc-400"> &rsaquo; {govFormValues.subCategory}</span>
                  )}
                </p>
              ) : (
                draft?.ai_error && <p className="text-amber-400">{draft.ai_error}</p>
              )}

              {govFormValues.description ? (
                <p className="text-zinc-300">
                  &ldquo;{govFormValues.description}&rdquo;
                  {!govFormEdited && draft?.description_source && (
                    <span className="text-zinc-600">
                      {" "}
                      &middot; {draft.description_source === "AI" ? "written by AI" : "reporter's words"}
                    </span>
                  )}
                </p>
              ) : (
                draft && <p className="text-zinc-500">No description</p>
              )}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              onClick={handleGovPortalSubmit}
              disabled={!govReportReady || reportingGovPortal || govPortalTrackingId !== null}
              className="bg-sky-600 hover:bg-sky-500 text-white"
            >
              {reportingGovPortal ? (
                <>
                  <Loader2 className="w-4 h-4 mr-1 animate-spin" />
                  Reporting&hellip;
                </>
              ) : govPortalTrackingId !== null ? (
                "Reported"
              ) : (
                <>
                  <Send className="w-4 h-4 mr-1" />
                  Report to {portalName}
                </>
              )}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setShowGovPortalForm((open) => !open)}
              disabled={govPortalTrackingId !== null}
              className="border-zinc-700 text-zinc-300 hover:bg-zinc-800"
            >
              <Pencil className="w-4 h-4 mr-1" />
              {showGovPortalForm ? "Hide edit" : "Edit"}
            </Button>
            <Button
              size="sm"
              variant={govPortalDecision === "NO" ? "default" : "outline"}
              onClick={() => {
                onGovPortalDecisionChange("NO");
                setShowGovPortalForm(false);
              }}
              disabled={reportingGovPortal || govPortalTrackingId !== null}
              className={
                govPortalDecision === "NO"
                  ? "bg-zinc-700 text-white hover:bg-zinc-600"
                  : "border-zinc-700 text-zinc-300 hover:bg-zinc-800"
              }
            >
              Don&apos;t report
            </Button>
          </div>

          {govPortalTrackingId === null && govReportMissing && draft && (
            <p className="text-xs text-amber-400">{govReportMissing}</p>
          )}
          {reportingGovPortal && (
            <p className="text-xs text-zinc-500">
              Filing on the portal takes about a minute (up to 300 seconds).
            </p>
          )}

          {showGovPortalForm && govPortalTrackingId === null && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <label className="text-xs text-zinc-400">
                  Portal
                  <select
                    value={govFormValues.portal}
                    onChange={(e) => handleGovFormChange("portal", e.target.value)}
                    className="mt-1 w-full rounded-md border border-zinc-700 bg-zinc-800 px-2 py-1.5 text-zinc-200"
                  >
                    {metadata.portals.map((portal) => (
                      <option key={portal} value={portal}>
                        {portal}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="text-xs text-zinc-400">
                  Category
                  <select
                    value={govFormValues.category}
                    onChange={(e) => handleGovFormChange("category", e.target.value)}
                    className="mt-1 w-full rounded-md border border-zinc-700 bg-zinc-800 px-2 py-1.5 text-zinc-200"
                  >
                    <option value="">Choose&hellip;</option>
                    {metadata.categories.map((category) => (
                      <option key={category} value={category}>
                        {category}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="text-xs text-zinc-400">
                  Sub-category
                  <select
                    value={govFormValues.subCategory}
                    onChange={(e) => handleGovFormChange("subCategory", e.target.value)}
                    className="mt-1 w-full rounded-md border border-zinc-700 bg-zinc-800 px-2 py-1.5 text-zinc-200"
                  >
                    <option value="">Choose&hellip;</option>
                    {subCategoryOptions.map((subCategory) => (
                      <option key={subCategory} value={subCategory}>
                        {subCategory}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="block text-xs text-zinc-400">
                Description (the portal takes letters and spaces only; anything else is removed)
                <textarea
                  value={govFormValues.description}
                  onChange={(e) => handleGovFormChange("description", e.target.value)}
                  rows={3}
                  className="mt-1 w-full rounded-md border border-zinc-700 bg-zinc-800 px-2 py-1.5 text-zinc-200"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <label className="text-xs text-zinc-400 sm:col-span-3">
                  Media URL
                  <input
                    value={govFormValues.mediaUrl}
                    onChange={(e) => handleGovFormChange("mediaUrl", e.target.value)}
                    className="mt-1 w-full rounded-md border border-zinc-700 bg-zinc-800 px-2 py-1.5 text-zinc-200"
                  />
                </label>
                <label className="text-xs text-zinc-400">
                  Latitude
                  <input
                    value={govFormValues.latitude}
                    onChange={(e) => handleGovFormChange("latitude", e.target.value)}
                    className="mt-1 w-full rounded-md border border-zinc-700 bg-zinc-800 px-2 py-1.5 text-zinc-200"
                  />
                </label>
                <label className="text-xs text-zinc-400">
                  Longitude
                  <input
                    value={govFormValues.longitude}
                    onChange={(e) => handleGovFormChange("longitude", e.target.value)}
                    className="mt-1 w-full rounded-md border border-zinc-700 bg-zinc-800 px-2 py-1.5 text-zinc-200"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <label className="text-xs text-zinc-400">
                  {portalName} username
                  <input
                    value={govFormValues.username}
                    onChange={(e) => handleGovFormChange("username", e.target.value)}
                    placeholder={draft && !draft.login_configured ? "Required" : "Saved login"}
                    autoComplete="off"
                    className="mt-1 w-full rounded-md border border-zinc-700 bg-zinc-800 px-2 py-1.5 text-zinc-200"
                  />
                </label>
                <label className="text-xs text-zinc-400">
                  {portalName} password
                  <input
                    type="password"
                    value={govFormValues.password}
                    onChange={(e) => handleGovFormChange("password", e.target.value)}
                    placeholder={draft && !draft.login_configured ? "Required" : "Saved login"}
                    autoComplete="new-password"
                    className="mt-1 w-full rounded-md border border-zinc-700 bg-zinc-800 px-2 py-1.5 text-zinc-200"
                  />
                </label>
              </div>
              <p className="text-[11px] text-zinc-500">
                {draft && !draft.login_configured
                  ? `No ${portalName} login is saved on the server, so enter the #local account's login.`
                  : "Leave the login blank to use the #local account saved on the server."}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Swipe hint (mobile) */}
      <div className="px-4 py-2 text-center text-[10px] text-zinc-600 sm:hidden">
        Swipe right to approve &middot; Swipe left to reject
      </div>
    </div>
  );
}
