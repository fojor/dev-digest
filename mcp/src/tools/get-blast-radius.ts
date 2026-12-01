import { z } from 'zod';
import { ToolFailure, toToolError } from '../errors.js';
import { fail } from '../format/result.js';
import { prNumberField, repoField } from './schemas.js';
import { READ_ONLY, type ToolDefinition } from './types.js';

// Input matches the future getBlastRadius(repoId, changedFiles) facade. No I/O at all.
const inputSchema = {
  repo: repoField,
  pr_number: prNumberField.optional(),
  changed_files: z.array(z.string()).max(200).optional().describe('Changed file paths'),
};

export const getBlastRadius: ToolDefinition<typeof inputSchema> = {
  name: 'get_blast_radius',
  description: 'PR blast radius (impact map of changed files) — not implemented yet; always returns an error.',
  inputSchema,
  annotations: READ_ONLY,
  // isError on purpose: an empty success would read as "no downstream impact".
  handler: (deps) => () => Promise.resolve(fail(toToolError(new ToolFailure({ kind: 'blast_radius' }), { baseUrl: deps.api.baseUrl }))),
};
