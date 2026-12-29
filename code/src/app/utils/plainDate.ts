/**
 * Plain days ("2027-03-21", no time and no time zone). They are read from the text and never go
 * through `new Date(iso)`, which means UTC midnight and shows the day before west of it.
 */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The viewer's own date as "YYYY-MM-DD". */
export function todayIso(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function parse(iso?: string | null) {
  const [, year, month, day] = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "") ?? [];
  const name = MONTHS[Number(month) - 1];
  return name ? { year: Number(year), month: name, day: Number(day) } : null;
}

/** "21 Mar", with the year when it is a year or more away; "" when there is no date. */
export function formatPlainDate(iso?: string | null, today = todayIso()): string {
  const date = parse(iso);
  if (!iso || !date) return "";
  const thisYear = Number(today.slice(0, 4));
  const near = iso < `${thisYear + 1}${today.slice(4)}` && iso > `${thisYear - 1}${today.slice(4)}`;
  return `${date.day} ${date.month}${near ? "" : ` ${date.year}`}`;
}

/** When something happens, in plain words: "Today", "Until 21 Mar", "1–3 Jan", "From 5 Jan". */
export function formatDateRange(
  startsOn?: string | null,
  endsOn?: string | null,
  today = todayIso(),
): string {
  const start = formatPlainDate(startsOn, today);
  const end = formatPlainDate(endsOn, today);
  if (!startsOn || !start) {
    if (!endsOn || !end) return "";
    return endsOn === today ? "Until today" : `Until ${end}`;
  }
  if (!endsOn || !end) {
    if (startsOn === today) return "From today";
    return startsOn > today ? `From ${start}` : `Since ${start}`;
  }
  if (startsOn === endsOn) return startsOn === today ? "Today" : start;
  if (startsOn <= today && endsOn >= today) {
    return endsOn === today ? "Until today" : `Until ${end}`;
  }
  return startsOn.slice(0, 7) === endsOn.slice(0, 7)
    ? `${parse(startsOn)?.day}–${end}`
    : `${start} – ${end}`;
}
