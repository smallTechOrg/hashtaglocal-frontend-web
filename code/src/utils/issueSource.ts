import type { Issue, SourceAttribution } from "../app/models/issue";

/**
 * Names for backends that don't send source_attribution yet. The backend is the one place a
 * platform's name, link and licence are kept; this list is only a fallback.
 */
const FALLBACK_NAMES: Record<string, string> = {
  TYG: "Track Your Garbage",
  BBMP: "BBMP Sahaaya",
};

/** The credit for an imported issue, or null for an issue our users reported. */
export function issueSourceCredit(
  issue?: Pick<Issue, "source" | "source_attribution"> | null,
): SourceAttribution | null {
  if (issue?.source_attribution?.name) return issue.source_attribution;
  if (!issue?.source) return null;
  // A platform this site doesn't know yet is still credited, by its own name.
  return { name: FALLBACK_NAMES[issue.source] ?? issue.source };
}
