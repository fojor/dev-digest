import type { YamlCodec } from './ports.js';
import type { WorkflowCheckResult, WorkflowIssue } from './types.js';

const FORBIDDEN_TRIGGERS = new Set(['pull_request_target', 'issue_comment', 'workflow_run']);
/** Scopes the token may carry, with the highest level allowed. */
const ALLOWED_SCOPES: Record<string, 'read' | 'write'> = {
  contents: 'read',
  'pull-requests': 'write',
};

type LineOf = (path: (string | number)[]) => number;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** A `uses:` value is pinned iff it ends in a 40-hex SHA or is a local path. */
export function isPinnedUse(value: string): boolean {
  return /@[0-9a-f]{40}$/.test(value) || value.startsWith('./');
}

function triggerNames(on: unknown): { name: string; path: (string | number)[] }[] {
  if (typeof on === 'string') return [{ name: on, path: ['on'] }];
  if (Array.isArray(on)) {
    return on.flatMap((v, i) => (typeof v === 'string' ? [{ name: v, path: ['on', i] }] : []));
  }
  if (isRecord(on)) return Object.keys(on).map((k) => ({ name: k, path: ['on', k] }));
  return [];
}

function checkPermissions(
  perms: unknown,
  path: (string | number)[],
  lineOf: LineOf,
  errors: WorkflowIssue[],
): void {
  if (typeof perms === 'string') {
    // `read-all` / `write-all` reach every scope.
    errors.push({ line: lineOf(path), rule: 'permission_too_broad' });
    return;
  }
  if (!isRecord(perms)) return;
  for (const [scope, level] of Object.entries(perms)) {
    if (level === 'none') continue;
    const max = ALLOWED_SCOPES[scope];
    const ok = max === 'write' ? level === 'read' || level === 'write' : max === 'read' && level === 'read';
    if (!ok) errors.push({ line: lineOf([...path, scope]), rule: 'permission_too_broad' });
  }
}

/** Safety rules for a parsed workflow (AC7 errors, AC45 warnings). */
export function checkWorkflow(doc: { value: unknown; lineOf: LineOf }): WorkflowCheckResult {
  const errors: WorkflowIssue[] = [];
  const warnings: WorkflowIssue[] = [];
  const root = doc.value;
  if (!isRecord(root)) {
    errors.push({ line: 1, rule: 'invalid_yaml' });
    return { errors, warnings };
  }

  for (const t of triggerNames(root.on)) {
    if (FORBIDDEN_TRIGGERS.has(t.name)) {
      errors.push({ line: doc.lineOf(t.path), rule: 'forbidden_trigger' });
    }
  }

  if (root.permissions === undefined) {
    // Without it the token may default to write-all.
    errors.push({ line: 1, rule: 'permissions_missing' });
  } else {
    checkPermissions(root.permissions, ['permissions'], doc.lineOf, errors);
  }

  const jobs = isRecord(root.jobs) ? root.jobs : {};
  for (const [jobId, job] of Object.entries(jobs)) {
    if (!isRecord(job)) continue;
    if (job.permissions !== undefined) {
      checkPermissions(job.permissions, ['jobs', jobId, 'permissions'], doc.lineOf, errors);
    }
    if (typeof job.uses === 'string' && !isPinnedUse(job.uses)) {
      warnings.push({ line: doc.lineOf(['jobs', jobId, 'uses']), rule: 'unpinned_action' });
    }
    const steps = Array.isArray(job.steps) ? job.steps : [];
    steps.forEach((step, i) => {
      if (isRecord(step) && typeof step.uses === 'string' && !isPinnedUse(step.uses)) {
        warnings.push({ line: doc.lineOf(['jobs', jobId, 'steps', i, 'uses']), rule: 'unpinned_action' });
      }
    });
  }
  return { errors, warnings };
}

/** Parse + check; invalid YAML becomes an `invalid_yaml` error with its line. */
export function checkWorkflowText(text: string, yaml: YamlCodec): WorkflowCheckResult {
  const parsed = yaml.parseWithLines(text);
  if (!parsed.ok) return { errors: [{ line: parsed.line, rule: 'invalid_yaml' }], warnings: [] };
  return checkWorkflow(parsed);
}
