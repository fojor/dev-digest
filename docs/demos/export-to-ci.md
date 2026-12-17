# Demo: export a review agent to CI (export-to-ci)

Scenario for the `demo-video` skill (`/demo-video` on branch `export-to-ci`, or
`/demo-video docs/demos/export-to-ci.md`). Each `## Video N` section becomes one file in
`demo/export-to-ci/` (git-ignored): `0N-<name>.mp4`. Lines starting `Caption:` appear on screen.
Steps marked **(changes data)** change the dev DB. The `**Status:**` line under each video is
written by the skill (`scripts/mark.mjs`); a video marked ✅ is skipped unless you ask to re-record it.

Source: [docs/features/ci-export/spec.md](../features/ci-export/spec.md) (screens in `design/6…10`).

Common setup: the branch stack runs on **:3100 (client) / :3101 (API)** against the main dev DB
`devdigest` (migration 0022 applied), next to the main checkout's stack on :3000/:3001.
1440×900, dark theme. Agent **API Contract Reviewer** (`a41a8fb8-6ece-4606-89db-383a92533659`,
4 skills, `deepseek/deepseek-v4-flash` on OpenRouter), target repo **`fojor/crm`** (private).
Target length: 1–2 min per video.

**Note (not filmable):** what happens on GitHub between Video 1 and Video 2 — merging the export PR,
adding the `OPENROUTER_API_KEY` Actions secret, the `devdigest-review` job on a test PR and the review
it posts — happens in the user's browser on github.com (private repo, needs their login). Record it
separately if the course needs it.

**Not filmed:** "Copy files as a zip" (downloads a file, nothing to see), Settings → API keys,
configuring branch protection on GitHub.

---

## Video 1 — Export to CI: from an agent to a PR with a GitHub Actions workflow

**Status:** ✅ recorded 2026-12-16 · [01-export-to-ci.mp4](../../demo/export-to-ci/01-export-to-ci.mp4) · 103 s

**Preconditions:** `fojor/crm` is imported; API Contract Reviewer has no CI installation; no open PR
from branch `devdigest/ci` in `fojor/crm`; the server's GitHub token can write contents **and workflow
files** in `fojor/crm` (else Install shows the missing permission — AC15).
**Changes data:** creates branch `devdigest/ci` and PR "Add DevDigest CI review" in `fojor/crm` on
GitHub; writes one `ci_installations` row (state "PR open").

1. Open `/agents/a41a8fb8-6ece-4606-89db-383a92533659?tab=ci`. Hold on the **CI** tab.
   Caption: Агент налаштований у студії — тепер нехай він сам рев'юїть кожен PR у CI
2. Point at **Fail CI on** ("Block on critical").
   Caption: Fail CI on — з якого рівня знахідок CI-перевірка падає
3. Click **Add to CI**. The "Export to CI" dialog opens on **Target**: GitHub Actions is preselected.
   Caption: Чотири кроки: Target → Preview → Configure → Install
4. Pick **fojor/crm** in **Target repository**, click **Continue**.
   Caption: Цільовий репозиторій — один з імпортованих у DevDigest
5. On **Preview**, click `.devdigest/agents/api-contract-reviewer.yaml`, then a skill file.
   Caption: Маніфест агента і його скіли — версійована конфігурація, як у студії
6. Click `.devdigest/runner/index.js` (version and size only), then `.github/workflows/devdigest-review.yml`.
   Caption: Раннер вбудовано в репо, workflow можна редагувати
7. Change the trigger `pull_request:` to `pull_request_target:` in the workflow; hold on the red line error.
   Caption: Небезпечний тригер? Continue блокується з номером рядка і правилом
8. Restore the original workflow, click **Continue**.
   Caption: Лише pull_request, права contents: read і pull-requests: write
9. On **Configure**, click **pull_request:reopened**; the banner "Replace your manual edits…" appears; click **Replace**.
   Caption: Ручні правки workflow не губляться мовчки — студія питає
