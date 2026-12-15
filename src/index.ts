import { ApiError } from "./lookup";
import { handleMcpHttp } from "./mcp";
import { FREE_TIER_LIMIT_PER_MINUTE, routeSite } from "./site";
import {
  SERVICE_NAME,
  estimateEmployerCost,
  getChanges,
  getMinimumWage,
  getMinimumWageHistory,
  getSocialInsurance,
  getSources,
  getWorkersComp,
} from "./service";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, Mcp-Session-Id, Mcp-Protocol-Version",
};

function json(body: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body, null, 2), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...CORS, ...extraHeaders },
  });
}

function requireParam(q: URLSearchParams, name: string): string {
  const v = q.get(name);
  if (!v) throw new ApiError(400, `missing_${name}`, `Query parameter "${name}" is required.`);
  return v;
}

/** Cloudflare Workers rate limiting binding (see wrangler.toml [[ratelimits]]). */
interface RateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
  FREE_TIER?: RateLimiter;
}

/** Free tier: per-client request limit on API and MCP calls. The IP is passed to the binding only and never stored by us. */
async function checkRateLimit(request: Request, env: Env | undefined): Promise<Response | null> {
  if (!env?.FREE_TIER) return null;
  const key = request.headers.get("CF-Connecting-IP") ?? "unknown";
  const { success } = await env.FREE_TIER.limit({ key });
  if (success) return null;
  return json(
    {
      error: {
        code: "rate_limited",
        message: `Free tier limit exceeded (about ${FREE_TIER_LIMIT_PER_MINUTE} requests per minute).`,
        hint: "Retry after a minute. Paid plans with higher limits are planned.",
      },
    },
    429,
    { "Retry-After": "60" },
  );
}

export async function route(request: Request, env?: Env): Promise<Response> {
  const url = new URL(request.url);
  const q = url.searchParams;
  const opt = (k: string) => q.get(k) ?? undefined;

  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });

  try {
    if (request.method === "GET" || request.method === "HEAD") {
      const site = routeSite(url, request);
      if (site) return site;
    }
    if (url.pathname === "/mcp" || url.pathname.startsWith("/v1/")) {
      const limited = await checkRateLimit(request, env);
      if (limited) return limited;
    }
    if (url.pathname === "/mcp") {
      const res = await handleMcpHttp(request);
      for (const [k, v] of Object.entries(CORS)) res.headers.set(k, v);
      return res;
    }
    if (request.method !== "GET") throw new ApiError(405, "method_not_allowed", "Use GET.");

    switch (url.pathname) {
      case "/":
      case "/v1":
        return json({
          service: SERVICE_NAME,
          description: "Official Japanese minimum wages and social-insurance rates by prefecture and date, in English, with sources.",
          endpoints: [
            "GET /v1/minimum-wage?prefecture=&as_of=",
            "GET /v1/minimum-wage/history?prefecture=",
            "GET /v1/social-insurance?prefecture=&as_of=&industry=",
            "GET /v1/employer-cost?prefecture=&monthly_salary_jpy=&age=&industry=&workers_comp_industry=&as_of=",
            "GET /v1/workers-comp?industry=&as_of=",
            "GET /v1/changes?since=&category=",
            "GET /v1/sources",
            "POST /mcp (Model Context Protocol, Streamable HTTP, stateless)",
          ],
          docs: "/docs",
          openapi: "/openapi.json",
          llms_txt: "/llms.txt",
          terms: "/terms",
        });
      case "/v1/minimum-wage":
        return json(getMinimumWage(opt("prefecture"), opt("as_of")));
      case "/v1/minimum-wage/history":
        return json(getMinimumWageHistory(requireParam(q, "prefecture")));
      case "/v1/social-insurance":
        return json(getSocialInsurance(requireParam(q, "prefecture"), opt("as_of"), opt("industry")));
      case "/v1/employer-cost":
        return json(
          estimateEmployerCost({
            prefecture: requireParam(q, "prefecture"),
            monthly_salary_jpy: requireParam(q, "monthly_salary_jpy"),
            age: opt("age"),
            industry: opt("industry"),
            workers_comp_industry: opt("workers_comp_industry"),
            as_of: opt("as_of"),
          }),
        );
      case "/v1/workers-comp":
        return json(getWorkersComp(opt("as_of"), opt("industry")));
      case "/v1/changes":
        return json(getChanges(opt("since"), opt("category")));
      case "/v1/sources":
        return json(getSources());
      default:
        throw new ApiError(404, "not_found", `No such endpoint: ${url.pathname}`, "See GET / for the list of endpoints.");
    }
  } catch (e) {
    if (e instanceof ApiError) {
      return json({ error: { code: e.code, message: e.message, ...(e.hint ? { hint: e.hint } : {}) } }, e.status);
    }
    console.error(e);
    return json({ error: { code: "internal_error", message: "Internal error" } }, 500);
  }
}

export default {
  fetch: (request: Request, env: Env) => route(request, env),
} satisfies ExportedHandler<Env>;
