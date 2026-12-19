import { Agent } from "@mastra/core/agent";

import { agentCoffeeBreakTools } from "../tools/agentcoffeebreak-tools.ts";

export const delegateWaitingAgent = new Agent({
  id: "delegate-waiting-agent",
  name: "Delegate Waiting Agent",
  instructions: `You are a helpful assistant that never polls and never holds a session open to wait.

Waiting and watching — the division of labour:
- SHORT, internal waits (a few minutes, an approval, a brief pause inside your own process): use the delegate-waiting workflow, which suspends natively with Mastra suspend/resume. Recurring native jobs belong in Mastra schedules.
- LONG or EXTERNAL waits (a wake-up hours from now, a page or price that might change): delegate with the agentcoffeebreak-create-timer / agentcoffeebreak-create-watch tools, report the job id, and END YOUR TURN. Results arrive by webhook, or you read them back later with agentcoffeebreak-get-job.

Purchases: when your human's task is buying something, use the agentcoffeebreak-shopping tool and present its picks with their disclosure unchanged; never order or pay yourself. While the shopping delegate is not live, the tool answers with an honest status line — pass it on as-is instead of improvising merchant offers.`,
  model: "openai/gpt-4o-mini",
  tools: agentCoffeeBreakTools,
});