10. Hold on **Secrets expected**, **Post results as** (GitHub review) and the required check name.
    Caption: Ключ OpenRouter — лише в Actions secrets; блок мерджу — через required check
11. Click **Continue**, keep **Open a PR with these files**, click **Install** **(changes data)**.
    Caption: DevDigest відкриває PR у fojor/crm — у main напряму нічого не пише
12. Hold on the success state with **View pull request**, close the dialog; the CI tab lists `fojor/crm` as **PR open**.
    Caption: Інсталяція з'явилась на вкладці CI: «PR open», експортована версія агента

## Video 2 — CI Runs: every CI review in the studio

**Status:** ✅ recorded 2026-12-16 · [02-ci-runs.mp4](../../demo/export-to-ci/02-ci-runs.mp4) · 35 s

**Preconditions:** after Video 1 the user, on GitHub: merges "Add DevDigest CI review" in `fojor/crm`,
adds the `OPENROUTER_API_KEY` Actions secret, opens a test PR in `fojor/crm` (same repo, not a fork)
that changes a public contract (e.g. renames a response field), and the `devdigest-review` job has
finished (with findings).
**Changes data:** the **Refresh** sync writes `ci_runs` rows fetched from GitHub; the installation
becomes **Active**.

1. Open `/ci-runs` via the sidebar **CI Runs** link.
   Caption: CI Runs — рев'ю, що виконались у CI, а не локально
2. Click **Refresh** **(changes data)**; the run from `fojor/crm` is listed (auto-refresh may already have fetched it).
   Caption: Студія сама забирає результати з GitHub — auto-refresh або кнопка Refresh
3. Hold on the row: repository, PR, agent, verdict, findings, cost, duration, status.
   Caption: Вердикт, знахідки, вартість і тривалість — для аудиту CI-рев'ю
4. Hover **View job**.
   Caption: Посилання веде на конкретний GitHub Actions job
5. Open the agent's **CI** tab (`/agents/a41a8fb8-6ece-4606-89db-383a92533659?tab=ci`).
   Caption: На вкладці агента — «Active in 1 repos» і історія його CI-запусків
6. Hold on **Recent CI runs**.
   Caption: Результат прийнято лише від CI цього репо, PR і коміту

## Video 3 — Outdated installation and Update CI config

**Status:** ✅ recorded 2026-12-16 · [03-update-ci-config.mp4](../../demo/export-to-ci/03-update-ci-config.mp4) · 50 s

**Preconditions:** Video 2 done — `fojor/crm` installation is **Active**; no open PR from `devdigest/ci`.
**Changes data:** sets API Contract Reviewer's Fail CI on to "Block on warning or critical"; updates
branch `devdigest/ci` and opens a new export PR in `fojor/crm`; installation goes back to "PR open".

**Off camera:** Fail CI on was switched to "Block on warning or critical" before the recording (a
first attempt failed right after that switch, and a reverted policy would still bump the version), so
the video opens on the already outdated installation.

1. Open `/agents/a41a8fb8-6ece-4606-89db-383a92533659?tab=ci`; point at **Fail CI on** ("Block on warning or critical").
   Caption: Fail CI on змінено на «warning or critical» — агент тепер версії v3
2. Hold on the installation row: **Outdated — exported v2, current v3**.
   Caption: Студія бачить, що в CI стара конфігурація: Outdated — exported v2
3. Click **Update CI config**; the wizard opens with `fojor/crm` and the stored choices.
   Caption: Той самий майстер — репо і налаштування вже підставлені
4. **Continue** to **Preview**, click `.devdigest/agents/api-contract-reviewer.yaml`.
   Caption: Маніфест з новою версією агента і політикою Fail CI on
5. **Continue** through **Configure** to **Install**, click **Install** **(changes data)**.
   Caption: Новий PR з оновленим маніфестом — main знову не чіпаємо
6. Click **Done**; the row shows **PR open · exported v3**.
   Caption: Після мерджу CI рев'юїть з новою політикою
