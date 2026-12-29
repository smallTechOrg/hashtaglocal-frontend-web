import { BASE_URL } from "../../constants/api";
import { getOrCreateDeviceId } from "./auth";

export const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? "";

/** scraper0 dashboard, where sites are onboarded before they can be event sources (optional). */
export const SCRAPER0_DASHBOARD_URL = (process.env.NEXT_PUBLIC_SCRAPER0_DASHBOARD_URL ?? "").trim();

/** Where Google sends the user after they consent. */
export const GOOGLE_REDIRECT_URI =
  typeof window !== "undefined"
    ? `${window.location.origin}/ops/auth/callback`
    : "http://localhost:3000/ops/auth/callback";

export const ADMIN_API = {
  /** Exchange Google auth code for backend tokens */
  googleCallback: (code: string) =>
    `${BASE_URL}/auth/google/callback?code=${encodeURIComponent(code)}&redirect_uri=${encodeURIComponent(GOOGLE_REDIRECT_URI)}&platform=WEB&device_id=${encodeURIComponent(getOrCreateDeviceId())}`,

  /** Refresh access token */
  refreshToken: `${BASE_URL}/auth/refresh`,

  /** List pending actions (oldest first) */
  pendingActions: `${BASE_URL}/admin/issue-action/pending`,

  /** Approve an action */
  approveAction: (actionId: number) =>
    `${BASE_URL}/admin/issue-action/${actionId}/approve`,

  /** Reject an action */
  rejectAction: (actionId: number) =>
    `${BASE_URL}/admin/issue-action/${actionId}/reject`,

  /** Fetch a single issue (uses the public endpoint with auth for ONHOLD) */
  issue: (issueId: number) => `${BASE_URL}/api/v1/issue/${issueId}`,

  /**
   * The app's issue feed for one locality (exact hashtag): OPEN, PENDING and RESOLVED issues since
   * Feb 2026. Ops History filters its rows by locality with it.
   */
  issuesInLocality: (hashtag: string) =>
    `${BASE_URL}/api/v1/issues?locality=${encodeURIComponent(hashtag)}`,

  /** Fetch user summary for admin review */
  userSummary: (userId: number) => `${BASE_URL}/admin/user/${userId}/summary`,

  /** List recently approved/rejected actions (newest first) */
  recentActions: `${BASE_URL}/admin/issue-action/history`,

  /** Report issue to government complaint portal */
  reportComplaint: (issueId: number) =>
    `${BASE_URL}/api/v1/portal/REPORT_ISSUE?issue_id=${encodeURIComponent(String(issueId))}`,

  /** AI draft of the BBMP complaint for an issue (category, sub-category, description); files nothing */
  reportDraft: (issueId: number) =>
    `${BASE_URL}/admin/portal/report_issue/draft?issue_id=${encodeURIComponent(String(issueId))}`,

  /** Link a complaint filed on the gov portal by hand to an issue; sends nothing to the portal */
  linkComplaint: (issueId: number) =>
    `${BASE_URL}/admin/portal/complaints?issue_id=${encodeURIComponent(String(issueId))}`,

  // ---- Event approval ----

  /** List scraped events awaiting admin review (geocoded only) */
  pendingEvents: `${BASE_URL}/admin/event/pending`,

  /** Approve an event, optionally setting a display name override */
  approveEvent: (eventId: number) => `${BASE_URL}/admin/event/${eventId}/approve`,

  /** Reject an event */
  rejectEvent: (eventId: number) => `${BASE_URL}/admin/event/${eventId}/reject`,

  /** List already-reviewed (approved / rejected) events */
  eventHistory: `${BASE_URL}/admin/event/history`,

  /** Manually create an event via the ops portal */
  createEvent: `${BASE_URL}/admin/event/manual`,

  /** Edit an existing event */
  editEvent: (eventId: number) => `${BASE_URL}/admin/event/${eventId}`,

  /** Manually trigger the geocoding pass for events awaiting a location */
  triggerGeocode: `${BASE_URL}/admin/event/geocode`,

  // ---- Event sources (scraper0 sites the event ingestion job reads) ----

  /** GET the list, POST to create (409 when the site + action pair already exists) */
  eventSources: `${BASE_URL}/admin/event-sources`,

  /** PUT to update, DELETE to remove */
  eventSource: (id: number) => `${BASE_URL}/admin/event-sources/${id}`,

  /** Live read of one source; imports nothing */
  testEventSource: (id: number) => `${BASE_URL}/admin/event-sources/${id}/test`,

  /** Run event ingestion now (async, 202) */
  runEventIngestion: `${BASE_URL}/admin/event-sources/run`,

  /** Sites onboarded in scraper0; optional ?q= search */
  scraper0Sites: (q?: string | null) =>
    `${BASE_URL}/admin/event-sources/scraper0-sites${q ? `?q=${encodeURIComponent(q)}` : ""}`,

  // ---- News: review the stories the filter found, and set up where it looks ----

  /** GET ?status&page&size: { stories, total } */
  newsStories: (status: string, page: number, size: number) =>
    `${BASE_URL}/admin/news/stories?status=${status}&page=${page}&size=${size}`,

  /** POST: add a story the search missed; it is approved at once */
  addNewsStory: `${BASE_URL}/admin/news/stories`,

  /** PUT: edit a story */
  newsStory: (id: number) => `${BASE_URL}/admin/news/stories/${id}`,

  /** POST: put a story in the app */
  approveNewsStory: (id: number) => `${BASE_URL}/admin/news/stories/${id}/approve`,

  /** POST { note }: keep a story out of the app, or take it down */
  rejectNewsStory: (id: number) => `${BASE_URL}/admin/news/stories/${id}/reject`,

  /** GET: { brief, searches, localities }; the brief and searches are for every locality */
  newsSetup: `${BASE_URL}/admin/news/setup`,

  /** PUT { brief } */
  newsBrief: `${BASE_URL}/admin/news/brief`,

  /** POST { locality_id }: collect news for one more locality */
  newsLocalities: `${BASE_URL}/admin/news/localities`,

  /** GET: the localities that can still be added */
  newsLocalitiesAvailable: `${BASE_URL}/admin/news/localities/available`,

  /** PATCH { enabled } */
  newsLocality: (id: number) => `${BASE_URL}/admin/news/localities/${id}`,

  /** POST: search now; answers when done (can take many minutes), 409 when already running */
  runNews: (localityId: number) => `${BASE_URL}/admin/news/localities/${localityId}/run`,

  /** POST { category, query, sites, period, enabled } */
  newsSearches: `${BASE_URL}/admin/news/searches`,

  /** PATCH with the fields that change, or DELETE */
  newsSearch: (id: number) => `${BASE_URL}/admin/news/searches/${id}`,

  /** GET: every website and account stories came from */
  newsSources: `${BASE_URL}/admin/news/sources`,

  /** PATCH with the fields that change: name, official, show_in_app */
  newsSource: (id: number) => `${BASE_URL}/admin/news/sources/${id}`,

  // ---- City bulletin: quizzes (manual entry, one per locality per date) ----

  /** List quizzes; optional ?locality_id= & ?date=YYYY-MM-DD filters */
  quizzes: (localityId?: number | null, date?: string | null) => {
    const params = new URLSearchParams();
    if (localityId) params.set("locality_id", String(localityId));
    if (date) params.set("date", date);
    const qs = params.toString();
    return `${BASE_URL}/admin/quiz${qs ? `?${qs}` : ""}`;
  },

  /** Create a quiz for a locality + date (the AI provider generates the explanation) */
  createQuiz: `${BASE_URL}/admin/quiz`,

  /** Edit a quiz (explanation editable; regenerate_explanation=true re-calls the AI provider) */
  editQuiz: (quizId: number) => `${BASE_URL}/admin/quiz/${quizId}`,

  /** Delete a quiz (blocked once users have attempted it) */
  deleteQuiz: (quizId: number) => `${BASE_URL}/admin/quiz/${quizId}`,

  /** Localities with saved users — the dropdown options for quiz/bulletin pages */
  quizLocalities: `${BASE_URL}/admin/quiz/localities`,

  // ---- Quiz automation: AI generation and review ----

  /** Generate quizzes with the AI provider: one hashtag, or every saved-user locality when omitted */
  generateQuizzes: (hashtag?: string | null) =>
    `${BASE_URL}/admin/quiz/generate${hashtag ? `?hashtag=${encodeURIComponent(hashtag)}` : ""}`,

  /** Quizzes waiting for review */
  pendingQuizzes: `${BASE_URL}/admin/quiz/pending`,

  /** Approve pending quizzes (body: { quiz_ids }) */
  approveQuizzes: `${BASE_URL}/admin/quiz/approve`,

  /** Reject a pending quiz (body: { reason, note }); a replacement is generated */
  rejectQuiz: (quizId: number) => `${BASE_URL}/admin/quiz/${quizId}/reject`,

  /** Rejected quizzes; optional ?hashtag= & ?reason= filters */
  rejectedQuizzes: (hashtag?: string | null, reason?: string | null) => {
    const params = new URLSearchParams();
    if (hashtag) params.set("hashtag", hashtag);
    if (reason) params.set("reason", reason);
    const qs = params.toString();
    return `${BASE_URL}/admin/quiz/rejected${qs ? `?${qs}` : ""}`;
  },

  /** Approved quizzes waiting to be published */
  queuedQuizzes: `${BASE_URL}/admin/quiz/queued`,

  /** Queued quiz count per hashtag (0 when none) */
  queuedCounts: `${BASE_URL}/admin/quiz/queued-counts`,

  // ---- Quiz prompts: which prompt writes and checks quizzes, and how each performs ----

  /** GET: the Prompts tab data. POST: create a generator prompt (body: { name, description, prompt_text }) */
  quizPrompts: `${BASE_URL}/admin/quiz-prompts`,

  /** PUT: edit a prompt by key (body: { name, description, prompt_text }); new text adds a version */
  quizPrompt: (key: string) => `${BASE_URL}/admin/quiz-prompts/${encodeURIComponent(key)}`,

  /** GET: every version of a prompt, newest first */
  quizPromptVersions: (key: string) =>
    `${BASE_URL}/admin/quiz-prompts/${encodeURIComponent(key)}/versions`,

  /** PUT: add a generator prompt to the rotation or remove it (body: { active }) */
  quizPromptRotation: (key: string) =>
    `${BASE_URL}/admin/quiz-prompts/${encodeURIComponent(key)}/rotation`,

  /** GET: why one prompt's quizzes were rejected (all its versions), by the evaluator and by admins */
  quizPromptRejections: (key: string) =>
    `${BASE_URL}/admin/quiz-prompts/${encodeURIComponent(key)}/rejections`,

  // ---- City bulletin: bulletins (weather + editable AI summary) ----

  /** List bulletins; optional ?locality_id= & ?date=YYYY-MM-DD filters */
  bulletins: (localityId?: number | null, date?: string | null) => {
    const params = new URLSearchParams();
    if (localityId) params.set("locality_id", String(localityId));
    if (date) params.set("date", date);
    const qs = params.toString();
    return `${BASE_URL}/admin/bulletin${qs ? `?${qs}` : ""}`;
  },

  /** Edit a bulletin's AI weather summary */
  editBulletinSummary: (bulletinId: number) =>
    `${BASE_URL}/admin/bulletin/${bulletinId}/summary`,

  /** Manually run the daily weather generation (same as the 8 AM cron) */
  generateBulletins: `${BASE_URL}/admin/bulletin/generate`,

  // ---- Karma log ----

  /** Karma transactions, newest first; optional ?user_id= filter, paged */
  karmaTransactions: (userId?: number | null, page = 0, size = 50) => {
    const params = new URLSearchParams({ page: String(page), size: String(size) });
    if (userId) params.set("user_id", String(userId));
    return `${BASE_URL}/admin/karma/transactions?${params.toString()}`;
  },

  // ---- Broadcast ----

  /** Send a push notification to every user with an active device token */
  notification: `${BASE_URL}/admin/notification`,

  // ---- Newsletter (Notification → Newsletter) ----

  /** GET: the users' email addresses as CSV, for mail0's list import */
  newsletterEmails: `${BASE_URL}/admin/newsletter/emails.csv`,

  // ---- In-app banners (Notification → In-app banners) ----

  /** GET every banner (newest first, with state and seen/closed counts). POST: save a new one, turned off */
  banners: `${BASE_URL}/admin/banners`,

  /** PUT: edit a banner. DELETE: delete a banner that is off */
  banner: (id: number) => `${BASE_URL}/admin/banners/${id}`,

  /** POST: make this the one active banner (the one active before is turned off) */
  bannerActivate: (id: number) => `${BASE_URL}/admin/banners/${id}/activate`,

  /** POST: turn a banner off */
  bannerDeactivate: (id: number) => `${BASE_URL}/admin/banners/${id}/deactivate`,

  /** GET ?min_version&max_version&platform: how many users a banner would reach */
  bannerReach: (params: { minVersion?: string; maxVersion?: string; platform?: string }) => {
    const qs = new URLSearchParams();
    if (params.minVersion) qs.set("min_version", params.minVersion);
    if (params.maxVersion) qs.set("max_version", params.maxVersion);
    if (params.platform) qs.set("platform", params.platform);
    const s = qs.toString();
    return `${BASE_URL}/admin/banners/reach${s ? `?${s}` : ""}`;
  },
  // ---- AI prompts (read-only view of the bulletin AI prompt templates) ----

  /** Read the AI prompt templates currently in use */
  aiPrompts: `${BASE_URL}/admin/ai-prompts`,

  // ---- AI connection for every AI feature: router0 (admin only; no key is returned) ----

  /** GET the router0 endpoint, the model in use and where it comes from, and recent changes */
  aiProvider: `${BASE_URL}/admin/ai-provider`,

  /** POST {model?}: one minimal call to router0 with that model (default: the current one) */
  aiProviderTest: `${BASE_URL}/admin/ai-provider/test`,

  /** PUT {model}: test, then save as the model every AI feature uses. DELETE: back to the server default */
  aiProviderModel: `${BASE_URL}/admin/ai-provider/model`,

  /** GET: model ids router0 offers our key (suggestions only) */
  aiProviderModels: `${BASE_URL}/admin/ai-provider/models`,

  // ---- Metrics dashboard ----

  /** Weekly computed metrics; accepts fromWeekYear/fromWeekNumber/toWeekYear/toWeekNumber query params */
  metrics: `${BASE_URL}/admin/metrics`,

  /** Drill-down detail for a metric; accepts metric/weekYear/weekNumber query params */
  metricsDetail: `${BASE_URL}/admin/metrics/detail`,

  /** Pending action counts for the ops summary section */
  metricsOpsSummary: `${BASE_URL}/admin/metrics/ops-summary`,
  /** The app version each user is on now: count per version and the list of users */
  metricsAppVersions: `${BASE_URL}/admin/metrics/app-versions`,
};
