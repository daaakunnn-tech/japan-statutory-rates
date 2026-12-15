import { describe, expect, it } from "vitest";
import { route } from "../src/index";
import { resolvePrefecture } from "../src/lookup";

const get = async (path: string) => {
  const res = await route(new Request(`https://example.test${path}`));
  return { status: res.status, body: (await res.json()) as any };
};

const rpc = async (body: unknown) => {
  const res = await route(
    new Request("https://example.test/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
      body: JSON.stringify(body),
    }),
  );
  return { status: res.status, body: res.status === 202 ? null : ((await res.json()) as any) };
};

describe("prefecture resolution", () => {
  it.each([
    ["Tokyo", "13"],
    ["tokyo-to", "13"],
    ["東京都", "13"],
    ["東京", "13"],
    ["13", "13"],
    ["1", "01"],
    ["Hyōgo Prefecture", "28"],
    ["ＯＳＡＫＡ", "27"],
  ])("%s -> %s", (input, code) => {
    expect(resolvePrefecture(input).code).toBe(code);
  });
});

describe("minimum wage", () => {
  it("returns the rate in effect on a date, with effective_to from the next revision", async () => {
    const { status, body } = await get("/v1/minimum-wage?prefecture=Tokyo&as_of=2025-06-01");
    expect(status).toBe(200);
    expect(body.data.hourly_jpy).toBe(1163);
    expect(body.data.effective_from).toBe("2024-10-01");
    expect(body.data.effective_to).toBe("2025-10-02");
    expect(body.data.next_revision).toEqual({ hourly_jpy: 1226, effective_from: "2025-10-03" });
    expect(body.meta.sources[0].url).toMatch(/^https:\/\/saiteichingin\.mhlw\.go\.jp/);
    expect(body.meta.attribution[0]).toContain("厚生労働省");
    expect(body.meta.disclaimer).toBeTruthy();
  });

  it("switches exactly on the effective date (Akita FY2025: 2026-03-31)", async () => {
    const before = await get("/v1/minimum-wage?prefecture=Akita&as_of=2026-03-30");
    const on = await get("/v1/minimum-wage?prefecture=Akita&as_of=2026-03-31");
    expect(before.body.data.hourly_jpy).toBe(951);
    expect(on.body.data.hourly_jpy).toBe(1031);
  });

  it("serves the FY2026 rates already in force (Tokyo 1,280 from 2026-10-01)", async () => {
    const { body } = await get("/v1/minimum-wage?prefecture=Tokyo&as_of=2026-12-13");
    expect(body.data.hourly_jpy).toBe(1280);
    expect(body.data.fiscal_year).toBe(2026);
  });

  it("returns all 47 prefectures when prefecture is omitted", async () => {
    const { body } = await get("/v1/minimum-wage?as_of=2025-12-31");
    expect(body.data).toHaveLength(47);
  });

  it("returns history newest first", async () => {
    const { body } = await get("/v1/minimum-wage/history?prefecture=13");
    expect(body.data.revisions.map((r: any) => r.fiscal_year).slice(0, 3)).toEqual(
      [...body.data.revisions.map((r: any) => r.fiscal_year)].sort((a: number, b: number) => b - a).slice(0, 3),
    );
  });

  it("rejects unknown prefectures and bad dates", async () => {
    expect((await get("/v1/minimum-wage?prefecture=Atlantis")).status).toBe(404);
    expect((await get("/v1/minimum-wage?prefecture=Tokyo&as_of=2025-13-01")).status).toBe(400);
  });
});

