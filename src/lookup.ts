import { prefectures, type Prefecture } from "./data";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly hint?: string,
  ) {
    super(message);
  }
}

function normalize(s: string): string {
  return s
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/[āâ]/g, "a")
    .replace(/[ōô]/g, "o")
    .replace(/[ūû]/g, "u")
    .replace(/\s+/g, " ")
    .replace(/[\s-]*(prefecture|pref\.?|metropolis|-to|-fu|-ken)$/u, "")
    .trim();
}

const index = new Map<string, Prefecture>();
for (const p of prefectures) {
  for (const key of [p.code, String(Number(p.code)), p.ja, p.en, ...p.aliases]) {
    index.set(normalize(key), p);
  }
}

export function resolvePrefecture(input: string): Prefecture {
  const p = index.get(normalize(input));
  if (!p) {
    throw new ApiError(
      404,
      "unknown_prefecture",
      `Unknown prefecture: "${input}"`,
      "Use an English name (e.g. Tokyo, Hokkaido), a Japanese name (e.g. 東京都) or a JIS code 01-47.",
    );
  }
  return p;
}

/** Today's date in Japan (UTC+9) as YYYY-MM-DD. */
export function todayJst(now: Date = new Date()): string {
  return new Date(now.getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

export function parseDate(input: string | undefined | null, field = "as_of"): string {
  if (input === undefined || input === null || input === "") return todayJst();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input) || Number.isNaN(Date.parse(`${input}T00:00:00Z`))) {
    throw new ApiError(400, "invalid_date", `Invalid ${field}: "${input}"`, "Use YYYY-MM-DD.");
  }
  return input;
}

/** Pick the latest item whose start key is <= target (string comparison on ISO dates/months). */
export function pickEffective<T>(items: T[], startOf: (t: T) => string, target: string): T | undefined {
  let best: T | undefined;
  for (const it of items) {
    const start = startOf(it);
    if (start <= target && (best === undefined || start > startOf(best))) best = it;
  }
  return best;
}

/** The item that starts right after `current` (used to compute effective_to). */
export function nextAfter<T>(items: T[], startOf: (t: T) => string, current: T): T | undefined {
  let best: T | undefined;
  const cur = startOf(current);
  for (const it of items) {
    const s = startOf(it);
    if (s > cur && (best === undefined || s < startOf(best))) best = it;
  }
  return best;
}

export function dayBefore(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
