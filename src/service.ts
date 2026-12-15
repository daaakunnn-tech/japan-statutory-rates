import {
  getSource,
  listSources,
  minimumWage,
  prefectures,
  socialInsurance,
  type EmploymentCategory,
  type GradeTablePeriod,
  type MinWageRevision,
  type Prefecture,
  type Source,
} from "./data";
import {
  ApiError,
  dayBefore,
  nextAfter,
  parseDate,
  pickEffective,
  resolvePrefecture,
} from "./lookup";

export const SERVICE_NAME = "Japan Statutory Rates API";

export const DISCLAIMER =
  "Reference information compiled from official Japanese public sources. Not tax, legal, payroll or social-insurance advice. " +
  "Not an official government publication. Verify with the linked official source before use.";

export interface Meta {
  data_as_of: string;
  as_of?: string;
  sources: Source[];
  /** Official texts the values were cross-checked against (not the data source). */
  verified_against?: Source[];
  attribution: string[];
  disclaimer: string;
  notes?: string[];
}

export interface Envelope<T> {
  data: T;
  meta: Meta;
}

function buildMeta(
  sourceIds: Iterable<string>,
  dataAsOf: string,
  asOf?: string,
  notes?: string[],
  verifyIds: Iterable<string> = [],
): Meta {
  const sources = [...new Set(sourceIds)].map(getSource);
  const verified = [...new Set(verifyIds)].map(getSource);
  return {
    data_as_of: dataAsOf,
    ...(asOf ? { as_of: asOf } : {}),
    sources,
    ...(verified.length ? { verified_against: verified } : {}),
    attribution: sources.map(
      (s) =>
        `Source: ${s.publisher_ja} (${s.publisher_en}), 「${s.title_ja}」 ${s.url} (${s.license}). ` +
        `Compiled, structured and translated into English by ${SERVICE_NAME}.`,
    ),
    disclaimer: DISCLAIMER,
    ...(notes && notes.length ? { notes } : {}),
  };
}

function prefOut(p: Prefecture) {
  return { code: p.code, name_en: p.en, name_ja: p.ja };
}

const round2 = (n: number) => Math.round(n * 100) / 100;
/** Percent values are kept to 3 decimals so that halves of odd rates (e.g. 10.13% -> 5.065%) stay exact. */
const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** Employee share deducted from wages: fractions of 50 sen or less are dropped, more than 50 sen rounds up. */
export function roundEmployeeShare(yen: number): number {
  const sen = Math.round(yen * 100);
  const r = sen % 100;
  return (sen - r) / 100 + (r > 50 ? 1 : 0);
}
/** Other amounts: fractions under 50 sen are dropped, 50 sen or more rounds up (通貨の単位及び貨幣の発行等に関する法律 第3条). */
export function roundEmployerShare(yen: number): number {
  const sen = Math.round(yen * 100);
  const r = sen % 100;
  return (sen - r) / 100 + (r >= 50 ? 1 : 0);
}

function gradeFor(table: GradeTablePeriod, salary: number) {
  const g = table.grades.find((x) => salary >= x.from_jpy && (x.to_jpy === null || salary < x.to_jpy))!;
  return { grade: g.grade, standard_monthly_remuneration_jpy: g.monthly_jpy };
}
function limitsOf(table: GradeTablePeriod) {
  return { min: table.grades[0]!.monthly_jpy, max: table.grades.at(-1)!.monthly_jpy, grades: table.grades.length, effective_from_month: table.effective_from_month };
}

/* ------------------------------------------------------------------ */
/* Minimum wage                                                        */
/* ------------------------------------------------------------------ */

function revisionsFor(code: string): MinWageRevision[] {
  return minimumWage.prefectures.find((p) => p.pref_code === code)?.revisions ?? [];
}

