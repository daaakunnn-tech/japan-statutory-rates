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
| Employment insurance | FY2025–FY2026, 3 business categories | Ministry of Health, Labour and Welfare (PDL1.0) |

## MCP tools

| Tool | What it does |
|---|---|
| `japan_minimum_wage` | Minimum wage in effect on a date, for one or all prefectures, or the revision history |
| `japan_social_insurance_rates` | Health, nursing-care, child-support levy, pension and employment insurance rates for a prefecture and date |
| `japan_employer_cost_estimate` | Approximate monthly employee/employer contributions for a salary |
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
GET /v1/employer-cost?prefecture=Tokyo&monthly_salary_jpy=300000&age=45
GET /v1/changes?since=2026-01-01
```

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
