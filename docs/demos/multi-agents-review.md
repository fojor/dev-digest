# Demo: Multi-Agent Review (multi-agents-review)

Scenario for the `demo-video` skill (`/demo-video` on branch `multi-agents-review`, or
`/demo-video docs/demos/multi-agents-review.md`). Each `## Video N` section becomes one file in
`demo/multi-agents-review/` (git-ignored): `0N-<name>.mp4`. Lines starting `Caption:` appear on screen.
Steps marked **(changes data)** change the dev DB. The `**Status:**` line under each video is
written by the skill (`scripts/mark.mjs`); a video marked ✅ is skipped unless you ask to re-record it.

Source: [docs/features/multi-agent-review/spec.md](../features/multi-agent-review/spec.md) (screens in `design/`).

Common setup: stack running **from this worktree** (`./scripts/dev.sh`) with migration `0022_icy_dust`
applied, 1440×1000, dark theme, repo `fojor/crm` selected (`fojor/easytrips.front` for the run videos). Target length: 1–2 min per video.
Videos are recorded in order: Video 1 creates the multi-agent run that Videos 3 and 4 show.

**Not filmed:** deleting a run, cancelling an agent mid-run, renaming/deleting an agent (AC35),
10+ agents / long-name scroll (AC38, AC39), server restart mid-run (E7).

**Note (not filmable):** the NFR4 measurement (1 vs 3 agents on the same PR) is a table in the
implementation record, not a screen.

---

## Video 1 — Pick agents on the PR page and run them in parallel

**Status:** ✅ recorded 2026-12-16 · [01-pick-agents-run.mp4](../../demo/multi-agents-review/01-pick-agents-run.mp4) · 52 s

**Preconditions:** repo `fojor/easytrips.front`, PR **#8 "Develop"** (13 files; earlier single-agent runs found
3 Security and 2 General findings, so the agents have something to agree and disagree on); agents
Security Reviewer, Performance Reviewer, Test Quality Reviewer, API Contract Reviewer, General Reviewer
(all enabled, `deepseek/deepseek-v4-flash`); a model key is configured; no multi-agent run is in progress on PR #8.
**Changes data:** one new multi-agent run on PR #8 with 3 agent runs (3 paid model calls).

1. Open PR **#8** (`/repos/c2ee89e5-7a84-419f-9d02-34fcad431ad7/pulls/8`).
   Caption: PR готовий до рев'ю — тепер його можуть перевірити кілька спеціалістів одразу
2. Click **Run Review**. The menu shows **PICK AGENTS TO RUN** with a checkbox, name and estimated time per agent.
   Caption: Увімкнені агенти вже відмічені; оцінка часу — з їхніх минулих запусків
3. Click **Clear**; hold on the disabled **Run multi-agent review (0)**.
   Caption: Нічого не вибрано — нічого запускати
4. Tick **Security Reviewer**, **Performance Reviewer** and **General Reviewer**.
   Caption: Вибираємо саме тих рев'юерів, які потрібні цьому PR
5. Click **Run multi-agent review (3)** **(changes data)**. The results page opens with three columns, each **Running**.
   Caption: Три агенти стартують одночасно на тому самому diff та intent
6. Hold while statuses change to **Done** without a reload *(off camera for the long part)*.
   Caption: Статуси оновлюються наживо — без перезавантаження сторінки
7. Hold on the header "3 agents · parallel · <time> total · $<cost>".
   Caption: Час = спільна підготовка diff + найповільніший агент, а не сума всіх

## Video 2 — Configure a run: PR, agents, estimates

**Status:** ✅ recorded 2026-12-16 · [02-configure-run.mp4](../../demo/multi-agents-review/02-configure-run.mp4) · 34 s

**Preconditions:** as Video 1; at least one completed run per agent, so estimates are shown (an agent
without one shows "no estimate").
**Changes data:** nothing (the run is not launched).

1. Click **Multi-Agent Review** in the sidebar. The page **Run a Multi-Agent Review** opens.
   Caption: Окрема сторінка для планування мультиагентного рев'ю
2. Hold on step 2 **Pick a pull request first**; the run button is disabled.
   Caption: Агенти обираються під конкретний PR — спершу виберіть його
3. In **Select a pull request** choose **#2**. Agent cards appear with description, time and cost.
   Caption: Картка показує, що перевіряє агент і скільки він зазвичай коштує
4. Untick two agents; hold on the total "≈ <time> · $<cost> · parallel fan-out".
   Caption: Вартість — сума, час — найповільніший агент: вони працюють паралельно
5. Click **Select all**; the total and **Run multi-agent review (5)** update.
   Caption: Рішення ухвалюється свідомо — ще до витрати токенів

## Video 3 — Results: columns, where agents disagree, tabs

**Status:** ✅ recorded 2026-12-16 · [03-results-disagree.mp4](../../demo/multi-agents-review/03-results-disagree.mp4) · 41 s

