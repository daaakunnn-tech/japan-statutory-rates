# Japan Statutory Rates API

[![Japan Statutory Rates MCP connector](https://glama.ai/mcp/connectors/io.github.daaakunnn-tech/japan-statutory-rates/badges/score.svg)](https://glama.ai/mcp/connectors/io.github.daaakunnn-tech/japan-statutory-rates)

Official Japanese **regional minimum wages** and **social insurance contribution rates** by prefecture and date, in English, with an effective date and a link to the official Japanese source for every value.

- Website: https://japan-statutory-rates.jpdata.workers.dev/
- MCP server (Streamable HTTP, stateless, no auth): `https://japan-statutory-rates.jpdata.workers.dev/mcp`
- REST API docs: https://japan-statutory-rates.jpdata.workers.dev/docs
- OpenAPI 3.1: https://japan-statutory-rates.jpdata.workers.dev/openapi.json

## Coverage

| Data | Coverage | Source |
|---|---|---|
| Regional minimum wage (地域別最低賃金) | 47 prefectures, FY2023–FY2026 | Ministry of Health, Labour and Welfare (PDL1.0) |
| Health insurance rates (Kyokai Kenpo / 協会けんぽ) | 47 prefectures, FY2025–FY2026 | Japan Health Insurance Association |
| Nursing-care insurance, child and child-rearing support levy | FY2025–FY2026 | Japan Health Insurance Association, cross-checked with the Children and Families Agency |
| Employees' pension insurance | 18.3% (fixed since Sep 2017) | Japan Pension Service, cross-checked with the Employees' Pension Insurance Act |
| Child-rearing contribution (子ども・子育て拠出金), employer-only | 0.36% of the pension standard remuneration | Japan Pension Service / Children and Families Agency |
| Standard monthly remuneration grades (標準報酬月額等級) | Health insurance 50 grades, employees' pension 32 grades, including the scheduled pension ceiling increases (680,000 yen from Sep 2027, 710,000 from Sep 2028, 750,000 from Sep 2029) | Japan Health Insurance Association, Japan Pension Service |
| Workers' accident compensation insurance (労災保険), employer-only | 54 business types, per mille of wages, in effect since 2024-04-01 (next revision expected 2027-04-01) | Ministry of Health, Labour and Welfare |
| Employment insurance | FY2025–FY2026, 3 business categories | Ministry of Health, Labour and Welfare (PDL1.0) |

## MCP tools

| Tool | What it does |
|---|---|
| `japan_minimum_wage` | Minimum wage in effect on a date, for one or all prefectures, or the revision history |
| `japan_social_insurance_rates` | Health, nursing-care, child-support levy, pension and employment insurance rates for a prefecture and date |
| `japan_workers_comp_rates` | Workers' accident compensation insurance rates by business type (employer-only, per mille of wages) |
| `japan_employer_cost_estimate` | Monthly employee/employer contributions for a salary, based on the standard remuneration grade, with statutory yen rounding, the child-rearing contribution and optional workers' compensation |
| `japan_rate_changes` | Changes effective on or after a date, including announced future changes |

Client configuration example:

```json
{
  "mcpServers": {
    "japan-statutory-rates": { "type": "http", "url": "https://japan-statutory-rates.jpdata.workers.dev/mcp" }
  }
}
```

## REST examples

```
GET /v1/minimum-wage?prefecture=Tokyo&as_of=2026-11-01
GET /v1/social-insurance?prefecture=Osaka&industry=general
GET /v1/workers-comp?industry=94
GET /v1/employer-cost?prefecture=Tokyo&monthly_salary_jpy=300000&age=45&workers_comp_industry=94
GET /v1/changes?since=2026-01-01&category=workers_comp
```

The employer-cost response includes `data.standard_monthly_remuneration` (the health insurance and pension grades used), a `child_rearing_contribution` line, and a `workers_comp` line when `workers_comp_industry` (2-digit business-type code) is given.

The free tier allows about 60 requests per minute per client.

## Disclaimer and data licenses

Reference information compiled from official Japanese public sources. Not tax, legal, payroll or social-insurance advice, and not an official government publication. Verify with the linked official source before use. See the [terms of use and data licenses](https://japan-statutory-rates.jpdata.workers.dev/terms).

Publications under the Public Data License 1.0 (公共データ利用規約 第1.0版) have been edited and processed by this service. Values from the Japan Health Insurance Association are reproduced as published, with attribution.

## Development

Runs on Cloudflare Workers (TypeScript). Data lives in `data/*.json`; every value references a source in the same file.

```
npm install
npm test
npm run validate-data
npm run dev
```

## Contact

- Questions, data corrections and bug reports: [open an issue](https://github.com/daaakunnn-tech/japan-statutory-rates/issues/new/choose). Issues are public, so do not include personal data or confidential information.
- Security vulnerabilities, or requests from a rights holder about source data: use [private reporting](https://github.com/daaakunnn-tech/japan-statutory-rates/security/advisories/new).

## License

The code in this repository is not licensed for reuse (all rights reserved). The data is subject to the terms of each original publisher listed on the terms page.
