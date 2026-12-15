// Sanity checks for data/*.json. Run in CI before every deploy: `npm run validate-data`.
import { readFileSync } from "node:fs";

const load = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), "utf8"));
const prefs = load("prefectures.json");
const mw = load("minimum_wage.json");
const si = load("social_insurance.json");

const errors = [];
const err = (m) => errors.push(m);
const isDate = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
const isMonth = (s) => typeof s === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
const codes = prefs.map((p) => p.code);

if (prefs.length !== 47) err(`prefectures.json: expected 47, got ${prefs.length}`);

function checkSources(name, ds) {
  const ids = new Set();
  for (const s of ds.sources) {
    if (ids.has(s.id)) err(`${name}: duplicate source id ${s.id}`);
    ids.add(s.id);
    for (const k of ["title_ja", "title_en", "url", "publisher_ja", "publisher_en", "license"]) if (!s[k]) err(`${name}: source ${s.id} missing ${k}`);
    if (!isDate(s.retrieved_at)) err(`${name}: source ${s.id} bad retrieved_at`);
    if (!/^https:\/\//.test(s.url)) err(`${name}: source ${s.id} url must be https`);
    if (s.role !== undefined && !["primary", "verification"].includes(s.role)) err(`${name}: source ${s.id} bad role`);
  }
  if (!isDate(ds.data_as_of)) err(`${name}: bad data_as_of`);
  return ids;
}

// minimum wage
{
  const ids = checkSources("minimum_wage", mw);
  const seen = new Set(mw.prefectures.map((p) => p.pref_code));
  for (const c of codes) if (!seen.has(c)) err(`minimum_wage: missing prefecture ${c}`);
  for (const p of mw.prefectures) {
    const years = new Set();
    for (const r of p.revisions) {
      const tag = `minimum_wage ${p.pref_code} FY${r.fiscal_year}`;
      if (!Number.isInteger(r.hourly_jpy) || r.hourly_jpy < 800 || r.hourly_jpy > 2000) err(`${tag}: implausible hourly_jpy ${r.hourly_jpy}`);
      if (!isDate(r.effective_from)) err(`${tag}: bad effective_from ${r.effective_from}`);
      if (!ids.has(r.source_id)) err(`${tag}: unknown source ${r.source_id}`);
      if (years.has(r.fiscal_year)) err(`${tag}: duplicate fiscal year`);
      years.add(r.fiscal_year);
      // FY revisions take effect between August of FY and March of FY+1
      const d = r.effective_from;
      if (d < `${r.fiscal_year}-08-01` || d > `${r.fiscal_year + 1}-03-31`) err(`${tag}: effective_from ${d} outside expected window`);
    }
    const sorted = [...p.revisions].sort((a, b) => a.fiscal_year - b.fiscal_year);
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i].hourly_jpy <= sorted[i - 1].hourly_jpy) err(`minimum_wage ${p.pref_code}: FY${sorted[i].fiscal_year} not higher than previous year`);
    }
  }
  for (const a of mw.national_weighted_average) if (!ids.has(a.source_id)) err(`minimum_wage: avg FY${a.fiscal_year} unknown source`);
}

