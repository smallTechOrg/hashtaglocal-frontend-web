import { adminFetch } from "./api";
import { ADMIN_API } from "./constants";
import {
  BbmpReportDraft,
  GovPortalReportFormValues,
  ReportComplaintPayload,
  ReportComplaintResponse,
} from "./types";

/** The Ops page gives the backend up to 300 s; filing usually takes about a minute. */
const REPORT_WAIT_MS = 300_000;

export interface ReportOptions {
  /** File another complaint for an issue that already has `existingComplaints` of them */
  rereport?: boolean;
  existingComplaints?: number;
  /** After an unknown outcome: the operator checked the portal and nothing was filed */
  force?: boolean;
}

export type ReportOutcome =
  | { ok: true; trackingId: number }
  | {
      ok: false;
      /**
       * outcome_unknown: the complaint may have been filed (check the portal, then retry with force);
       * already_reported: the issue has (more) complaints than the operator saw; error: nothing was
       * filed or the request failed; timeout: no answer in time, the portal may still be filing.
       */
      kind: "outcome_unknown" | "already_reported" | "error" | "timeout";
      message: string;
    };

export function reportPayload(
  values: GovPortalReportFormValues,
  options: ReportOptions = {},
): ReportComplaintPayload {
  // No login typed: the backend uses the BBMP login stored on the server
  const username = values.username.trim();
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
        ...(options.rereport
          ? { rereport: true, existing_complaints: options.existingComplaints }
          : {}),
        ...(options.force ? { force: true } : {}),
      },
      ...(username || values.password ? { auth: { username, password: values.password } } : {}),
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
      if (type === "ALREADY_REPORTED") return { ok: false, kind: "already_reported", message: text };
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

/** GET the AI's draft of the complaint (category, sub-category, description); files nothing. */
export async function fetchReportDraft(issueId: number): Promise<BbmpReportDraft> {
  const res = await adminFetch(ADMIN_API.reportDraft(issueId));
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || String(res.status));
  }
  const json = await res.json();
  return json.data as BbmpReportDraft;
}
