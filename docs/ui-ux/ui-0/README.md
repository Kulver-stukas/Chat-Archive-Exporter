# UI-0 · контракт v1, проект 02.01.2027

Актуальный дизайн UX-1.3c. Реестр описывает целевой интерфейс, а не наличие обработчиков в AH-88. Имена из [commands](commands.csv) стабильны внутри major. AH_control — прежний маршрут, прочерк означает отсутствие сопоставления с 40 именами control, а не отсутствие функциональности. Для readable обязательны два формата. [Состояния](states.csv), [события](events.csv), [план контроллеров](controllers.csv), [инвентаризация RC](rc.md). История D38–39, #41 #50 #52 #71 #77 #85.

## Граница и разрешения

Поверхности Popup, Panel, Widget, Options и отдельные страницы владеют своим DOM, фокусом, раскрытием, черновиками и временным выбором. Компоненты получают данные и отправляют намерения. Экземпляры не меняют DOM друг друга. Прикладной порт связывает контроллеры с хранилищем, планировщиком и адаптерами провайдера. Транспорт — локальный вызов либо адаптер Chrome. Никаких передаваемых функций, узлов, ключей доступа, URL авторизации, сырых ответов или произвольных команд. Все строки интерфейса, подсказки, plural, даты и имена доступности локализует UI по code и args. Содержимое пользователя рендерится как данные.

- local — без живой вкладки. session — установленная идентичность, допустима сохранённая для локального задания. live — заново проверенная сессия данного провайдера. bound — известный корень, без запроса разрешений при чтении состояния. write — bound с подтверждённой записью. liveBound и liveWrite — соответствующее пересечение с live. user — явный жест в адаптере браузера. Это минимальные условия. Фактический набор allowedActions определяет исполнитель и повторно проверяет при выполнении.
- Snapshot требует чтения Working и записи отдельного назначения. Включение динамического Readable требует liveBound. Обновление уже связанного зеркала требует чтения Working и записи Readable, без живой вкладки. Disable по точной привязке не требует FSA. Для v2 чтение источника всегда отдельно от записи в независимую папку v3. Переназначение корня не меняет незавершённые задания.
- Popup инициирует короткие действия и переходы. Widget получает сокращённый статус без текста чатов. Пользовательский мастер отдельной вкладки запускает соответствующий раздел Panel. Developer требует opt-in и проверки прав исполнителем. Для picker, разрешений, clipboard и открытия панели подготовить параметры до клика и вызвать браузер из текущего жеста. Не ждать round trip до вызова. Возвращать временную ссылку, ограниченную целью, контекстом и сроком. При отмене не менять привязку.

## Формат обмена

JSON UTF-8. v и счётчики — целые неотрицательные, идентификаторы — непустые непрозрачные строки. Время UTC ISO 8601. Контекст всегда явно задан, отсутствующие идентификаторы local равны null. Получатель сверяет sender, поверхность, provider, account, workspace, root, epoch и capability. Не выводить провайдера из текущей вкладки задним числом. Для смены контекста новый epoch. Права Chrome проверяются по факту. Запросы только по белому списку, неизвестная major или обязательное поле — отказ без эффекта.

    {"v":1,"kind":"query","id":"jobs.batchStatus","requestId":"r1","surface":"panel","scope":{"provider":"chatgpt","account":"a","workspace":"w","root":"k","epoch":3},"payload":{}}
    {"v":1,"requestId":"r1","status":"ok","epoch":3,"revision":8,"data":{"state":"running","jobId":"j","kind":"resources","done":4,"total":20,"failures":0,"actions":["jobs.cancel"]}}
    {"v":1,"kind":"execute","id":"jobs.cancel","requestId":"r2","surface":"panel","scope":{"provider":"chatgpt","account":"a","workspace":"w","root":"k","epoch":3},"expectedRevision":8,"idempotencyKey":"i2","payload":{"jobId":"j"}}
    {"v":1,"requestId":"r2","status":"accepted","epoch":3,"jobId":"j","revision":9}
    {"v":1,"event":"jobs.changed","scope":{"provider":"chatgpt","account":"a","workspace":"w","root":"k","epoch":3},"seq":37,"payload":{"entityId":"j","revision":9,"changedFields":["state"]}}

