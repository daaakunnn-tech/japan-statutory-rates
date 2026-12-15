/**
 * Human- and crawler-facing pages generated from the same data as the API:
 * landing page, per-prefecture SEO pages, API docs, terms, llms.txt, OpenAPI, sitemap, robots.txt.
 */
import { listSources, minimumWage, prefectures, socialInsurance, type Prefecture } from "./data";
import { todayJst } from "./lookup";
import { TOOLS } from "./mcp";
import {
  DISCLAIMER,
  SERVICE_NAME,
  estimateEmployerCost,
  getMinimumWage,
  getMinimumWageHistory,
  getSocialInsurance,
  getWorkersComp,
} from "./service";

const GLAMA_URL = "https://glama.ai/mcp/connectors/io.github.daaakunnn-tech/japan-statutory-rates";
const GITHUB_URL = "https://github.com/daaakunnn-tech/japan-statutory-rates";

export const FREE_TIER_LIMIT_PER_MINUTE = 60;

/* ------------------------------------------------------------------ */
/* helpers                                                             */
/* ------------------------------------------------------------------ */

const esc = (s: unknown) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const yen = (n: number | null | undefined) => (n === null || n === undefined ? "–" : `¥${n.toLocaleString("en-US")}`);

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-10-01" -> "Oct 1, 2026"; "2026-03" -> "Mar 2026" */
function fmtDate(d: string | null | undefined): string {
  if (!d) return "–";
  const [y, m, day] = d.split("-");
  const mon = MONTHS[Number(m) - 1] ?? m;
  return day ? `${mon} ${Number(day)}, ${y}` : `${mon} ${y}`;
}

export const prefSlug = (p: Prefecture) => p.en.toLowerCase().replace(/[^a-z0-9]+/g, "-");
const bySlug = new Map(prefectures.map((p) => [prefSlug(p), p]));

function html(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=3600" },
  });
}

function text(body: string, type: string): Response {
  return new Response(body, {
    headers: { "Content-Type": `${type}; charset=utf-8`, "Cache-Control": "public, max-age=3600", "Access-Control-Allow-Origin": "*" },
  });
}

const STYLE = `
body{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;max-width:920px;margin:0 auto;padding:0 16px 48px;color:#1f2328;line-height:1.6}
header{display:flex;flex-wrap:wrap;gap:16px;align-items:center;justify-content:space-between;border-bottom:1px solid #d0d7de;padding:12px 0;margin-bottom:24px}
header a.brand{font-weight:600;color:#1f2328;text-decoration:none}
nav a{margin-left:16px}
a{color:#0969da}
table{border-collapse:collapse;width:100%;margin:12px 0 24px;font-size:15px}
th,td{border-bottom:1px solid #d0d7de;padding:6px 8px;text-align:left;vertical-align:top}
td.num,th.num{text-align:right;font-variant-numeric:tabular-nums}
code,pre{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:14px}
pre{background:#f6f8fa;padding:12px;overflow-x:auto;border-radius:6px}
.note{color:#59636e;font-size:14px}
footer{border-top:1px solid #d0d7de;margin-top:40px;padding-top:12px;color:#59636e;font-size:13px}
.cta{background:#f6f8fa;border:1px solid #d0d7de;border-radius:6px;padding:12px 16px;margin:24px 0}
@media (prefers-color-scheme:dark){body{background:#0d1117;color:#e6edf3}header a.brand{color:#e6edf3}a{color:#4493f8}th,td,header,footer{border-color:#30363d}pre,.cta{background:#161b22;border-color:#30363d}.note,footer{color:#9198a1}}
`;

interface PageOpts {
  origin: string;
  path: string;
  title: string;
  description: string;
  body: string;
  attribution?: string[];
  jsonLd?: object;
}

