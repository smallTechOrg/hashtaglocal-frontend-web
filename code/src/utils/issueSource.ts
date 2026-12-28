/** The credit line for an imported issue, or null for an issue our users reported. */
const SOURCE_LABELS: Record<string, string> = {
  TYG: "Track Your Garbage",
  BBMP: "BBMP Sahaaya",
  NAMMAKASA: "NammaKasa",
};

export function issueSourceLabel(source?: string | null): string | null {
  if (!source) return null;
  // A platform this site doesn't know yet is still credited, by its own name.
  return `Source: ${SOURCE_LABELS[source] ?? source}`;
}
