import { describe, expect, it } from 'vitest';
import { ConfigInvalid, loadConfig } from '../src/config.js';

describe('loadConfig', () => {
  it('uses defaults', () => {
    const c = loadConfig({});
    expect(c.apiBaseUrl.href).toBe('http://127.0.0.1:3001/');
    expect(c.runTimeoutMs).toBe(900_000);
  });

  it.each(['http://localhost:3001', 'http://127.0.0.1:4000', 'http://[::1]:3001'])('accepts loopback %s', (u) => {
    expect(loadConfig({ DEVDIGEST_API_URL: u }).apiBaseUrl.hostname).toBeTruthy();
  });

  it.each(['http://example.com:3001', 'http://192.168.1.5:3001', 'http://0.0.0.0:3001', 'not a url', 'ftp://127.0.0.1'])(
    'rejects %s',
    (u) => {
      expect(() => loadConfig({ DEVDIGEST_API_URL: u })).toThrow(ConfigInvalid);
    },
  );

  it('bounds the run timeout to 60000..3600000', () => {
    expect(loadConfig({ DEVDIGEST_MCP_RUN_TIMEOUT_MS: '60000' }).runTimeoutMs).toBe(60_000);
    expect(loadConfig({ DEVDIGEST_MCP_RUN_TIMEOUT_MS: '3600000' }).runTimeoutMs).toBe(3_600_000);
    for (const bad of ['59999', '3600001', 'abc', '1.5']) {
      expect(() => loadConfig({ DEVDIGEST_MCP_RUN_TIMEOUT_MS: bad })).toThrow(ConfigInvalid);
    }
  });
});
