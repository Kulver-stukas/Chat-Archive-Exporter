(function(N){
 'use strict';
 const labels={
  title:['Last resource batch','Последняя партия ресурсов'],read:['Check status','Проверить статус'],
  live:['Working Vault · Read only','Working Vault · Только чтение'],sample:['Sample data','Тестовые данные'],
  hint:['Uploads and versions in this browser session','Вложения и версии в этом сеансе браузера'],
  idle:['No batch recorded','Нет данных о партиях'],running:['Running','Выполняется'],partial:['Partial','Частично'],
  interrupted:['Interrupted','Прервано'],completed:['Completed','Завершено'],failed:['Failed','Ошибка'],
  empty:['No eligible resources','Нет доступных ресурсов'],loading:['Checking…','Проверка…'],
  saved:['Saved','Сохранено'],skipped:['Skipped','Пропущено'],remaining:['Remaining','Осталось'],
  inspect:['Inspect the saved path before retrying.','Перед повтором проверьте сохранённый путь.'],
  ACCESS_REQUIRED:['Connect the workspace and Working Vault.','Подключите рабочую область и Working Vault.'],
  STALE_SCOPE:['Workspace changed. Check again.','Рабочая область изменилась. Повторите проверку.'],
  UNAVAILABLE:['Status unavailable. Inspect before retrying.','Статус недоступен. Проверьте данные перед повтором.'],
  INVALID:['Invalid request','Некорректный запрос'],UNSUPPORTED:['Unavailable here','Здесь недоступно']
 };
 N.translate=(lang,extra={})=>key=>(labels[key]||extra[key]||labels.UNAVAILABLE)[lang==='ru'?1:0];
})(globalThis.CAEUI1);