query не меняет пользовательское состояние. execute требует idempotencyKey и expectedRevision объекта или плана, для создания — 0. Повтор того же ключа и данных возвращает прежнюю квитанцию после проверки прав, даже если первый ответ потерян. Другой payload с тем же ключом — KEY_REUSED. Квитанцию сохранять до подтверждения, сверять после перезапуска. Новая сознательная попытка получает новый ключ. accepted означает приём, ok — завершение запроса. Отказ status=error содержит requestId, epoch и error {code, retryable, retryAt?, issueId?, args?}. Коды INVALID, UNSUPPORTED, STALE_SCOPE, STALE_REVISION, DENIED, ACCESS_REQUIRED, CONFLICT, KEY_REUSED, PARTIAL, DELIVERY_UNCERTAIN, UNAVAILABLE. Только безопасное чтение можно автоматически повторить без сверки. Непонятный исход доставки требует проверки и подтверждения возможного дубля.

## Словарь payload

Имена в CSV обозначают формы объекта. Минус — пустой объект. Дополнительные условия обязательны при соответствующем действии.

- page = {cursor?, limit?, filters?, sort?}. Ответ с nextCursor, coverage и revision. selection = {items:[{id,revision}], snapshotId} либо {selectionRef,snapshotId,exceptIds}. Непустой, однородный, без дублей, привязан к полной выборке. Явно подтверждать скрытые строки. При смене версии пересмотреть план. Пакетирование внутреннее, без отсечения. Для download добавлять format, content, destination и источник live либо verifiedLocal. Для правил — независимые capture и projection, не менять членство при запрете.
- conversationId, inventoryRevision, workspaceRevision, seenRevision, channel, purpose, issueId, cursor — одноимённое поле. Первый cursor допускает null. itemRef = {id,revision}, pathRef = {conversationId,revision,branchId}, placementRef добавляет messageId, resourceId и variantId. append требует source и при локальном выборе grantRef. pathRef для save содержит полную активную ветку. Формат загрузки не ограничивает архив.
- bindingRevision = {bindingId,bindingRevision}. folderRef = {grantRef}, outputRef и destinationRef = {grantRef,format,scopePlanId}. Для collectionConfig — отдельное согласие на частные настройки. snapshotRef = {snapshotId} с явным latest только для чтения. jobRef = {jobId}. subject = {kind,id,revision}. generationRef добавляет generationId, для readable — формат и назначение. claimRef = {claimId,owner,revision}. clearClaim, purge, restore и discardDelivery требуют одноразовый confirmationRef на точный план. Отмена и устаревшее подтверждение не имеют эффекта.
- sourceRef = {readGrantRef,workspaceId?}. planRef = {planId,destinationGrantRef,checkpoint?}. draft = {channel,scope,interval,enabled,revision}. patch = {changes} только известные настройки. target = {surface,section,entityId?,issueId?}. artifactRef = {artifactId}. options = {reportKind,redaction}. Для отчётов исключить содержимое и личные пути по умолчанию. Никогда не запрашивать Memory.

## Жизненный цикл

session.snapshot возвращает разрешённые срезы states, allowedActions и cursor. subscribe(scope,cursor) воспроизводит seq строго после cursor. При отсутствии replay сначала подписка с буфером, затем snapshot. Дубли отбросить, пропуск или истечение курсора — новый snapshot. changed инвалидирует срез, progress применяется только для совпадающих scope, jobId и новой revision. На session.invalidated закрыть старую подписку, очистить данные и отбросить поздние ответы. При закрытии UI работа продолжается. Источник истины — устойчивые задания и подтверждения, не память worker.

queued → running → completed или failed. Из running доступны pausing → paused, cooldown, waitingAccess, waitingTab и cancelling → cancelled. Возврат только при снятии причины. Пауза не обходит retryAt. При deliveryUncertain не повторять доставку без пользователя. Повтор обрабатывает только непроверенное. done считает обработанные позиции, failures входит в done. Неконечный total допустим как null до конца обнаружения. Отдельны пауза задания, подписки и пауза провайдера. Событие review Trash обновляет только seenRevision, более новые элементы остаются новыми.

Политика, реальная копия Working, реальная копия Readable и доступ — независимые факты. UI выводит красный вопрос при требуемом действии, серый замок при блокировке, оранжевые часы при ожидании, зелёный глаз или галочку при проверенных копиях. Неизвестность не равна отсутствию. Переход к диагностике по issueId. API не возвращает HTML или имя иконки.

## Первый допуск UI-1

Адаптер jobs.batchStatus → CAE_WORKING_BATCH_STATUS сохраняет проверку привязки и обработки тайм-аута. Проверить одинаковые модели на fake и AH, неизвестное состояние при тайм-ауте, закрытие Popup и открытие Monitor, два окна, смену аккаунта, дубли и пропуски seq, сон worker. Затем Files → очередь → ошибка → повтор. Предыдущий маршрут удалять только после проверки обоих провайдеров. Это план, не PASS.
