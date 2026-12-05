# Homework — PR Why + Risk Brief (source: GoIT LMS homework page, copied verbatim)

Design screenshots (Overview tab with the brief; Files changed after a Review focus click):
- docs/features/pr-brief/design/overview-and-files-changed.png

---

Що робимо. Рев’юер часто відкриває чужий PR «холодним»: він не знає, навіщо ця зміна, що в ній ризиковано і з якого файла почати. На частину цих питань DevDigest уже відповідає: Intent із L03 пояснює намір, Smart Diff із L03 сортує файли за роллю, Blast Radius із L04 показує, що ще може зачепити зміна.

Домашнє завдання — зібрати все це в одну картку PR Brief на вкладці Overview і додати дві нові частини, які пише модель:
- Risk areas — конкретні ризики PR, кожен із посиланням на файл;
- Review focus — з яких рядків почати рев’ю і чому.

Модель викликається рівно один раз і отримує вже пораховані факти: intent, підсумок blast radius, статистику diff, опис PR і прикріплені спеки. Сам код diff вона не читає.

Головне в цьому уроці — процес. Фічу ви проводите через SDD-конвеєр із лабораторної: spec-creator → implementation-planner → run-plan → plan-verifier. Ви відповідаєте на уточнення й переглядаєте артефакти, але спеку й план руками не пишете.

Здача: відкрити PR у вашому форку DevDigest з описом реалізації та демо-відео на 1–3 хвилини.

Definition of done: виконані всі критерії P1, і їх видно у відео. P2 і P3 зарахування не блокують.

## Як юзер я можу
- Відкрити pull request і на вкладці Overview побачити блок PR Brief із кнопкою Generate brief, поки брифу ще немає.
- Натиснути Generate brief, дочекатися генерації й побачити бриф: короткий підсумок, що робить PR і навіщо, Risk areas і Review focus, а поруч — блоки Intent і Blast radius, якщо вони є у вашому форку.
- У Risk areas побачити кожен ризик із назвою і файлом, якого він стосується.
- У Review focus побачити список файл:рядок — чому це важливо і клікнути на пункт, щоб потрапити на вкладку Files changed до цього файла.
- Перезавантажити сторінку й одразу побачити той самий бриф, без повторної генерації.
- Натиснути кнопку оновлення й згенерувати бриф заново.

## Що вже є в стартері (може виглядати інакше у форку — спочатку пошукайте в коді)
Факти:
- Intent — таблиця pr_intent і метод getIntent(prId) у server/src/modules/reviews/repository.ts (Intent Layer, L03).
- Blast radius — роут GET /pulls/:id/blast (L04). Для брифу достатньо поля summary і списку файлів-викликачів.
- Статистика diff — GET /pulls/:id віддає files[] з additions і deletions, групи ролей дає Smart Diff (L03).
- Спеки — документи, прикріплені до рев’юера через Project Context Folder.

Контракт і кеш:
- server/src/vendor/shared/contracts/brief.ts (копія в client/src/vendor/shared/contracts/brief.ts) уже має схеми Intent, Risk (kind, title, explanation, severity: high|medium|low, file_refs[]), Risks і PrBrief { intent, blast, risks, history }.
- У PrBrief немає ні підсумку, ні review focus. Додати summary і review_focus[{ file, line, reason }] в обидві копії.
- Кеш: таблиця pr_brief (pr_id, json). SHA коміту зберігати всередині JSON.

Виклик моделі:
- llm.completeStructured({ model, schema, schemaName, messages }) — валідує Zod-схемою і перепитує модель (як рев’ю в server/src/modules/reviews/).
- Модель — з Settings, пункт Risk Brief (risk_brief): resolveFeatureModel(container, workspaceId, 'risk_brief') з server/src/modules/settings/feature-models.ts.

Інтерфейс:
- Підписи в client/messages/en/brief.json: block.intent, block.blast, block.risks, noRisks, unavailable, unavailableHint.
- Компонент VerdictBanner (вердикт, підсумок, PR score) є на вкладці Agent runs — можна перевикористати на Overview.

Чого немає: модуля brief/, роутів, кнопки Generate brief, блоків Risk areas і Review focus, переходу з Overview до файла на Files changed.

Тестовий PR: бажано такий, де працюють Intent і Blast Radius; без них бриф теж має працювати на меншій кількості фактів. Добре, якщо PR зачіпає щось ризиковане (конфіг, нова залежність у package.json, спільний хелпер, міграція). Прикріпити до рев’юера хоча б одну спеку через Project Context Folder.

