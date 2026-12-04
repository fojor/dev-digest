import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const here = (p: string): string => fileURLToPath(new URL(p, import.meta.url));

// Both aliases keep CI independent of server/node_modules: the contracts are read from the
// server's vendor copy, and every zod import (ours and the contracts') resolves to one instance.
export default defineConfig({
  resolve: {
    alias: [
      { find: /^@devdigest\/shared$/, replacement: here('../server/src/vendor/shared/index.ts') },
      { find: /^zod$/, replacement: here('./node_modules/zod') },
    ],
  },
  test: {
    include: ['test/**/*.test.ts'],
  },
});
