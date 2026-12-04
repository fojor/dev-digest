import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import pkg from '../package.json' with { type: 'json' };
import { INSTRUCTIONS } from './instructions.js';
import { getBlastRadius } from './tools/get-blast-radius.js';
import { getConventions } from './tools/get-conventions.js';
import { getFindings } from './tools/get-findings.js';
import { listAgents } from './tools/list-agents.js';
import { runAgentOnPr } from './tools/run-agent-on-pr.js';
import { registerTool, type ToolDeps } from './tools/types.js';

/** Registers the five tools in a fixed order (the order is part of the contract, AC1). */
export function createServer(deps: ToolDeps): McpServer {
  const server = new McpServer({ name: 'devdigest', version: pkg.version }, { instructions: INSTRUCTIONS });
  registerTool(server, listAgents, deps);
  registerTool(server, runAgentOnPr, deps);
  registerTool(server, getFindings, deps);
  registerTool(server, getConventions, deps);
  registerTool(server, getBlastRadius, deps);
  return server;
}
