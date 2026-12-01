import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';

/** One text content item with compact JSON (no indentation). */
export function ok(data: unknown): CallToolResult {
  return { content: [{ type: 'text', text: JSON.stringify(data) }] };
}

/** Error result: plain text, "<what happened>. Next: <step>.". */
export function fail(message: string): CallToolResult {
  return { isError: true, content: [{ type: 'text', text: message }] };
}