describe("social insurance", () => {
  it("uses FY2026 Kyokai Kenpo rate from the March 2026 premium month", async () => {
    const feb = await get("/v1/social-insurance?prefecture=Tokyo&as_of=2026-02-15");
    const mar = await get("/v1/social-insurance?prefecture=Tokyo&as_of=2026-03-01");
    expect(feb.body.data.health_insurance.total_percent).toBe(9.91);
    expect(mar.body.data.health_insurance.total_percent).toBe(9.85);
    expect(mar.body.data.health_insurance.employer_percent).toBe(4.925);
    expect(mar.body.data.nursing_care_insurance.total_percent).toBe(1.62);
  });

  it("keeps the data source and lists statutes / CFA only as cross-check sources", async () => {
    const { body } = await get("/v1/social-insurance?prefecture=Tokyo&as_of=2026-05-01");
    const primary = body.meta.sources.map((s: any) => s.id);
    const verify = body.meta.verified_against.map((s: any) => s.id);
    expect(primary).toEqual(expect.arrayContaining(["kyoukaikenpo-r08", "nenkin-pension-rate", "kyoukaikenpo-shienkin"]));
    expect(verify).toEqual(expect.arrayContaining(["law-kosei-nenkin", "law-kosei-nenkin-r2-246", "law-kenko-hoken", "cfa-shienkin"]));
    expect(primary.some((id: string) => verify.includes(id))).toBe(false);
    expect(body.meta.attribution).toHaveLength(body.meta.sources.length);
  });

  it("child support levy starts with April 2026 premiums", async () => {
    const mar = await get("/v1/social-insurance?prefecture=Osaka&as_of=2026-03-31");
    const apr = await get("/v1/social-insurance?prefecture=Osaka&as_of=2026-04-01");
    expect(mar.body.data.child_support_levy).toBeNull();
    expect(apr.body.data.child_support_levy.total_percent).toBe(0.23);
  });

  it("employment insurance by fiscal year and industry", async () => {
    const { body } = await get("/v1/social-insurance?prefecture=Tokyo&as_of=2026-04-01&industry=construction");
    expect(body.data.employment_insurance.categories).toEqual([
      expect.objectContaining({ industry: "construction", employee_per_mille: 6, employer_per_mille: 10.5 }),
    ]);
    const fy25 = await get("/v1/social-insurance?prefecture=Tokyo&as_of=2026-03-31&industry=general");
    expect(fy25.body.data.employment_insurance.categories[0].employee_per_mille).toBe(5.5);
  });
});

describe("employer cost estimate", () => {
  it("computes Tokyo, 300,000 JPY, age 45, general, May 2026", async () => {
    const { body } = await get(
      "/v1/employer-cost?prefecture=Tokyo&monthly_salary_jpy=300000&age=45&as_of=2026-05-01",
    );
    const line = (k: string) => body.data.lines.find((l: any) => l.item === k);
    expect(line("health_insurance").employee_jpy).toBe(14775); // 300000 * 9.85% / 2
    expect(line("nursing_care_insurance").employee_jpy).toBe(2430); // 1.62% / 2
    expect(line("child_support_levy").employee_jpy).toBe(345); // 0.23% / 2
    expect(line("employees_pension").employee_jpy).toBe(27450); // 18.3% / 2
    expect(line("employment_insurance").employee_jpy).toBe(1500); // 5/1000
    expect(line("employment_insurance").employer_jpy).toBe(2550); // 8.5/1000
    expect(body.data.totals.employee_jpy).toBe(14775 + 2430 + 345 + 27450 + 1500);
  });

  it("caps pension base at the upper limit and omits nursing care under 40", async () => {
    const { body } = await get(
      "/v1/employer-cost?prefecture=Tokyo&monthly_salary_jpy=1000000&age=30&as_of=2026-05-01",
    );
    const pension = body.data.lines.find((l: any) => l.item === "employees_pension");
    expect(pension.base_jpy).toBe(650000);
    expect(body.data.lines.some((l: any) => l.item === "nursing_care_insurance")).toBe(false);
  });

  it("maps salary to the standard remuneration grade and adds employer-only items", async () => {
    const { body } = await get(
      "/v1/employer-cost?prefecture=Tokyo&monthly_salary_jpy=305000&age=45&workers_comp_industry=94&as_of=2026-05-01",
    );
    const line = (k: string) => body.data.lines.find((l: any) => l.item === k);
    expect(body.data.standard_monthly_remuneration.health_insurance).toEqual({ grade: 22, standard_monthly_remuneration_jpy: 300000 });
    expect(body.data.standard_monthly_remuneration.employees_pension).toEqual({ grade: 19, standard_monthly_remuneration_jpy: 300000 });
    expect(line("health_insurance").employee_jpy).toBe(14775);
    expect(line("employees_pension").employee_jpy).toBe(27450);
    expect(line("child_rearing_contribution")).toMatchObject({ employee_jpy: 0, employer_jpy: 1080 }); // 300000 * 0.36%
    expect(line("employment_insurance").employee_jpy).toBe(1525);
    expect(line("employment_insurance").employer_jpy).toBe(2593); // 2592.5 -> 2593
    expect(line("workers_comp")).toMatchObject({ employee_jpy: 0, employer_jpy: 915 }); // 3/1000
    expect(body.data.workers_comp_industry.code).toBe("94");
    expect(body.data.assumptions.join(" ")).toContain("メリット制");
    expect(body.meta.sources.map((s: any) => s.id)).toContain("mhlw-rousai-r06");
  });

  it("applies statutory rounding to employee and employer shares", async () => {
    const { body } = await get("/v1/employer-cost?prefecture=Tokyo&monthly_salary_jpy=300100&as_of=2026-05-01");
    const ei = body.data.lines.find((l: any) => l.item === "employment_insurance");
    expect(ei.employee_jpy).toBe(1500); // 1500.5: 50 sen or less is dropped
    expect(ei.employer_jpy).toBe(2551); // 2550.85
  });

  it("uses the raised pension ceiling from September 2027", async () => {
    const before = (await get("/v1/employer-cost?prefecture=Tokyo&monthly_salary_jpy=1000000&age=30&as_of=2027-08-01")).body;
    const after = (await get("/v1/employer-cost?prefecture=Tokyo&monthly_salary_jpy=1000000&age=30&as_of=2027-09-01")).body;
    const base = (b: any) => b.data.lines.find((l: any) => l.item === "employees_pension").base_jpy;
    expect(base(before)).toBe(650000);
    expect(base(after)).toBe(680000);
    expect(after.data.standard_monthly_remuneration.employees_pension.grade).toBe(33);
  });

  it("rejects an unknown workers' comp industry", async () => {
    const res = await get("/v1/employer-cost?prefecture=Tokyo&monthly_salary_jpy=300000&workers_comp_industry=00");
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("invalid_workers_comp_industry");
  });

  it("validates salary", async () => {
    expect((await get("/v1/employer-cost?prefecture=Tokyo&monthly_salary_jpy=-5")).status).toBe(400);
  });
});

