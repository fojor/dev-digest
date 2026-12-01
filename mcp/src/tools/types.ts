import type { McpServer, ToolCallback } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ToolAnnotations } from '@modelcontextprotocol/sdk/types.js';
import type { z } from 'zod';
import type { ApiClient } from '../api/client.js';
import type { Resolver } from '../api/resolve.js';
import type { Config } from '../config.js';
import type { Logger } from '../log.js';

/** The narrow dependency bag every handler gets; built only in index.ts (tests use fakes). */
export interface ToolDeps {
  api: ApiClient;
  resolver: Resolver;
  now: () => number;
  sleep: (ms: number, signal: AbortSignal) => Promise<void>;
  config: Config;
  log: Logger;
}

export interface ToolDefinition<Shape extends z.ZodRawShape> {
  name: string;
  /** One sentence, <= 200 chars, keyword-first. */
  description: string;
  inputSchema: Shape;
  annotations: ToolAnnotations;
  handler: (deps: ToolDeps) => ToolCallback<Shape>;
}

export const READ_ONLY: ToolAnnotations = { readOnlyHint: true, openWorldHint: false };

export function registerTool<Shape extends z.ZodRawShape>(
  server: McpServer,
  tool: ToolDefinition<Shape>,
  deps: ToolDeps,
): void {
  server.registerTool(
    tool.name,
    { description: tool.description, inputSchema: tool.inputSchema, annotations: tool.annotations },
    tool.handler(deps),
  );
}
