import type { CiTriggerName, PostAs } from './types.js';

/** Required-check name (AC46): the job `name:` below. One constant for UI and generator. */
export const CI_CHECK_NAME = 'devdigest-review';
export const WORKFLOW_FILE = 'devdigest-review.yml';
export const WORKFLOW_PATH = `.github/workflows/${WORKFLOW_FILE}`;
export const RESULT_ARTIFACT_NAME = 'devdigest-result';
export const RESULT_FILE_NAME = 'devdigest-result.json';
export const EXPORT_BRANCH = 'devdigest/ci';

export const SKIP_FORK_LINE = 'DevDigest review skipped: secrets are not available to fork PRs';
export const SKIP_NOT_INSTALLED_LINE = 'DevDigest review skipped: not installed on the base branch yet';

/**
 * External actions, pinned to full commit SHAs (AC22). The SHAs were entered
 * from the release tags named in `tag`; re-resolve them when bumping a tag.
 */
export const PINNED_ACTIONS = {
  checkout: { name: 'actions/checkout', sha: '11bd71901bbe5b1630ceea73d27597364c9af683', tag: 'v4.2.2' },
  setupNode: { name: 'actions/setup-node', sha: '39370e3970a6d050c480ffad4ff0ed4d3fdee5af', tag: 'v4.1.0' },
  uploadArtifact: {
    name: 'actions/upload-artifact',
    sha: 'b4b15b8c7c6ac21ea08fcf65892d2ee8f75cf882',
    tag: 'v4.4.3',
  },
} as const;

/**
 * AC21: a PR whose head lives in another repository (a fork PR). Compares the head repo with the
 * workflow's repo instead of the head repo's `fork` flag, which is true for EVERY PR when the
 * target repo is itself a fork. A deleted head repo (null) also counts as foreign.
 */
export const FOREIGN_HEAD_IF = 'github.event.pull_request.head.repo.full_name != github.repository';
export const SAME_REPO_IF = 'github.event.pull_request.head.repo.full_name == github.repository';

const TRIGGER_ORDER: CiTriggerName[] = ['opened', 'synchronize', 'reopened'];

function uses(a: { name: string; sha: string; tag: string }): string {
  return `${a.name}@${a.sha} # ${a.tag}`;
}

/**
 * The generated workflow. No `${{ }}` appears inside a `run:` script (NFR2):
 * expressions are used only in `if:`, `with.ref`, `concurrency` and step `env`.
 */
export function renderWorkflow(input: { triggers: CiTriggerName[]; postAs: PostAs }): string {
  const types = TRIGGER_ORDER.filter((t) => input.triggers.includes(t));
  const prWrite = input.postAs === 'none' ? 'read' : 'write';
  const runGuard = `${SAME_REPO_IF} && steps.installed.outputs.ok == 'true'`;
  const lines = [
    'name: DevDigest review',
    '',
    'on:',
    '  pull_request:',
    `    types: [${types.join(', ')}]`,
    '',
    'permissions:',
    '  contents: read',
    `  pull-requests: ${prWrite}`,
    '',
    'concurrency:',
    '  group: devdigest-review-${{ github.event.pull_request.number }}',
    '  cancel-in-progress: true',
    '',
    'jobs:',
    '  review:',
    `    name: ${CI_CHECK_NAME}`,
    '    runs-on: ubuntu-latest',
    '    timeout-minutes: 15',
    '    steps:',
    '      - name: Skip fork pull requests',
    `        if: ${FOREIGN_HEAD_IF}`,
    // Double-quoted scalar: the log line contains ": ", invalid in a plain scalar.
    `        run: "echo '${SKIP_FORK_LINE}'"`,
    '      - name: Check out the base branch',
    `        if: ${SAME_REPO_IF}`,
    `        uses: ${uses(PINNED_ACTIONS.checkout)}`,
    '        with:',
    '          ref: ${{ github.event.pull_request.base.sha }}',
    '          persist-credentials: false',
    '      - name: Check the runner is installed',
    '        id: installed',
    `        if: ${SAME_REPO_IF}`,
    '        run: |',
    '          if [ -f .devdigest/runner/index.js ]; then',
    '            echo "ok=true" >> "$GITHUB_OUTPUT"',
    '          else',
    `            echo "${SKIP_NOT_INSTALLED_LINE}"`,
    '            echo "ok=false" >> "$GITHUB_OUTPUT"',
    '          fi',
    '      - name: Set up Node',
    `        if: ${runGuard}`,
    `        uses: ${uses(PINNED_ACTIONS.setupNode)}`,
    '        with:',
    "          node-version: '22'",
    '      - name: Run the DevDigest review',
    '        id: review',
    `        if: ${runGuard}`,
    '        run: node .devdigest/runner/index.js',
    '        env:',
    '          OPENROUTER_API_KEY: ${{ secrets.OPENROUTER_API_KEY }}',
    '          GITHUB_TOKEN: ${{ github.token }}',
    `          DEVDIGEST_POST_AS: ${input.postAs}`,
    '      - name: Upload the result',
    "        if: always() && steps.review.outcome != 'skipped'",
    `        uses: ${uses(PINNED_ACTIONS.uploadArtifact)}`,
    '        with:',
    `          name: ${RESULT_ARTIFACT_NAME}`,
    `          path: ${RESULT_FILE_NAME}`,
    '          if-no-files-found: ignore',
    '          retention-days: 30',
    '',
  ];
  return lines.join('\n');
}
