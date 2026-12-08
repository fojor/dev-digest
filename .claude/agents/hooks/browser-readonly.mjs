#!/usr/bin/env node
// PreToolUse hook for the built-in browser tools (mcp__Claude_Browser__*) of an agent that may only LOOK at
// the running DevDigest UI (spec-creator): `node browser-readonly.mjs`.
//   navigate → only http(s)://localhost | 127.0.0.1 | [::1] (any port), or "back" / "forward"
//   computer → only actions that change nothing: screenshot, zoom, scroll, scroll_to, hover, wait
//   any other browser tool reaching this hook → deny (read-only tools such as read_page are not matched here)
// Clicks, typing and keys are denied: on a live local stack a click can start a review run, delete a repo
// or spend LLM tokens. The agent asks the user for a screenshot of a state it cannot reach by URL.
// Fails CLOSED: unparseable input, an unknown tool or a bad URL → deny.
// Run the table: node --test '.claude/agents/hooks/test/*.test.mjs'
import process from 'node:process';
import { deny, readStdinJson, isMain } from './readonly-bash.mjs';

export const READ_ONLY_ACTIONS = ['screenshot', 'zoom', 'scroll', 'scroll_to', 'hover', 'wait'];
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

/** Returns a reason when the browser call is not read-only on a local host, otherwise null. */
export function checkBrowserCall(toolName, toolInput) {
  const tool = String(toolName ?? '').replace(/^mcp__(?:remote-devices__)?Claude_Browser__/, '');
  const input = toolInput ?? {};
  if (tool === 'navigate') {
    const raw = String(input.url ?? '').trim();
    if (raw === 'back' || raw === 'forward') return null;
    let url;
    try {
      url = new URL(/^[a-z]+:\/\//i.test(raw) ? raw : `http://${raw}`);
    } catch {
      return `'${raw}' is not a URL`;
    }
    if (!['http:', 'https:'].includes(url.protocol)) return `${url.protocol} URLs are not allowed`;
    if (!LOCAL_HOSTS.includes(url.hostname)) return `${url.hostname} is not the local DevDigest stack`;
    return null;
  }
  if (tool === 'computer') {
    const action = String(input.action ?? '');
    if (READ_ONLY_ACTIONS.includes(action)) return null;
    return `the '${action}' action can change the page or its data`;
  }
  return `${tool || 'this tool'} is not allowed`;
}

if (isMain(import.meta.url)) {
  const msg = (reason) => `spec-creator may only look at the local UI (localhost, no clicks or typing): ${reason}. `
    + 'Ask the user for a screenshot of that state instead.';
  try {
    const input = await readStdinJson();
    const reason = checkBrowserCall(input.tool_name, input.tool_input);
    if (reason) deny(msg(reason));
  } catch {
    deny(msg('the hook could not parse the tool call'));
  }
  process.exit(0);
}
