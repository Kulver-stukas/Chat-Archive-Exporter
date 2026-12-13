# RES-0009 · ChatGPT & Claude — Conversation branching / observed graph

Независимое read-only исследование. Не QA-0029, не задача изменения адаптеров. Цель: выяснить, какие исторические варианты, узлы, связи, активная ветвь и связанные ресурсы доступны существующему адаптеру в аутентифицированной сессии. Версия CAE .56 предпочтительна; зафиксировать реально установленную. Никаких предположений о доступности полного дерева до получения свидетельств.

## Разрешённые фикстуры

| Provider | Существующий чат |
|---|---|
| ChatGPT | Dialogue Coverage Test |
| Claude | CAE26-CLAUDE-20261213-4D71 marker request |

В ChatGPT в QA-0028 исторические Pair 2A/2B наблюдались в Versions; две пробы продолжения C1/C2 стали последовательными сообщениями активной ветви после Pair 1. Markdown и Tools CSD/HTML содержали лишь шесть активных сообщений. Это не доказывает точную топологию серверного графа и не означает отсутствия A/B. По Claude не предполагать, что поведение идентично.

## Границы

Использовать только разрешённый тестовый профиль и указанные чаты. Не создавать новые чаты/ветви; не отправлять сообщения, не редактировать prompts, не запускать Retry/Regenerate/Fork, не удалять ничего, не менять Vault или мониторинг. Разрешён просмотр уже доступных вариантов в UI, если он не вызывает мутацию; до/после фиксировать active/current. Если действие может изменить серверную редакцию, не выполнять. Не получать Memory, скрытые мысли, служебные инструкции, токены, подписанные ссылки, приватные tool payloads или необработанные provider mappings; не сохранять сырые ответы. Не скачивать оригиналы, не обходить права. При недоступности bridge/MCP отметить BLOCKED, не использовать широкую подмену или поиск по всему аккаунту.

## Исследовательский протокол

1. **R01 · Identity/UI.** Для каждого чата проверить текущий scope (provider, workspace/account, conversation и активная вкладка); зафиксировать разрешённый заголовок, видимые маркеры и текущую последовательность. Присвоить локальные псевдонимы узлам (Q1/A1/A/B/C1/C2 и аналогичные Claude), не публиковать исходные IDs. Найти только существующие UI affordances истории/альтернатив. Если preview доступен, сопоставить видимое содержимое и active node до/после просмотра; не продолжать диалог. Не считать выделенный preview серверным active leaf без доказательства.
2. **R02 · Scoped observations.** Использовать действующий внутренний read-only bridge `CAE_OBSERVE_CONVERSATION` (`lib/provider-read-bridge.js`, provider API `observeConversation`). Сначала получить проверенный `CAE_STATUS` в том же extension context, затем запросить тот же `chat: {id}` и подтверждённый `expectedAccountId`, `scope: 'selected_path', purpose: 'graph', requireCurrent: true`; отдельно — `scope: 'observed_graph', purpose: 'graph', requireCurrent: true`. Это параметры существующей операции, не новый API. Вызывать только из уже доступного авторизованного контекста CAE/MCP, без доступа к credentials. Проверить scope и current после каждой операции; если изменились, не объединять результаты. Если bridge недоступен, оставить API portion BLOCKED. Сохранить только обезличенную, допущенную адаптером выборку, не raw provider data. Не писать CSD в Vault.
3. **R03 · Graph.** Для каждого наблюдения зафиксировать тип scope, активный узел/leaf и основание его выбора, число допущенных узлов/рёбер, число листьев и родителей, порядок и позиции, наличие исторических маркеров, разрывы/неразрешённые отношения/неизвестные ветви. Сопоставить A/B и C1/C2 в ChatGPT и реально наблюдаемые альтернативы Claude; отличать отсутствие в выбранной проекции от отсутствия в ответе адаптера. Если серверный active node не подтверждён, сохранить неопределённость. Не реконструировать ancestry по совпадению текста или времени. Отдельно отметить cross-conversation lineage, только при явном доказательстве и без чтения иных чатов.
4. **R04 · Offline projection.** Из допущенного наблюдения выполнить `CAEConversationObservation.project(observation, {leaf, expectedIdentity})` для активного и каждого реально допустимого альтернативного листа (без нового запроса провайдеру). Зафиксировать ordered pseudo-ID sequence, видимые маркеры и нарушения. Не выводить соседние сообщения/ресурсы в выбранной ветви. Сопоставить current/selected-path с результатом проекции активного leaf. Если projection отказывается из-за неопределённого или повреждённого пути, это наблюдаемый результат; не подменять самодельным inferred path.
5. **R05 · Coverage/resources.** Записать независимо dialogue, graph, resource references, inventory, originals, metadata и причины unknown/false из наблюдения. Проверить наличие доступных исторических ссылок/placement (если в этих чатах уже есть). Не скачивать файлы, не создавать новые вложения. Сопоставить активную ветвь и другие наблюдаемые пути; отсутствие ссылки в selected path не означает удаление оригинала. Нельзя считать `completeConversation` в экспортной форме подтверждением всего графа.
6. **R06 · Stability.** При стабильном контексте повторить read-only observed_graph один раз. Сравнить допущенные узлы/рёбра, ветви, активный leaf и доступную версию semantic/revision evidence. Изменение active, времени или payload — отдельное наблюдение; не усреднять и не считать расхождение доказательством редакции без оснований. Если типизированный полный graph digest не предоставлен, указать это, не выдавать хеш selected Markdown за него.

## Выходные материалы

- RES-0009-REPORT.md: версия, provider, R01–R06 PASS/OBSERVED, PARTIAL, BLOCKED, NOT TESTED, факты UI отдельно от API и inference, таблица selected_path / observed_graph / projections по обоим чатам, точные ограничения.
- RES-0009-chatgpt-sanitized.json и RES-0009-claude-sanitized.json, если наблюдение доступно. Псевдонимы стабильны внутри пары наблюдений; допускаются только синтетические QA markers, роль, явно наблюдаемый parent, ordinal, leaf, scope, tri-state coverage, видимые разрешённые resource placement descriptors и безопасные reason codes. Никаких реальных идентификаторов, полных URL, токенов, сырого mapping, Memory или private tool data. Если данных нет, отчёт объясняет отсутствие JSON, не создаёт фиктивное дерево. Образец схемы: `{provider, fixture, observations:[{scope,activeNode,activeEvidence,coverage,nodes:[{id,role,parentId,marker,ordinal}],edges:[{from,to,kind,evidence}],paths:[{leaf,nodeIds}],limitations:[]}]}`.

Результат используется для G01–G03 и G05, будущей canonical CSD/Storage Registry/Vault v3. Не принимать full-graph retention на основании наблюдения, не менять код в рамках исследования. Выводы разделить на фактически подтверждённое для каждого провайдера и предложения к контракту.

## Evidence disposition

[Maintainer review](RES-0009-Results-Review.md): provider UI/network evidence positive on both fixtures; adapter invocation and CAE projection remain unverified. Latest sanitized observations supersede earlier states; no raw data copied. Follow-up RES-0009A proposed to resolve same-revision endpoint comparison, root sentinel, actual adapter projection and stability.
