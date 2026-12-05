# Demo: Project Context (lab-05, feature `project-context`)

Scenario for the `demo-video` skill (`/demo-video` on branch `lab-05`, or
`/demo-video docs/demos/lab-05.md`). Each `## Video N` section becomes one file in
`demo/lab-05/` (git-ignored): `0N-<name>.mp4`. Lines starting `Caption:` appear on screen.
Steps marked **(changes data)** change the dev DB or the clone's working copy. The `**Status:**`
line under each video is written by the skill (`scripts/mark.mjs`); a video marked ✅ is skipped
unless you ask to re-record it.

Common setup: stack running (`./scripts/dev.sh`), 1440×900, dark theme.

---

Videos 1–4 show the Project Context feature (`docs/features/project-context/spec.md`) on repo
`fojor/crm` (repo id `4e35c4b1-5585-4446-8b62-abd4f3953eaa`, cloned, branch `main`, 6 Markdown
documents before Video 1). They build on each other — record them in order: the document created
in Video 1 is attached in Video 3 and shows up as skipped in Video 4; the skill attachment from
Video 2 is the inherited row in Video 3. Repo `fojor/crm` selected. Captions are in Ukrainian (user choice, 2026-12-04).

Spec → steps: page, tree, types, tokens, preview, Used by, footer (AC1–AC8, V1.1–V1.4) · roots
(AC9–AC10, V1.5) · create / upload / replace confirm / uncommitted badge (AC12–AC16, V1.6–V1.10) ·
skill Context tab, Serializes as (AC25–AC27, V2) · agent Context tab: attach, inherited "via",
order, filter, preview, total, 20 000 warning (AC17–AC24, AC39, V3) · run trace: Specs read,
tokens, origin, skipped, prompt block (AC29–AC36, V4).

## Video 1 — Project Context: the repo's own rules, in one place

**Status:** ✅ recorded 2026-12-04 · [01-project-context-page.mp4](../../demo/lab-05/01-project-context-page.mp4) · 90 s

**Preconditions:** `fojor/crm` cloned and selected; its context roots are the default `**/*.md`
(6 documents: `PROJECT_SPEC.md`, `README.md`, 4 under `docs/`); no `docs/specs/` folder yet; a
fixture `demo/lab-05/assets/release-checklist.md` (written while compiling the steps).
**Changes data:** writes two untracked files into the clone's working copy —
`docs/specs/review-rules.md` and `docs/specs/release-checklist.md` (no DB rows, nothing
committed; delete them by hand afterwards if you want the clone clean).
**Not filmed:** saving changed roots (AC11 error path) — the dialog is opened and cancelled.

1. Open `/repos/4e35c4b1-5585-4446-8b62-abd4f3953eaa/context`.
   Caption: Project Context — усі Markdown-документи репозиторію, знайдені автоматично
2. Hold on the tree: **(repository root)** and **docs**, each row with a type badge
   (**Other**, **Docs**) and its size in tokens; the footer "6 documents · last scan …".
   Caption: Згруповані за папками, з типом specs / docs / insights і розміром у токенах
3. Click `PROJECT_SPEC.md`. The preview shows the rendered Markdown with the path as title,
   "12,236 tokens · Used by 0 agents · 0 skills".
   Caption: Переглядайте документ і бачте, скільки він коштує в промпті й хто його використовує
4. Click `README.md`.
   Caption: Markdown рендериться безпечно — без сирого HTML і скриптів
5. Click **Edit roots**. Hold on the **Context roots** dialog with the pattern `**/*.md`
   and the hint about `.git/` and `node_modules/`. Click **Cancel**.
   Caption: Де шукати — налаштовується для кожного репозиторію glob-шаблонами
6. Click **New document**. Type folder `docs/specs`, file name `review-rules.md` and a short
   rule ("Sentry tracesSampleRate must stay ≤ 0.2 in production; never send PII").
   Caption: Бракує правила? Напишіть його тут, не виходячи з DevDigest
