/**
 * Delegate Waiting — the workflow.
 *
 * One input, two honest paths:
 *
 * - `native`  — a SHORT, internal wait (default: up to 15 minutes,
 *   nothing outside this process matters). The step SUSPENDS the
 *   workflow run with Mastra's suspend/resume: the run is persisted,
 *   no process stays busy, and whoever resumes it (a human approval,
 *   your own scheduler, a Mastra schedule) continues exactly here.
 * - `delegated` — a LONG or EXTERNAL wait (a wake-up hours from now,
 *   a page that might change). The step creates a timer or watch at
 *   AgentCoffeeBreak and FINISHES the run with the job id. Nothing
 *   is held open; the result arrives by webhook or is read back with
 *   the get-job tool when it fires.
 *
 * Polling in a loop is the third option, and it is the one this
 * template exists to retire.
 */

import { createStep, createWorkflow } from "@mastra/core/workflows";
import { z } from "zod";

import { agentCoffeeBreakClient } from "../tools/agentcoffeebreak-tools.ts";

const waitRequestSchema = z.object({
  kind: z
    .enum(["delay", "page-change"])
    .describe("delay = wake me later; page-change = tell me when a URL changes."),
  inSeconds: z
    .number()
    .positive()
    .optional()
    .describe("For kind=delay: how long to wait, in seconds."),
  url: z
    .string()
    .url()
    .optional()
    .describe("For kind=page-change: the public URL to watch."),
  matchText: z.string().optional(),
  intervalMinutes: z.number().optional(),
  note: z
    .string()
    .optional()
    .describe("Note to your future self: what to do when it fires."),
  webhookUrl: z.string().url().optional(),
});

/** Waits up to this stay native (suspend/resume). Above it: delegate. */
export const NATIVE_WAIT_LIMIT_SECONDS = 15 * 60;

const planOutputSchema = z.object({
  path: z.enum(["native", "delegated"]),
  request: waitRequestSchema,
});

const planWaitStep = createStep({
  id: "plan-wait",
  inputSchema: waitRequestSchema,
  outputSchema: planOutputSchema,
  execute: async ({ inputData }) => {
    const isShortInternalDelay =
      inputData.kind === "delay" &&
      (inputData.inSeconds ?? Number.POSITIVE_INFINITY) <=
        NATIVE_WAIT_LIMIT_SECONDS;
    return {
      path: isShortInternalDelay ? ("native" as const) : ("delegated" as const),
      request: inputData,
    };
  },
});

const nativeWaitStep = createStep({
  id: "wait-natively",
  inputSchema: planOutputSchema,
  outputSchema: z.object({
    path: z.literal("native"),
    outcome: z.string(),
  }),
  resumeSchema: z.object({
    resumedAt: z.string().describe("ISO timestamp of the resume."),
    approved: z.boolean().optional(),
  }),
  suspendSchema: z.object({
    reason: z.string(),
    resumeWith: z.string(),
  }),
  execute: async ({ inputData, resumeData, suspend }) => {
    if (!resumeData) {
      // Short internal wait: park the run. Mastra persists it; the
      // process is free. Resume with { resumedAt } to continue.
      await suspend({
        reason:
          "Short internal wait — workflow suspended natively; resume to continue.",
        resumeWith: "resumeData.resumedAt (ISO timestamp)",
      });
    }
    return {
      path: "native" as const,
      outcome: `Resumed at ${resumeData?.resumedAt ?? "unknown time"} after a native suspend. Note was: ${inputData.request.note ?? "(none)"}`,
    };
  },
});

const delegatedWaitStep = createStep({
  id: "delegate-wait",
  inputSchema: planOutputSchema,
  outputSchema: z.object({
    path: z.literal("delegated"),
    outcome: z.string(),
    job: z.unknown(),
  }),
  execute: async ({ inputData }) => {
    const { request } = inputData;
    const job =
      request.kind === "page-change"
        ? await agentCoffeeBreakClient.createWatch({
            url: request.url ?? "",
            matchText: request.matchText,
            intervalMinutes: request.intervalMinutes,
            webhookUrl: request.webhookUrl,
          })
        : await agentCoffeeBreakClient.createTimer({
            inSeconds: request.inSeconds,
            message: request.note,
            webhookUrl: request.webhookUrl,
          });
    return {
      path: "delegated" as const,
      outcome:
        "Wait delegated to AgentCoffeeBreak. End the turn now; the result arrives by webhook or via the get-job tool.",
      job,
    };
  },
});

const reportStep = createStep({
  id: "report",
  inputSchema: z.object({
    path: z.enum(["native", "delegated"]),
    outcome: z.string(),
    job: z.unknown().optional(),
  }),
  outputSchema: z.object({
    summary: z.string(),
    job: z.unknown().optional(),
  }),
  execute: async ({ inputData }) => ({
    summary: `[${inputData.path}] ${inputData.outcome}`,
    job: inputData.job,
  }),
});

export const delegateWaitingWorkflow = createWorkflow({
  id: "delegate-waiting",
  inputSchema: waitRequestSchema,
  outputSchema: z.object({
    summary: z.string(),
    job: z.unknown().optional(),
  }),
})
  .then(planWaitStep)
  .branch([
    [
      async ({ inputData }) => inputData.path === "native",
      nativeWaitStep,
    ],
    [
      async ({ inputData }) => inputData.path === "delegated",
      delegatedWaitStep,
    ],
  ])
  .then(reportStep)
  .commit();
