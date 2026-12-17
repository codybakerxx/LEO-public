export interface Env {
  DB: D1Database;
  PHOTOS: KVNamespace;
  ASSETS: Fetcher;
  /** Instant updates for open LEO pages (see live.ts). */
  LIVE?: DurableObjectNamespace;
  APP_NAME: string;
  MAX_USERS: string;
  SETUP_CODE?: string;
  /** Local testing only: let web push go to http:// endpoints. */
  ALLOW_HTTP_PUSH?: string;
  APNS_BUNDLE_ID: string;
  APNS_ENV: string;
  APNS_KEY_ID?: string;
  APNS_TEAM_ID?: string;
  APNS_PRIVATE_KEY?: string;
}

export type TokenKind = "app" | "widget" | "connector";

export interface User { id: string; name: string; created_at: number }
export type WidgetTap = "site" | "refresh" | "app";
export interface Couple { id: string; user_a: string; user_b: string | null; together_since: string | null; created_at: number }
export interface Post {
  id: string; couple_id: string; author_id: string; kind: string;
  text: string | null; emoji: string | null; media_key: string | null; via: string; created_at: number;
  show_at: number | null; notified: number; reaction: string | null; reacted_at: number | null; quiet?: number;
}
export interface ListItem {
  id: string; couple_id: string; list: string; text: string; done: number; added_by: string; via: string;
  created_at: number; done_at: number | null;
}
export interface Countdown { id: string; couple_id: string; title: string; date: string; created_by: string; created_at: number }