describe("changes feed", () => {
  it("lists changes since a date, newest first, filterable by category", async () => {
    const { body } = await get("/v1/changes?since=2026-01-01");
    const dates = body.data.changes.map((c: any) => c.effective_from);
    expect(dates).toEqual([...dates].sort().reverse());
    expect(body.data.changes.some((c: any) => c.category === "child_support_levy")).toBe(true);
    const mw = await get("/v1/changes?since=2026-01-01&category=minimum_wage");
    expect(mw.body.data.changes.every((c: any) => c.category === "minimum_wage")).toBe(true);
  });

  it("requires since", async () => {
    expect((await get("/v1/changes")).status).toBe(400);
  });
});

describe("MCP", () => {
  it("initializes and negotiates protocol version", async () => {
    const { body } = await rpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } });
    expect(body.result.protocolVersion).toBe("2025-06-18");
    expect(body.result.capabilities.tools).toBeDefined();
  });

  it("accepts notifications with 202", async () => {
    const { status } = await rpc({ jsonrpc: "2.0", method: "notifications/initialized" });
    expect(status).toBe(202);
  });

  it("lists tools with schemas", async () => {
    const { body } = await rpc({ jsonrpc: "2.0", id: 2, method: "tools/list" });
    const names = body.result.tools.map((t: any) => t.name);
    expect(names).toEqual(["japan_minimum_wage", "japan_social_insurance_rates", "japan_employer_cost_estimate", "japan_workers_comp_rates", "japan_rate_changes"]);
    for (const t of body.result.tools) expect(t.inputSchema.type).toBe("object");
  });

  it("calls a tool and returns structured content", async () => {
    const { body } = await rpc({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "japan_minimum_wage", arguments: { prefecture: "大阪府", as_of: "2025-11-01" } } });
    expect(body.result.isError).toBeUndefined();
    expect(body.result.structuredContent.data.hourly_jpy).toBe(1177);
    expect(JSON.parse(body.result.content[0].text).data.hourly_jpy).toBe(1177);
  });

  it("reports tool input errors as isError results", async () => {
    const { body } = await rpc({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "japan_social_insurance_rates", arguments: { prefecture: "Narnia" } } });
    expect(body.result.isError).toBe(true);
  });

  it("returns JSON-RPC errors for unknown methods and tools", async () => {
    expect((await rpc({ jsonrpc: "2.0", id: 5, method: "nope" })).body.error.code).toBe(-32601);
    expect((await rpc({ jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "nope" } })).body.error.code).toBe(-32602);
  });
});

