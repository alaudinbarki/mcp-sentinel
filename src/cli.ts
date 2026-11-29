#!/usr/bin/env node
/**
 * sentinel — a per-tool-call guardrail for AI agents (MCP stdio proxy).
 *
 *   sentinel --policy <file> [--log <file>] -- <upstream-mcp-cmd> [args...]
 *   sentinel export [--log <file>] [--json <out.json>]
 *
 * The proxy speaks MCP to the agent (host) on stdio and to one upstream MCP
 * server it launches as a child. Every tools/call is gated by the policy and
 * written to the tamper-evident decision log before it is (or is not) forwarded.
 *
 * Fail-closed: a missing or invalid policy aborts startup; it never proxies with
 * no rules. The kill switch (SENTINEL_KILL=1 or a KILL file) denies everything.
 */

import { existsSync, writeFileSync } from "node:fs";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  type CallToolResult,
} from "@modelcontextprotocol/sdk/types.js";

import { loadPolicy } from "./policy-load.js";
import { handleToolCall } from "./proxy.js";
import { buildEvidence } from "./evidence.js";
import type { Call, Ctx } from "./policy.js";

const VERSION = "0.1.0";
const DEFAULT_LOG = "sentinel-decisions.jsonl";
const KILL_FILE = "KILL";

function usage(): void {
  process.stderr.write(
    `sentinel ${VERSION} — per-tool-call guardrail for AI agents (MCP proxy)\n\n` +
      `  sentinel --policy <file> [--log <file>] -- <upstream-mcp-cmd> [args...]\n` +
      `  sentinel export [--log <file>] [--json <out.json>]\n\n`,
  );
}

function getFlag(argv: string[], name: string): string | undefined {
  const i = argv.indexOf(name);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : undefined;
}

function isKilled(): boolean {
  return process.env.SENTINEL_KILL === "1" || existsSync(KILL_FILE);
}

function runExport(argv: string[]): void {
  const logPath = getFlag(argv, "--log") ?? DEFAULT_LOG;
  const pack = buildEvidence(logPath);
  process.stdout.write(pack.markdown);
  const jsonOut = getFlag(argv, "--json");
  if (jsonOut) {
    writeFileSync(jsonOut, JSON.stringify(pack.json, null, 2));
    process.stderr.write(`\n[sentinel] wrote JSON evidence to ${jsonOut}\n`);
  }
  if (!pack.integrity.ok) process.exitCode = 2;
}

async function runProxy(argv: string[]): Promise<void> {
  const policyPath = getFlag(argv, "--policy");
  if (!policyPath) {
    usage();
    throw new Error("missing --policy <file>");
  }
  const logPath = getFlag(argv, "--log") ?? DEFAULT_LOG;

  const sep = argv.indexOf("--");
  const upstreamCmd = sep >= 0 ? argv.slice(sep + 1) : [];
  if (upstreamCmd.length === 0) {
    usage();
    throw new Error("missing upstream command after `--`");
  }

  // Fail-closed: any policy problem aborts before we proxy anything.
  const policy = loadPolicy(policyPath);

  const ctx: Ctx = { now: Date.now(), killed: isKilled(), rate: new Map() };

  const upstream = new Client({ name: "sentinel-upstream", version: VERSION }, { capabilities: {} });
  const upstreamTransport = new StdioClientTransport({ command: upstreamCmd[0], args: upstreamCmd.slice(1) });
  await upstream.connect(upstreamTransport);
  process.stderr.write(`[sentinel] guarding ${upstreamCmd.join(" ")} with policy ${policyPath}\n`);

  const server = new Server({ name: "sentinel", version: VERSION }, { capabilities: { tools: {} } });

  server.setRequestHandler(ListToolsRequestSchema, async () => {
    return await upstream.listTools();
  });

  server.setRequestHandler(CallToolRequestSchema, async (req): Promise<CallToolResult> => {
    ctx.now = Date.now();
    ctx.killed = isKilled();
    const call: Call = {
      tool: req.params.name,
      args: (req.params.arguments ?? {}) as Record<string, unknown>,
    };

    const outcome = await handleToolCall(call, {
      policy,
      ctx,
      logPath,
      forward: async (c) => upstream.callTool({ name: c.tool, arguments: c.args as Record<string, unknown> }),
    });

    if (outcome.ok) {
      process.stderr.write(`[sentinel] allow  ${call.tool}\n`);
      return outcome.result as CallToolResult;
    }
    process.stderr.write(`[sentinel] block  ${call.tool} — ${outcome.error}\n`);
    return { content: [{ type: "text", text: outcome.error }], isError: true };
  });

  const serverTransport = new StdioServerTransport();
  await server.connect(serverTransport);
}

export async function main(argv: string[]): Promise<void> {
  if (argv.length === 0 || argv[0] === "--help" || argv[0] === "-h") {
    usage();
    return;
  }
  if (argv[0] === "export") {
    runExport(argv.slice(1));
    return;
  }
  await runProxy(argv);
}

main(process.argv.slice(2)).catch((err) => {
  process.stderr.write(`[sentinel] fatal: ${(err as Error).message}\n`);
  process.exit(1);
});
