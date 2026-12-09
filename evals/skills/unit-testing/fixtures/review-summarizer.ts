export interface CompletionRequest {
  model: string;
  system: string;
  prompt: string;
}

export interface CompletionResult {
  text: string;
  tokensIn: number;
  tokensOut: number;
}

export interface LLMProvider {
  complete(req: CompletionRequest): Promise<CompletionResult>;
}

export type Severity = 'low' | 'medium' | 'high';

export interface Finding {
  file: string;
  line: number;
  severity: Severity;
  message: string;
}

export interface ReviewSummary {
  findings: Finding[];
  highCount: number;
  model: string;
  reviewedAt: string;
}

const SEVERITIES: Severity[] = ['low', 'medium', 'high'];

export class ReviewParseError extends Error {}

function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = fenced ? fenced[1] : text;
  try {
    return JSON.parse(raw);
  } catch {
    throw new ReviewParseError('LLM output is not valid JSON');
  }
}

function toFinding(item: unknown): Finding | null {
  if (typeof item !== 'object' || item === null) return null;
  const r = item as Record<string, unknown>;
  if (typeof r.file !== 'string' || typeof r.message !== 'string') return null;
  if (typeof r.line !== 'number' || !Number.isInteger(r.line) || r.line < 1) return null;
  if (!SEVERITIES.includes(r.severity as Severity)) return null;
  return { file: r.file, line: r.line, severity: r.severity as Severity, message: r.message };
}

export async function summarizeReview(
  provider: LLMProvider,
  diff: string,
  model = 'gpt-4o-mini',
): Promise<ReviewSummary> {
  if (!diff.trim()) {
    return { findings: [], highCount: 0, model, reviewedAt: new Date().toISOString() };
  }
  const result = await provider.complete({
    model,
    system: 'You are a code reviewer. Reply with JSON: {"findings":[{file,line,severity,message}]}',
    prompt: diff,
  });
  const parsed = extractJson(result.text);
  const list = (parsed as { findings?: unknown }).findings;
  if (!Array.isArray(list)) {
    throw new ReviewParseError('missing findings array');
  }
  const findings = list.map(toFinding).filter((f): f is Finding => f !== null);
  findings.sort((a, b) => SEVERITIES.indexOf(b.severity) - SEVERITIES.indexOf(a.severity));
  return {
    findings,
    highCount: findings.filter((f) => f.severity === 'high').length,
    model,
    reviewedAt: new Date().toISOString(),
  };
}
