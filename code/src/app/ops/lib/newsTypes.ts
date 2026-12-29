// Types for the /admin/news API (snake_case, like the rest of the backend). Days are plain
// "YYYY-MM-DD" without a time zone.

import { NewsSource } from "../../models/news";

export interface NewsStory {
  id: number;
  /** Headline, summary and hashtag may be empty until Ops fills them in. */
  headline: string;
  summary: string;
  category: string;
  /** With the "#"; the only hashtag the story is listed under besides #india. */
  hashtag: string;
  place: string | null;
  starts_on: string | null;
  ends_on: string | null;
  /** The last day in the app. */
  show_until: string;
  published_on: string | null;
  status: "PENDING" | "APPROVED" | "REJECTED" | "DROPPED" | "DUPLICATE" | "REPLACED";
  /** What the filter decided; null when Ops added the story. */
  verdict: "KEEP" | "DROP" | "UNSURE" | null;
  reason: string | null;
  /** Checks the story failed. */
  checks: string[];
  /** Quotes from the page. */
  proof: string[];
  url: string;
  source_title: string | null;
  source: { id: number; name: string; official: boolean; show_in_app: boolean };
  other_sources: NewsSource[];
  /** The older version, public or also waiting; approving this one retires it. */
  replaces: { id: number; headline: string; summary: string; ends_on: string | null } | null;
  review_note: string | null;
}

export interface NewsStoryPage {
  stories: NewsStory[];
  total: number;
}

/** Body to add a search or change one. It runs for every locality. */
export interface NewsSearchInput {
  /** OTHER for one that looks for several. */
  category: string;
  /** With "{locality}" in place of the name. */
  query: string;
  /** Only these sites; empty means the whole web. */
  sites: string[];
  /** How far back it looks. */
  period: "DAY" | "WEEK";
  enabled: boolean;
}

export interface NewsSearch extends NewsSearchInput {
  id: number;
  last_run_at: string | null;
  last_result_count: number | null;
  last_error: string | null;
}

/** A country, a region, a city or an area inside one that we collect news for. */
export interface NewsLocality {
  id: number;
  hashtag: string;
  name: string;
  enabled: boolean;
  last_run_at: string | null;
  last_status: "ok" | "partial" | "error" | null;
  last_note: string | null;
  last_new_count: number | null;
}

/** A locality of the app that has no news yet. */
export type NewsLocalityOption = Pick<NewsLocality, "id" | "hashtag" | "name">;

export interface NewsSetup {
  /** What belongs in the news of every locality. */
  brief: string;
  searches: NewsSearch[];
  localities: NewsLocality[];
}

/** A website ("thehindu.com") or a social media account ("x.com/blrcitytraffic"). */
export interface NewsSourceSettings {
  id: number;
  key: string;
  name: string;
  official: boolean;
  show_in_app: boolean;
  story_count: number;
}
