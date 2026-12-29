/** A scraped event as returned by the admin event endpoints */
export interface AdminEvent {
  id: number;
  name: string;
  display_name: string | null;
  organisation: string | null;
  portal: string | null;
  type: string | null;
  start_time: string;
  end_time: string | null;
  location: {
    lat: number;
    lng: number;
    name: string;
    locality: { hashtags: string[] } | null;
  } | null;
  address: string;
  link: string;
  image_url: string | null;
  approval_status: "PENDING" | "APPROVED" | "REJECTED" | null;
  created_at: string | null;
}

/** A recently reviewed (approved or rejected) action */
export interface ReviewedAction {
  action_id: number;
  issue_id: number;
  submitted_by_user_id: number;
  submitted_by_username: string;
  action: "REPORT" | "VERIFY" | "RESOLVE";
  approval_status: "APPROVED" | "REJECTED";
  created_at: string;
  approved_at: string | null;
  approved_by_username: string | null;
  /** The issue's complaints filed on a gov portal, oldest first; empty when none. */
  gov_portal_data?: GovPortalComplaint[];
  /** The photo sent with this action (report, verification or resolution); null when none. */
  media?: { url: string; url_thumbnail?: string | null } | null;
}

/** Mirrors IssueActionAdminResponseData from the backend */
export interface PendingAction {
  action_id: number;
  issue_id: number;
  submitted_by_user_id: number;
  submitted_by_username: string;
  action: "REPORT" | "VERIFY" | "RESOLVE";
  approval_status: string;
  created_at: string;
  /** Media submitted with this specific action (verification / resolution photo), if any. */
  media?: {
    url: string;
    url_thumbnail: string;
    type?: string;
    description?: string | null;
  } | null;
}

/** The issue detail fetched for the review card */
export interface AdminIssueDetail {
  id: number;
  description: string;
  type: string;
  status: string;
  created_at: string;
  user: {
    username: string;
    profile_photo: string | null;
  };
  location: {
    lat: number;
    lng: number;
    address: string;
    colloquial_name: string;
    locality: {
      hashtags: string[];
    };
  };
  media_urls: {
    url: string;
    url_thumbnail: string;
    type: string;
    description: string | null;
  }[];
  verify_count: number;
  vote_count: number;
  viewer_context?: {
    upvote: boolean;
    is_owner: boolean;
  };
  /** Complaints filed on government portals for this issue, oldest first. */
  gov_portal_data?: GovPortalComplaint[];
}

/** One complaint filed for an issue on a government portal (BBMP: SmartOne BLR). */
export interface GovPortalComplaint {
  tracking_id: string;
  /** As the portal last reported it: OPEN or CLOSED */
  status: string;
  portal_name: string;
  portal_track_link?: string | null;
  meta_data?: {
    remarks?: string | null;
    staff_name?: string | null;
    mobile_number?: string | null;
  } | null;
  created_at: string;
  updated_at?: string | null;
}

/** User issue statistics from admin/user/{id}/summary */
export interface UserSummary {
  issue_count: {
    total: number;
    onhold: number;
    open: number;
    resolved: number;
    verify: number;
    resolved_others: number;
  };
}

export interface GovPortalReportFormValues {
  portal: string;
  category: string;
  subCategory: string;
  description: string;
  mediaUrl: string;
  latitude: string;
  longitude: string;
}

export type GovPortalDecision = "YES" | "NO";

export interface ReportComplaintPayload {
  source: "GOV_ISSUE_PORTAL";
  context: {
    portal: string;
    action: {
      type: "REPORT_ISSUE";
      data: {
        category: string;
        sub_category: string;
        description: string;
        media_url: string;
        latitude: string;
        longitude: string;
      };
      /** After an unknown outcome the operator checked: nothing was filed, so file it again. */
      force?: boolean;
    };
  };
}

/** The SmartOne BLR (BBMP) complaint form as the AI filled it; the pick is on the portal's list. */
export interface BbmpReportDraft {
  category: string;
  sub_category: string;
  /** Letters and spaces only, as the portal accepts it; null when there is none. */
  description: string | null;
}

/** The portals the Ops page can show a draft for; the backend names the issue's portal. */
export const DRAFT_PORTALS = ["SMARTONEBLR"] as const;