function minWageRow(p: Prefecture, asOf: string) {
  const revs = revisionsFor(p.code);
  const cur = pickEffective(revs, (r) => r.effective_from, asOf);
  if (!cur) return { prefecture: prefOut(p), hourly_jpy: null, effective_from: null, effective_to: null, fiscal_year: null, source_id: null };
  const next = nextAfter(revs, (r) => r.effective_from, cur);
  return {
    prefecture: prefOut(p),
    hourly_jpy: cur.hourly_jpy,
    fiscal_year: cur.fiscal_year,
    effective_from: cur.effective_from,
    effective_to: next ? dayBefore(next.effective_from) : null,
    next_revision: next ? { hourly_jpy: next.hourly_jpy, effective_from: next.effective_from } : null,
    source_id: cur.source_id,
  };
}

export function getMinimumWage(prefecture: string | undefined, asOfInput?: string) {
  const asOf = parseDate(asOfInput);
  const targets = prefecture ? [resolvePrefecture(prefecture)] : prefectures;
  const rows = targets.map((p) => minWageRow(p, asOf));
  const notes = [
    "Regional minimum wage (地域別最低賃金), hourly, JPY. Industry-specific minimum wages (特定最低賃金) are not included.",
  ];
  if (rows.some((r) => r.hourly_jpy === null)) notes.push("No data for the requested date for some prefectures (earlier than our history).");
  return {
    data: prefecture ? rows[0] : rows,
    meta: buildMeta(rows.flatMap((r) => (r.source_id ? [r.source_id] : [])), minimumWage.data_as_of, asOf, notes),
  };
}

export function getMinimumWageHistory(prefecture: string) {
  const p = resolvePrefecture(prefecture);
  const revs = [...revisionsFor(p.code)].sort((a, b) => b.effective_from.localeCompare(a.effective_from));
  return {
    data: { prefecture: prefOut(p), revisions: revs },
    meta: buildMeta(revs.map((r) => r.source_id), minimumWage.data_as_of),
  };
}

/* ------------------------------------------------------------------ */
/* Social insurance                                                    */
/* ------------------------------------------------------------------ */

const INDUSTRIES = ["general", "agriculture_sake", "construction"] as const;

function parseIndustry(input: string | undefined): EmploymentCategory["id"] | undefined {
  if (!input) return undefined;
  if ((INDUSTRIES as readonly string[]).includes(input)) return input as EmploymentCategory["id"];
  throw new ApiError(400, "invalid_industry", `Unknown industry: "${input}"`, `Use one of: ${INDUSTRIES.join(", ")}.`);
}