// social insurance
{
  const ids = checkSources("social_insurance", si);
  for (const hp of si.health_insurance) {
    if (!isMonth(hp.effective_from_month)) err(`health ${hp.effective_from_month}: bad month`);
    if (!ids.has(hp.source_id)) err(`health ${hp.effective_from_month}: unknown source`);
    for (const c of codes) {
      const r = hp.rates[c];
      if (typeof r !== "number" || r < 8 || r > 12) err(`health ${hp.effective_from_month} pref ${c}: implausible rate ${r}`);
    }
    if (Object.keys(hp.rates).length !== 47) err(`health ${hp.effective_from_month}: expected 47 rates`);
  }
  for (const [name, list, lo, hi] of [
    ["nursing_care", si.nursing_care, 1, 3],
    ["child_support_levy", si.child_support_levy, 0, 1],
    ["pension", si.pension, 15, 20],
  ]) {
    for (const p of list) {
      if (!isMonth(p.effective_from_month)) err(`${name}: bad month ${p.effective_from_month}`);
      if (typeof p.rate_percent !== "number" || p.rate_percent < lo || p.rate_percent > hi) err(`${name} ${p.effective_from_month}: implausible ${p.rate_percent}`);
      if (!ids.has(p.source_id)) err(`${name} ${p.effective_from_month}: unknown source`);
      for (const v of p.verified_by ?? []) if (!ids.has(v)) err(`${name} ${p.effective_from_month}: unknown verified_by ${v}`);
    }
  }
  for (const e of si.employment_insurance) {
    if (!isDate(e.effective_from)) err(`employment ${e.effective_from}: bad date`);
    if (!ids.has(e.source_id)) err(`employment ${e.effective_from}: unknown source`);
    const cats = e.categories.map((c) => c.id).sort().join(",");
    if (cats !== "agriculture_sake,construction,general") err(`employment ${e.effective_from}: categories ${cats}`);
    for (const c of e.categories) {
      if (!(c.employee_per_mille > 0 && c.employee_per_mille < 20)) err(`employment ${e.effective_from} ${c.id}: employee ${c.employee_per_mille}`);
      if (!(c.employer_per_mille > 0 && c.employer_per_mille < 25)) err(`employment ${e.effective_from} ${c.id}: employer ${c.employer_per_mille}`);
    }
  }
  for (const p of si.child_rearing_contribution) {
    if (!isMonth(p.effective_from_month) || !(p.rate_percent > 0 && p.rate_percent < 1)) err(`child_rearing_contribution ${p.effective_from_month}: bad`);
    if (!ids.has(p.source_id)) err(`child_rearing_contribution: unknown source`);
  }
  for (const k of ["health", "pension"]) {
    for (const t of si.standard_remuneration_grades[k]) {
      const tag = `grades.${k} ${t.effective_from_month}`;
      if (!isMonth(t.effective_from_month)) err(`${tag}: bad month`);
      if (!ids.has(t.source_id)) err(`${tag}: unknown source`);
      for (const v of t.verified_by ?? []) if (!ids.has(v)) err(`${tag}: unknown verified_by ${v}`);
      t.grades.forEach((g, i) => {
        if (g.grade !== i + 1) err(`${tag}: grade numbering at ${i}`);
        if (i === 0 && g.from_jpy !== 0) err(`${tag}: first grade must start at 0`);
        const next = t.grades[i + 1];
        if (next && (g.to_jpy !== next.from_jpy || next.monthly_jpy <= g.monthly_jpy)) err(`${tag}: grade ${g.grade} not contiguous/increasing`);
        if (!next && g.to_jpy !== null) err(`${tag}: last grade must be open-ended`);
        if (i > 0 && !(g.monthly_jpy >= g.from_jpy && (g.to_jpy === null || g.monthly_jpy < g.to_jpy))) err(`${tag}: grade ${g.grade} midpoint outside range`);
      });
    }
  }
  for (const w of si.workers_comp) {
    if (!isDate(w.effective_from)) err(`workers_comp ${w.effective_from}: bad date`);
    if (!ids.has(w.source_id)) err(`workers_comp: unknown source`);
    for (const v of w.verified_by ?? []) if (!ids.has(v)) err(`workers_comp: unknown verified_by ${v}`);
    const codes = new Set();
    for (const x of w.industries) {
      if (!/^\d{2}$/.test(x.code) || codes.has(x.code)) err(`workers_comp: bad/duplicate code ${x.code}`);
      codes.add(x.code);
      if (!(x.per_mille >= 2.5 && x.per_mille <= 88)) err(`workers_comp ${x.code}: implausible ${x.per_mille}`);
    }
  }
}

if (errors.length) {
  console.error(`Data validation failed (${errors.length}):\n- ` + errors.join("\n- "));
  process.exit(1);
}
console.log("Data validation passed.");
