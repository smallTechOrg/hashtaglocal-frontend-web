"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import "../issue.css";
import { Issue } from "../../models/issue";
import ImageSlideshow from "../../components/ImageSlideshow";
import EditIssueModal from "../../components/dashboard/editIssueModal";
import { useScrollTracking, useTimeTracking } from "../../hooks/useScrollTracking";
import { useClickTracking } from "../../hooks/useClickTracking";
import { trackIssueView, trackError, trackExternalLink, EventCategory } from "../../utils/analytics";
import { useAnalytics } from "../../context/AnalyticsContext";
import { BASE_URL } from "../../constants/api";
import { extractIssueId } from "../../../utils/issueSlug";
import { issueSourceCredit } from "../../../utils/issueSource";
import { getAccessToken } from "../../ops/lib/auth";

interface IssueResponse {
  data?: {
    issue?: Issue;
  };
  issue?: Issue;
}

const API_BASE = process.env.NODE_ENV === "production"
  ? `${BASE_URL}/api/v1`
  : "/api";

function allMediaImages(issue?: Issue): Array<{ url: string; thumbnail?: string; description?: string }> {
  if (!issue?.media_urls || issue.media_urls.length === 0) return [];
  return issue.media_urls
    .filter((m) => m.url)
    .map((m) => ({ url: m.url!, thumbnail: m.url_thumbnail, description: m.description }));
}

// API returns bare ISO strings without timezone (e.g. "2026-05-13T06:20:00").
// Without a suffix the browser treats them as local time; append Z so they're
// always parsed as UTC and converted to the user's local timezone.
function parseDate(dateString: string): Date {
  if (/[Z+\-]\d*$/.test(dateString)) return new Date(dateString);
  return new Date(dateString + "Z");
}

function formatTimeAgo(dateString?: string): string {
  if (!dateString) return "Unknown date";
  const date = parseDate(dateString);
  if (Number.isNaN(date.getTime())) return "Unknown date";
  const now = new Date();
  const diffInSeconds = Math.floor((now.getTime() - date.getTime()) / 1000);
  const diffInMinutes = Math.floor(diffInSeconds / 60);
  const diffInHours = Math.floor(diffInMinutes / 60);
  const diffInDays = Math.floor(diffInHours / 24);
  const diffInMonths = Math.floor(diffInDays / 30);
  const diffInYears = Math.floor(diffInDays / 365);
  if (diffInSeconds < 60) return "just now";
  if (diffInMinutes < 60) return `${diffInMinutes} minute${diffInMinutes === 1 ? "" : "s"} ago`;
  if (diffInHours < 24) return `${diffInHours} hour${diffInHours === 1 ? "" : "s"} ago`;
  if (diffInDays < 30) return `${diffInDays} day${diffInDays === 1 ? "" : "s"} ago`;
  if (diffInMonths < 12) return `${diffInMonths} month${diffInMonths === 1 ? "" : "s"} ago`;
  return `${diffInYears} year${diffInYears === 1 ? "" : "s"} ago`;
}

function formatDate(dateString?: string): string {
  if (!dateString || Number.isNaN(parseDate(dateString).getTime())) return "";
  // Fixed time zone so the build-time HTML and the browser render the same text (hydration).
  return parseDate(dateString).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
}

function daysBetween(from?: string, to?: string): number | null {
  if (!from) return null;
  const start = new Date(from);
  const end = to ? new Date(to) : new Date();
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
  return Math.max(1, Math.floor((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)));
}

const TYPE_META: Record<string, { emoji: string; color: string }> = {
  POTHOLE:   { emoji: "🕳️", color: "#bb3e03" },
  WASTE:     { emoji: "🗑️", color: "#ca6702" },
  FOOTPATH:  { emoji: "🚶", color: "#005f73" },
  POLLUTION: { emoji: "🌫️", color: "#0a9396" },
  HYGIENE:   { emoji: "🧼", color: "#256d1b" },
  SAFETY:    { emoji: "🛡️", color: "#ae2012" },
  OTHER:     { emoji: "📌", color: "#5b3000" },
};

/**
 * "Your issue has been submitted" banner for `?new=1`. Reads the flag from window.location after
 * mount instead of useSearchParams: search params in this component would make Next skip
 * pre-rendering the whole issue page, leaving only "Loading…" in the HTML search engines read.
 */