describe("site pages", () => {
  const page = (path: string, accept = "text/html") =>
    route(new Request(`https://example.test${path}`, { headers: { Accept: accept } }));

  it("serves HTML landing for browsers and JSON for API clients", async () => {
    const h = await page("/");
    expect(h.headers.get("Content-Type")).toContain("text/html");
    const j = await page("/", "application/json");
    expect(j.headers.get("Content-Type")).toContain("application/json");
  });

  it("serves HTML landing to search crawlers that send no Accept header", async () => {
    const res = await route(
      new Request("https://example.test/", {
        headers: { "User-Agent": "Mozilla/5.0 (compatible; Google-Site-Verification/1.0)" },
      }),
    );
    expect(res.headers.get("Content-Type")).toContain("text/html");
    expect(await res.text()).toContain('name="google-site-verification"');
    const api = await route(new Request("https://example.test/"));
    expect(api.headers.get("Content-Type")).toContain("application/json");
  });

  it("renders the minimum wage pages for all 47 prefectures", async () => {
    const idx = await (await page("/minimum-wage")).text();
    expect(idx).toContain("Japan minimum wage by prefecture");
    const tokyo = await (await page("/minimum-wage/tokyo")).text();
    expect(tokyo).toContain("¥1,280");
    expect(tokyo).toContain('rel="canonical" href="https://example.test/minimum-wage/tokyo"');
    expect(tokyo).toContain("厚生労働省");
  });

  it("renders every sitemap URL with status 200", async () => {
    const xml = await (await page("/sitemap.xml")).text();
    const paths = [...xml.matchAll(/<loc>https:\/\/example\.test([^<]*)<\/loc>/g)].map((m) => m[1]!);
    expect(paths.length).toBe(2 + 2 * 47 + 4);
    for (const p of paths) {
      const r = await page(p);
      expect(r.status, p).toBe(200);
    }
  });

  it("renders the workers' comp page and documents the endpoint in OpenAPI", async () => {
    const r = await page("/workers-comp");
    expect(r.status).toBe(200);
    const h = await r.text();
    expect(h).toContain("Workers");
    expect(h).toMatch(/<td>35<\/td>[^\n]*<td class="num">9\.5<\/td>/);
    const spec = (await (await page("/openapi.json")).json()) as { paths: Record<string, unknown> };
    expect(Object.keys(spec.paths)).toContain("/v1/workers-comp");
  });

  it("shows the Kyokai Kenpo attribution on social insurance pages", async () => {
    const t = await (await page("/social-insurance/saga")).text();
    expect(t).toContain("全国健康保険協会");
    expect(t).toContain("Employer");
  });

  it("returns 404 JSON for an unknown prefecture slug", async () => {
    const r = await page("/minimum-wage/atlantis");
    expect(r.status).toBe(404);
  });

  it("serves llms.txt, robots.txt and a valid OpenAPI document", async () => {
    expect(await (await page("/llms.txt")).text()).toContain("https://example.test/mcp");
    expect(await (await page("/robots.txt")).text()).toContain("Sitemap: https://example.test/sitemap.xml");
    const spec = (await (await page("/openapi.json")).json()) as { openapi: string; paths: Record<string, unknown> };
    expect(spec.openapi).toBe("3.1.0");
    expect(Object.keys(spec.paths)).toContain("/v1/employer-cost");
  });
});

describe("free tier rate limit", () => {
  it("returns 429 when the limiter rejects, and does not limit pages", async () => {
    const env = { FREE_TIER: { limit: async () => ({ success: false }) } };
    const api = await route(new Request("https://example.test/v1/minimum-wage?prefecture=Tokyo"), env);
    expect(api.status).toBe(429);
    expect(api.headers.get("Retry-After")).toBe("60");
    const mcp = await route(new Request("https://example.test/mcp", { method: "POST", body: "{}" }), env);
    expect(mcp.status).toBe(429);
    const html = await route(new Request("https://example.test/minimum-wage"), env);
    expect(html.status).toBe(200);
  });
});

describe("workers' compensation rates", () => {
  it("lists 54 business types and looks one up by code", async () => {
    const all = (await get("/v1/workers-comp?as_of=2026-12-15")).body;
    expect(all.data.industries).toHaveLength(54);
    expect(all.data.effective_from).toBe("2024-04-01");
    expect(all.meta.notes.join(" ")).toContain("メリット制");
    const one = (await get("/v1/workers-comp?industry=35")).body;
    expect(one.data.industries[0]).toMatchObject({ code: "35", per_mille: 9.5 });
    const forestry = (await get("/v1/workers-comp?industry=03")).body;
    expect(forestry.data.industries[0].per_mille).toBe(52);
  });

  it("reports the pension ceiling change in the change feed", async () => {
    const { body } = await get("/v1/changes?since=2027-01-01&category=standard_remuneration");
    expect(body.data.changes.map((c: any) => c.effective_from)).toEqual(["2029-09-01", "2028-09-01", "2027-09-01"]);
  });
});