function socialInsuranceCore(p: Prefecture, asOf: string, industry?: EmploymentCategory["id"]) {
  const month = asOf.slice(0, 7);
  const si = socialInsurance;
  const sourceIds: string[] = [];
  const verifyIds: string[] = [];
  const notes: string[] = [
    "Health, nursing-care, child-support and pension rates apply by premium month (〜月分の保険料). The month of as_of is used.",
    "Health insurance rates are for employers enrolled in Japan Health Insurance Association (協会けんぽ). Society-managed health insurance (健康保険組合) rates differ.",
  ];

  const hp = pickEffective(si.health_insurance, (x) => x.effective_from_month, month);
  const healthRate = hp?.rates[p.code];
  if (hp) sourceIds.push(hp.source_id);

  const nc = pickEffective(si.nursing_care, (x) => x.effective_from_month, month);
  if (nc) {
    sourceIds.push(nc.source_id);
    verifyIds.push(...(nc.verified_by ?? []));
  }

  const cs = pickEffective(si.child_support_levy, (x) => x.effective_from_month, month);
  if (cs) {
    sourceIds.push(cs.source_id);
    verifyIds.push(...(cs.verified_by ?? []));
  }
  else if (si.child_support_levy.length) notes.push(`Child and child-rearing support levy (子ども・子育て支援金) is not in effect for ${month}.`);

  const pe = pickEffective(si.pension, (x) => x.effective_from_month, month);
  if (pe) {
    sourceIds.push(pe.source_id);
    verifyIds.push(...(pe.verified_by ?? []));
  }

  const crc = pickEffective(si.child_rearing_contribution, (x) => x.effective_from_month, month);
  if (crc) sourceIds.push(crc.source_id);
  else notes.push(`Child-rearing contribution (子ども・子育て拠出金): no data for ${month}.`);
  const hg = pickEffective(si.standard_remuneration_grades.health, (x) => x.effective_from_month, month);
  const pg = pickEffective(si.standard_remuneration_grades.pension, (x) => x.effective_from_month, month);

  const ei = pickEffective(si.employment_insurance, (x) => x.effective_from, asOf);
  if (ei) sourceIds.push(ei.source_id);
  const categories = ei ? (industry ? ei.categories.filter((c) => c.id === industry) : ei.categories) : [];

  const half = (r: number | undefined) => (r === undefined ? null : round3(r / 2));
  const split = (r: number | undefined, from: string | undefined) =>
    r === undefined
      ? null
      : { total_percent: r, employee_percent: half(r), employer_percent: half(r), effective_from_month: from ?? null };

  const data = {
    prefecture: prefOut(p),
    premium_month: month,
    health_insurance: split(healthRate, hp?.effective_from_month),
    nursing_care_insurance: nc
      ? { ...split(nc.rate_percent, nc.effective_from_month), applies_to: "Insured persons aged 40 to 64 (介護保険第2号被保険者)" }
      : null,
    child_support_levy: cs ? split(cs.rate_percent, cs.effective_from_month) : null,
    employees_pension: pe ? split(pe.rate_percent, pe.effective_from_month) : null,
    employment_insurance: ei
      ? {
          effective_from: ei.effective_from,
          categories: categories.map((c) => ({
            industry: c.id,
            name_en: c.name_en,
            name_ja: c.name_ja,
            employee_percent: round2(c.employee_per_mille / 10),
            employer_percent: round2(c.employer_per_mille / 10),
            employee_per_mille: c.employee_per_mille,
            employer_per_mille: c.employer_per_mille,
          })),
        }
      : null,
    child_rearing_contribution: crc
      ? {
          total_percent: crc.rate_percent,
          employee_percent: 0,
          employer_percent: crc.rate_percent,
          effective_from_month: crc.effective_from_month,
          applies_to: "Employer-only, on the employees' pension standard remuneration (子ども・子育て拠出金)",
        }
      : null,
    standard_monthly_remuneration_limits_jpy: {
      health_insurance: hg ? limitsOf(hg) : null,
      employees_pension: pg ? limitsOf(pg) : null,
    },
  };
  for (const t of [hg, pg]) {
    if (!t) continue;
    sourceIds.push(t.source_id);
    verifyIds.push(...(t.verified_by ?? []));
  }
  return { data, sourceIds, verifyIds, notes, raw: { healthRate, nc, cs, pe, crc, hg, pg, categories } };
}

export function getSocialInsurance(prefecture: string, asOfInput?: string, industryInput?: string) {
  const asOf = parseDate(asOfInput);
  const p = resolvePrefecture(prefecture);
  const industry = parseIndustry(industryInput);
  const core = socialInsuranceCore(p, asOf, industry);
  return { data: core.data, meta: buildMeta(core.sourceIds, socialInsurance.data_as_of, asOf, core.notes, core.verifyIds) };
}

export const WORKERS_COMP_MERIT_NOTE =
  "Merit rating system (メリット制): for businesses above a certain size, the rate actually applied may be raised or lowered by up to 40% based on that business's accident record. The rates returned here are the base rates before this adjustment.";

/* ------------------------------------------------------------------ */
/* Workers' accident compensation insurance (労災保険)                   */
/* ------------------------------------------------------------------ */

function workersCompPeriod(asOf: string) {
  return pickEffective(socialInsurance.workers_comp, (x) => x.effective_from, asOf);
}