function page(o: PageOpts): string {
  const canonical = o.origin + o.path;
  const attribution = o.attribution?.length
    ? `<p><strong>Sources.</strong></p><ul>${[...new Set(o.attribution)].map((a) => `<li>${esc(a)}</li>`).join("")}</ul>`
    : "";
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="google-site-verification" content="AMlpvyk4ZlcHihahFOymm6xlAPogeMH_TxwgIdFACk0">
<title>${esc(o.title)}</title>
<meta name="description" content="${esc(o.description)}">
<link rel="canonical" href="${esc(canonical)}">
<meta property="og:title" content="${esc(o.title)}">
<meta property="og:description" content="${esc(o.description)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:type" content="website">
${o.jsonLd ? `<script type="application/ld+json">${JSON.stringify(o.jsonLd).replace(/</g, "\\u003c")}</script>` : ""}
<style>${STYLE}</style>
</head>
<body>
<header><a class="brand" href="/">${esc(SERVICE_NAME)}</a>
<nav><a href="/minimum-wage">Minimum wage</a><a href="/social-insurance">Social insurance</a><a href="/workers-comp">Workers' comp</a><a href="/docs">API &amp; MCP</a></nav></header>
<main>
${o.body}
</main>
<footer>
${attribution}
<p>${esc(DISCLAIMER)}</p>
<p><a href="/workers-comp">Workers' comp rates</a> · <a href="/terms">Terms of use &amp; data licenses</a> · <a href="/docs">API &amp; MCP</a> · <a href="/llms.txt">llms.txt</a> · <a href="/openapi.json">OpenAPI</a> · <a href="${GLAMA_URL}">Glama</a> · <a href="${GITHUB_URL}">GitHub</a></p>
</footer>
</body>
</html>`;
}

const ctaBlock = (apiExample: string) => `<div class="cta">
<strong>Use this data in code or AI agents.</strong> Same values, with effective dates and sources, as JSON:
<pre>GET ${esc(apiExample)}</pre>
MCP server (Streamable HTTP): <code>/mcp</code>. See <a href="/docs">API &amp; MCP docs</a>.
</div>`;

function datasetLd(o: { origin: string; path: string; name: string; description: string; dateModified: string }) {
  return {
    "@context": "https://schema.org",
    "@type": "Dataset",
    name: o.name,
    description: o.description,
    url: o.origin + o.path,
    dateModified: o.dateModified,
    inLanguage: "en",
    spatialCoverage: { "@type": "Place", name: "Japan" },
    isBasedOn: listSources()
      .filter((s) => s.role !== "verification")
      .map((s) => s.url),
    distribution: [{ "@type": "DataDownload", encodingFormat: "application/json", contentUrl: `${o.origin}/v1/sources` }],
  };
}

/* ------------------------------------------------------------------ */
/* pages                                                               */
/* ------------------------------------------------------------------ */

function landingPage(origin: string): string {
  const today = todayJst();
  const mw = getMinimumWage("Tokyo").data as { hourly_jpy: number; effective_from: string };
  const body = `
<h1>Japan minimum wages and social insurance rates, in English</h1>
<p>Official Japanese statutory rates by prefecture and date, compiled from Japanese-language government and insurer publications,
with effective dates and a link to the official source for every value. Available as web pages, a JSON API and an MCP server for AI agents.</p>
<ul>
<li><a href="/minimum-wage">Regional minimum wage by prefecture</a> – e.g. Tokyo ${yen(mw.hourly_jpy)}/hour from ${fmtDate(mw.effective_from)}</li>
<li><a href="/social-insurance">Social insurance rates</a> – health insurance (Kyokai Kenpo) by prefecture, nursing care, child support levy, employer-only child-rearing contribution, employees' pension, employment insurance, with an employer cost estimate based on the official standard remuneration grades</li>
<li><a href="/workers-comp">Workers' accident compensation insurance rates</a> – all 54 business types (employer-only, per mille of wages)</li>
<li><a href="/docs">API &amp; MCP docs</a> – REST endpoints, MCP tools, rate limits</li>
</ul>
<h2>Why this exists</h2>
<p>Japanese minimum wages change every autumn on different dates in each prefecture, and health insurance rates differ by prefecture and change every March.
The official numbers are published in Japanese, often only as PDF or Excel. This service keeps them structured, dated and sourced.</p>
<p class="note">Data as of ${esc([minimumWage.data_as_of, socialInsurance.data_as_of].sort().at(-1))}. Page generated for ${fmtDate(today)} (Japan time).</p>
${ctaBlock("/v1/minimum-wage?prefecture=Tokyo")}`;
  return page({
    origin,
    path: "/",
    title: "Japan Minimum Wage & Social Insurance Rates API (English)",
    description:
      "Official Japanese minimum wages, social insurance rates and workers' compensation insurance rates by prefecture, industry and date, in English, with sources. Web pages, JSON API and MCP server.",
    body,
  });
}

type MwRow = {
  prefecture: { code: string; name_en: string; name_ja: string };
  hourly_jpy: number | null;
  effective_from: string | null;
  next_revision?: { hourly_jpy: number; effective_from: string } | null;
};

function minimumWageIndex(origin: string): string {
  const today = todayJst();
  const res = getMinimumWage(undefined);
  const rows = res.data as MwRow[];
  const valid = rows.filter((r) => r.hourly_jpy !== null) as (MwRow & { hourly_jpy: number })[];
  const max = valid.reduce((a, b) => (b.hourly_jpy > a.hourly_jpy ? b : a));
  const min = valid.reduce((a, b) => (b.hourly_jpy < a.hourly_jpy ? b : a));
  const year = Number(today.slice(0, 4));
  const avg = [...minimumWage.national_weighted_average].sort((a, b) => b.fiscal_year - a.fiscal_year)[0];
  const pending = rows.filter((r) => r.next_revision);
  const table = rows
    .map((r) => {
      const p = prefectures.find((x) => x.code === r.prefecture.code)!;
      return `<tr><td><a href="/minimum-wage/${prefSlug(p)}">${esc(r.prefecture.name_en)}</a> <span class="note">${esc(r.prefecture.name_ja)}</span></td>
<td class="num">${yen(r.hourly_jpy)}</td><td>${fmtDate(r.effective_from)}</td>
<td>${r.next_revision ? `${yen(r.next_revision.hourly_jpy)} from ${fmtDate(r.next_revision.effective_from)}` : "–"}</td></tr>`;
    })
    .join("\n");
  const body = `
<h1>Japan minimum wage by prefecture (${year})</h1>
<p>As of ${fmtDate(today)}, the highest regional minimum wage in Japan is <strong>${yen(max.hourly_jpy)} per hour in ${esc(max.prefecture.name_en)}</strong>
and the lowest is ${yen(min.hourly_jpy)} in ${esc(min.prefecture.name_en)}.
${avg ? `The national weighted average for fiscal year ${avg.fiscal_year} is ${yen(avg.hourly_jpy)}.` : ""}
${pending.length ? `${pending.length} prefecture(s) have an announced revision that is not yet in effect.` : ""}</p>
<p>Japan sets a regional minimum wage (地域別最低賃金) for each of the 47 prefectures. It is revised every year, usually between October and the following spring,
and the effective date differs by prefecture. Industry-specific minimum wages (特定最低賃金) are not included here.</p>
<table><thead><tr><th>Prefecture</th><th class="num">Hourly minimum</th><th>In effect since</th><th>Next revision</th></tr></thead>
<tbody>${table}</tbody></table>
${ctaBlock("/v1/minimum-wage?prefecture=Osaka&as_of=2026-11-01")}`;
  return page({
    origin,
    path: "/minimum-wage",
    title: `Japan Minimum Wage by Prefecture ${year} (All 47, in English)`,
    description: `Current regional minimum wage for all 47 prefectures of Japan as of ${fmtDate(today)}: Tokyo, Osaka, Kanagawa and more, with effective dates and official sources.`,
    body,
    attribution: res.meta.attribution,
    jsonLd: datasetLd({
      origin,
      path: "/minimum-wage",
      name: "Japan regional minimum wage by prefecture",
      description: "Hourly regional minimum wages (地域別最低賃金) for the 47 prefectures of Japan with effective dates.",
      dateModified: minimumWage.data_as_of,
    }),
  });
}

function minimumWagePref(origin: string, p: Prefecture): string {
  const today = todayJst();
  const cur = getMinimumWage(p.code);
  const r = cur.data as MwRow & { effective_to: string | null; fiscal_year: number | null };
  const hist = getMinimumWageHistory(p.code);
  const revs = hist.data.revisions;
  const year = Number(today.slice(0, 4));
  const rows = revs
    .map((v, i) => {
      const prev = revs[i + 1];
      const diff = prev ? v.hourly_jpy - prev.hourly_jpy : null;
      return `<tr><td>FY${v.fiscal_year}</td><td class="num">${yen(v.hourly_jpy)}</td><td class="num">${diff === null ? "–" : `+${diff}`}</td><td>${fmtDate(v.effective_from)}</td></tr>`;
    })
    .join("\n");
  const body = `
<h1>${esc(p.en)} minimum wage (${year})</h1>
<p>The regional minimum wage in ${esc(p.en)} (${esc(p.ja)}) is <strong>${yen(r.hourly_jpy)} per hour</strong>, in effect since ${fmtDate(r.effective_from)}.
${r.next_revision ? `It will change to <strong>${yen(r.next_revision.hourly_jpy)}</strong> on ${fmtDate(r.next_revision.effective_from)}.` : ""}</p>
<p class="note">Applies to almost all workers in ${esc(p.en)}, including part-time and foreign workers. Some industries have a higher industry-specific minimum wage (not shown).</p>
<h2>History</h2>
<table><thead><tr><th>Fiscal year</th><th class="num">Hourly minimum</th><th class="num">Change</th><th>Effective from</th></tr></thead>
<tbody>${rows}</tbody></table>
<p><a href="/social-insurance/${prefSlug(p)}">${esc(p.en)} social insurance rates</a> · <a href="/minimum-wage">All prefectures</a></p>
${ctaBlock(`/v1/minimum-wage?prefecture=${p.en}`)}`;
  return page({
    origin,
    path: `/minimum-wage/${prefSlug(p)}`,
    title: `${p.en} Minimum Wage ${year}: ${yen(r.hourly_jpy)}/hour (${p.ja})`,
    description: `Minimum wage in ${p.en}, Japan: ${yen(r.hourly_jpy)} per hour from ${fmtDate(r.effective_from)}. History since FY${revs.at(-1)?.fiscal_year}, effective dates and official source.`,
    body,
    attribution: [...cur.meta.attribution, ...hist.meta.attribution],
  });
}

type Split = { total_percent: number; employee_percent: number; employer_percent: number; effective_from_month: string | null } | null;
type SiData = {
  premium_month: string;
  health_insurance: Split;
  nursing_care_insurance: Split;
  child_support_levy: Split;
  employees_pension: Split;
  child_rearing_contribution: Split;
  employment_insurance: {
    effective_from: string;
    categories: { industry: string; name_en: string; employee_percent: number; employer_percent: number }[];
  } | null;
  standard_monthly_remuneration_limits_jpy: {
    health_insurance: { min: number; max: number; grades: number };
    employees_pension: { min: number; max: number; grades: number };
  };
};

const pct = (n: number | null | undefined) => (n === null || n === undefined ? "–" : `${n}%`);

function nationalRatesTable(d: SiData): string {
  const row = (label: string, s: Split, note = "") =>
    `<tr><td>${label}</td><td class="num">${pct(s?.total_percent)}</td><td class="num">${pct(s?.employee_percent)}</td><td class="num">${pct(s?.employer_percent)}</td><td>${fmtDate(s?.effective_from_month)}${note}</td></tr>`;
  const ei = d.employment_insurance;
  const eiRows = ei
    ? ei.categories
        .map(
          (c) =>
            `<tr><td>Employment insurance – ${esc(c.name_en)}</td><td class="num">${pct(Math.round((c.employee_percent + c.employer_percent) * 100) / 100)}</td><td class="num">${pct(c.employee_percent)}</td><td class="num">${pct(c.employer_percent)}</td><td>${fmtDate(ei.effective_from)}</td></tr>`,
        )
        .join("\n")
    : "";
  return `<table><thead><tr><th>Insurance</th><th class="num">Total</th><th class="num">Employee</th><th class="num">Employer</th><th>Applies from</th></tr></thead><tbody>
${row("Health insurance (Kyokai Kenpo)", d.health_insurance)}
${row("Nursing-care insurance (ages 40–64)", d.nursing_care_insurance)}
${row("Child and child-rearing support levy", d.child_support_levy)}
${row("Employees' pension insurance", d.employees_pension)}
${row("Child-rearing contribution (子ども・子育て拠出金, employer only)", d.child_rearing_contribution)}
${eiRows}
</tbody></table>`;
}

function socialInsuranceIndex(origin: string): string {
  const today = todayJst();
  const tokyo = getSocialInsurance("13");
  const d = tokyo.data as SiData;
  const rows = prefectures.map((p) => ({ p, res: getSocialInsurance(p.code) }));
  const table = rows
    .map(({ p, res }) => {
      const h = (res.data as SiData).health_insurance;
      return `<tr><td><a href="/social-insurance/${prefSlug(p)}">${esc(p.en)}</a> <span class="note">${esc(p.ja)}</span></td><td class="num">${pct(h?.total_percent)}</td><td class="num">${pct(h?.employee_percent)}</td></tr>`;
    })
    .join("\n");
  const attribution = rows.flatMap(({ res }) => res.meta.attribution);
  const lim = d.standard_monthly_remuneration_limits_jpy;
  const body = `
<h1>Japan social insurance rates ${today.slice(0, 4)} (shakai hoken)</h1>
<p>Employee social insurance contribution rates in Japan for premiums of ${fmtDate(d.premium_month)}. Most contributions are split 50/50 between employee and employer;
employment insurance has separate employee and employer rates. Health insurance rates below are for employers enrolled in the
Japan Health Insurance Association (協会けんぽ, Kyokai Kenpo) and differ by prefecture; the national row uses Tokyo.</p>
${nationalRatesTable(d)}
<p class="note">Standard monthly remuneration limits: health insurance ${yen(lim.health_insurance.min)}–${yen(lim.health_insurance.max)}, employees' pension ${yen(lim.employees_pension.min)}–${yen(lim.employees_pension.max)}.
Workers' accident compensation insurance is employer-only and depends on the business type: see <a href="/workers-comp">workers' comp rates by industry</a>.</p>
<h2>Health insurance rate by prefecture (Kyokai Kenpo)</h2>
<table><thead><tr><th>Prefecture</th><th class="num">Total rate</th><th class="num">Employee share</th></tr></thead><tbody>${table}</tbody></table>
${ctaBlock("/v1/employer-cost?prefecture=Tokyo&monthly_salary_jpy=300000&age=45")}`;
  return page({
    origin,
    path: "/social-insurance",
    title: `Japan Social Insurance Rates ${today.slice(0, 4)}: Health, Pension, Employment (English)`,
    description:
      "Japanese social insurance contribution rates by prefecture: Kyokai Kenpo health insurance, nursing care, child support levy, employees' pension and employment insurance, with employee/employer split and sources.",
    body,
    attribution: [...tokyo.meta.attribution, ...attribution],
    jsonLd: datasetLd({
      origin,
      path: "/social-insurance",
      name: "Japan social insurance contribution rates",
      description: "Health (Kyokai Kenpo, by prefecture), nursing care, child support levy, employees' pension and employment insurance rates in Japan.",
      dateModified: socialInsurance.data_as_of,
    }),
  });
}

function socialInsurancePref(origin: string, p: Prefecture): string {
  const today = todayJst();
  const res = getSocialInsurance(p.code);
  const d = res.data as SiData;
  const salary = 300000;
  const est = estimateEmployerCost({ prefecture: p.code, monthly_salary_jpy: salary, age: 45, workers_comp_industry: "94" });
  const grades = est.data.standard_monthly_remuneration;
  const lines = est.data.lines
    .map((l) => `<tr><td>${esc(l.item.replace(/_/g, " "))}</td><td class="num">${pct(l.rate_percent)}</td><td class="num">${yen(Math.round(l.employee_jpy))}</td><td class="num">${yen(Math.round(l.employer_jpy))}</td></tr>`)
    .join("\n");
  const history = [...socialInsurance.health_insurance]
    .sort((a, b) => b.effective_from_month.localeCompare(a.effective_from_month))
    .map((h) => `<tr><td>${fmtDate(h.effective_from_month)}</td><td class="num">${pct(h.rates[p.code])}</td></tr>`)
    .join("\n");
  const h = d.health_insurance;
  const body = `
<h1>${esc(p.en)} social insurance rates ${today.slice(0, 4)}</h1>
<p>For employers in ${esc(p.en)} (${esc(p.ja)}) enrolled in Kyokai Kenpo, the health insurance rate is <strong>${pct(h?.total_percent)}</strong>
(${pct(h?.employee_percent)} employee + ${pct(h?.employer_percent)} employer) for premiums from ${fmtDate(h?.effective_from_month)}.</p>
${nationalRatesTable(d)}
<h2>Example: monthly contributions on a ${yen(salary)} salary (age 45)</h2>
<p>A ${yen(salary)} monthly salary maps to health insurance grade ${grades.health_insurance?.grade} (standard monthly remuneration ${yen(grades.health_insurance?.standard_monthly_remuneration_jpy)})
and pension grade ${grades.employees_pension?.grade} (${yen(grades.employees_pension?.standard_monthly_remuneration_jpy)}).
Workers' accident compensation is shown for business type 94 (other businesses, including most office and IT work); <a href="/workers-comp">other business types</a> have different rates.</p>
<table><thead><tr><th>Item</th><th class="num">Rate</th><th class="num">Employee</th><th class="num">Employer</th></tr></thead><tbody>
${lines}
<tr><th>Total</th><th></th><th class="num">${yen(Math.round(est.data.totals.employee_jpy))}</th><th class="num">${yen(Math.round(est.data.totals.employer_jpy))}</th></tr>
</tbody></table>
<p class="note">Approximate: the salary is mapped to the official standard monthly remuneration grade (標準報酬月額等級) and each line is rounded to whole yen under the statutory rule.
Employers may agree on different rounding. Excludes bonuses, the asbestos relief contribution and taxes.</p>
<h2>Health insurance rate history (${esc(p.en)})</h2>
<table><thead><tr><th>From premium month</th><th class="num">Total rate</th></tr></thead><tbody>${history}</tbody></table>
<p><a href="/minimum-wage/${prefSlug(p)}">${esc(p.en)} minimum wage</a> · <a href="/social-insurance">All prefectures</a></p>
${ctaBlock(`/v1/employer-cost?prefecture=${p.en}&monthly_salary_jpy=300000&age=45&workers_comp_industry=94`)}`;
  return page({
    origin,
    path: `/social-insurance/${prefSlug(p)}`,
    title: `${p.en} Health Insurance & Social Insurance Rates ${today.slice(0, 4)} (Kyokai Kenpo)`,
    description: `${p.en}, Japan: Kyokai Kenpo health insurance ${pct(h?.total_percent)}, plus nursing care, pension, child-rearing contribution and employment insurance rates with a grade-based employer cost example and official sources.`,
    body,
    attribution: [...res.meta.attribution, ...est.meta.attribution],
  });
}

type WcIndustry = {
  code: string;
  category_en: string;
  category_ja: string;
  name_en: string;
  name_ja: string;
  per_mille: number;
  percent: number;
};

function workersCompPage(origin: string): string {
  const res = getWorkersComp();
  const d = res.data as { effective_from: string; industries: WcIndustry[] };
  const groups = new Map<string, WcIndustry[]>();
  for (const x of d.industries) {
    const key = `${x.category_en}|${x.category_ja}`;
    groups.set(key, [...(groups.get(key) ?? []), x]);
  }
  const rows = [...groups.entries()]
    .map(([key, list]) => {
      const [en, ja] = key.split("|");
      return `<tr><th colspan="5">${esc(en)} <span class="note">${esc(ja)}</span></th></tr>
${list
  .map(
    (x) =>
      `<tr><td>${esc(x.code)}</td><td>${esc(x.name_en)}</td><td>${esc(x.name_ja)}</td><td class="num">${x.per_mille}</td><td class="num">${pct(x.percent)}</td></tr>`,
  )
  .join("\n")}`;
    })
    .join("\n");
  const body = `
<h1>Japan workers' accident compensation insurance rates by industry</h1>
<p>Workers' accident compensation insurance (労災保険, <em>rosai hoken</em>) is paid <strong>entirely by the employer</strong>; employees pay nothing.
The premium is the business type's rate, in per mille (‰, parts per thousand), multiplied by the total wages paid, including bonuses.
For example, 9.5‰ is 0.95% of wages. The rate depends on the business type (事業の種類) and is revised about every three years.
Under the merit rating system (メリット制), the rate actually applied to a larger business may be raised or lowered by up to 40% based on its accident record; the table shows the base rates before that adjustment.
The table below has been in effect since <strong>${fmtDate(d.effective_from)}</strong>; the next revision is expected on <strong>Apr 1, 2027</strong>.</p>
<p>Most office and IT businesses fall under code 94 (other businesses); retail, restaurants and hotels are usually code 98; building construction is code 35.
Some construction and forestry types have a separate, more complex calculation that is not covered here.</p>
<table><thead><tr><th>Code</th><th>Business type</th><th>事業の種類</th><th class="num">Rate (‰)</th><th class="num">Rate (%)</th></tr></thead>
<tbody>${rows}</tbody></table>
<p><a href="/social-insurance">Social insurance rates by prefecture</a></p>
${ctaBlock("/v1/workers-comp?industry=94")}`;
  return page({
    origin,
    path: "/workers-comp",
    title: "Japan Workers' Accident Compensation Insurance Rates by Industry (All 54 Business Types)",
    description: `Workers' accident compensation insurance (労災保険) rates for all 54 business types in Japan, employer-only, per mille of wages, in effect since ${fmtDate(d.effective_from)}, with official source.`,
    body,
    attribution: res.meta.attribution,
    jsonLd: datasetLd({
      origin,
      path: "/workers-comp",
      name: "Japan workers' accident compensation insurance rates by business type",
      description: "Workers' accident compensation insurance (労災保険) rates in per mille of wages for the 54 business types in Japan.",
      dateModified: socialInsurance.data_as_of,
    }),
  });
}

