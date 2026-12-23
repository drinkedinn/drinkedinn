// src/lib/time.js
// One place that turns a server timestamp into a Date. Every screen that shows
// an age or a date for something the API sent should parse it here.
//
// The API sends timestamps in three shapes:
//   - SQLite CURRENT_TIMESTAMP text: "2026-12-16 10:00:00". This is UTC but has
//     no zone marker. Android reads it as LOCAL time (shifting every age by the
//     device's offset) and Hermes on iOS cannot parse it at all.
//   - Epoch milliseconds (a number, or digits in a string) from INTEGER columns.
//   - ISO strings that already carry a zone ("...Z" or "+03:00").
// parseServerDate pins zone-less date-times to UTC and leaves the rest alone.
// A bare "YYYY-MM-DD" passes through unchanged; calendar dates (event days,
// challenge end dates) have their own parsers that anchor them locally.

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
