"use client";

import { Button } from "@/components/ui/button";
import { AlertTriangle, Loader2, Pencil, RotateCcw, Send, Sparkles } from "lucide-react";
import { ReactNode, useEffect, useState } from "react";
import { GovPortalLocalityMetadata } from "../lib/govPortalMetadata";
import {
  AdminIssueDetail,
  BbmpDraftState,
  BbmpReportDraft,
  GovPortalReportFormValues,
} from "../lib/types";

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
  /** Buttons after Report and Edit (the Review page's Don't report); gets a way to close the form */
  extraButtons?: (closeForm: () => void) => ReactNode;
}

/**
 * Report an issue to its gov portal: the AI's draft, one click to file it, the form under Edit, and,
 * when the outcome is unknown, a retry for after the operator checked that nothing was filed.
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
  const [showForm, setShowForm] = useState(false);
  // Only Bengaluru has a gov portal integration today
  const portalName = localityKey === "bengaluru" ? "BBMP" : "gov portal";
  const draft = draftState?.status === "ready" ? draftState.draft : null;
  const [values, setValues] = useState<GovPortalReportFormValues>(() =>
    initialGovForm(issue, metadata, draft),
  );
  // Set once the reviewer changes the form, so a draft that arrives later never overwrites it
  const [edited, setEdited] = useState(false);

  useEffect(() => {
    setEdited(false);
    setShowForm(false);
  }, [resetKey]);

  useEffect(() => {
    if (!edited) setValues(initialGovForm(issue, metadata, draft));
  }, [issue, metadata, draft, edited]);

  // Open the form when one click cannot report: no draft, no category picked, or no stored login
  useEffect(() => {
    if (
      draftState?.status === "failed" ||
      (draft && (!draft.category || !draft.sub_category || !draft.login_configured))
    ) {
      setShowForm(true);
    }
  }, [draftState?.status, draft]);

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

  const typedUsername = values.username.trim() !== "";
  const typedPassword = values.password !== "";
  const halfLogin = typedUsername !== typedPassword;
  // Without a stored login (the draft says so) the reviewer must type one
  const needsLogin = draft !== null && !draft.login_configured && !typedUsername;
  const ready =
    Boolean(values.portal && values.category && values.subCategory) && !halfLogin && !needsLogin;
  const missing =
    !values.category || !values.subCategory
      ? "Pick a category and sub-category under Edit."
      : halfLogin
        ? draft && !draft.login_configured
          ? `Enter both the ${portalName} username and password.`
          : `Enter both the ${portalName} username and password, or neither to use the saved login.`
        : needsLogin
          ? `No ${portalName} login is saved on the server: enter one under Edit.`
          : null;

  const filed = trackingId !== null;
  // After an unknown outcome a plain retry only gets the same answer: the retry below is the way on
  const canReport = ready && !reporting && !filed && !outcomeUnknown;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium text-zinc-200">{title}</p>
        <p className="text-xs text-zinc-500 capitalize">Locality: {localityKey}</p>
      </div>

      {filed ? (
        <div className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
          Reported to {portalName}. Tracking ID: {trackingId}
        </div>
      ) : (
        <div className="rounded-md border border-zinc-800 bg-zinc-950/60 px-3 py-2 text-xs space-y-1.5">
          <div className="flex items-center gap-1.5 text-zinc-500">
            <Sparkles className="w-3 h-3" />
            {draftState?.status === "loading" ? (
              <span className="flex items-center gap-1.5">
                <Loader2 className="w-3 h-3 animate-spin" />
                AI is drafting the complaint from the photo&hellip;
              </span>
            ) : draftState?.status === "failed" ? (
              <span className="text-amber-400">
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
              </span>
            ) : draft ? (
              <span>
                {edited ? "AI draft, edited" : "AI draft"}
                {draft.generated_by && <span className="text-zinc-600"> &middot; {draft.generated_by}</span>}
              </span>
            ) : (
              <span>Waiting for the issue&hellip;</span>
            )}
          </div>

          {values.category ? (
            <p className="text-zinc-200">
              {values.category}
              {values.subCategory && <span className="text-zinc-400"> &rsaquo; {values.subCategory}</span>}
            </p>
          ) : (
            draft?.ai_error && <p className="text-amber-400">{draft.ai_error}</p>
          )}

          {values.description ? (
            <p className="text-zinc-300">
              &ldquo;{values.description}&rdquo;
              {!edited && draft?.description_source && (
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
        <Button
          size="sm"
          variant="outline"
          onClick={() => setShowForm((open) => !open)}
          disabled={filed}
          className="border-zinc-700 text-zinc-300 hover:bg-zinc-800"
        >
          <Pencil className="w-4 h-4 mr-1" />
          {showForm ? "Hide edit" : "Edit"}
        </Button>
        {extraButtons?.(() => setShowForm(false))}
      </div>

      {!filed && missing && draft && <p className="text-xs text-amber-400">{missing}</p>}
      {reporting && (
        <p className="text-xs text-zinc-500">Filing on the portal takes about a minute (up to 300 seconds).</p>
      )}

      {showForm && !filed && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <label className="text-xs text-zinc-400">
              Portal
              <select
                value={values.portal}
                onChange={(e) => handleChange("portal", e.target.value)}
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
                value={values.category}
                onChange={(e) => handleChange("category", e.target.value)}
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
                value={values.subCategory}
                onChange={(e) => handleChange("subCategory", e.target.value)}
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
              value={values.description}
              onChange={(e) => handleChange("description", e.target.value)}
              rows={3}
              className="mt-1 w-full rounded-md border border-zinc-700 bg-zinc-800 px-2 py-1.5 text-zinc-200"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <label className="text-xs text-zinc-400 sm:col-span-3">
              Media URL
              <input
                value={values.mediaUrl}
                onChange={(e) => handleChange("mediaUrl", e.target.value)}
                className="mt-1 w-full rounded-md border border-zinc-700 bg-zinc-800 px-2 py-1.5 text-zinc-200"
              />
            </label>
            <label className="text-xs text-zinc-400">
              Latitude
              <input
                value={values.latitude}
                onChange={(e) => handleChange("latitude", e.target.value)}
                className="mt-1 w-full rounded-md border border-zinc-700 bg-zinc-800 px-2 py-1.5 text-zinc-200"
              />
            </label>
            <label className="text-xs text-zinc-400">
              Longitude
              <input
                value={values.longitude}
                onChange={(e) => handleChange("longitude", e.target.value)}
                className="mt-1 w-full rounded-md border border-zinc-700 bg-zinc-800 px-2 py-1.5 text-zinc-200"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label className="text-xs text-zinc-400">
              {portalName} username
              <input
                value={values.username}
                onChange={(e) => handleChange("username", e.target.value)}
                placeholder={draft && !draft.login_configured ? "Required" : "Saved login"}
                autoComplete="off"
                className="mt-1 w-full rounded-md border border-zinc-700 bg-zinc-800 px-2 py-1.5 text-zinc-200"
              />
            </label>
            <label className="text-xs text-zinc-400">
              {portalName} password
              <input
                type="password"
                value={values.password}
                onChange={(e) => handleChange("password", e.target.value)}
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
  );
}