**Preconditions:** the multi-agent run from Video 1 (`cdf60763-4621-4240-ba2f-65c09a243f45` on PR #8:
Security Reviewer 2 findings, Performance and General Reviewer 0). This run has **no grouped finding**
(no two agents flagged the same spot), so "Also found by" and a grouped Accept (AC20, AC23, AC34) are not
filmed here — see Video 5.
**Changes data:** accepts the Security Reviewer finding "Hardcoded secrets in environment files".

1. Open the results page of the Video 1 run (`/repos/c2ee89e5-7a84-419f-9d02-34fcad431ad7/multi-agent/cdf60763-4621-4240-ba2f-65c09a243f45`) in **Columns**.
   Caption: Колонка на агента: статус, оцінка, час, вартість і знахідки поруч
2. Point at **WHERE AGENTS DISAGREE**: each row shows one severity and "did not flag" for the others.
   Caption: Для кожної проблеми — вердикт кожного агента, зокрема «did not flag»
3. Turn on **Show only conflicts**.
   Caption: Лишаємо тільки місця, де агенти справді розходяться
4. Switch to **Tabs**; the **All findings** tab is open.
   Caption: Вкладка All findings: кожна проблема один раз — з усіма агентами, що її знайшли
5. Open the **Security Reviewer 85** tab.
   Caption: Вкладка агента: його підсумок, оцінка, час і вартість
6. Expand **Hardcoded secrets in environment files**: category, confidence, explanation, suggested fix, **Accept / Dismiss / Turn into eval case**.
   Caption: Дії зі знахідкою — прямо тут, без повернення на сторінку PR
7. Click **Accept** **(changes data)**.
   Caption: Рішення зберігається на знахідці — те саме видно й на сторінці PR

## Video 4 — Trace and the way back from the PR page

**Status:** ✅ recorded 2026-12-16 · [04-trace-and-history.mp4](../../demo/multi-agents-review/04-trace-and-history.mp4) · 43 s

**Preconditions:** the multi-agent run from Video 1.
**Changes data:** nothing.

1. On the results page click **View trace** on Security Reviewer. The drawer is not scrolled: the prompt
   below holds the PR diff, which includes the repo's environment keys.
   Caption: У кожного агента свій trace: модель, токени, вартість
2. Hold on **Stats** with the grounding badge "2/2 passed"; press Escape.
   Caption: Grounding gate: скільки знахідок пройшли перевірку на реальний код
3. Open PR **#8** → **Agent runs**; hold on **Open multi-agent results** (older single-agent runs have no link).
   Caption: Запуски мультиагентного рев'ю посилаються на спільні результати
   Caption: Старі одиночні запуски лишаються як були — без посилання
4. Click **Open multi-agent results**; the results page opens.
   Caption: Один клік — і з будь-якого запуску видно всю картину

## Video 5 — Grouping: one issue found by several agents

**Status:** ✅ recorded 2026-12-16 · [05-grouping.mp4](../../demo/multi-agents-review/05-grouping.mp4) · 49 s

**Preconditions:** test PR **fojor/crm #4 "DO NOT MERGE — demo: feedback search endpoint"** (branch
`demo/multi-agent-grouping`; adds `GET /api/feedback/search` with a SQL query built from the `contact`
query parameter and no auth). Multi-agent run `6b62eba4-4a3b-4f72-be4d-0e70597a727e` (Security, General,
Performance Reviewer; started through the API off camera): 9 agent findings → 5 issues, two of them
grouped across all three agents (SQL injection, missing auth). A new PR needs `POST /repos/:id/poll`
(or the PR list Refresh) and a fetched clone before its diff is non-empty.
**Changes data:** accepts the grouped SQL injection finding — `accepted_at` lands on all three originals.

1. Open the results page (`/repos/4e35c4b1-5585-4446-8b62-abd4f3953eaa/multi-agent/6b62eba4-4a3b-4f72-be4d-0e70597a727e`).
   Caption: Тестовий PR з SQL-ін'єкцією: три агенти переглянули його паралельно
2. Point at "Also found by General Reviewer, Performance Reviewer" on a Security card.
   Caption: Ту саму ваду знайшли всі троє — кожна картка каже, хто ще її бачив
3. Scroll to **WHERE AGENTS DISAGREE**; the missing-auth row reads CRITICAL / CRITICAL / WARNING.
   Caption: Розбіжність: відсутність авторизації — CRITICAL у двох агентів, WARNING у Performance
4. Turn on **Show only conflicts**; the SQL injection row disappears.
   Caption: SQL-ін'єкція зникла з розбіжностей — у ній усі агенти згодні
5. Switch to **Tabs**; **All findings** lists each issue once with "Found by" chips.
   Caption: All findings: 9 знахідок агентів → 5 проблем, у кожної — хто її знайшов
6. Open **Security Reviewer 30**, expand **SQL Injection in feedback search endpoint**.
   Caption: Оригінальний текст кожного агента зберігається — групування його не змінює
7. Click **Accept** **(changes data)**.
   Caption: Accept на згрупованій знахідці…
8. Open **General Reviewer 30**: its own SQL injection finding is already **accepted**.
   Caption: …записується на копію кожного агента — тут вона вже accepted
