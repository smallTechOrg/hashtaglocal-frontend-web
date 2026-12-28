export enum NewsCategory {
  TRAFFIC = "TRAFFIC",
  TRANSPORT = "TRANSPORT",
  POWER = "POWER",
  WATER = "WATER",
  WORKS = "WORKS",
  SERVICE = "SERVICE",
  FESTIVAL = "FESTIVAL",
  WEATHER = "WEATHER",
  SAFETY = "SAFETY",
  OTHER = "OTHER",
}

export interface NewsSource {
  name: string;
  url: string;
}

/** One story as returned by GET /api/v1/news. Dates are plain days (YYYY-MM-DD). */
export interface ApiNews {
  id: number;
  headline: string;
  summary: string;
  category?: string;
  place?: string | null;
  starts_on?: string | null;
  ends_on?: string | null;
  published_on?: string | null;
  /** The story's own hashtag first, then "#india". */
  hashtags?: string[];
  /** The first is the main one. */
  sources?: NewsSource[];
}

export interface NewsResponse {
  data?: {
    news?: ApiNews[];
  };
}
