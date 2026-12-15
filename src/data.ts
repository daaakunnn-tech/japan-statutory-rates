import prefecturesJson from "../data/prefectures.json";
import minimumWageJson from "../data/minimum_wage.json";
import socialInsuranceJson from "../data/social_insurance.json";

export interface Prefecture {
  code: string;
  ja: string;
  en: string;
  aliases: string[];
}

export interface Source {
  id: string;
  title_ja: string;
  title_en: string;
  url: string;
  publisher_ja: string;
  publisher_en: string;
  license: string;
  retrieved_at: string;
  /** "primary": where the value is taken from. "verification": used only to cross-check values. */
  role?: "primary" | "verification";
}

export interface MinWageRevision {
  fiscal_year: number;
  hourly_jpy: number;
  effective_from: string; // YYYY-MM-DD
  source_id: string;
}

export interface MinimumWageData {
  dataset: "minimum_wage";
  data_as_of: string;
  sources: Source[];
  national_weighted_average: { fiscal_year: number; hourly_jpy: number; source_id: string }[];
  prefectures: { pref_code: string; revisions: MinWageRevision[] }[];
}

/** A rate that applies from a premium month (YYYY-MM) onward. Rates are in percent. */
export interface MonthlyRatePeriod {
  effective_from_month: string;
  rate_percent: number;
  source_id: string;
  /** Sources used only to cross-check the value (e.g. the statute). */
  verified_by?: string[];
  note?: string;
}

export interface HealthInsurancePeriod {
  effective_from_month: string;
  source_id: string;
  /** pref_code -> total rate in percent (employer + employee) */
  rates: Record<string, number>;
}

export interface EmploymentCategory {
  id: "general" | "agriculture_sake" | "construction";
  name_ja: string;
  name_en: string;
  /** per-mille, as published (e.g. 5.5 means 5.5/1000) */
  employee_per_mille: number;
  employer_per_mille: number;
}

export interface EmploymentInsurancePeriod {
  effective_from: string; // YYYY-MM-DD
  source_id: string;
  categories: EmploymentCategory[];
}

export interface RemunerationGrade {
  grade: number;
  /** standard monthly remuneration (標準報酬月額) */
  monthly_jpy: number;
  /** actual monthly remuneration range: from_jpy <= salary < to_jpy (to_jpy null = no upper bound) */
  from_jpy: number;
  to_jpy: number | null;
}

export interface GradeTablePeriod {
  effective_from_month: string;
  source_id: string;
  verified_by?: string[];
  grades: RemunerationGrade[];
}

export interface WorkersCompIndustry {
  code: string;
  category_en: string;
  category_ja: string;
  name_en: string;
  name_ja: string;
  per_mille: number;
}

export interface WorkersCompPeriod {
  effective_from: string; // YYYY-MM-DD
  source_id: string;
  verified_by?: string[];
  note?: string;
  industries: WorkersCompIndustry[];
}

export interface SocialInsuranceData {
  dataset: "social_insurance";
  data_as_of: string;
  sources: Source[];
  health_insurance: HealthInsurancePeriod[];
  nursing_care: MonthlyRatePeriod[];
  child_support_levy: MonthlyRatePeriod[];
  pension: MonthlyRatePeriod[];
  employment_insurance: EmploymentInsurancePeriod[];
  child_rearing_contribution: MonthlyRatePeriod[];
  standard_remuneration_grades: {
    health: GradeTablePeriod[];
    pension: GradeTablePeriod[];
  };
  workers_comp: WorkersCompPeriod[];
}

export const prefectures = prefecturesJson as Prefecture[];
export const minimumWage = minimumWageJson as MinimumWageData;
export const socialInsurance = socialInsuranceJson as SocialInsuranceData;

const allSources = new Map<string, Source>();
for (const s of [...minimumWage.sources, ...socialInsurance.sources]) allSources.set(s.id, s);

export function getSource(id: string): Source {
  const s = allSources.get(id);
  if (!s) throw new Error(`unknown source id: ${id}`);
  return s;
}

export function listSources(): Source[] {
  return [...allSources.values()];
}
