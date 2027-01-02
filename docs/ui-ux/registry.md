# Реестр UI/UX

[SP-1 · первая порция, UX-1.2a](discussions.md#sp1-first) · #41 #45 #19 #43 #79
[UX-1.2 · проверка SP-1–5 и временные команды](ux-1.2.md)
[Порядок работы](README.md) · [Обсуждения](discussions.md) · [Аудит панели](side-panel.md) · [Действия](actions.csv) · [Исходная ведомость](baseline.csv)

## Планы и технические документы

- [TODO этапа 5](../../TODO_v0.2.md#d39) · [Roadmap](../development/0.2.2-architecture-completion-roadmap.md#d39) · [Состояние](../development/cae-transition/STATUS.md) · [Решения D35–39](../development/cae-transition/DECISIONS.md#d39-ui).
- [Реестр функций](../development/cae-transition/REGISTRY.csv) · [История](../development/cae-transition/HISTORY.md) · [Проверки](../development/cae-transition/EVIDENCE.md). Основные ID — UI-01/02/03, ACC-01/02, RD-01/02, TR-01.
- [UX-0](../development/cae-transition/ux-audit-ah88.md) · [34 команды](../development/cae-transition/ux-command-map.csv) · [Аудит AH](../development/cae-transition/audit-ah88.md) · [QA-0081](../development/cae-transition/QA-0081-results.csv).
- [Политика проекции](../development/cae-transition/readable-projection-policy.md) · [Подключение существующего архива](../development/cae-transition/existing-vault-reconciliation.md) · [Качество файлов](../development/cae-transition/qa0078-readable-file-fidelity.md).

## Связанные Issues

Выборка по темам на 2027-01-01. Текущие статусы проверять на GitHub. Закрытые обсуждения остаются источником требований.

| Раздел | Issue | Состояние при обзоре |
|---|---|---|
| Навигация и общий UI | [#1 · v0.1.7 UX/UI: Popup-first workflow, Side Panel for selection (freeze v0.1.6.11)](https://github.com/Kulver-stukas/Chat-Archive-Exporter/issues/1) | closed |
| Навигация и общий UI | [#4 · Deferred UX backlog (formerly v0.1.10) — after v0.2.0 architecture](https://github.com/Kulver-stukas/Chat-Archive-Exporter/issues/4) | open |
| Навигация и общий UI | [#10 · UI backlog: ATT and STOP status indicators for user intervention and writer contention](https://github.com/Kulver-stukas/Chat-Archive-Exporter/issues/10) | open |
| Хранилище и сервис | [#19 · Next release: durable queued Trash restore and permanent purge](https://github.com/Kulver-stukas/Chat-Archive-Exporter/issues/19) | open |
| Контекст и доступ | [#35 · Claude: refresh organization evidence safely in long-lived SPA tabs](https://github.com/Kulver-stukas/Chat-Archive-Exporter/issues/35) | open |
| Настройки и виджет | [#36 · SETTINGS-01 — Unify Library monitoring Apply changes semantics across providers](https://github.com/Kulver-stukas/Chat-Archive-Exporter/issues/36) | open |
| Выгрузка и прогресс | [#37 · UX-EXPORT-01 — Keep Chats/Files selection view after accepted export](https://github.com/Kulver-stukas/Chat-Archive-Exporter/issues/37) | open |
| Выгрузка и прогресс | [#38 · UX-PROGRESS-01 — Show long-running operation progress and defer export auto-close until browser handoff](https://github.com/Kulver-stukas/Chat-Archive-Exporter/issues/38) | open |
| Навигация и общий UI | [#41 · UX-SERVICE-02 — Common Monitor and hierarchical Tools / Service panels](https://github.com/Kulver-stukas/Chat-Archive-Exporter/issues/41) | open |
| Выгрузка и прогресс | [#43 · ARCHIVE-COVERAGE-01 — Independent revision currency, capture coverage and bounded partial observations](https://github.com/Kulver-stukas/Chat-Archive-Exporter/issues/43) | open |
| Навигация и общий UI | [#45 · UX-LAYOUT-01 — Keep Chats and Files actions reachable and clear stale section notices](https://github.com/Kulver-stukas/Chat-Archive-Exporter/issues/45) | open |
| Навигация и общий UI | [#46 · I18N-01 — Separate typed outcomes from UI strings and verify locale catalogs in packages](https://github.com/Kulver-stukas/Chat-Archive-Exporter/issues/46) | open |
| Хранилище и сервис | [#47 · SERVICE-PORT-01 — Move Vault maintenance commands and read models out of both UI controllers](https://github.com/Kulver-stukas/Chat-Archive-Exporter/issues/47) | open |
| Сборка и этапы | [#48 · BUILD-PROFILES-01 — Verify tested artifact identity, provider isolation and portable package paths](https://github.com/Kulver-stukas/Chat-Archive-Exporter/issues/48) | open |
| Контекст и доступ | [#50 · UX-VAULT-01 — Restore explicit Vault opening and safe Change / Disconnect workflow](https://github.com/Kulver-stukas/Chat-Archive-Exporter/issues/50) | open |
| Настройки и виджет | [#52 · UX-WIDGET-01 — Keep dismissal tab-local and expose scoped monitoring actions](https://github.com/Kulver-stukas/Chat-Archive-Exporter/issues/52) | open |
| Контекст и доступ | [#58 · Centralized Permission Management and Non-blocking QA Execution](https://github.com/Kulver-stukas/Chat-Archive-Exporter/issues/58) | open |
| Сборка и этапы | [#71 · CAE transition · AD-88 combined migration candidate, M4 next, QA-0076 deferred](https://github.com/Kulver-stukas/Chat-Archive-Exporter/issues/71) | open |
| Контекст и доступ | [#73 · 0.2.2.85 · Side panel confirmations, reusable v3 handles and observable resource batches](https://github.com/Kulver-stukas/Chat-Archive-Exporter/issues/73) | open |
| Хранилище и сервис | [#77 · .87 · Validate Readable index before any output and qualify native writes](https://github.com/Kulver-stukas/Chat-Archive-Exporter/issues/77) | open |
| Навигация и общий UI | [#79 · B · Decouple UI and providers from operation control without adding features](https://github.com/Kulver-stukas/Chat-Archive-Exporter/issues/79) | open |
| Контекст и доступ | [#81 · C · Prove unattended folder access and recovery after all CAE pages close](https://github.com/Kulver-stukas/Chat-Archive-Exporter/issues/81) | open |
| Выгрузка и прогресс | [#82 · P0 · Unblock independent manual downloads and recover parked work across restarts](https://github.com/Kulver-stukas/Chat-Archive-Exporter/issues/82) | open |
| Выгрузка и прогресс | [#83 · Manual export · Plan offline, Vault-first and fresh downloads before attachment acquisition](https://github.com/Kulver-stukas/Chat-Archive-Exporter/issues/83) | open |
| Контекст и доступ | [#85 · Existing Vault Reconnection & Reconciliation — mandatory RC gate](https://github.com/Kulver-stukas/Chat-Archive-Exporter/issues/85) | open |

## SP-1 · S-44, S-50, TR-01 · #19, #85

[Удаление у провайдера, локальная корзина и исключение из зеркала](trash-lifecycle.md) · открыто.

[Сверка rev.2 → AH-88 и UX-1.2b](rev2-v3-gaps.md) · TR-01 обязателен для RC.

[UX-1.2c · ограничения AH-88 и приёмка Library](ah88-limits.md) · LIB-01/02 · обязательны для RC.

[UX-1.2d · Current, Configuration, Monitor и сверка S-25–37](sp1-views.md) · обсуждение SP-1 продолжается.

[UX-1.2e · Tools](discussions.md#sp-1--ux-12e--tools) · S-42, S-43, S-47, S-62, S-63.

[UX-1.2f · Vault, Settings, Tools](sp1-services.md) · S-38–43, S-47, S-54–59, S-62–63.

[UX-1.2g · Trash](sp1-trash.md) · S-44, S-50, TR-01.

[UX-1.2h · Popup → Vault](discussions.md#sp-1--ux-12h--popup--vault) · P-18–28.

- 2027-01-02 · [SP-1, итог](sp1-final.md) · [AH-88 и UX-1.2h, 63 позиции](sp1-audit.csv).

- 2027-01-02 · [UX-1.3 · SP-2, очереди, локализация](ux-1.3.md).

- [UX-1.3c · функциональная сверка и контрактный UI](ux13c-audit.md) · [40 имён действий AH-88](ux13c-commands.csv).

## D40 · 2 января 2027

[UI-0](ui-0/README.md) · [Аудит AH-88](ui-0/rc.md). UX-1.3c зафиксирован. Далее UI-1 и RC-A. Открыты границы переносимых настроек и экспорта локальной копии.

## D41 · UI1-RCA-01 · 2 January 2027

[UI-1 и RC-A](ui-1.md) · [Задание Gemini Neon](Gemini-Neon-UI1-RCA.md) · #71 #46. Решение о первой интеграции ограничено чтением jobs.batchStatus. Остальные новые действия остаются на стенде. Открыты испытания двух окон, клавиатура и восстановление сессии.
