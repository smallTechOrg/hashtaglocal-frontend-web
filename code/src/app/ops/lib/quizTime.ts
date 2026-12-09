// IST helpers for the Quiz Gen pages. The backend sends quiz timestamps as zone-less UTC
// date-times (e.g. 2026-11-17T04:34:00), so they are read as UTC and shown in IST.

const IST = "Asia/Kolkata";

/** "2026-11-17T04:34:00" (UTC) → "2026-11-17 10:04" (IST). Null or unparsable → "—". */
export function utcToIst(value: string | null | undefined): string {
  if (!value) return "—";
  const hasZone = /([zZ]|[+-]\d{2}:?\d{2})$/.test(value);
  const date = new Date(hasZone ? value : `${value}Z`);
  if (Number.isNaN(date.getTime())) return "—";
  // en-CA gives YYYY-MM-DD; hourCycle h23 keeps 00–23.
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: IST,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}`;
}

/** Today's date in IST as YYYY-MM-DD. */
export function todayIst(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: IST }).format(new Date());
}