function docsPage(origin: string): string {
  const tools = TOOLS.map((t) => `<tr><td><code>${esc(t.name)}</code></td><td>${esc(t.description)}</td></tr>`).join("\n");
  const body = `
<h1>API &amp; MCP docs</h1>
<p>Every response includes <code>meta.sources</code> (the official publication each value comes from), <code>meta.attribution</code> and <code>meta.disclaimer</code>.
Dates are interpreted in Japan time. Prefectures accept English names, Japanese names or JIS codes 01–47.</p>
<h2>MCP server (for AI agents)</h2>
<p>Endpoint: <code>${esc(origin)}/mcp</code> — Streamable HTTP, stateless, JSON responses, no authentication.</p>
<pre>{
  "mcpServers": {
    "japan-statutory-rates": { "type": "http", "url": "${esc(origin)}/mcp" }
  }
}</pre>
<table><thead><tr><th>Tool</th><th>Description</th></tr></thead><tbody>${tools}</tbody></table>
<h2>REST API</h2>
<p>OpenAPI 3.1: <a href="/openapi.json">/openapi.json</a></p>
<pre>GET /v1/minimum-wage?prefecture=Tokyo&amp;as_of=2026-11-01
GET /v1/minimum-wage/history?prefecture=Osaka
GET /v1/social-insurance?prefecture=Fukuoka&amp;industry=general
GET /v1/workers-comp?industry=94&amp;as_of=2026-12-15
GET /v1/employer-cost?prefecture=Tokyo&amp;monthly_salary_jpy=300000&amp;age=45&amp;workers_comp_industry=94
GET /v1/changes?since=2026-01-01&amp;category=minimum_wage
GET /v1/sources</pre>
<p><code>/v1/workers-comp</code> lists the 54 workers' accident compensation business types with their employer-only rate in per mille and percent (optional <code>industry</code> as a 2-digit code, <code>as_of</code>).
<code>/v1/employer-cost</code> maps the salary to the official standard monthly remuneration grade (health insurance 50 grades, employees' pension 32 grades), rounds each line to whole yen,
adds the employer-only child-rearing contribution, and adds workers' compensation when <code>workers_comp_industry</code> (2-digit code) is given.
The response includes <code>data.standard_monthly_remuneration</code> with the grades used.
<code>/v1/changes</code> categories: <code>minimum_wage</code>, <code>health_insurance</code>, <code>nursing_care_insurance</code>, <code>child_support_levy</code>, <code>employees_pension</code>, <code>employment_insurance</code>, <code>standard_remuneration</code>, <code>workers_comp</code>.</p>
<h2>Limits</h2>
<p>The free tier is limited to about ${FREE_TIER_LIMIT_PER_MINUTE} requests per minute per client. Requests over the limit get HTTP 429. Paid plans are planned.</p>
<h2>Updates</h2>
<p>Values are updated when the publishers announce revisions (minimum wages usually Aug–Oct, Kyokai Kenpo health rates in February, employment insurance in spring, workers' compensation about every three years; next expected April 2027).
Use <code>/v1/changes</code> or the <code>japan_rate_changes</code> tool to detect changes.</p>`;
  return page({
    origin,
    path: "/docs",
    title: "Japan Statutory Rates API & MCP Server – Docs",
    description: "REST endpoints, MCP tools and limits for the Japan minimum wage, social insurance and workers' compensation rates API.",
    body,
  });
}