7. Click **Create** **(changes data)**. `docs/specs` appears in the tree with
   `review-rules.md` and the **uncommitted** badge.
   Caption: Файл з'являється у робочій копії — DevDigest нічого не комітить за вас
8. Select `review-rules.md`. Hold on the badge and the hint "Not visible to reviews until it is
   committed and part of the PR's branch".
   Caption: Рев'ю читає гілку PR, тому незакомічене правило чітко позначене
9. Click **New document** again with the same folder and name, click **Create**. The dialog
   asks "A file with this path already exists — replace it?". Click **Cancel**.
   Caption: Нічого не перезаписується без підтвердження
10. Click **Upload**, folder `docs/specs`, choose `release-checklist.md`, click **Upload**
    **(changes data)**. The row says "release-checklist.md — uploaded"; click **Close**.
    Caption: Або завантажте готові .md-файли — до 1 МБ кожен
11. Hold on the tree and the footer "8 documents".
    Caption: Два нові правила — готові до прикріплення, щойно їх закомітять

## Video 2 — A skill brings its own project docs

**Status:** ✅ recorded 2026-12-04 · [02-skill-context.mp4](../../demo/lab-05/02-skill-context.mp4) · 38 s

**Preconditions:** skill `boundary-cases` exists, is enabled, has no project docs for `fojor/crm`;
it is linked and enabled on **Test Quality Reviewer**; repo `fojor/crm` selected.
**Changes data:** attaches `docs/deployment-coolify.md` to skill `boundary-cases` for `fojor/crm`.

1. Open `/skills`. Click `boundary-cases`.
   Caption: Скіли — спільні набори правил, і тепер вони можуть нести документи проєкту
2. Click the **Context** tab. Hold on **Project context to use**, the hint "Any agent using this
   skill inherits these documents." and "0 attached".
   Caption: Кожен агент із цим скілом успадкує те, що ви тут прикріпите
3. Tick `docs/deployment-coolify.md` **(changes data)**. The counter becomes "1 attached".
   Caption: Прикріпіть документ один раз — його отримає кожен агент із цим скілом
4. Hold on **Serializes as**: `## Project specifications` with the attached path.
   Caption: Serializes as — точний список, який скіл додає до промпту

## Video 3 — Agent Context tab: what the reviewer knows, and what it costs

**Status:** ✅ recorded 2026-12-04 · [03-agent-context.mp4](../../demo/lab-05/03-agent-context.mp4) · 72 s

**Preconditions:** Video 2 done (`boundary-cases` carries `docs/deployment-coolify.md`);
Video 1 done (`docs/specs/review-rules.md` exists, uncommitted); agent **Test Quality
Reviewer** has no own project docs for `fojor/crm`; repo `fojor/crm` selected.
**Changes data:** attaches `PROJECT_SPEC.md`, `docs/staging-and-automation-plan.md`,
`docs/META_INTEGRATION_PLAN.md` and `docs/specs/review-rules.md` to **Test Quality Reviewer**
for `fojor/crm` (left attached for Video 4).

1. Open `/agents`, click **Test Quality Reviewer**, click the **Context** tab.
   Caption: Кожен агент має власну вкладку Context — одразу після скілів
2. Hold on the inherited row `docs/deployment-coolify.md` — checked, read-only,
   "via boundary-cases" — and the total "1,806 tokens in total".
   Caption: Документи з увімкнених скілів видно тут — лише для читання, пораховані один раз
3. Tick `PROJECT_SPEC.md`, `docs/staging-and-automation-plan.md` and
   `docs/META_INTEGRATION_PLAN.md` **(changes data)**. The counter and the total grow.
   Caption: Позначте, що має враховувати рев'юер — сума токенів оновлюється одразу
4. Hold on the total above 20 000 with the warning "Large context — every run sends these
   tokens".
   Caption: Жорсткого ліміту немає, але великий контекст підсвічується до того, як він коштуватиме
5. Tick `docs/specs/review-rules.md` **(changes data)**.
   Caption: Нове правило теж прикріплене, хоча його ще не закомічено
