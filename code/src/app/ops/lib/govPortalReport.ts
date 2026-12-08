import { adminFetch } from "./api";
import { ADMIN_API } from "./constants";
import {
  DRAFT_PORTALS,
  GovPortalReportFormValues,
  PortalReportDraft,
  ReportComplaintPayload,
  ReportComplaintResponse,
} from "./types";

/** The Ops page gives the backend up to 300 s; filing usually takes about a minute. */
const REPORT_WAIT_MS = 300_000;

export interface ReportOptions {
  /** After an unknown outcome: the operator checked the portal and nothing was filed */
  force?: boolean;
}

export type ReportOutcome =
  | { ok: true; trackingId: number }
  | {
      ok: false;
      /**
       * outcome_unknown: the complaint may have been filed (check the portal, then retry with force);
       * error: nothing was filed or the request failed; timeout: no answer in time, the portal may
       * still be filing.
       */
      kind: "outcome_unknown" | "error" | "timeout";
      message: string;
    };

export function reportPayload(
  values: GovPortalReportFormValues,
  options: ReportOptions = {},
): ReportComplaintPayload {
  // No auth: the backend files with the portal login stored on the server
  return {
    source: "GOV_ISSUE_PORTAL",
    context: {
      portal: values.portal,
      action: {
        type: "REPORT_ISSUE",
        data: {
          category: values.category,
          sub_category: values.subCategory,
          description: values.description,
          media_url: values.mediaUrl,
          latitude: values.latitude,
          longitude: values.longitude,
        },
        ...(options.force ? { force: true } : {}),
      },
    },
  };
}

/** The backend's error body: {"error": {"message", "errors": [{"type", "message"}]}}. */
function readError(text: string): { type: string | null; message: string } {
  try {
    const json = JSON.parse(text);
    const error = json?.error;
    return {
      type: error?.errors?.[0]?.type ?? error?.code ?? null,
      message: error?.message ?? error?.errors?.[0]?.message ?? text,
    };
  } catch {
    return { type: null, message: text };
  }
}

/** POST /api/v1/portal/REPORT_ISSUE for one issue, as an outcome the page can show. */
export async function reportComplaint(
  issueId: number,
  values: GovPortalReportFormValues,
  options: ReportOptions = {},
): Promise<ReportOutcome> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), REPORT_WAIT_MS);
  try {
    const res = await adminFetch(ADMIN_API.reportComplaint(issueId), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify(reportPayload(values, options)),
    });
    if (!res.ok) {
      const { type, message } = readError(await res.text());
      const text = message || String(res.status);
      if (type === "OUTCOME_UNKNOWN") return { ok: false, kind: "outcome_unknown", message: text };
      return { ok: false, kind: "error", message: text };
    }
    const json = (await res.json()) as ReportComplaintResponse;
    const trackingId = json.data?.tracking_id;
    if (typeof trackingId !== "number") {
      return { ok: false, kind: "error", message: "Report succeeded but tracking ID was missing" };
    }
    return { ok: true, trackingId };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      return {
        ok: false,
        kind: "timeout",
        message: "No answer after 300 seconds. Check on the gov portal before reporting again.",
      };
    }
    return { ok: false, kind: "error", message: String(err) };
  } finally {
    window.clearTimeout(timeoutId);
  }
}

/**
 * GET the AI's draft of the complaint; files nothing. Throws the backend's message when the draft
 * fails (AI off or failed, or its pick is not on the portal's list), and for a portal this page cannot show yet (added to the backend first).
 */
export async function fetchReportDraft(issueId: number): Promise<PortalReportDraft> {
  const res = await adminFetch(ADMIN_API.reportDraft(issueId));
  if (!res.ok) {
    const { message } = readError(await res.text());
    throw new Error(message || String(res.status));
  }
  const json = await res.json();
  const portal = json.data?.portal;
  if (!(DRAFT_PORTALS as readonly string[]).includes(portal)) {
    throw new Error(`The draft is for the portal ${portal}, which this Ops page cannot show yet`);
  }
  return json.data as PortalReportDraft;
}

/**
 * POST a complaint filed on the portal by hand (not through Ops) against an issue, so History shows
 * it and the tracking job reads its status. Nothing is sent to the portal. Throws the backend's
 * message on failure (no such issue, not a complaint number).
 */
export async function linkComplaint(
  issueId: number,
  trackingId: string,
  portal = "SMARTONEBLR",
): Promise<number> {
  const res = await adminFetch(ADMIN_API.linkComplaint(issueId), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ portal, tracking_id: trackingId.trim() }),
  });
  if (!res.ok) {
    const { message } = readError(await res.text());
    throw new Error(message || String(res.status));
  }
  const json = (await res.json()) as ReportComplaintResponse;
  return json.data?.tracking_id ?? Number(trackingId.trim());
}
