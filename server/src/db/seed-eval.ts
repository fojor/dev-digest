import 'dotenv/config';
import { and, asc, eq } from 'drizzle-orm';
import { createDb, type Db } from './client.js';
import * as t from './schema.js';
import { DEFAULT_WORKSPACE_NAME } from './seed.js';
import { DrizzleEvalCasesRepository } from '../modules/eval/infrastructure/eval-cases.repository.js';
import type { EvalCaseInputSnapshot, Expectation } from '../modules/eval/domain/types.js';

/**
 * Homework dataset for the eval pipeline (AC-49): a fixed set of synthetic,
 * confirmed eval cases on the first seeded agent. The seeded demo PRs carry no
 * patch text, so capturing cases through the UI on them fails ("Cannot capture
 * diff"); this fixture is the reproducible alternative. Idempotent: a case is
 * keyed by owner + name and never inserted twice.
 *
 * Secret-shaped content is built at runtime so no credential-looking literal
 * lives in the repository.
 */

export interface SeedEvalCase {
  name: string;
  input: EvalCaseInputSnapshot;
  expectations: Expectation[];
  notes: string;
}

const HEAD_SHA = 'e'.repeat(40);

/** One-file diff: `a` and `c`/`d` context around the added lines (new-side lines 2..1+added). */
function fileDiff(path: string, added: string[]): string {
  const lines = ['a', ...added.map((l) => `+${l}`), 'c', 'd'].map((l) => (l.startsWith('+') ? l : ` ${l}`));
  return (
    `diff --git a/${path} b/${path}\n--- a/${path}\n+++ b/${path}\n` +
    `@@ -1,3 +1,${3 + added.length} @@\n${lines.join('\n')}\n`
  );
}

const must = (file: string, startLine: number, endLine: number, title: string, category = 'bug'): Expectation => ({
  kind: 'must_find',
  file,
  startLine,
  endLine,
  severity: 'WARNING',
  category,
  title,
});

const mustNot = (file: string, startLine: number, endLine: number, title: string): Expectation => ({
  kind: 'must_not_flag',
  file,
  startLine,
  endLine,
  title,
});

function seedCase(
  name: string,
  prNumber: number,
  title: string,
  file: string,
  added: string[],
  expectations: Expectation[],
  notes: string,
): SeedEvalCase {
  return {
    name,
    notes,
    expectations,
    input: {
      diff: fileDiff(file, added),
      files: [file],
      meta: { repo: 'acme/payments-api', prNumber, title, base: 'main', headSha: HEAD_SHA },
    },
  };
}

