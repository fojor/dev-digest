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