## Як бриф виглядає (скріншоти)
- Банер зверху — вердикт і PR score з останнього рев’ю, під ними текст підсумку з брифу. Обов’язковий лише підсумок; банер з вердиктом і score — P3.
- Intent і Blast radius — готові блоки з L03 і L04, поставити поруч. Якщо якогось немає — бриф генерується без нього і прямо пише, яких даних бракує.
- Risk areas — колір іконки показує severity. Розгортання з поясненням — P3.
- Review focus — read these first — список файл:рядок — причина у порядку читання. Клік веде на Files changed.
- Prior PRs touching these files — P3 з L04, для брифу не потрібен.
- Простий список теж зараховується.

## Можлива реалізація
Спека й план:
- Прикріпити релевантні документи через Project Context Folder.
- spec-creator: goals, non-goals, EARS-критерії, provenance кожного входу. Бюджет входу моделі зафіксувати в спеці з одиницею (наприклад, 8 000 токенів).
- implementation-planner → plan.md; cross-model review плану, коротка нотатка.
- Закомітити spec.md і plan.md до коду.
Код через run-plan:
- Модуль brief/. GET /pulls/:id/brief — з кешу, POST /pulls/:id/brief — генерує новий. Вхід: intent, summary blast radius, статистика diff, опис PR, пов’язаний issue, прикріплені спеки. Тіла diff hunks у модель не передавати.
- Один виклик моделі: completeStructured зі схемою { summary, risks[], review_focus[] }, модель — risk_brief.
- Після виклику відкинути ризики й пункти review focus, чиїх файлів немає ні в PR, ні в карті blast radius.
- Кеш у pr_brief разом із SHA. Повторне відкриття того самого стану PR — з кешу, без моделі.
- Overview: Generate brief, підсумок, Intent, Blast radius, Risk areas, Review focus. Клік на Review focus → ?tab=diff і відкриває файл.
- Перед merge — plan-verifier; за бажанням workflow-retro і cost report.

## Критерії приймання
P1 — блокують:
1. На Overview є блок PR Brief; поки брифу немає — кнопка Generate brief.
2. Після генерації — підсумок (що робить PR і навіщо), Risk areas і Review focus. Intent і Blast radius поруч, якщо є; якщо немає — бриф генерується без них і пише, яких даних бракує.
3. Кожен ризик має назву й файл, кожен пункт Review focus — файл:рядок і причину.
4. Усі файли в Risk areas і Review focus є в PR або в карті Blast radius — вигаданих шляхів немає.
5. Клік на пункт Review focus відкриває Files changed на цьому файлі.
6. Після перезавантаження бриф з’являється одразу без генерації; кнопка оновлення генерує заново.
7. У PR є spec.md і plan.md від spec-creator і implementation-planner.
8. Відкритий PR з описом і демо-відео.

P2 — не блокують:
- spec.md і plan.md закомічені раніше за код.
- Нотатка cross-model review в описі PR.
- Звіт plan-verifier доданий до PR без незакритих вимог.
- Генерація — рівно один виклик моделі, видно в trace/логах.
- Вхід не перевищує бюджету зі спеки; тіла diff hunks у модель не потрапляють.
- Відповідь валідується контрактом; summary і review_focus в обох копіях brief.ts.
- Модель з налаштування risk_brief, не зашита.
- Кеш прив’язаний до SHA: після нового коміту бриф позначено застарілим або генерується заново.
- Клік на Review focus прокручує diff до потрібного рядка.

P3 — побажання:
- Банер з вердиктом і PR score з останнього рев’ю (VerdictBanner).
- Ризик розгортається й показує explanation.
- Клік на ризик теж веде до файла на Files changed.
- Якщо файла немає в diff цього PR — повідомлення «File not in this PR’s diff».
- Skeleton під час генерації.
- Підписи з client/messages/en/brief.json, не зашиті.
- workflow-retro і cost report додані до PR.

## Як перевірити (сценарій відео)
1. Тестовий PR → Overview → кнопка Generate brief → натиснути.
2. Готовий бриф: підсумок, Risk areas, Review focus, Intent і Blast radius.
3. Клік на Review focus → Files changed на цьому файлі.
4. Перезавантаження → бриф на місці без нової генерації.
5. Показати spec.md, plan.md і звіт plan-verifier.
6. Одним реченням — чому модель отримує готові факти, а не код diff.