6. Focus the drag handle of `docs/META_INTEGRATION_PLAN.md` and press **Alt+ArrowUp** twice
   **(changes data)**. It moves to the top.
   Caption: Порядок важливий — раніші документи йдуть раніше в промпті
7. Type `plan` in **Filter documents…**. Only matching rows stay; the drag handles are disabled.
   Clear the filter.
   Caption: Фільтр швидко знаходить документ, а поки він увімкнений, порядок не змінюється
8. Click **Preview** on `docs/staging-and-automation-plan.md`; hold on the rendered Markdown;
   close it with **×**.
   Caption: Перевірте вміст документа, не виходячи з агента
9. Hold on the hint "Injected as an untrusted block (## Project context) into every run. Order
   matters — earlier docs appear earlier."
   Caption: Документи йдуть як недовірені дані — вони інформують рев'ю, а не керують ним

## Video 4 — The run trace: which docs the review actually read

**Status:** ✅ recorded 2026-12-04 · [04-run-trace.mp4](../../demo/lab-05/04-run-trace.mp4) · 53 s

**Preconditions:** Video 3 done; PR **#2 "Autopilot setup, Sentry, and landing updates
(Checkbox, pricing)"** in `fojor/crm`; a model provider key is set in Settings; the PR head
`0474c46` is fetchable from GitHub (it is not in the shallow clone yet — the run fetches it).
**Changes data:** adds one review run of **Test Quality Reviewer** on PR #2 (one LLM call,
~240k input tokens, ≈ $0.03).

1. *(off camera, before recording)* On `/repos/4e35c4b1-5585-4446-8b62-abd4f3953eaa/pulls/2` click
   **Run Review** → **Test Quality Reviewer** **(changes data)** and wait until the run finishes
   (up to 3 min). The run made on 2026-12-04 17:39 (255,874 tok, $0.023) is the one filmed.
2. Open `/repos/4e35c4b1-5585-4446-8b62-abd4f3953eaa/pulls/2`.
   Caption: Справжній PR — подивимось, що рев'юер читає, перш ніж його оцінити
3. Click **Agent runs**; point at the newest **Test Quality Reviewer** run.
   Caption: Рев'ю Test Quality Reviewer — один виклик моделі, без додаткових викликів для документів
4. Click **Open run trace & logs** on that run. Hold on
   **Configuration** → **Specs read**: the read paths in prompt order, each with its tokens and
   its origin ("agent" or "via boundary-cases"), and the total.
   Caption: Specs read — кожен документ у промпті, його вартість і звідки він узявся
5. Hold on **Skipped**: `docs/specs/review-rules.md` — "not found at PR head".
   Caption: Незакомічене правило пропущено не мовчки — трейс пояснює чому
6. Expand **Prompt assembly**, then the block "Project context — attached specs (untrusted)" with
   its token count; hold on the delimited document text.
   Caption: Точний текст, який отримала модель, кожен документ відмежований як недовірені дані
7. Open `/repos/4e35c4b1-5585-4446-8b62-abd4f3953eaa/context`
   and click `PROJECT_SPEC.md`: "Used by 1 agent · 0 skills".
   Caption: На Project Context кожен документ показує, які агенти й скіли його використовують

---

Videos 5–6 show the Onboarding Tour (`docs/features/onboarding-generator/spec.md`). Video 5 is
read-only, on repo `fojor/dev-digest` (repo id `12bf0f1b-d442-489c-9eb9-cde6959aa8ef`), which has a
saved tour (659 files indexed). Video 6 generates a tour for `fojor/crm` (repo id
`4e35c4b1-5585-4446-8b62-abd4f3953eaa`), which has none yet. Captions are in Ukrainian.

Spec → steps: sidebar item, header, subtitle (AC1, AC5, V5.1–V5.2) · architecture paragraphs and
diagram with kinds (AC8, NFR8, V5.3) · On this page scroll and highlight (AC6, V5.4) · critical
paths (AC10, V5.5) · run locally, source file, hint, copy (AC12, AC13, V5.6–V5.7) · reading path
(AC15, V5.8) · first tasks (AC16, V5.9) · collapse a card (AC7, V5.10) · failed earlier run and
Try again (AC21, V6.1–V6.2) · Generating… disabled (AC4, V6.2) · outcome without a reload (AC3,
AC28, V6.3–V6.5).