function resolveWorkersCompIndustry(period: NonNullable<ReturnType<typeof workersCompPeriod>>, input: string) {
  const q = input.trim();
  const code = q === "03" ? "02" : q;
  const hit =
    period.industries.find((x) => x.code === code) ??
    period.industries.find((x) => x.name_ja === q || x.name_en.toLowerCase() === q.toLowerCase());
  if (!hit) {
    throw new ApiError(
      400,
      "invalid_workers_comp_industry",
      `Unknown workers' compensation industry: "${input}"`,
      "Use a 2-digit MHLW business-type code (e.g. '94' for most office/IT businesses, '98' for retail/restaurants, '35' for building construction). List them with GET /v1/workers-comp.",
    );
  }
  return hit;
}

export function getWorkersComp(asOfInput?: string, industryInput?: string) {
  const asOf = parseDate(asOfInput);
  const period = workersCompPeriod(asOf);
  if (!period) throw new ApiError(404, "no_data", `No workers' compensation rates on record for ${asOf}.`);
  const list = industryInput ? [resolveWorkersCompIndustry(period, industryInput)] : period.industries;
  return {
    data: {
      effective_from: period.effective_from,
      unit: "per mille of total wages (employer-only)",
      industries: list.map((x) => ({ ...x, percent: round3(x.per_mille / 10) })),
    },
    meta: buildMeta([period.source_id], socialInsurance.data_as_of, asOf, [
      "Workers' accident compensation insurance (労災保険) is paid entirely by the employer on total wages, including bonuses.",
      "Rates are revised about every three years; the next revision is expected on 2027-04-01.",
      WORKERS_COMP_MERIT_NOTE,
      ...(period.note ? [period.note] : []),
    ], period.verified_by ?? []),
  };
}

/* ------------------------------------------------------------------ */
/* Employer cost estimate                                              */
/* ------------------------------------------------------------------ */

