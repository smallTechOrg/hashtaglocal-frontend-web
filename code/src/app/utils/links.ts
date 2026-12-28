/** Only http(s) addresses may become links: a story's address comes from outside. */
export function isWebLink(url?: string | null): boolean {
  return /^https?:\/\//i.test(url ?? "");
}
