export const now = () => Date.now();

export function newId(prefix: string): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return prefix + "_" + [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** A long random secret used as a bearer token. */
export function newToken(prefix = "leo"): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return prefix + "_" + btoa(String.fromCharCode(...bytes)).replace(/[+/=]/g, (c) => ({ "+": "-", "/": "_", "=": "" }[c]!));
}

/** Short, easy-to-type pairing code without look-alike characters. */
export function newInviteCode(): string {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return [...bytes].map((b) => alphabet[b % alphabet.length]).join("");
}

export async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export function clean(text: unknown, max: number, field: string): string {
  if (typeof text !== "string" || !text.trim()) throw new HttpError(400, `${field} is required`);
  const t = text.trim();
  if (t.length > max) throw new HttpError(400, `${field} must be ${max} characters or fewer`);
  return t;
}

export function isIsoDate(s: unknown): s is string {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
}
