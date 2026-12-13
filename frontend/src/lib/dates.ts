/**
 * Dates on the frontend. The API compares exact moments (A#10); the browser decides what a
 * calendar day means, in the browser's own time zone, the same zone events are shown in (A#8).
 */

const pad = (n: number, width = 2) => String(Math.abs(n)).padStart(width, '0');

/** A moment as local time plus the local UTC offset, e.g. 2027-01-20T23:59:59.999+05:30. */
export function toIsoWithOffset(date: Date): string {
  const offsetMinutes = -date.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? '+' : '-';
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}` +
    `${sign}${pad(Math.floor(Math.abs(offsetMinutes) / 60))}:${pad(Math.abs(offsetMinutes) % 60)}`
  );
}

/** A `YYYY-MM-DD` value from a date picker, at a given time of day in the browser's zone. */
function localDay(day: string, hours: number, minutes: number, seconds: number, ms: number): Date {
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number);
  return new Date(year, month - 1, date, hours, minutes, seconds, ms);
}

/**
 * The search date range (A#10, S6-09): `from` becomes the start of its day and `to` the last
 * millisecond of its day, both in the browser's time zone and sent with the offset. The API
 * includes both ends, so a 23:00 event on the `to` day matches and 00:30 the next day doesn't.
 */
export function dateRangeToQuery({ from, to }: { from?: string; to?: string }): { from?: string; to?: string } {
  return {
    ...(from && { from: toIsoWithOffset(localDay(from, 0, 0, 0, 0)) }),
    ...(to && { to: toIsoWithOffset(localDay(to, 23, 59, 59, 999)) }),
  };
}

/** A timestamp as a `datetime-local` input value ("2027-01-15T19:30"), in the browser's zone. */
export function toDateTimeInput(iso: string): string {
  return toIsoWithOffset(new Date(iso)).slice(0, 16);
}

/** A `datetime-local` input value back to a timestamp with the browser's offset (A#8). */
export function fromDateTimeInput(value: string): string {
  return toIsoWithOffset(new Date(value));
}

const eventDateFormat = () =>
  new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

/**
 * An event's start time in the browser's time zone, e.g. "Fri, 15 Jan 2027, 7:30 pm" (A#8).
 * Built from parts so the layout doesn't depend on how the runtime's ICU data punctuates it.
 */
export function formatEventDate(iso: string): string {
  const parts = Object.fromEntries(
    eventDateFormat()
      .formatToParts(new Date(iso))
      .map((p) => [p.type, p.value]),
  );
  return `${parts.weekday}, ${parts.day} ${parts.month} ${parts.year}, ${parts.hour}:${parts.minute} ${parts.dayPeriod?.toLowerCase() ?? ''}`.trim();
}