function NewReportBanner() {
  const [showNewBanner, setShowNewBanner] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("new") !== "1") return;
    setShowNewBanner(true);
    // Silently remove ?new=1 from the URL so refresh doesn't re-show the banner
    params.delete("new");
    const query = params.toString();
    window.history.replaceState(
      window.history.state,
      "",
      window.location.pathname + (query ? `?${query}` : "") + window.location.hash,
    );
  }, []);

  // Banner stays visible for the entire session — user closes it themselves (no auto-hide)
  if (!showNewBanner) return null;
  return (
    <div className="story-new-banner">
      🎉 Your issue has been submitted! It is under review. Once approved by our team, it will be visible to everyone.
      <button className="story-new-banner-close" onClick={() => setShowNewBanner(false)} aria-label="Dismiss">✕</button>
    </div>
  );
}

export default function IssueClient({
  issueId: propIssueId,
  initialIssue,
}: {
  issueId: string;
  /** Build-time data from the issues list, so the exported HTML carries the issue's content. */
  initialIssue?: Issue;
}) {
  const [issueId, setIssueId] = useState<string>(propIssueId);
  // Time-relative text ("3 days ago", days active) depends on "now": render it only after
  // hydration so the build-time HTML and the first client render match.
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);

  useEffect(() => {
    if (propIssueId && propIssueId !== 'index') {
      setIssueId(propIssueId);
      return;
    }
    const path = window.location.pathname;
    const match = path.match(/\/issue\/([^/?]+)/);
    if (match && match[1] !== 'index') {
      setIssueId(match[1]);
    } else {
      const params = new URLSearchParams(window.location.search);
      const queryId = params.get('id');
      if (queryId) setIssueId(queryId);
    }
  }, [propIssueId]);
  
  const [issue, setIssue] = useState<Issue | null>(initialIssue ?? null);
  const [status, setStatus] = useState<"loading" | "error" | "ready">(initialIssue ? "ready" : "loading");
  const [editingIssue, setEditingIssue] = useState<Issue | null>(null);
  const [canEdit, setCanEdit] = useState(false);
  const [activeSlide, setActiveSlide] = useState(0);

  useScrollTracking();
  useTimeTracking(`/issue/${issueId}`);
  const trackClick = useClickTracking();
  const { trackJourneyStep } = useAnalytics();

  useEffect(() => {
    const hasEditAccess = localStorage.getItem('dev_edit_access') === 'true';
    setCanEdit(hasEditAccess);
  }, []);

  const fetchIssue = useCallback(async (signal?: AbortSignal) => {
    if (!issueId) return;
    // Keep showing what is already on screen (build-time data or a previous load) while refreshing.
    setStatus((prev) => (prev === "ready" ? prev : "loading"));
    try {
      const numericId = extractIssueId(issueId);
      const token = getAccessToken();
      const fetchHeaders: HeadersInit = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await fetch(`${API_BASE}/issue/${numericId}`, { signal, cache: "no-store", headers: fetchHeaders });
      if (!res.ok) throw new Error(`Request failed with ${res.status}`);
      const payload: IssueResponse = await res.json();
      const loaded = payload.data?.issue || payload.issue || (payload as unknown as Issue);
      if (!loaded) throw new Error("Issue not found in response");
      setIssue(loaded);
      setStatus("ready"); 
      trackIssueView(issueId, loaded.type);
      trackJourneyStep('issue_viewed', { issue_id: String(issueId), issue_type: loaded.type, issue_status: loaded.status });
    } catch (err) {
      if (signal?.aborted) return;
      console.error("Failed to load issue", err);
      trackError('api_load_error', String(err), `issue_${issueId}`);
      setStatus((prev) => (prev === "ready" ? prev : "error"));
    }
  }, [issueId, trackJourneyStep]);

  useEffect(() => {
    if (!issueId) return;
    const controller = new AbortController();
    fetchIssue(controller.signal);
    return () => controller.abort();
  }, [fetchIssue, issueId]);


  const mediaImages = useMemo(() => allMediaImages(issue || undefined), [issue]);
  const hashtags = issue?.location?.locality?.hashtags || [];
  const locationLabel = issue?.location?.colloquial_name || issue?.location?.address || "Unknown location";
  const isResolved = issue?.status === "RESOLVED";
  // Where an imported issue came from (TYG's licence requires this credit).
  const sourceCredit = issueSourceCredit(issue);
  const STATUS_DISPLAY: Record<string, { label: string; className: string }> = {
    OPEN:     { label: "🔴 Open",          className: "story-badge-open" },
    ONHOLD:   { label: "⏳ ONHOLD",        className: "story-badge-onhold" },
    RESOLVED: { label: "✅ Resolved",      className: "story-badge-resolved" },
    REJECTED: { label: "❌ Rejected",      className: "story-badge-rejected" },
  };
  const statusDisplay = STATUS_DISPLAY[(issue?.status || "").toUpperCase()] ?? { label: issue?.status || "Unknown", className: "story-badge-open" };
  const typeMeta = TYPE_META[(issue?.type || "OTHER").toUpperCase()] || TYPE_META.OTHER;
  const portal = issue?.gov_portal_data?.[0];
  const daysActive = hydrated ? daysBetween(issue?.created_at) : null;

  return (
    <main className="story-page">
      <NewReportBanner />
      {/* Top nav */}
      <nav className="story-nav">
        <Link className="story-back" href="/" onClick={() => trackClick('Back to Home', EventCategory.NAVIGATION)}>
          ← Back
        </Link>
        {canEdit && issue && (
          <button
            className="story-edit-btn"
            type="button"
            onClick={() => {
              trackClick(`Edit Issue ${issueId}`, EventCategory.ISSUE, { issue_id: issueId });
              setEditingIssue(issue);
            }}
          >
            Edit
          </button>
        )}
      </nav>

      {status === "loading" && (
        <div className="story-loading">
          <div className="story-loading-shimmer" />
          <div className="story-loading-shimmer story-loading-short" />
        </div>
      )}

      {status === "error" && (
        <div className="story-error">
          <p>😔 We could not load this issue. Please try again.</p>
        </div>
      )}

      {status === "ready" && issue && (
        <>
          {/* Hero Image */}
          <div className="story-hero">
            {mediaImages.length > 0 ? (
              <ImageSlideshow
                images={mediaImages}
                alt={issue.description?.slice(0, 60) || "Issue photo"}
                imageClassName="story-hero-img"
                autoPlayMs={5000}
                onSlideChange={setActiveSlide}
              />
            ) : (
              <div className="story-hero-placeholder">
                <span className="story-hero-emoji">{typeMeta.emoji}</span>
              </div>
            )}
            <div className="story-hero-overlay">
              <span className="story-badge" style={{ backgroundColor: typeMeta.color }}>
                {typeMeta.emoji} {issue.type}
              </span>
              <span className={`story-badge ${statusDisplay.className}`}>
                {statusDisplay.label}
              </span>
            </div>
          </div>

          {/* Story Body */}
          <div className="story-body">
            {/* Header */}
            <div className="story-header-card">
              <h1 className="story-title">{locationLabel}</h1>
              {issue.location?.address && issue.location.address !== locationLabel && (
                <p className="story-subtitle">{issue.location.address}</p>
              )}
              <p
                key={mediaImages.length > 1 ? activeSlide : undefined}
                className="story-description"
              >
                {(mediaImages.length > 1 && mediaImages[activeSlide]?.description) || issue.description || "No description provided."}
              </p>
              <div className="story-meta-row">
                {issue.user?.username && (
                  <span className="story-meta-item">👤 {issue.user.username.split("@")[0]}</span>
                )}
                <span className="story-meta-item">📅 {formatDate(issue.created_at)}</span>
                {hydrated && <span className="story-meta-item">⏱️ {formatTimeAgo(issue.created_at)}</span>}
                {sourceCredit && (
                  <span className="story-meta-item">
                    Source:{" "}
                    {sourceCredit.url ? (
                      <a href={sourceCredit.url} target="_blank" rel="noopener noreferrer">
                        {sourceCredit.name}
                      </a>
                    ) : (
                      sourceCredit.name
                    )}
                    {sourceCredit.licence && (
                      <>
                        {" · "}
                        {sourceCredit.licence_url ? (
                          <a href={sourceCredit.licence_url} target="_blank" rel="noopener noreferrer">
                            {sourceCredit.licence}
                          </a>
                        ) : (
                          sourceCredit.licence
                        )}
                      </>
                    )}
                  </span>
                )}
              </div>
              {hashtags.length > 0 && (
                <div className="story-tags">
                  {hashtags.map(tag => (
                    <span key={tag} className="story-tag">#{tag.startsWith('#') ? tag.slice(1) : tag}</span>
                  ))}
                </div>
              )}
            </div>

            {/* Stats strip */}
            <div className="story-stats">
              <div className="story-stat">
                <span className="story-stat-value">{daysActive || "—"}</span>
                <span className="story-stat-label">{isResolved ? "days to resolve" : "days active"}</span>
              </div>
              {(issue.verify_count || 0) > 0 && (
                <div className="story-stat">
                  <span className="story-stat-value">{issue.verify_count}</span>
                  <span className="story-stat-label">verification{(issue.verify_count || 0) > 1 ? "s" : ""}</span>
                </div>
              )}
              {(issue.vote_count || 0) > 0 && (
                <div className="story-stat">
                  <span className="story-stat-value">{issue.vote_count}</span>
                  <span className="story-stat-label">vote{(issue.vote_count || 0) > 1 ? "s" : ""}</span>
                </div>
              )}
              {mediaImages.length > 0 && (
                <div className="story-stat">
                  <span className="story-stat-value">{mediaImages.length}</span>
                  <span className="story-stat-label">photo{mediaImages.length > 1 ? "s" : ""}</span>
                </div>
              )}
            </div>

            {/* Timeline */}
            <div className="story-section">
              <h2 className="story-section-title">📖 Issue Journey</h2>
              <div className="story-timeline">
                {/* Reported */}
                <div className="story-tl-item story-tl-done">
                  <div className="story-tl-icon">📢</div>
                  <div className="story-tl-line" />
                  <div className="story-tl-body">
                    <p className="story-tl-title">Reported</p>
                    <p className="story-tl-date">{formatDate(issue.created_at)}</p>
                    {issue.user?.username ? (
                      <p className="story-tl-detail">Reported by {issue.user.username.split("@")[0]}</p>
                    ) : (
                      sourceCredit && (
                        <p className="story-tl-detail">Reported on {sourceCredit.name}</p>
                      )
                    )}
                    {issue.description && (
                      <p className="story-tl-quote">&ldquo;{issue.description}&rdquo;</p>
                    )}
                  </div>
                </div>

                {/* Verified */}
                <div className={`story-tl-item ${(issue.verify_count || 0) > 0 ? "story-tl-done" : "story-tl-pending"}`}>
                  <div className="story-tl-icon">✅</div>
                  <div className="story-tl-line" />
                  <div className="story-tl-body">
                    <p className="story-tl-title">Community Verification</p>
                    {(issue.verify_count || 0) > 0 ? (
                      <p className="story-tl-detail">
                        {issue.verify_count} resident{(issue.verify_count || 0) > 1 ? "s" : ""} confirmed this issue exists
                      </p>
                    ) : (
                      <p className="story-tl-detail story-tl-pending-text">Awaiting community verification</p>
                    )}
                  </div>
                </div>

                {/* Gov Portal */}
                <div className={`story-tl-item ${portal ? "story-tl-done" : "story-tl-pending"}`}>
                  <div className="story-tl-icon">🏛️</div>
                  <div className="story-tl-line" />
                  <div className="story-tl-body">
                    <p className="story-tl-title">Government Portal</p>
                    {portal ? (
                      <div className="story-portal-card">
                        <div className="story-portal-header">
                          <span className="story-portal-name">{portal.portal_name || "Government Portal"}</span>
                          <span className={`story-portal-status ${
                            portal.status?.toLowerCase().includes("closed") || portal.status?.toLowerCase().includes("resolved")
                              ? "story-portal-status-closed"
                              : "story-portal-status-open"
                          }`}>
                            {portal.status || "Submitted"}
                          </span>
                        </div>
                        <div className="story-portal-grid">
                          {portal.tracking_id && (
                            <div className="story-portal-field">
                              <span className="story-portal-label">Tracking ID</span>
                              <span className="story-portal-value">{portal.tracking_id}</span>
                            </div>
                          )}
                          {portal.created_at && (
                            <div className="story-portal-field">
                              <span className="story-portal-label">Submitted</span>
                              <span className="story-portal-value">{formatDate(portal.created_at)}</span>
                            </div>
                          )}
                          {portal.updated_at && (
                            <div className="story-portal-field">
                              <span className="story-portal-label">Last Updated</span>
                              <span className="story-portal-value">{formatDate(portal.updated_at)}</span>
                            </div>
                          )}
                          {portal.created_at && portal.updated_at && (
                            <div className="story-portal-field">
                              <span className="story-portal-label">Response Time</span>
                              <span className="story-portal-value">{daysBetween(portal.created_at, portal.updated_at)} days</span>
                            </div>
                          )}
                        </div>
                        {portal.meta_data && Object.keys(portal.meta_data).length > 0 && (
                          <div className="story-portal-meta">
                            <p className="story-portal-meta-title">Government Response Details</p>
                            <div className="story-portal-meta-grid">
                              {Object.entries(portal.meta_data).map(([key, value]) => (
                                <div key={key} className="story-portal-meta-item">
                                  <span className="story-portal-label">{key.replace(/_/g, " ")}</span>
                                  <span className="story-portal-value">{String(value)}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                        {portal.portal_track_link && (
                          <a
                            href={portal.portal_track_link}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="story-portal-link"
                            onClick={() => trackExternalLink(portal.portal_track_link!, `Track on ${portal.portal_name}`)}
                          >
                            Track on {portal.portal_name || "portal"} ↗
                          </a>
                        )}
                      </div>
                    ) : (
                      <p className="story-tl-detail story-tl-pending-text">Not yet submitted to government portal</p>
                    )}
                  </div>
                </div>

                {/* Resolved */}
                <div className={`story-tl-item ${isResolved ? "story-tl-done story-tl-final" : "story-tl-pending"}`}>
                  <div className="story-tl-icon">{isResolved ? "🎉" : "⏳"}</div>
                  <div className="story-tl-body">
                    <p className="story-tl-title">{isResolved ? "Resolved!" : "Resolution Pending"}</p>
                    {isResolved ? (
                      <p className="story-tl-detail">This issue has been resolved. Thank you to everyone who helped!</p>
                    ) : (
                      <p className="story-tl-detail story-tl-pending-text">This issue is still being worked on</p>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Location & Details */}
            <div className="story-section">
              <h2 className="story-section-title">📍 Location Details</h2>
              <div className="story-detail-grid">
                <div className="story-detail-card">
                  <span className="story-detail-label">Area</span>
                  <span className="story-detail-value">{locationLabel}</span>
                </div>
                {issue.location?.address && issue.location.address !== locationLabel && (
                  <div className="story-detail-card">
                    <span className="story-detail-label">Full Address</span>
                    <span className="story-detail-value">{issue.location.address}</span>
                  </div>
                )}
                {issue.location?.lat && issue.location?.lng && (
                  <div className="story-detail-card">
                    <span className="story-detail-label">Coordinates</span>
                    <span className="story-detail-value">
                      {issue.location.lat.toFixed(6)}, {issue.location.lng.toFixed(6)}
                    </span>
                  </div>
                )}
                <div className="story-detail-card">
                  <span className="story-detail-label">Issue Type</span>
                  <span className="story-detail-value" style={{ color: typeMeta.color }}>
                    {typeMeta.emoji} {issue.type}
                  </span>
                </div>
                <div className="story-detail-card">
                  <span className="story-detail-label">Status</span>
                  <span className="story-detail-value">{issue.status}</span>
                </div>
              </div>
            </div>

            {/* Media gallery for multiple photos */}
            {mediaImages.length > 1 && (
              <div className="story-section">
                <h2 className="story-section-title">📷 Evidence ({mediaImages.length} photos)</h2>
                <div className="story-gallery">
                  {issue.media_urls?.filter(m => m.url).map((m, idx) => (
                    <div key={idx} className="story-gallery-item">
                      <img src={m.url_thumbnail || m.url} alt={`Evidence ${idx + 1}`} className="story-gallery-img" loading="lazy" />
                      {m.username && <p className="story-gallery-caption">📸 {m.username.split("@")[0]}</p>}
                      {m.created_at && <p className="story-gallery-date">{formatDate(m.created_at)}</p>}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {editingIssue && (
        <EditIssueModal
          issue={editingIssue}
          onClose={() => setEditingIssue(null)}
          onUpdate={() => fetchIssue()}
        />
      )}
    </main>
  );
}
