import { ApiError } from "./lookup";
import {
  CHANGE_CATEGORIES,
  DISCLAIMER,
  SERVICE_NAME,
  estimateEmployerCost,
  getChanges,
  getMinimumWage,
  getMinimumWageHistory,
  getSocialInsurance,
  getWorkersComp,
} from "./service";

/** Minimal stateless MCP server (Streamable HTTP, JSON responses only). */

export const SUPPORTED_PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const SERVER_VERSION = "0.2.0";

const prefectureProp = {
  type: "string",
  description: "Prefecture: English name (e.g. 'Tokyo', 'Osaka'), Japanese name (e.g. '東京都') or JIS code '01'-'47'.",
};
const asOfProp = {
  type: "string",
  description: "Date (YYYY-MM-DD) for which to return the rate in effect. Defaults to today in Japan.",
};
const industryProp = {
  type: "string",
  enum: ["general", "agriculture_sake", "construction"],
  description: "Employment-insurance business category: general (一般の事業), agriculture_sake (農林水産・清酒製造), construction (建設).",
};

interface Tool {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  run: (args: Record<string, unknown>) => unknown;
}

const str = (v: unknown) => (v === undefined || v === null ? undefined : String(v));

export const TOOLS: Tool[] = [
  {
    name: "japan_minimum_wage",
    title: "Japan regional minimum wage",
    description:
      "Returns Japan's official regional minimum wage (地域別最低賃金, JPY per hour) by prefecture, as in effect on a given date, " +
      "with effective dates, the next announced revision and the official source. Omit prefecture to get all 47. " +
      "Set history=true (with a prefecture) to get every revision on record. Use this instead of relying on memory: rates change every autumn and effective dates differ by prefecture.",
    inputSchema: {
      type: "object",
      properties: {
        prefecture: prefectureProp,
        as_of: asOfProp,
        history: { type: "boolean", description: "Return the revision history for the prefecture instead of a single rate." },
      },
      additionalProperties: false,
    },
    run: (a) => {
      if (a.history === true) {
        if (!a.prefecture) throw new ApiError(400, "missing_prefecture", "history=true requires prefecture.");
        return getMinimumWageHistory(String(a.prefecture));
      }
      return getMinimumWage(str(a.prefecture), str(a.as_of));
    },
  },
  {
    name: "japan_social_insurance_rates",
    title: "Japan social insurance rates",
    description:
      "Returns Japanese employee social-insurance contribution rates for a prefecture on a given date: health insurance (Japan Health Insurance Association / 協会けんぽ, prefecture-specific), " +
      "nursing-care insurance (ages 40-64), child and child-rearing support levy, employees' pension, the employer-only child-rearing contribution, employment insurance by industry, " +
      "and the standard monthly remuneration limits, " +
      "each with employee/employer split, effective period and official source. Rates for society-managed health insurance (健康保険組合) are not covered.",
    inputSchema: {
      type: "object",
      properties: { prefecture: prefectureProp, as_of: asOfProp, industry: industryProp },
      required: ["prefecture"],
      additionalProperties: false,
    },
    run: (a) => getSocialInsurance(String(a.prefecture), str(a.as_of), str(a.industry)),
  },
  {
    name: "japan_employer_cost_estimate",
    title: "Japan payroll social-insurance cost estimate",
    description:
      "Estimates monthly employee and employer social-insurance contributions in Japan for a given monthly salary, prefecture, age and date. " +
      "Maps the salary to the official standard monthly remuneration grade (標準報酬月額等級), applies statutory yen rounding per line, and includes health, nursing-care, " +
      "child support levy, employees' pension, the employer-only child-rearing contribution, employment insurance and (if workers_comp_industry is given) workers' accident insurance. " +
      "Excludes bonuses and taxes. For reference only; not payroll advice.",
    inputSchema: {
      type: "object",
      properties: {
        prefecture: prefectureProp,
        monthly_salary_jpy: { type: "number", description: "Monthly salary (報酬月額) in JPY, e.g. 350000." },
        age: { type: "integer", description: "Employee age. Needed to include nursing-care insurance (40-64) and age-based exclusions." },
        industry: industryProp,
        workers_comp_industry: {
          type: "string",
          description: "Optional 2-digit MHLW workers' compensation business-type code (e.g. '94' other businesses incl. most office/IT, '98' retail/restaurants/hotels, '35' building construction). See japan_workers_comp_rates.",
        },
        as_of: asOfProp,
      },
      required: ["prefecture", "monthly_salary_jpy"],
      additionalProperties: false,
    },
    run: (a) =>
      estimateEmployerCost({
        prefecture: String(a.prefecture),
        monthly_salary_jpy: a.monthly_salary_jpy as number,
        age: a.age as number | undefined,
        industry: str(a.industry),
        workers_comp_industry: str(a.workers_comp_industry),
        as_of: str(a.as_of),
      }),
  },
  {
    name: "japan_workers_comp_rates",
    title: "Japan workers' accident compensation insurance rates",
    description:
      "Returns Japan's workers' accident compensation insurance rates (労災保険率, employer-only, per mille of wages) by business type (54 MHLW codes) as in effect on a given date, " +
      "with the official source. Omit industry to list all business types; pass a 2-digit code (e.g. '94') or the Japanese/English name to get one.",
    inputSchema: {
      type: "object",
      properties: {
        industry: { type: "string", description: "2-digit MHLW business-type code (e.g. '94') or exact name. Omit to list all." },
        as_of: asOfProp,
      },
      additionalProperties: false,
    },
    run: (a) => getWorkersComp(str(a.as_of), str(a.industry)),
  },
  {
    name: "japan_rate_changes",
    title: "Japan statutory rate changes feed",
    description:
      "Lists changes to Japanese minimum wages and social-insurance rates with an effective date on or after `since` (newest first), including already-announced future changes. " +
      "Use it to check whether a payroll system needs updating.",
    inputSchema: {
      type: "object",
      properties: {
        since: { type: "string", description: "YYYY-MM-DD. Return changes effective on or after this date." },
        category: { type: "string", enum: CHANGE_CATEGORIES },
      },
      required: ["since"],
      additionalProperties: false,
    },
    run: (a) => getChanges(str(a.since), str(a.category)),
  },
];