function termsPage(origin: string): string {
  const sources = listSources()
    .map(
      (s) =>
        `<tr><td>${esc(s.publisher_en)}<br><span class="note">${esc(s.publisher_ja)}</span></td><td><a href="${esc(s.url)}">${esc(s.title_ja)}</a><br><span class="note">${esc(s.title_en)}</span></td><td>${esc(s.role === "verification" ? "Cross-check only" : "Data source")}</td><td>${esc(s.license)}</td></tr>`,
    )
    .join("\n");
  const body = `
<h1>Terms of use &amp; data licenses</h1>
<p class="note">Last updated: ${fmtDate(todayJst())}</p>
<h2>1. What this service is</h2>
<p>${esc(SERVICE_NAME)} compiles Japanese statutory rates (minimum wages and social insurance rates) from official Japanese public sources,
structures them and translates labels into English. It is an independent service and is <strong>not</strong> affiliated with, endorsed by or published by
any Japanese government agency, the Japan Pension Service or the Japan Health Insurance Association.</p>
<h2>2. No advice, no warranty</h2>
<p>All information is provided for reference only, “as is”, without warranty of any kind, including accuracy, completeness or timeliness.
It is not tax, legal, payroll, labor or social-insurance advice. Before relying on any value, verify it with the official source linked in each response.
Rates can change, and individual circumstances (for example a society-managed health insurance association, industry-specific minimum wages,
or rounding rules) may lead to different amounts.</p>
<h2>3. Limitation of liability</h2>
<p>To the maximum extent permitted by law, the operator is not liable for any damages arising from the use of, or inability to use, this service or its data.</p>
<h2>4. Acceptable use</h2>
<ul>
<li>Do not overload the service or circumvent rate limits.</li>
<li>When you redistribute data obtained from this service, keep the source attribution included in <code>meta.attribution</code>
and do not present modified values as the official values of the original publisher.</li>
<li>Do not present this service or its data as an official government publication.</li>
</ul>
<h2>5. Personal data</h2>
<p>The service does not ask for or store personal data in API requests. Client IP addresses are used transiently by the hosting provider for rate limiting and security,
and aggregated access statistics (such as country) may be viewed to improve the service.</p>
<h2>6. Data sources and licenses</h2>
<p>Data is compiled, structured and translated from the following publications (出典). Values marked “Data source” are taken from that publication;
“Cross-check only” sources were used to verify values and are not the data source. Publications under the Public Data License 1.0 (公共データ利用規約 第1.0版, PDL1.0)
are used in accordance with that license; this service has edited and processed them (編集・加工して作成). Values from the Japan Health Insurance Association are reproduced
as published, without alteration, with attribution to the publisher.</p>
<table><thead><tr><th>Publisher</th><th>Publication</th><th>Use</th><th>License</th></tr></thead><tbody>${sources}</tbody></table>
<h2>7. Changes and availability</h2>
<p>The service, its data and these terms may change or be discontinued without notice. Material changes to these terms will be shown on this page.</p>
<h2>8. Governing law</h2>
<p>These terms are governed by the laws of Japan.</p>
<h2>9. Contact</h2>
<p>Questions, data corrections and bug reports: please open an issue on <a href="${GITHUB_URL}/issues/new/choose">GitHub Issues</a>.
Issues are <strong>public</strong>. Do not include personal data, confidential information or credentials in an issue.</p>
<p>For matters that should not be public (for example a security vulnerability, or a request from a rights holder regarding source data),
please use GitHub’s <a href="${GITHUB_URL}/security/advisories/new">private reporting</a>.</p>
<p>We read every report but cannot guarantee a reply or a response time.</p>`;
  return page({
    origin,
    path: "/terms",
    title: `Terms of Use & Data Licenses – ${SERVICE_NAME}`,
    description: "Terms of use, disclaimer and data source licenses for the Japan Statutory Rates API.",
    body,
  });
}

