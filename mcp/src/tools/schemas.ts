import { Severity } from '@devdigest/shared';
import { z } from 'zod';

// Shared flat input fields. `.describe()` texts are <= 60 chars (token economy, AC3).
export const repoField = z.string().min(3).max(200).describe('GitHub repo as owner/name');
export const prNumberField = z.number().int().min(1).describe('Pull request number');
export const minSeverityField = Severity.optional().describe('Lowest severity to include');

export const UUID_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