## Video 5 — Onboarding Tour: find your way around an unfamiliar repo

**Status:** ✅ recorded 2026-12-04 · [05-onboarding-tour.mp4](../../demo/lab-05/05-onboarding-tour.mp4) · 63 s

**Preconditions:** `fojor/dev-digest` cloned and indexed, with a saved tour (generated
2026-12-04 at commit `12a13de`, 4/4 written sections, 5 commands from `README.md`).
**Changes data:** none (copying a command only writes to the clipboard).
**Not filmed:** **Open** (it leaves for GitHub in a new tab); **Regenerate** (Video 6 shows a
generation).

1. Open `/repos/12bf0f1b-d442-489c-9eb9-cde6959aa8ef/onboarding`. The sidebar shows
   **Onboarding Tour** active between **Pull Requests** and **Project Context**.
   Caption: Onboarding Tour — карта незнайомого репозиторію замість годин блукання по коду
2. Hold on the header: "Onboarding for dev-digest", "Generated from index of 659 files · last
   refreshed …", **Regenerate**.
   Caption: Тур побудований з індексу DevDigest і збережений — відкривається без нового виклику LLM
3. Hold on **Architecture overview**: paragraphs with paths in code style, then the diagram
   (code components in blue, external services such as Postgres and LLM Provider dashed green).
   Caption: Головні частини системи і як вони пов'язані — кожен шлях реально існує в репозиторії
4. Click **Critical paths** in **On this page**. The page scrolls; the item is highlighted.
   Caption: Зміст ліворуч веде до будь-якого розділу і показує, де ви зараз
5. Hold on the rows: file icon, path — reason, **Open**.
   Caption: Файли, які варто знати першими, — і чому; Open веде на GitHub саме на коміт туру
6. Click **How to run locally**. Hold on the hint "Commands are copied from the repository…"
   and the numbered commands, each "from README.md".
   Caption: Команди взяті з самого репозиторію, з указаним джерелом — нічого не вигадано
7. Click the copy button of command 1. It shows "Copied".
   Caption: Один клік — і команда в буфері, без номера і зайвих пробілів
8. Click **Guided reading path**. Hold on the numbered files with a "why read it" line each.
   Caption: Порядок читання: від README до ключових модулів, з поясненням до кожного файлу
9. Click **First tasks**. Hold on the four fixed items.
   Caption: І чекліст першого дня — однаковий для кожного репозиторію
10. Click the **How to run locally** card header: the card collapses. Click it again: it opens.
    Caption: Розділи згортаються, щоб лишити на екрані тільки потрібне

## Video 6 — The first tour of a repo, generated in one click

**Status:** ✅ recorded 2026-12-04 · [06-first-tour.mp4](../../demo/lab-05/06-first-tour.mp4) · 32 s

**Preconditions:** `fojor/crm` cloned and indexed, no saved tour, and its last generation failed
as `interrupted` (a dev server restart on 2026-12-04), so the page shows the error with
**Try again** above the empty state. An OpenRouter key is set for the **Onboarding Tour** model.
**Changes data:** one generation for `fojor/crm` (one LLM call, ~20 s), which saves its tour.
**Not filmed:** the automatic generation after a new repo's first index (needs adding a repo);
the changed-since banner (needs a newer indexed commit); the no-key and not-ready states.

1. Open `/repos/4e35c4b1-5585-4446-8b62-abd4f3953eaa/onboarding`. Hold on "Couldn't generate the
   onboarding tour: The generation was interrupted by a server restart." with **Try again**, and
   the empty state with **Generate onboarding tour** below it.
   Caption: Невдала генерація не зникає мовчки — сторінка пояснює, що сталося
2. Click **Try again** **(changes data)**. The button turns into a disabled **Generating…**.
   Caption: Одна дія — і DevDigest збирає факти з індексу та робить один запит до моделі
