// Turning "tomorrow 7:00" style times into exact moments, in the person's own time zone.
import { HttpError } from "./lib";

export function validTimeZone(tz: unknown): tz is string {
  if (typeof tz !== "string" || !tz || tz.length > 64) return false;
  try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch { return false; }
}

/** Minutes the zone is ahead of UTC at a moment (e.g. -360 for Chicago in winter). */
function offsetMs(at: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(new Date(at));
  const get = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return asUtc - Math.floor(at / 1000) * 1000;
}

/**
 * Accepts milliseconds, an ISO time with a zone ("2026-12-13T07:00:00-06:00", "...Z"),
 * or a local time without one ("2026-12-13T07:00"), which is read in the person's time zone.
 */
export function parseSendAt(value: unknown, timeZone: string | null): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "string" || !value.trim()) throw new HttpError(400, "send_at must be a date and time");
  const v = value.trim();
  if (/[zZ]$|[+-]\d{2}:?\d{2}$/.test(v)) {
    const t = Date.parse(v);
    if (Number.isNaN(t)) throw new HttpError(400, "send_at isn't a date and time I understand");
    return t;
  }
  const m = v.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) throw new HttpError(400, "send_at must look like 2026-12-13T07:00");
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0));
  const tz = validTimeZone(timeZone) ? timeZone : "UTC";
  let t = guess - offsetMs(guess, tz);
  t = guess - offsetMs(t, tz);
  return t;
}

export function isHourMinute(s: unknown): s is string {
  return typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
}

/** Minutes past midnight right now in the person's time zone (UTC if none is known). */
export function localMinutes(timeZone: string | null, at = Date.now()): number {
  const tz = validTimeZone(timeZone) ? timeZone : "UTC";
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(at));
  const get = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  return get("hour") * 60 + get("minute");
}
const hm = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
/** If it's inside [from, to) (wrapping past midnight), the minutes until `to`; otherwise null. */
export function minutesLeftInWindow(from: string, to: string, timeZone: string | null, at = Date.now()): number | null {
  const cur = localMinutes(timeZone, at), f = hm(from), t = hm(to);
  if (f === t) return null;
  const inside = f < t ? cur >= f && cur < t : cur >= f || cur < t;
  return inside ? (t - cur + 1440) % 1440 : null;
}
