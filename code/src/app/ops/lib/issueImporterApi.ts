// Reading the /admin/issues/import API's responses (Issue Data Importer).

/**
 * The response body, with or without the backend's { data } envelope. An error throws with the
 * backend's own message ({ error: { message } }), so Ops sees e.g. "no new files for TYG", not
 * "Not Found". A body that isn't JSON (e.g. a proxy's HTML error page) doesn't break this.
 */
export async function readJson<T>(res: Response): Promise<T> {
  const text = await res.text();
  let body: unknown = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      throw new Error("The server's answer could not be read");
    }
  }
  if (!res.ok) {
    const b = body as { error?: { message?: unknown } | unknown; message?: unknown } | null;
    const nested =
      b && typeof b.error === "object" && b.error !== null
        ? (b.error as { message?: unknown }).message
        : undefined;
    const msg = nested ?? b?.message;
    throw new Error(
      typeof msg === "string" && msg ? msg : `Request failed (${res.status})`,
    );
  }
  return (
    body && typeof body === "object" && "data" in body
      ? (body as { data: unknown }).data
      : body
  ) as T;
}

/**
 * A backend time as a Date. The importer's times (started_at, completed_at, created_at) are sent
 * in UTC without a zone, e.g. "2026-12-21T02:10:00"; read as local time they'd show 5h30m early
 * in India, so a time with no zone is read as UTC.
 */
export function serverTime(iso: string): Date {
  const hasZone = /([zZ]|[+-]\d{2}:?\d{2})$/.test(iso);
  return new Date(hasZone ? iso : `${iso}Z`);
}