export function estimateEmployerCost(args: {
  prefecture: string;
  monthly_salary_jpy: number | string;
  age?: number | string;
  industry?: string;
  workers_comp_industry?: string;
  as_of?: string;
}) {
  const asOf = parseDate(args.as_of);
  const p = resolvePrefecture(args.prefecture);
  const salary = Number(args.monthly_salary_jpy);
  if (!Number.isFinite(salary) || salary <= 0) {
    throw new ApiError(400, "invalid_salary", "monthly_salary_jpy must be a positive number (JPY per month).");
  }
  let age: number | undefined;
  if (args.age !== undefined && args.age !== "") {
    age = Number(args.age);
    if (!Number.isInteger(age) || age < 15 || age > 120) throw new ApiError(400, "invalid_age", "age must be an integer between 15 and 120.");
  }
  const industry = parseIndustry(args.industry) ?? "general";
  const core = socialInsuranceCore(p, asOf, industry);
  const { healthRate, nc, cs, pe, crc, hg, pg, categories } = core.raw;
  const healthGrade = hg ? gradeFor(hg, salary) : null;
  const pensionGrade = pg ? gradeFor(pg, salary) : null;
  const sourceIds = [...core.sourceIds];
  const verifyIds = [...core.verifyIds];

  type Line = { item: string; base_jpy: number; rate_percent: number; employee_jpy: number; employer_jpy: number };
  const lines: Line[] = [];
  const halfLine = (item: string, base: number, rate: number): Line => {
    const half = (base * rate) / 100 / 2;
    return { item, base_jpy: base, rate_percent: rate, employee_jpy: roundEmployeeShare(half), employer_jpy: roundEmployerShare(half) };
  };
  const notes = [...core.notes];
  const under75 = age === undefined || age < 75;
  const pensionInsured = age === undefined || age < 70;
  if (healthRate !== undefined && healthGrade && under75) lines.push(halfLine("health_insurance", healthGrade.standard_monthly_remuneration_jpy, healthRate));
  if (nc && healthGrade) {
    if (age === undefined) notes.push("Nursing-care insurance excluded because age was not given (it applies to ages 40-64).");
    else if (age >= 40 && age < 65) lines.push(halfLine("nursing_care_insurance", healthGrade.standard_monthly_remuneration_jpy, nc.rate_percent));
  }
  if (cs && healthGrade && under75) lines.push(halfLine("child_support_levy", healthGrade.standard_monthly_remuneration_jpy, cs.rate_percent));
  if (!under75) notes.push("Health insurance excluded: persons aged 75+ move to the Late-Stage Elderly Medical Care System (後期高齢者医療制度).");
  if (pe && pensionGrade) {
    if (!pensionInsured) notes.push("Employees' pension and the child-rearing contribution excluded: employees aged 70+ are not insured.");
    else {
      lines.push(halfLine("employees_pension", pensionGrade.standard_monthly_remuneration_jpy, pe.rate_percent));
      if (crc) {
        const base = pensionGrade.standard_monthly_remuneration_jpy;
        lines.push({ item: "child_rearing_contribution", base_jpy: base, rate_percent: crc.rate_percent, employee_jpy: 0, employer_jpy: roundEmployerShare((base * crc.rate_percent) / 100) });
      }
    }
  }
  const ec = categories[0];
  if (ec) {
    lines.push({
      item: "employment_insurance",
      base_jpy: salary,
      rate_percent: round2((ec.employee_per_mille + ec.employer_per_mille) / 10),
      employee_jpy: roundEmployeeShare((salary * ec.employee_per_mille) / 1000),
      employer_jpy: roundEmployerShare((salary * ec.employer_per_mille) / 1000),
    });
  }
  let workersComp: { code: string; name_en: string; name_ja: string; per_mille: number } | null = null;
  const wcp = workersCompPeriod(asOf);
  if (args.workers_comp_industry && wcp) {
    const x = resolveWorkersCompIndustry(wcp, args.workers_comp_industry);
    workersComp = { code: x.code, name_en: x.name_en, name_ja: x.name_ja, per_mille: x.per_mille };
    lines.push({ item: "workers_comp", base_jpy: salary, rate_percent: round3(x.per_mille / 10), employee_jpy: 0, employer_jpy: roundEmployerShare((salary * x.per_mille) / 1000) });
    sourceIds.push(wcp.source_id);
    verifyIds.push(...(wcp.verified_by ?? []));
  } else {
    notes.push("Workers' accident compensation insurance (労災保険) excluded: pass workers_comp_industry (2-digit MHLW code, e.g. '94' for most office/IT businesses) to include it.");
  }

  const sum = (k: "employee_jpy" | "employer_jpy") => lines.reduce((a, l) => a + l[k], 0);
  const data = {
    prefecture: prefOut(p),
    premium_month: asOf.slice(0, 7),
    monthly_salary_jpy: salary,
    age: age ?? null,
    industry,
    workers_comp_industry: workersComp,
    standard_monthly_remuneration: {
      health_insurance: healthGrade,
      employees_pension: pensionGrade,
    },
    estimate_type: "approximate",
    lines,
    totals: { employee_jpy: sum("employee_jpy"), employer_jpy: sum("employer_jpy") },
    excluded: [
      "Bonuses (標準賞与額) and income tax / resident tax withholding.",
      "General contribution for asbestos health damage relief (一般拠出金), employer-only.",
    ],
    assumptions: [
      "Monthly salary is treated as the remuneration amount (報酬月額) and mapped to the official standard monthly remuneration grade (標準報酬月額等級).",
      "Each line is rounded separately: employee shares drop fractions of 50 sen or less and round up above 50 sen; employer amounts round 50 sen or more up. Employers may agree on different rounding, and combining lines (e.g. health + nursing care) can differ by 1 yen.",
      "Employment insurance and workers' compensation are calculated on the actual monthly salary.",
      ...(workersComp ? ["Workers' compensation uses the base rate; " + WORKERS_COMP_MERIT_NOTE] : []),
    ],
  };
  return { data, meta: buildMeta(sourceIds, socialInsurance.data_as_of, asOf, notes, verifyIds) };
}

