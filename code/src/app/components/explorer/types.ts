import { NewsSource } from "../../models/news";
import { LayerId } from "./layerConfig";

export interface MapImage {
  url: string;
  thumbnail?: string;
}

/** A normalized item shared by issues, events and news. */
export interface MapItem {
  layer: LayerId;
  id: string;
  /** Missing on news, which has no place on the map. */
  lat?: number;
  lng?: number;
  /** Sub-filter category value, e.g. "POTHOLE" or "BEACH_CLEANUP". */
  type?: string;
  title: string;
  description: string;
  images: MapImage[];
  locationLabel: string;
  hashtags?: string[];
  /** ISO timestamp — created_at for issues, start_time for events. */
  timestamp?: string;
  /** Events only. */
  endTime?: string;
  organisation?: string;
  link?: string;
  /** Slug-based detail route, issues only. */
  detailHref?: string;

  // --- news only: plain days (YYYY-MM-DD) and the pages the story comes from ---
  startsOn?: string | null;
  endsOn?: string | null;
  publishedOn?: string | null;
  sources?: NewsSource[];

  // --- chat only ---
  /** Feed post kind (TEXT / LINK / MEDIA / ISSUE_REF / EVENT_REF). */
  chatKind?: string;
  /** Author username (chat posts). */
  author?: string;
  /** Shared link URL for LINK posts. */
  chatUrl?: string;
}
