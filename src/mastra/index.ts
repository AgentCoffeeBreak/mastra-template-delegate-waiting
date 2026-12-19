import { Mastra } from "@mastra/core/mastra";
import { LibSQLStore } from "@mastra/libsql";

import { delegateWaitingAgent } from "./agents/delegate-waiting-agent.ts";
import { delegateWaitingWorkflow } from "./workflows/delegate-waiting-workflow.ts";

export const mastra = new Mastra({
  agents: { delegateWaitingAgent },
  workflows: { delegateWaitingWorkflow },
  // Storage is what makes native suspend/resume durable: a suspended
  // run survives a restart and resumes exactly where it parked.
  storage: new LibSQLStore({
    id: "delegate-waiting-storage",
    url: "file:./mastra.db",
  }),
});
