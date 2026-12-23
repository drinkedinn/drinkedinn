// src/lib/time.js
// One place that turns a server timestamp into a Date. Use it for anything the
// API sends, instead of calling new Date() on the raw value.
//
// The API sends timestamps in three shapes:
//   - SQLite CURRENT_TIMESTAMP text: "2026-12-16 10:00:00". This is UTC but has
//     no zone marker, so new Date() reads it as LOCAL time. In Kampala (UTC+3)
//     a post made a second ago then shows "3h ago".
//   - Epoch milliseconds (a number, or digits in a string) from INTEGER columns.
//   - ISO strings that already carry a zone ("...Z" or "+03:00").
// parseServerDate pins zone-less date-times to UTC and leaves the rest alone.
// A bare "YYYY-MM-DD" passes through unchanged (new Date reads it as UTC
// midnight).

const HAS_ZONE = /(?:[zZ]|[+-]\d{2}:?\d{2})$/;
const DATE_TIME = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/;

const valid = (d) => (Number.isNaN(d.getTime()) ? null : d);

/** Server timestamp → Date, or null when it is missing or unparseable. */
export function parseServerDate(value) {
  if (value == null || value === '') return null;
  if (value instanceof Date) return valid(value);
  if (typeof value === 'number') return Number.isFinite(value) ? valid(new Date(value)) : null;

  const s = String(value).trim();
  if (!s) return null;
  if (/^\d{10,}$/.test(s)) return valid(new Date(Number(s))); // epoch ms as a string
  if (DATE_TIME.test(s) && !HAS_ZONE.test(s)) return valid(new Date(`${s.replace(' ', 'T')}Z`));
  return valid(new Date(s));
}

const secondsSince = (value) => {
  const d = parseServerDate(value);
  return d ? (Date.now() - d.getTime()) / 1000 : null;
};

/** "just now" / "5m ago" / "3h ago" / "2d ago". Empty string when unusable. */
export function timeAgo(value) {
  const s = secondsSince(value);
  if (s == null) return '';
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

/** Compact form for tight rows: "now" / "5m" / "3h" / "2d". */
export function timeAgoShort(value) {
  const s = secondsSince(value);
  if (s == null) return '';
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}

/** Local calendar date, e.g. toLocalDate(ts, 'en-US', { month: 'short', day: 'numeric' }). */
export function toLocalDate(value, locales, options) {
  const d = parseServerDate(value);
  return d ? d.toLocaleDateString(locales, options) : '';
}

/** Local date and time. */
export function toLocalDateTime(value, locales, options) {
  const d = parseServerDate(value);
  return d ? d.toLocaleString(locales, options) : '';
}

/** Local clock time. */
export function toLocalTime(value, locales, options) {
  const d = parseServerDate(value);
  return d ? d.toLocaleTimeString(locales, options) : '';
}