/**
 * GET /admin/portal/report_issue/draft: `portal` says how to read `draft`, since each portal has its
 * own form. A failed draft (AI off or failed, or its pick is not on the portal's list) is an error
 * response instead.
 */
export type PortalReportDraft = {
  portal: "SMARTONEBLR";
  draft: BbmpReportDraft;
};

/** The draft for one issue on the Review page, while it loads and after. */
export type BbmpDraftState =
  | { status: "loading" }
  | { status: "ready"; draft: PortalReportDraft }
  | { status: "failed"; message: string };

export interface ReportComplaintResponse {
  data?: {
    tracking_id?: number;
  };
}

/** State transition info shown to admin */
export interface TransitionInfo {
  action: string;
  approve: { label: string; fromStatus: string; toStatus: string };
  reject: { label: string; fromStatus: string; toStatus: string };
}

/** Map action type + current issue status to state transitions */
export function getTransitionInfo(
  actionType: string,
  currentIssueStatus: string,
): TransitionInfo {
  switch (actionType) {
    case "REPORT":
      return {
        action: "REPORT",
        approve: {
          label: "Issue goes live",
          fromStatus: "ONHOLD",
          toStatus: "OPEN",
        },
        reject: {
          label: "Issue rejected",
          fromStatus: "ONHOLD",
          toStatus: "REJECTED",
        },
      };
    case "VERIFY":
      return {
        action: "VERIFY",
        approve: {
          label: "Verification counted",
          fromStatus: currentIssueStatus,
          toStatus: currentIssueStatus,
        },
        reject: {
          label: "Verification discarded",
          fromStatus: currentIssueStatus,
          toStatus: currentIssueStatus,
        },
      };
    case "RESOLVE":
      return {
        action: "RESOLVE",
        approve: {
          label: "Issue resolved",
          fromStatus: "PENDING",
          toStatus: "RESOLVED",
        },
        reject: {
          label: "Issue reopened",
          fromStatus: "PENDING",
          toStatus: "OPEN",
        },
      };
    default:
      return {
        action: actionType,
        approve: {
          label: "Approve",
          fromStatus: currentIssueStatus,
          toStatus: "?",
        },
        reject: {
          label: "Reject",
          fromStatus: currentIssueStatus,
          toStatus: "?",
        },
      };
  }
}

// ---- City bulletin (quizzes + bulletins) ----

/** Locality option for the quiz/bulletin dropdowns (saved-user localities only). */
export interface AdminLocalityOption {
  id: number;
  name: string;
  hashtag: string;
}

/** A quiz as managed in the ops portal (full answer key visible to admins). */
export interface AdminQuiz {
  id: number;
  locality_id: number;
  locality_name: string;
  hashtag: string;
  /** Serving date (from the linked bulletin row); YYYY-MM-DD. */
  date: string | null;
  question: string;
  options: string[];
  /** 1-based index of the correct option. */
  answer_option_index: number;
  explanation: string | null;
  /** The prompt that wrote the quiz; null for hand-entered quizzes. */
  quiz_prompt_key?: string | null;
  quiz_prompt_name?: string | null;
  /** Once true, the quiz can no longer be deleted. */
  has_attempts: boolean;
}

/** A generated daily bulletin (weather + editable AI summary). */
export interface AdminBulletin {
  id: number;
  locality_id: number;
  locality_name: string;
  hashtag: string;
  date: string;
  weather: {
    min_temp: number | null;
    max_temp: number | null;
    humidity: number | null;
    rain_probability: number | null;
    avg_aqi: number | null;
    pollen: number | null;
  } | null;
  weather_source: string | null;
  summary: string | null;
  quiz_id: number | null;
}

/** One row of the karma log. */
export interface AdminKarmaTransaction {
  id: number;
  user_id: number;
  username: string | null;
  points: number;
  /** REPORT, VERIFY, REPORTED_ISSUE_VERIFIED, RESOLVE, DAILY_LOGIN or QUIZ_CORRECT */
  type: string;
  /** PENDING, EARNED or REVOKED */
  status: string;
  /** The issue action this came from; null for daily login and quiz karma. */
  reference_action_id: number | null;
  created_at: string;
}

export interface AdminKarmaPage {
  items: AdminKarmaTransaction[];
  page: number;
  size: number;
  total: number;
}
