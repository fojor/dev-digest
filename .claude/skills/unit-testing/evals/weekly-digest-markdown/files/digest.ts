import { randomUUID } from 'node:crypto';
import { fetchMergedPulls, type PullRequest } from './github-client';
import { slugify } from './slugify';

export interface Digest {
  id: string;
  repo: string;
  generatedAt: string;
  markdown: string;
  sections: Record<string, number>;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export async function buildWeeklyDigest(repo: string): Promise<Digest> {
  const since = new Date(Date.now() - 7 * DAY_MS).toISOString();
  const pulls = await fetchMergedPulls(repo, since);
  const generatedAt = new Date().toISOString();

  const groups = new Map<string, PullRequest[]>();
  for (const pr of pulls) {
    const label = pr.labels[0] ?? 'other';
    const list = groups.get(label) ?? [];
    list.push(pr);
    groups.set(label, list);
  }

  const lines = [`# Weekly digest — ${repo}`, `_Generated ${generatedAt}_`, ''];
  const sections: Record<string, number> = {};

  if (pulls.length === 0) {
    lines.push('_No merged pull requests this week._');
  }

  for (const label of [...groups.keys()].sort()) {
    const list = groups.get(label)!;
    sections[label] = list.length;
    lines.push(`## ${label} {#${slugify(label)}}`);
    for (const pr of list.sort((a, b) => a.mergedAt.localeCompare(b.mergedAt))) {
      lines.push(`- #${pr.number} ${pr.title} (@${pr.author})`);
    }
    lines.push('');
  }

  return { id: randomUUID(), repo, generatedAt, markdown: lines.join('\n'), sections };
}