3. *(off camera)* Wait for the tour (about 20 s; limit 120 s).
4. The tour appears without a reload: "Onboarding for crm", "last refreshed just now".
   Caption: Готово без перезавантаження: тур з'являється, щойно генерація завершилась
5. Hold on **Architecture overview** with its diagram, then click **How to run locally** in
   **On this page**.
   Caption: П'ять розділів — і кожен шлях та команда перевірені проти репозиторію

## Video 7 — PR Brief: why this PR exists, what is risky, where to start

**Status:** ✅ recorded 2026-12-05 · [07-pr-brief.mp4](../../demo/lab-05/07-pr-brief.mp4) · 84 s

Homework "PR Why + Risk Brief" (`docs/features/pr-brief/design/assignment.md`): shows P1.1–P1.6 and
the P2/P3 items visible in the UI.

**Preconditions:** `fojor/crm` PR **#3 "chore: test change to check the PR flow"** has no brief and
is not eligible for an automatic generation, so its Overview shows **Generate brief**. PR **#2
"Autopilot setup, Sentry, and landing updates (Checkbox, pricing)"** has a stored brief for its
head commit `0474c46` (model `openai/gpt-4.1`, 5 risk areas, 5 review focus items, "missing: Linked
issue") and finished review runs (latest: Approve, score 100). The **Risk Brief** feature model
points at a provider with a key (Settings → feature models: OpenRouter `openai/gpt-4.1`).
**Changes data:** none.
**Not filmed:** **Generate brief** / **Regenerate brief** being pressed (the user asked to show the
blocks only; the buttons are shown); the skeleton and "Generating…" (only during a generation);
"File not in this PR's diff" (every path of this brief is in the diff); the hidden state without a
key and the outdated marker. **Note:** spec.md, plan.md and the plan-verifier report (P1.7,
script step 5) live in the repo — show them in the PR description, not in the app.

1. Open `/repos/4e35c4b1-5585-4446-8b62-abd4f3953eaa/pulls/3`. The Overview tab shows the **PR Brief**
   block with the hint and **Generate brief**, above **PR Intent** and **Blast radius**.
   Caption: Поки брифу немає — блок PR Brief пропонує його згенерувати одним кліком
2. Open `/repos/4e35c4b1-5585-4446-8b62-abd4f3953eaa/pulls/2`. The **PR Brief** block shows the
   verdict banner (Approve, 100) and the three-sentence summary.
   Caption: Готовий бриф: вердикт останнього рев'ю і коротко — що робить PR і навіщо
3. Hold on the **Based on** line: model, commit, used facts, "missing: Linked issue".
   Caption: Модель отримує готові факти, не код diff, — і бриф чесно каже, яких даних бракувало
4. Scroll to **PR Intent** and **Blast radius** side by side.
   Caption: Intent і Blast radius — поруч, як джерела, з яких зібраний бриф
5. Scroll to **Risk areas**: five risks, High → Low, each with a title, severity and file paths.
   Caption: Ризики з назвою, рівнем і файлами — шляхи тільки з PR або карти Blast radius
6. Click **Show explanation** on "Autopilot API and DB Migration". The explanation opens.
   Caption: Пояснення ризику розгортається на місці
7. Click the path `packages/db/drizzle/0004_aromatic_taskmaster.sql` under "Autopilot API and DB
   Migration". **Files changed** opens on that file.
   Caption: Шлях у ризику веде прямо до файла в diff
8. Click the **Overview** tab. Scroll to **Review focus — read these
   first**: five `file:line` items with a reason each.
   Caption: Review focus — з чого почати рев'ю і чому, у порядку читання
9. Click `apps/dashboard/src/components/settings/AutopilotCard.tsx:1`. **Files changed** opens on
   that file, scrolled to the line, which is highlighted for a few seconds.
   Caption: Клік — і Files changed відкритий на цьому файлі й рядку, з підсвіткою
10. Click the **Overview** tab, then reload the page. The brief is there at once, with **Regenerate
    brief** in the block header.
    Caption: Після перезавантаження бриф одразу на місці — з кешу, без нової генерації
