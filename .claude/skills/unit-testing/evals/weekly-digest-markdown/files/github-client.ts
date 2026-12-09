export interface PullRequest {
  number: number;
  title: string;
  author: string;
  mergedAt: string;
  labels: string[];
}

interface RawPull {
  number: number;
  title: string;
  user: { login: string };
  merged_at: string | null;
  labels: { name: string }[];
}

export async function fetchMergedPulls(repo: string, since: string): Promise<PullRequest[]> {
  const res = await fetch(`https://api.github.com/repos/${repo}/pulls?state=closed&since=${since}`);
  if (!res.ok) {
    throw new Error(`GitHub responded ${res.status}`);
  }
  const data = (await res.json()) as RawPull[];
  return data
    .filter((p): p is RawPull & { merged_at: string } => p.merged_at !== null)
    .map((p) => ({
      number: p.number,
      title: p.title,
      author: p.user.login,
      mergedAt: p.merged_at,
      labels: p.labels.map((l) => l.name),
    }));
}
