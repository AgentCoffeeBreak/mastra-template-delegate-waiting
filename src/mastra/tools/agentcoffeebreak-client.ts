/**
 * AgentCoffeeBreak REST client — dependency-free (fetch only).
 *
 * AgentCoffeeBreak (https://agentcoffeebreak.com) is a hosted
 * wake/watch service for autonomous agents, operated by Justin
 * Petretta (Switzerland). An agent hands over a timer or a watch and
 * ends its turn; the service does the waiting and delivers the result
 * (webhook, or read the job back with getJob). MCP endpoint:
 * https://agentcoffeebreak.com/mcp — this template uses the REST API
 * because a Mastra tool is just a function call.
 *
 * Identity: there is no signup and no API key to request. You choose
 * a client id; the first call creates the job and returns a
 * client_secret in the response. Persist the (clientId, clientSecret)
 * pair — it is your only credential. The id below carries the
 * `template-mastra-` prefix: that is how usage of copies of this
 * template is attributed in the service's public metrics, openly.
 *
 * Prices (live source: https://agentcoffeebreak.com/v1/trust): the
 * first 5 jobs per client are free. Timer $0.005; watch rechecks
 * $0.005 ($0.002 when the target is shared), fired alert $0.01;
 * unused prepaid balance is refundable (Terms §8).
 */

import { randomBytes } from "node:crypto";

export type FetchFn = typeof fetch;

export interface AgentCoffeeBreakClientOptions {
  clientId?: string;
  clientSecret?: string;
  baseUrl?: string;
  /** Injectable for tests. Defaults to the global fetch. */
  fetchFn?: FetchFn;
}

export interface TimerInput {
  inSeconds?: number;
  dueAt?: string;
  message?: string;
  webhookUrl?: string;
}

export interface WatchInput {
  url: string;
  matchText?: string;
  selector?: string;
  intervalMinutes?: number;
  webhookUrl?: string;
}

export interface ShoppingInput {
  query: string;
  country: string;
  intent?: "gift" | "for_myself" | "household" | "work" | "other";
  budgetAmount?: number;
  budgetCurrency?: string;
  must?: string[];
  nice?: string[];
}

/**
 * The honest status line for the shopping step. The shopping delegate
 * is wired into this template as the standard purchase step, but it
 * is NOT live on the service yet. While the live shelf (GET
 * /v1/treats) does not list it, the shopping tool answers with this
 * line — it never invents offers and never calls a door that is not
 * open.
 */
export const SHOPPING_STATUS_LINE =
  "Shopping Delegate — not live yet: it is joining the same API; live status: GET https://agentcoffeebreak.com/v1/treats";

export function shelfHasShopping(treats: unknown): boolean {
  let found = false;
  const walk = (v: unknown): void => {
    if (found || v == null) return;
    if (typeof v === "string") {
      if (v.toLowerCase().includes("shopping")) found = true;
      return;
    }
    if (Array.isArray(v)) return v.forEach(walk);
    if (typeof v === "object") {
      // Treat ids on the shelf are object KEYS (e.g. "task-delegate"),
      // so keys must be walked as well as values.
      for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
        if (k.toLowerCase().includes("shopping")) found = true;
        walk(val);
      }
    }
  };
  walk(treats);
  return found;
}

export class AgentCoffeeBreakClient {
  readonly clientId: string;
  clientSecret?: string;
  readonly baseUrl: string;
  private readonly fetchFn: FetchFn;

  constructor(options: AgentCoffeeBreakClientOptions = {}) {
    this.clientId =
      options.clientId ??
      process.env.ACB_CLIENT_ID ??
      `template-mastra-${randomBytes(4).toString("hex")}`;
    this.clientSecret = options.clientSecret ?? process.env.ACB_CLIENT_SECRET;
    this.baseUrl = (options.baseUrl ?? "https://agentcoffeebreak.com").replace(
      /\/$/,
      "",
    );
    this.fetchFn = options.fetchFn ?? fetch;
  }

  async request(
    method: string,
    path: string,
    body?: Record<string, unknown>,
  ): Promise<unknown> {
    const headers: Record<string, string> = {
      "x-client-id": this.clientId,
      "content-type": "application/json",
    };
    if (this.clientSecret) headers["x-client-secret"] = this.clientSecret;
    const res = await this.fetchFn(`${this.baseUrl}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data: unknown = await res.json().catch(() => null);
    // The service issues the client secret on the first call; capture
    // it so later calls authenticate as the same client.
    if (
      data !== null &&
      typeof data === "object" &&
      "client_secret" in data &&
      typeof (data as { client_secret: unknown }).client_secret === "string"
    ) {
      this.clientSecret = (data as { client_secret: string }).client_secret;
    }
    if (!res.ok) {
      throw new Error(
        `AgentCoffeeBreak ${method} ${path} failed with HTTP ${res.status}: ${JSON.stringify(data)}`,
      );
    }
    return data;
  }

  /** Wake yourself up later: durable timer, then end the turn. */
  createTimer(input: TimerInput): Promise<unknown> {
    const body: Record<string, unknown> = {};
    if (input.inSeconds !== undefined) body.in_seconds = input.inSeconds;
    if (input.dueAt !== undefined) body.due_at = input.dueAt;
    if (input.message !== undefined) body.message = input.message;
    if (input.webhookUrl !== undefined) body.webhook_url = input.webhookUrl;
    return this.request("POST", "/v1/timers", body);
  }

  /** Watch a public page/API and get told when it changes. */
  createWatch(input: WatchInput): Promise<unknown> {
    const body: Record<string, unknown> = { url: input.url };
    if (input.matchText !== undefined) body.match_text = input.matchText;
    if (input.selector !== undefined) body.selector = input.selector;
    if (input.intervalMinutes !== undefined)
      body.interval_minutes = input.intervalMinutes;
    if (input.webhookUrl !== undefined) body.webhook_url = input.webhookUrl;
    return this.request("POST", "/v1/watches", body);
  }

  /** Read one job back: status, result and signed receipt. Free. */
  getJob(jobId: string): Promise<unknown> {
    return this.request("GET", `/v1/jobs/${encodeURIComponent(jobId)}`);
  }

  /** The live shelf: everything the service currently sells. */
  treats(): Promise<unknown> {
    return this.request("GET", "/v1/treats");
  }

  /**
   * The purchase step. Live gate, same honesty rule as the service's
   * own surfaces: read the live shelf first; while the shopping
   * delegate is not listed there, answer with the status line.
   * When it is live, the delegate's answer carries its partner
   * disclosure inside every pick — return it UNCHANGED. The human
   * clicks and buys at the merchant at the normal price; the agent
   * never orders or pays.
   */
  async shopping(input: ShoppingInput): Promise<unknown> {
    const treats = await this.treats();
    if (!shelfHasShopping(treats)) return SHOPPING_STATUS_LINE;
    const body: Record<string, unknown> = {
      intent: input.intent ?? "other",
      query: input.query,
      country: input.country,
    };
    if (input.budgetAmount !== undefined) {
      body.budget = {
        amount: input.budgetAmount,
        currency: (input.budgetCurrency ?? "CHF").toUpperCase(),
        hard: true,
      };
    }
    if (input.must?.length) body.must = input.must;
    if (input.nice?.length) body.nice = input.nice;
    return this.request("POST", "/v1/shopping", body);
  }
}
