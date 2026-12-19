/**
 * Offline tests for the AgentCoffeeBreak client.
 *
 * The client takes an injectable fetch function; these tests use a
 * recording fake, so no network is touched. They verify the timer /
 * watch / job endpoints, the identity header, the issued-secret
 * capture, and the shopping step's live gate (status line while the
 * delegate is not on the shelf; POST once it is).
 *
 * Run: npm test   (node --experimental-strip-types --test tests/)
 */

import assert from "node:assert/strict";
import { test } from "node:test";

import {
  AgentCoffeeBreakClient,
  SHOPPING_STATUS_LINE,
  shelfHasShopping,
} from "../src/mastra/tools/agentcoffeebreak-client.ts";

interface RecordedRequest {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: unknown;
}

function recordingFetch(payloads: unknown[]) {
  const requests: RecordedRequest[] = [];
  let i = 0;
  const fetchFn = async (
    url: string | URL | Request,
    init?: RequestInit,
  ): Promise<Response> => {
    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries(
      (init?.headers ?? {}) as Record<string, string>,
    )) {
      headers[k.toLowerCase()] = v;
    }
    requests.push({
      method: init?.method ?? "GET",
      url: String(url),
      headers,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    const payload = payloads[Math.min(i, payloads.length - 1)];
    i += 1;
    return new Response(JSON.stringify(payload), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };
  return { fetchFn: fetchFn as typeof fetch, requests };
}

function makeClient(payloads: unknown[]) {
  const { fetchFn, requests } = recordingFetch(payloads);
  const client = new AgentCoffeeBreakClient({
    clientId: "template-mastra-test0001",
    fetchFn,
  });
  return { client, requests };
}

test("default client id carries the template-mastra family prefix", () => {
  const { fetchFn } = recordingFetch([{}]);
  const client = new AgentCoffeeBreakClient({ fetchFn });
  assert.ok(client.clientId.startsWith("template-mastra-"));
});

test("createTimer posts to /v1/timers with identity header and captures the issued secret", async () => {
  const { client, requests } = makeClient([
    { job: { id: "job_123" }, client_secret: "sekret" },
  ]);
  const out = (await client.createTimer({
    inSeconds: 3600,
    message: "check the build",
  })) as { job: { id: string } };
  assert.equal(requests[0].method, "POST");
  assert.ok(requests[0].url.endsWith("/v1/timers"));
  assert.equal(requests[0].headers["x-client-id"], "template-mastra-test0001");
  assert.deepEqual(requests[0].body, {
    in_seconds: 3600,
    message: "check the build",
  });
  assert.equal(client.clientSecret, "sekret");
  assert.equal(out.job.id, "job_123");
});

test("createWatch posts to /v1/watches", async () => {
  const { client, requests } = makeClient([{ job: { id: "job_9" } }]);
  await client.createWatch({
    url: "https://example.com/status",
    matchText: "operational",
    intervalMinutes: 15,
  });
  assert.equal(requests[0].method, "POST");
  assert.ok(requests[0].url.endsWith("/v1/watches"));
  const body = requests[0].body as Record<string, unknown>;
  assert.equal(body.url, "https://example.com/status");
  assert.equal(body.match_text, "operational");
  assert.equal(body.interval_minutes, 15);
});

test("getJob reads /v1/jobs/<id>", async () => {
  const { client, requests } = makeClient([{ job: { id: "job_123" } }]);
  await client.getJob("job_123");
  assert.equal(requests[0].method, "GET");
  assert.ok(requests[0].url.endsWith("/v1/jobs/job_123"));
});

test("shelfHasShopping detects a shopping treat by key or value, and only then", () => {
  assert.equal(shelfHasShopping({ treats: { "wake-up-call": {} } }), false);
  assert.equal(shelfHasShopping({ treats: { "shopping-delegate": {} } }), true);
  assert.equal(shelfHasShopping({ treats: ["wake-up-call"] }), false);
  assert.equal(shelfHasShopping(null), false);
});

test("shopping answers with the honest status line while the delegate is not on the shelf", async () => {
  const { client, requests } = makeClient([
    { treats: { "wake-up-call": {}, "condition-watch": {} } },
  ]);
  const out = await client.shopping({
    query: "a birthday gift for my sister",
    country: "CH",
  });
  assert.equal(out, SHOPPING_STATUS_LINE);
  // Only the shelf was read — no POST to a door that is not open.
  assert.equal(requests.length, 1);
  assert.ok(requests[0].url.endsWith("/v1/treats"));
});

test("shopping posts the task (never human data) once the delegate is on the shelf", async () => {
  const { client, requests } = makeClient([
    { treats: { "shopping-delegate": {} } },
    { picks: [] },
  ]);
  await client.shopping({
    query: "noise-cancelling headphones",
    country: "CH",
    budgetAmount: 150,
    budgetCurrency: "CHF",
    must: ["bluetooth"],
  });
  assert.equal(requests.length, 2);
  assert.equal(requests[1].method, "POST");
  assert.ok(requests[1].url.endsWith("/v1/shopping"));
  assert.deepEqual(requests[1].body, {
    intent: "other",
    query: "noise-cancelling headphones",
    country: "CH",
    budget: { amount: 150, currency: "CHF", hard: true },
    must: ["bluetooth"],
  });
});
