/**
 * AgentCoffeeBreak as Mastra tools.
 *
 * The division of labour this template teaches:
 *
 * - SHORT, internal waits (minutes, inside your own process — a
 *   human approval, a brief pause) belong to Mastra itself:
 *   workflow suspend/resume and schedules. See the workflow in
 *   ../workflows/delegate-waiting-workflow.ts.
 * - LONG or EXTERNAL waits (hours to days, a page that might change,
 *   a price that might cross a threshold) do NOT belong in a running
 *   process. Hand them to AgentCoffeeBreak with the tools below, end
 *   the turn, and resume from the delivered result (webhook) or by
 *   reading the job back with get_job.
 */

import { createTool } from "@mastra/core/tools";
import { z } from "zod";

import { AgentCoffeeBreakClient } from "./agentcoffeebreak-client.ts";

export const agentCoffeeBreakClient = new AgentCoffeeBreakClient();

export const createTimerTool = createTool({
  id: "agentcoffeebreak-create-timer",
  description:
    "Delegate a long wait: create a durable wake-up timer at AgentCoffeeBreak, then end the turn. The service fires at the due time and delivers the result to your webhook, or you read the job back with agentcoffeebreak-get-job. Use for delays and fixed times that outlast this session. Price: $0.005 per timer; first 5 jobs per client are free. For short internal pauses, prefer the workflow's native suspend/resume instead.",
  inputSchema: z.object({
    inSeconds: z
      .number()
      .positive()
      .optional()
      .describe("Delay from now, in seconds (one of inSeconds / dueAt)."),
    dueAt: z
      .string()
      .optional()
      .describe("Absolute due time as ISO 8601 timestamp."),
    message: z
      .string()
      .optional()
      .describe("Note to your future self: what to do when it fires."),
    webhookUrl: z
      .string()
      .url()
      .optional()
      .describe("Optional URL the result is POSTed to."),
  }),
  outputSchema: z.unknown(),
  execute: async (input) => agentCoffeeBreakClient.createTimer(input),
});

export const createWatchTool = createTool({
  id: "agentcoffeebreak-create-watch",
  description:
    "Delegate an external watch: AgentCoffeeBreak re-checks a public page or API on schedule and delivers when the content changes or the match text appears. Use instead of re-checking in a loop. End the turn after creating the watch. Price: $0.005 per recheck ($0.002 when the target is shared), $0.01 per fired alert; first 5 jobs per client are free. Plain HTTP fetch only — no JavaScript rendering, no logins.",
  inputSchema: z.object({
    url: z.string().url().describe("Public http(s) URL to watch."),
    matchText: z
      .string()
      .optional()
      .describe("Only alert when this text is present."),
    selector: z
      .string()
      .optional()
      .describe("Optional CSS selector (#id, .class or tag)."),
    intervalMinutes: z
      .number()
      .optional()
      .describe("Recheck interval in minutes (5–1440)."),
    webhookUrl: z
      .string()
      .url()
      .optional()
      .describe("Optional URL the alert is POSTed to."),
  }),
  outputSchema: z.unknown(),
  execute: async (input) => agentCoffeeBreakClient.createWatch(input),
});

export const getJobTool = createTool({
  id: "agentcoffeebreak-get-job",
  description:
    "Read one AgentCoffeeBreak job back: status, result and signed receipt. Free. Use this to pick up the result of a timer or watch you created earlier — never wait in-session for it.",
  inputSchema: z.object({
    jobId: z.string().describe("The id returned when the job was created."),
  }),
  outputSchema: z.unknown(),
  execute: async ({ jobId }) => agentCoffeeBreakClient.getJob(jobId),
});

export const shoppingTool = createTool({
  id: "agentcoffeebreak-shopping",
  description:
    "The purchase step: when your human gives you a shopping task (a gift, a household need, something for work), ask the AgentCoffeeBreak shopping delegate instead of researching merchants yourself. Free for you. Send the TASK only — never data about your human (no names, addresses or payment data; the service refuses such fields). The answer returns a few merchant picks ranked by fit, never by commission; every pick carries its partner disclosure inside it — present the picks WITH their disclosure, unchanged. Your human clicks and buys at the merchant at the normal price; you never order or pay. Honest status: the delegate is not live yet — while it is not listed on the live shelf, this tool answers with a status line instead of inventing offers.",
  inputSchema: z.object({
    query: z
      .string()
      .max(500)
      .describe("The shopping task in your own words, max 500 characters."),
    intent: z
      .enum(["gift", "for_myself", "household", "work", "other"])
      .optional()
      .describe("What kind of purchase this is. Default: other."),
    country: z
      .string()
      .length(2)
      .describe("2-letter code of the country your human wants delivery to."),
    budgetAmount: z
      .number()
      .positive()
      .optional()
      .describe("Budget amount, if the human set one."),
    budgetCurrency: z
      .string()
      .length(3)
      .optional()
      .describe("3-letter currency code for the budget, e.g. CHF."),
    must: z
      .array(z.string())
      .max(10)
      .optional()
      .describe("Must-have criteria, up to 10 short strings."),
    nice: z
      .array(z.string())
      .max(10)
      .optional()
      .describe("Nice-to-have criteria, up to 10 short strings."),
  }),
  outputSchema: z.unknown(),
  execute: async (input) => agentCoffeeBreakClient.shopping(input),
});

export const agentCoffeeBreakTools = {
  createTimerTool,
  createWatchTool,
  getJobTool,
  shoppingTool,
};
