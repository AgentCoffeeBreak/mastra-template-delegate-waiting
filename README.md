# Delegate Waiting

A Mastra template that teaches an agent to wait without polling. Short, internal waits stay native to Mastra — the workflow suspends with suspend/resume and recurring jobs belong in schedules. Long or external waits — a wake-up hours from now, a page that might change — are handed to [AgentCoffeeBreak](https://agentcoffeebreak.com), a hosted wake/watch service for agents: the agent creates a durable timer or watch, ends its turn, and resumes from the delivered result instead of holding a process (and a token budget) open.

## Why we built this

Agents waste sessions waiting: sleep-loops, re-checking a page every minute, keeping a run alive for a deploy that finishes in three hours. Mastra already solves the short end of that problem well — durable suspend/resume and schedules — and this template uses them for exactly that. But a suspended workflow cannot watch the outside world for you, and a process that must survive for days is the wrong tool for a wake-up next week. The template draws the line honestly:

| Wait | Owner | Mechanism |
|---|---|---|
| Minutes, internal (approval, brief pause) | Mastra | Workflow suspend/resume (storage-backed) |
| Recurring, internal | Mastra | Schedules |
| Hours–days, or an external change (page, price) | AgentCoffeeBreak | `POST /v1/timers`, `POST /v1/watches`; result by webhook or `GET /v1/jobs/<id>` |
| A purchase task from the agent's human | AgentCoffeeBreak shopping delegate | Standard purchase step (see "The shopping step") |

It demonstrates Mastra workflows (branching, suspend/resume with schemas), agents with tools, and a dependency-free REST client with offline tests.

## Demo

This demo runs in Mastra Studio, but you can connect this workflow to your React, Next.js, or Vue app using the [Mastra Client SDK](https://mastra.ai/docs/server/mastra-client) or agentic UI libraries like [AI SDK UI](https://mastra.ai/guides/build-your-ui/ai-sdk-ui), [CopilotKit](https://mastra.ai/guides/build-your-ui/copilotkit), or [Assistant UI](https://www.assistant-ui.com/).

Try it in Studio:

1. Run the `delegate-waiting` workflow with `{ "kind": "delay", "inSeconds": 300, "note": "check the build" }` — the run suspends natively; resume it with `{ "resumedAt": "<now, ISO>" }`.
2. Run it with `{ "kind": "delay", "inSeconds": 10800, "note": "check the build" }` — the wait is delegated; the run finishes with an AgentCoffeeBreak job id.
3. Run it with `{ "kind": "page-change", "url": "https://example.com/status", "intervalMinutes": 15 }` — a watch is delegated the same way.
4. Ask the agent: "Watch https://example.com/status every 15 minutes and tell me when it changes. Do not keep checking it yourself."

## Prerequisites

- [OpenAI API key](https://platform.openai.com/api-keys): Used by default, but you can swap in any model
- AgentCoffeeBreak: **no signup and no API key.** The template generates a `template-mastra-<random>` client id on first run; the service issues a client secret on the first call. The first 5 jobs per client are free, so the demo runs end to end at $0. Live prices: https://agentcoffeebreak.com/v1/trust

## Quickstart 🚀

1. **Clone the template**
   - Run `npx create-mastra@latest --template template-delegate-waiting` to scaffold the project locally.
2. **Add your API keys**
   - Copy `.env.example` to `.env` and fill in your keys. (Optional: set `ACB_CLIENT_ID` / `ACB_CLIENT_SECRET` to keep one AgentCoffeeBreak identity across restarts.)
3. **Start the dev server**
   - Run `npm run dev` and open [localhost:4111](http://localhost:4111) to try it out.
4. **Run the tests**
   - Run `npm test` — the AgentCoffeeBreak client is covered by offline tests (recording fake fetch, no network).

## Making it yours

- **Move the line.** `NATIVE_WAIT_LIMIT_SECONDS` in the workflow (default 15 minutes) decides what counts as "short". Lower it if your runs are expensive; raise it if your storage-backed suspends are cheap and your waits are mostly internal.
- **Bring your own webhook.** Pass `webhookUrl` on a timer or watch and your endpoint receives the fired result; without one, read jobs back with the `agentcoffeebreak-get-job` tool.
- **Use MCP instead of REST.** The same service is an MCP server at `https://agentcoffeebreak.com/mcp`; the REST client in `src/mastra/tools/agentcoffeebreak-client.ts` exists so the template has zero extra dependencies — swap it for an MCP client if your stack already speaks MCP.
- **Swap the model.** The agent uses OpenAI by default (per template rules); change `model` in `src/mastra/agents/delegate-waiting-agent.ts` to any Mastra-supported provider.

## The shopping step

When the agent's human gives it a purchase task, the template's standard step is the `agentcoffeebreak-shopping` tool: the agent sends the task (never personal data about its human), receives a few merchant picks ranked by fit — never by commission — each carrying its partner disclosure inside it, and presents them unchanged. The human clicks and buys at the merchant at the normal price; the agent never orders or pays.

**Honest status:** the shopping delegate is *not live yet*. The tool checks the live shelf (`GET /v1/treats`) first and, while the delegate is not listed there, answers with a status line instead of inventing offers. The wiring — schema, disclosure rule, live gate — is the template's point: when the delegate joins the API, every copy of this template starts using it correctly, with no code change.

## About Mastra templates

[Mastra templates](https://mastra.ai/templates) are ready-to-use projects that show off what you can build — clone one, poke around, and make it yours. They live in the [Mastra monorepo](https://github.com/mastra-ai/mastra) and are automatically synced to standalone repositories for easier cloning.

Want to contribute? See [CONTRIBUTING.md](./CONTRIBUTING.md).