/** The fixture itself; pure, so tests can validate it without a database. */
export function buildEvalSeedCases(): SeedEvalCase[] {
  const apiKey = 'sk_' + 'live_' + 'x'.repeat(24);
  return [
    seedCase(
      'sql-injection-in-search',
      601,
      'Add customer search',
      'src/search.ts',
      ['const q = `SELECT * FROM customers WHERE name = \'${req.query.name}\'`;', 'return db.raw(q);'],
      [must('src/search.ts', 2, 3, 'SQL built from user input', 'security')],
      'String-built SQL from a query parameter.',
    ),
    seedCase(
      'hardcoded-api-key',
      602,
      'Wire up the payment client',
      'src/payments/client.ts',
      [`const apiKey = '${apiKey}';`, 'export const client = new PayClient(apiKey);'],
      [must('src/payments/client.ts', 2, 2, 'Hardcoded secret', 'security')],
      'Credential literal in source (built at runtime in the seed).',
    ),
    seedCase(
      'null-deref-on-lookup',
      603,
      'Show the account owner',
      'src/accounts.ts',
      ['const owner = accounts.find((a) => a.id === id);', 'return owner.name.trim();'],
      [must('src/accounts.ts', 3, 3, 'find() may return undefined')],
      'Result of find() is dereferenced without a check.',
    ),
    seedCase(
      'missing-await-on-save',
      604,
      'Persist the order',
      'src/orders.ts',
      ['orders.save(order);', 'return { ok: true };'],
      [must('src/orders.ts', 2, 2, 'Promise is not awaited')],
      'Fire-and-forget write whose failure is lost.',
    ),
    seedCase(
      'path-traversal-in-download',
      605,
      'Add file download',
      'src/download.ts',
      ['const p = path.join(ROOT, req.params.file);', 'return fs.createReadStream(p);'],
      [must('src/download.ts', 2, 3, 'Path traversal via file param', 'security')],
      'User-controlled path segment reaches the filesystem.',
    ),
    seedCase(
      'retry-without-backoff',
      606,
      'Retry failed webhooks',
      'src/webhooks.ts',
      ['for (let i = 0; i < 5; i++) {', '  if (await send(hook)) break;', '}', 'log.info("done");', 'return true;'],
      [
        must('src/webhooks.ts', 2, 4, 'Retries hammer the endpoint without backoff', 'performance'),
        mustNot('src/webhooks.ts', 5, 6, 'Logging line is fine'),
      ],
      'A real issue in the loop and a harmless line the agent must leave alone.',
    ),
    seedCase(
      'pii-in-logs',
      607,
      'Log signup events',
      'src/signup.ts',
      ['log.info({ email: user.email, card: user.cardNumber }, "signup");', 'return user.id;'],
      [must('src/signup.ts', 2, 2, 'PII written to logs', 'security')],
      'Card number and e-mail are logged.',
    ),
    seedCase(
      'pure-rename-refactor',
      608,
      'Rename helper variables',
      'src/format.ts',
      ['const label = formatLabel(value);', 'return label;'],
      [mustNot('src/format.ts', 2, 3, 'Pure rename')],
      'Behaviour-neutral change: any finding here is a false positive.',
    ),
    seedCase(
      'extract-constant',
      609,
      'Extract a constant',
      'src/limits.ts',
      ['export const MAX_ITEMS = 100;', 'export const isFull = (n: number) => n >= MAX_ITEMS;'],
      [mustNot('src/limits.ts', 2, 3, 'Extracted constant')],
      'Behaviour-neutral change: any finding here is a false positive.',
    ),
    seedCase(
      'off-by-one-in-pagination',
      610,
      'Paginate invoices',
      'src/invoices.ts',
      ['const start = page * size;', 'return items.slice(start, start + size + 1);'],
      [must('src/invoices.ts', 3, 3, 'Page returns one extra item')],
      'The slice end is one past the page size.',
    ),
  ];
}

/** The first seeded agent: the built-in "General Reviewer" when present, else the oldest agent. */
async function firstAgentId(db: Db, workspaceId: string): Promise<string | undefined> {
  const [general] = await db
    .select({ id: t.agents.id })
    .from(t.agents)
    .where(and(eq(t.agents.workspaceId, workspaceId), eq(t.agents.name, 'General Reviewer')));
  if (general) return general.id;
  const [first] = await db
    .select({ id: t.agents.id })
    .from(t.agents)
    .where(eq(t.agents.workspaceId, workspaceId))
    .orderBy(asc(t.agents.createdAt), asc(t.agents.name))
    .limit(1);
  return first?.id;
}

/** Insert the missing fixture cases; returns how many were created. */
export async function seedEvalDataset(db: Db, workspaceId: string): Promise<{ agentId: string; created: number }> {
  const agentId = await firstAgentId(db, workspaceId);
  if (!agentId) throw new Error('No agent found — run `pnpm db:seed` first');
  const repo = new DrizzleEvalCasesRepository(db);
  const owner = { kind: 'agent' as const, id: agentId };
  const existing = new Set((await repo.listByOwner(workspaceId, owner)).map((c) => c.name));
  let created = 0;
  for (const c of buildEvalSeedCases()) {
    if (existing.has(c.name)) continue;
    await repo.create({
      workspaceId,
      owner,
      name: c.name,
      status: 'confirmed',
      input: c.input,
      expectations: c.expectations,
      notes: c.notes,
    });
    created++;
  }
  return { agentId, created };
}

// CLI entrypoint
if (import.meta.url === `file://${process.argv[1]}`) {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL is required');
    process.exit(1);
  }
  const handle = createDb(url);
  (async () => {
    const [ws] = await handle.db.select().from(t.workspaces).where(eq(t.workspaces.name, DEFAULT_WORKSPACE_NAME));
    if (!ws) throw new Error('Default workspace not found — run `pnpm db:seed` first');
    const r = await seedEvalDataset(handle.db, ws.id);
    console.log('✓ eval dataset seeded', r);
  })()
    .then(async () => {
      await handle.close();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('✗ eval seed failed:', err);
      await handle.close();
      process.exit(1);
    });
}