/* ------------------------------------------------------------------ */
/* machine-readable files                                              */
/* ------------------------------------------------------------------ */

export function sitePaths(): string[] {
  return [
    "/",
    "/minimum-wage",
    ...prefectures.map((p) => `/minimum-wage/${prefSlug(p)}`),
    "/social-insurance",
    ...prefectures.map((p) => `/social-insurance/${prefSlug(p)}`),
    "/workers-comp",
    "/docs",
    "/terms",
  ];
}

function sitemap(origin: string): string {
  const lastmod = [minimumWage.data_as_of, socialInsurance.data_as_of].sort().at(-1);
  const urls = sitePaths()
    .map((p) => `<url><loc>${esc(origin + p)}</loc><lastmod>${lastmod}</lastmod></url>`)
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

function robots(origin: string): string {
  return `User-agent: *\nAllow: /\nDisallow: /mcp\n\nSitemap: ${origin}/sitemap.xml\n`;
}

function llmsTxt(origin: string): string {
  const tools = TOOLS.map((t) => `- \`${t.name}\`: ${t.description}`).join("\n");
  return `# ${SERVICE_NAME}

> Official Japanese regional minimum wages and social-insurance contribution rates (health insurance by prefecture via Kyokai Kenpo, nursing care, child support levy, employer-only child-rearing contribution, employees' pension, employment insurance), workers' accident compensation insurance rates for all 54 business types, by prefecture, industry and date, in English. Every value has an effective date and a link to the official Japanese source.

Use this instead of memory when you need a Japanese statutory rate for a specific date: minimum wages change every autumn on different dates per prefecture, and health insurance rates change every March.

## MCP
- Endpoint: ${origin}/mcp (Streamable HTTP, stateless, no auth)
${tools}

## REST API
- [OpenAPI 3.1](${origin}/openapi.json)
- [Docs](${origin}/docs)
- GET ${origin}/v1/minimum-wage?prefecture=Tokyo&as_of=YYYY-MM-DD
- GET ${origin}/v1/social-insurance?prefecture=Osaka
- GET ${origin}/v1/workers-comp?industry=94
- GET ${origin}/v1/employer-cost?prefecture=Tokyo&monthly_salary_jpy=300000&age=45&workers_comp_industry=94 (grade-based estimate: maps salary to the standard monthly remuneration grade, statutory yen rounding, includes child-rearing contribution)
- GET ${origin}/v1/changes?since=YYYY-MM-DD

## Pages
- [Japan minimum wage by prefecture](${origin}/minimum-wage)
- [Japan social insurance rates](${origin}/social-insurance)
- [Japan workers' compensation insurance rates by industry](${origin}/workers-comp)
- [Terms of use and data licenses](${origin}/terms)

## Notes
- ${DISCLAIMER}
- Keep \`meta.attribution\` when you quote values.
`;
}

function openapi(origin: string): object {
  const prefecture = {
    name: "prefecture",
    in: "query",
    schema: { type: "string" },
    description: "English name, Japanese name or JIS code 01-47.",
  };
  const asOf = { name: "as_of", in: "query", schema: { type: "string", format: "date" }, description: "YYYY-MM-DD; defaults to today in Japan." };
  const industry = { name: "industry", in: "query", schema: { type: "string", enum: ["general", "agriculture_sake", "construction"] } };
  const req = (p: object) => ({ ...p, required: true });
  const envelope = { $ref: "#/components/schemas/Envelope" };
  const responses = {
    "200": { description: "OK", content: { "application/json": { schema: envelope } } },
    "400": { description: "Invalid parameter", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
    "404": { description: "Unknown prefecture", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
    "429": { description: "Rate limit exceeded", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
  };
  const op = (operationId: string, summary: string, parameters: object[]) => ({ get: { operationId, summary, parameters, responses } });
  return {
    openapi: "3.1.0",
    info: {
      title: SERVICE_NAME,
      version: "0.1.0",
      description: `Official Japanese minimum wages and social-insurance rates by prefecture and date, in English, with sources. ${DISCLAIMER}`,
      termsOfService: `${origin}/terms`,
    },
    servers: [{ url: origin }],
    paths: {
      "/v1/minimum-wage": op("getMinimumWage", "Regional minimum wage in effect on a date (omit prefecture for all 47)", [prefecture, asOf]),
      "/v1/minimum-wage/history": op("getMinimumWageHistory", "All minimum wage revisions on record for a prefecture", [req(prefecture)]),
      "/v1/social-insurance": op("getSocialInsurance", "Social insurance rates for a prefecture and date", [req(prefecture), asOf, industry]),
      "/v1/employer-cost": op("estimateEmployerCost", "Approximate monthly employee/employer contributions (standard remuneration grade based, optional workers' compensation)", [
        req(prefecture),
        req({ name: "monthly_salary_jpy", in: "query", schema: { type: "number" } }),
        { name: "age", in: "query", schema: { type: "integer" } },
        industry,
        asOf,
        {
          name: "workers_comp_industry",
          in: "query",
          schema: { type: "string", pattern: "^[0-9]{2}$" },
          description: "Optional 2-digit MHLW workers' compensation business-type code (e.g. 94). Adds a workers_comp line. See /v1/workers-comp.",
        },
      ]),
      "/v1/workers-comp": op("getWorkersComp", "Workers' accident compensation insurance rates by business type (employer-only, per mille of wages)", [
        { name: "industry", in: "query", schema: { type: "string" }, description: "2-digit MHLW business-type code (e.g. 94); omit for all 54." },
        asOf,
      ]),
      "/v1/changes": op("getChanges", "Rate changes effective on or after a date (newest first)", [
        req({ name: "since", in: "query", schema: { type: "string", format: "date" } }),
        {
          name: "category",
          in: "query",
          schema: {
            type: "string",
            enum: ["minimum_wage", "health_insurance", "nursing_care_insurance", "child_support_levy", "employees_pension", "employment_insurance", "standard_remuneration", "workers_comp"],
          },
        },
      ]),
      "/v1/sources": op("getSources", "All official sources used", []),
    },
    components: {
      schemas: {
        Envelope: {
          type: "object",
          required: ["data", "meta"],
          properties: {
            data: {},
            meta: {
              type: "object",
              properties: {
                data_as_of: { type: "string" },
                as_of: { type: "string" },
                sources: { type: "array", items: { type: "object" } },
                verified_against: { type: "array", items: { type: "object" } },
                attribution: { type: "array", items: { type: "string" } },
                disclaimer: { type: "string" },
                notes: { type: "array", items: { type: "string" } },
              },
            },
          },
        },
        Error: {
          type: "object",
          properties: {
            error: { type: "object", properties: { code: { type: "string" }, message: { type: "string" }, hint: { type: "string" } } },
          },
        },
      },
    },
  };
}

/* ------------------------------------------------------------------ */
/* router                                                              */
/* ------------------------------------------------------------------ */

/** Returns a response for site paths, or null if the path is not a site page. */
export function routeSite(url: URL, request: Request): Response | null {
  const origin = url.origin;
  const path = url.pathname.replace(/\/+$/, "") || "/";
  if (path === "/") {
    const accept = request.headers.get("Accept") ?? "";
    // Search-engine crawlers and site verifiers may send no Accept header (or */*),
    // so they would otherwise get the JSON index and miss the HTML <head>.
    const ua = request.headers.get("User-Agent") ?? "";
    const isCrawler = /google|bingbot|duckduckbot|yandex|baiduspider|applebot/i.test(ua);
    return accept.includes("text/html") || isCrawler ? html(landingPage(origin)) : null;
  }
  switch (path) {
    case "/minimum-wage":
      return html(minimumWageIndex(origin));
    case "/social-insurance":
      return html(socialInsuranceIndex(origin));
    case "/workers-comp":
      return html(workersCompPage(origin));
    case "/docs":
      return html(docsPage(origin));
    case "/terms":
      return html(termsPage(origin));
    case "/llms.txt":
      return text(llmsTxt(origin), "text/plain");
    case "/robots.txt":
      return text(robots(origin), "text/plain");
    case "/sitemap.xml":
      return text(sitemap(origin), "application/xml");
    case "/openapi.json":
      return text(JSON.stringify(openapi(origin), null, 2), "application/json");
  }
  const m = /^\/(minimum-wage|social-insurance)\/([a-z0-9-]+)$/.exec(path);
  if (m) {
    const p = bySlug.get(m[2]!);
    if (!p) return null;
    return html(m[1] === "minimum-wage" ? minimumWagePref(origin, p) : socialInsurancePref(origin, p));
  }
  return null;
}