/* ------------------------------------------------------------------ */
/* Change feed                                                         */
/* ------------------------------------------------------------------ */

export interface ChangeEvent {
  category:
    | "minimum_wage"
    | "health_insurance"
    | "nursing_care_insurance"
    | "child_support_levy"
    | "employees_pension"
    | "employment_insurance"
    | "standard_remuneration"
    | "workers_comp";
  effective_from: string;
  jurisdiction: { code: string; name_en: string; name_ja: string } | "national";
  summary_en: string;
  new_value: unknown;
  previous_value: unknown;
  source_id: string;
}

export const CHANGE_CATEGORIES: ChangeEvent["category"][] = [
  "minimum_wage",
  "health_insurance",
  "nursing_care_insurance",
  "child_support_levy",
  "employees_pension",
  "employment_insurance",
  "standard_remuneration",
  "workers_comp",
];

function buildChanges(): ChangeEvent[] {
  const out: ChangeEvent[] = [];
  const prefByCode = new Map(prefectures.map((p) => [p.code, p]));

  for (const row of minimumWage.prefectures) {
    const p = prefByCode.get(row.pref_code)!;
    const revs = [...row.revisions].sort((a, b) => a.effective_from.localeCompare(b.effective_from));
    revs.forEach((r, i) => {
      const prev = revs[i - 1];
      if (!prev) return;
      out.push({
        category: "minimum_wage",
        effective_from: r.effective_from,
        jurisdiction: prefOut(p),
        summary_en: `${p.en} minimum wage: JPY ${prev.hourly_jpy} -> JPY ${r.hourly_jpy} per hour`,
        new_value: r.hourly_jpy,
        previous_value: prev.hourly_jpy,
        source_id: r.source_id,
      });
    });
  }

  const hp = [...socialInsurance.health_insurance].sort((a, b) => a.effective_from_month.localeCompare(b.effective_from_month));
  hp.forEach((period, i) => {
    const prev = hp[i - 1];
    if (!prev) return;
    for (const [code, rate] of Object.entries(period.rates)) {
      const before = prev.rates[code];
      if (before === rate) continue;
      const p = prefByCode.get(code)!;
      out.push({
        category: "health_insurance",
        effective_from: `${period.effective_from_month}-01`,
        jurisdiction: prefOut(p),
        summary_en: `${p.en} health insurance rate (Kyokai Kenpo): ${before ?? "n/a"}% -> ${rate}% from premiums for ${period.effective_from_month}`,
        new_value: rate,
        previous_value: before ?? null,
        source_id: period.source_id,
      });
    }
  });

  const flat = (
    category: ChangeEvent["category"],
    label: string,
    periods: { effective_from_month: string; rate_percent: number; source_id: string }[],
  ) => {
    const sorted = [...periods].sort((a, b) => a.effective_from_month.localeCompare(b.effective_from_month));
    sorted.forEach((period, i) => {
      const prev = sorted[i - 1];
      if (prev && prev.rate_percent === period.rate_percent) return;
      if (!prev && category !== "child_support_levy") return; // first known value is not a "change" unless it is a new levy
      out.push({
        category,
        effective_from: `${period.effective_from_month}-01`,
        jurisdiction: "national",
        summary_en: prev
          ? `${label}: ${prev.rate_percent}% -> ${period.rate_percent}% from premiums for ${period.effective_from_month}`
          : `${label} introduced at ${period.rate_percent}% from premiums for ${period.effective_from_month}`,
        new_value: period.rate_percent,
        previous_value: prev?.rate_percent ?? null,
        source_id: period.source_id,
      });
    });
  };
  flat("nursing_care_insurance", "Nursing-care insurance rate", socialInsurance.nursing_care);
  flat("child_support_levy", "Child and child-rearing support levy", socialInsurance.child_support_levy);
  flat("employees_pension", "Employees' pension insurance rate", socialInsurance.pension);

  const ei = [...socialInsurance.employment_insurance].sort((a, b) => a.effective_from.localeCompare(b.effective_from));
  ei.forEach((period, i) => {
    const prev = ei[i - 1];
    if (!prev) return;
    const fmt = (cs: EmploymentCategory[]) =>
      cs.map((c) => `${c.id} ${c.employee_per_mille}/${c.employer_per_mille}`).join(", ");
    if (fmt(prev.categories) === fmt(period.categories)) return;
    out.push({
      category: "employment_insurance",
      effective_from: period.effective_from,
      jurisdiction: "national",
      summary_en: `Employment insurance rates (employee/employer per mille): ${fmt(prev.categories)} -> ${fmt(period.categories)}`,
      new_value: period.categories,
      previous_value: prev.categories,
      source_id: period.source_id,
    });
  });

  for (const [k, label] of [["health", "Health insurance"], ["pension", "Employees' pension"]] as const) {
    const ts = [...socialInsurance.standard_remuneration_grades[k]].sort((a, b) => a.effective_from_month.localeCompare(b.effective_from_month));
    ts.forEach((t, i) => {
      const prev = ts[i - 1];
      if (!prev) return;
      const top = t.grades.at(-1)!;
      const prevTop = prev.grades.at(-1)!;
      out.push({
        category: "standard_remuneration",
        effective_from: `${t.effective_from_month}-01`,
        jurisdiction: "national",
        summary_en: `${label} standard monthly remuneration: top grade JPY ${prevTop.monthly_jpy} (grade ${prevTop.grade}) -> JPY ${top.monthly_jpy} (grade ${top.grade}) from ${t.effective_from_month}`,
        new_value: { grades: t.grades.length, max_jpy: top.monthly_jpy },
        previous_value: { grades: prev.grades.length, max_jpy: prevTop.monthly_jpy },
        source_id: t.source_id,
      });
    });
  }

  const wc = [...socialInsurance.workers_comp].sort((a, b) => a.effective_from.localeCompare(b.effective_from));
  wc.forEach((period, i) => {
    const prev = wc[i - 1];
    if (!prev) return;
    const before = new Map(prev.industries.map((x) => [x.code, x.per_mille]));
    const changed = period.industries.filter((x) => before.get(x.code) !== x.per_mille);
    if (!changed.length) return;
    out.push({
      category: "workers_comp",
      effective_from: period.effective_from,
      jurisdiction: "national",
      summary_en: `Workers' compensation rates revised for ${changed.length} business types`,
      new_value: changed.map((x) => ({ code: x.code, per_mille: x.per_mille })),
      previous_value: changed.map((x) => ({ code: x.code, per_mille: before.get(x.code) ?? null })),
      source_id: period.source_id,
    });
  });

  return out.sort((a, b) => b.effective_from.localeCompare(a.effective_from));
}

const allChanges = buildChanges();

export function getChanges(sinceInput: string | undefined, categoryInput?: string) {
  if (!sinceInput) throw new ApiError(400, "missing_since", "since is required (YYYY-MM-DD).");
  const since = parseDate(sinceInput, "since");
  if (categoryInput && !(CHANGE_CATEGORIES as string[]).includes(categoryInput)) {
    throw new ApiError(400, "invalid_category", `Unknown category: "${categoryInput}"`, `Use one of: ${CHANGE_CATEGORIES.join(", ")}.`);
  }
  const items = allChanges.filter((c) => c.effective_from >= since && (!categoryInput || c.category === categoryInput));
  const dataAsOf = [minimumWage.data_as_of, socialInsurance.data_as_of].sort().at(-1)!;
  return {
    data: { since, count: items.length, changes: items },
    meta: buildMeta(items.map((c) => c.source_id), dataAsOf, undefined, [
      "Changes are listed by effective date (newest first), including already-announced future changes.",
    ]),
  };
}

export function getSources() {
  const dataAsOf = [minimumWage.data_as_of, socialInsurance.data_as_of].sort().at(-1)!;
  return { data: listSources(), meta: buildMeta([], dataAsOf) };
}

