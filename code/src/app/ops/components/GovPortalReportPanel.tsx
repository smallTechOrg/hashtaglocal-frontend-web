"use client";

import { Button } from "@/components/ui/button";
import { AlertTriangle, Loader2, RotateCcw, Send, Sparkles } from "lucide-react";
import { ReactNode, useEffect, useState } from "react";
import { GovPortalLocalityMetadata } from "../lib/govPortalMetadata";
import {
  AdminIssueDetail,
  BbmpDraftState,
  BbmpReportDraft,
  GovPortalReportFormValues,
} from "../lib/types";

/**
 * The report as the issue and the AI draft fill it. The reviewer can change the portal, category,
 * sub-category and description; the photo and location are the issue's own and sent as they are.
 */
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
  };
}

const fieldClass =
  "mt-1 w-full rounded-md border border-zinc-700 bg-zinc-800 px-2 py-1.5 text-sm text-zinc-200 disabled:opacity-60";

interface GovPortalReportPanelProps {
  issue: AdminIssueDetail | null;
  metadata: GovPortalLocalityMetadata;
  localityKey?: string;
  /** The AI's draft (category, sub-category, description); undefined before it is asked for */
  draft?: BbmpDraftState;
  onRetryDraft: (issueId: number) => void;
  /** File the complaint; `force` after an unknown outcome the operator checked on the portal */
  onReport: (values: GovPortalReportFormValues, force: boolean) => void;
  reporting: boolean;
  /** Set once filed: the panel then only shows it */
  trackingId: number | null;
  /** Set when the last attempt may have filed (409 OUTCOME_UNKNOWN): the backend's message */
  outcomeUnknown: string | null;
  /** Clears the reviewer's edits when it changes (another issue or action) */
  resetKey: string | number;
  title: string;
  reportLabel: string;
  /** Buttons after Report (the Review page's Don't report, History's Cancel) */
  extraButtons?: ReactNode;
}

/**
 * Report an issue to its gov portal: the form, filled by the AI's draft and editable in place, one
 * click to file it, and, when the outcome is unknown, a retry for after the operator checked that
 * nothing was filed.
 */
export default function GovPortalReportPanel({
  issue,
  metadata,
  localityKey,
  draft: draftState,
  onRetryDraft,
  onReport,
  reporting,
  trackingId,
  outcomeUnknown,
  resetKey,
  title,
  reportLabel,
  extraButtons,
}: GovPortalReportPanelProps) {
  // Only Bengaluru has a gov portal integration today
  const portalName = localityKey === "bengaluru" ? "BBMP" : "gov portal";
  const draft = draftState?.status === "ready" ? draftState.draft.draft : null;
  const [values, setValues] = useState<GovPortalReportFormValues>(() =>
    initialGovForm(issue, metadata, draft),
  );
  // Set once the reviewer changes the form, so a draft that arrives later never overwrites it
  const [edited, setEdited] = useState(false);

  useEffect(() => {
    setEdited(false);
  }, [resetKey]);

  useEffect(() => {
    if (!edited) setValues(initialGovForm(issue, metadata, draft));
  }, [issue, metadata, draft, edited]);

  const subCategoryOptions = metadata.subcategories[values.category] ?? [];

  const handleChange = (field: keyof GovPortalReportFormValues, value: string) => {
    setEdited(true);
    setValues((prev) =>
      // A new category clears the sub-category: the reviewer picks one of its own
      field === "category"
        ? { ...prev, category: value, subCategory: "" }
        : { ...prev, [field]: value },
    );
  };

  const ready = Boolean(values.portal && values.category && values.subCategory);
  const filed = trackingId !== null;
  // After an unknown outcome a plain retry only gets the same answer: the retry below is the way on
  const canReport = ready && !reporting && !filed && !outcomeUnknown;
  const loading = draftState?.status === "loading";

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <p className="text-sm font-medium text-zinc-200">{title}</p>
          {!filed && (draft || loading) && (
            <span className="inline-flex items-center gap-1 rounded-full border border-zinc-700 px-2 py-0.5 text-[11px] text-zinc-400">
              {loading ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Sparkles className="w-3 h-3" />
              )}
              {loading ? "AI drafting…" : edited ? "AI draft, edited" : "AI draft"}
            </span>
          )}
        </div>
        <p className="text-xs text-zinc-500 capitalize">Locality: {localityKey}</p>
      </div>

      {filed ? (
        <div className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
          Reported to {portalName}. Tracking ID: {trackingId}
        </div>
      ) : (
        <div className="space-y-2.5">
          {draftState?.status === "failed" && (
            <p className="text-xs text-amber-400">
              AI draft failed: {draftState.message}{" "}
              {issue && (
                <button
                  type="button"
                  onClick={() => onRetryDraft(issue.id)}
                  className="underline hover:text-amber-300"
                >
                  Try again
                </button>
              )}
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <label className="text-xs text-zinc-400">
              Portal
              <select
                value={values.portal}
                onChange={(e) => handleChange("portal", e.target.value)}
                disabled={reporting}
                className={fieldClass}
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
                value={values.category}
                onChange={(e) => handleChange("category", e.target.value)}
                disabled={reporting}
                title={values.category}
                className={fieldClass}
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
                value={values.subCategory}
                onChange={(e) => handleChange("subCategory", e.target.value)}
                disabled={reporting}
                title={values.subCategory}
                className={fieldClass}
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
              value={values.description}
              onChange={(e) => handleChange("description", e.target.value)}
              disabled={reporting}
              rows={3}
              className={fieldClass}
            />
          </label>
        </div>
      )}

      {outcomeUnknown && !filed && (
        <div className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200 space-y-2">
          <p className="flex items-center gap-1.5 font-medium text-amber-300">
            <AlertTriangle className="w-3.5 h-3.5" />
            The complaint may have been filed
          </p>
          <p className="text-amber-200/80 break-words">{outcomeUnknown}</p>
          <p>
            Check the {portalName} account&apos;s complaints first (SmartOne BLR: My Transactions). If one
            was filed, don&apos;t retry: its number has to be linked to this issue by hand. If nothing
            was filed:
          </p>
          <Button
            size="sm"
            onClick={() => onReport(values, true)}
            disabled={!ready || reporting}
            className="bg-amber-600 hover:bg-amber-500 text-white"
          >
            {reporting ? (
              <Loader2 className="w-4 h-4 mr-1 animate-spin" />
            ) : (
              <RotateCcw className="w-4 h-4 mr-1" />
            )}
            Nothing was filed: retry
          </Button>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          onClick={() => canReport && onReport(values, false)}
          disabled={!canReport}
          className="bg-sky-600 hover:bg-sky-500 text-white"
        >
          {reporting ? (
            <>
              <Loader2 className="w-4 h-4 mr-1 animate-spin" />
              Reporting&hellip;
            </>
          ) : filed ? (
            "Reported"
          ) : (
            <>
              <Send className="w-4 h-4 mr-1" />
              {reportLabel}
            </>
          )}
        </Button>
        {extraButtons}
      </div>

      {!filed && !ready && !loading && (
        <p className="text-xs text-amber-400">Pick a category and sub-category to report.</p>
      )}
      {reporting && (
        <p className="text-xs text-zinc-500">Filing on the portal takes about a minute (up to 300 seconds). You can approve or reject meanwhile. If the report fails or the result is unclear, a message stays on screen until you dismiss it.</p>
      )}
    </div>
  );
}