type JsonRpcId = string | number | null;
interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: JsonRpcId;
  method: string;
  params?: Record<string, unknown>;
}

const ok = (id: JsonRpcId, result: unknown) => ({ jsonrpc: "2.0", id, result });
const fail = (id: JsonRpcId, code: number, message: string) => ({ jsonrpc: "2.0", id, error: { code, message } });

export function handleRpc(msg: JsonRpcRequest): object | null {
  const id = msg.id ?? null;
  const isNotification = msg.id === undefined;
  if (msg.jsonrpc !== "2.0" || typeof msg.method !== "string") return fail(id, -32600, "Invalid Request");

  switch (msg.method) {
    case "initialize": {
      const requested = String(msg.params?.protocolVersion ?? "");
      const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.includes(requested) ? requested : SUPPORTED_PROTOCOL_VERSIONS[0];
      return ok(id, {
        protocolVersion,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "japan-statutory-rates", title: SERVICE_NAME, version: SERVER_VERSION },
        instructions:
          "Official Japanese minimum wages and social-insurance rates, by prefecture and date, in English with sources. " + DISCLAIMER,
      });
    }
    case "ping":
      return ok(id, {});
    case "tools/list":
      return ok(id, {
        tools: TOOLS.map(({ name, title, description, inputSchema }) => ({ name, title, description, inputSchema })),
      });
    case "tools/call": {
      const name = String(msg.params?.name ?? "");
      const tool = TOOLS.find((t) => t.name === name);
      if (!tool) return fail(id, -32602, `Unknown tool: ${name}`);
      const args = (msg.params?.arguments ?? {}) as Record<string, unknown>;
      try {
        const result = tool.run(args);
        return ok(id, {
          content: [{ type: "text", text: JSON.stringify(result) }],
          structuredContent: result,
        });
      } catch (e) {
        if (e instanceof ApiError) {
          const err = { error: { code: e.code, message: e.message, ...(e.hint ? { hint: e.hint } : {}) } };
          return ok(id, { content: [{ type: "text", text: JSON.stringify(err) }], isError: true });
        }
        return fail(id, -32603, "Internal error");
      }
    }
    default:
      if (isNotification) return null; // e.g. notifications/initialized
      return fail(id, -32601, `Method not found: ${msg.method}`);
  }
}

export async function handleMcpHttp(request: Request): Promise<Response> {
  if (request.method !== "POST") {
    return new Response("Method Not Allowed. This server is stateless: use POST.", {
      status: 405,
      headers: { Allow: "POST" },
    });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json(fail(null, -32700, "Parse error"), { status: 400 });
  }
  if (Array.isArray(body) || typeof body !== "object" || body === null) {
    return Response.json(fail(null, -32600, "Invalid Request: batching is not supported"), { status: 400 });
  }
  const res = handleRpc(body as JsonRpcRequest);
  if (res === null) return new Response(null, { status: 202 });
  return Response.json(res);
}
