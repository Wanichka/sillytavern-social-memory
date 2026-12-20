// Keep application strings separate from story text and connection profile names.
export const languageNames = {en:'English', ru:'Русский'};
const key = 'waniSocialMemory';
export function interfaceLanguage(c) {
    const saved=c.extensionSettings?.[key]?.uiLanguage;
    if(saved==='ru' || saved==='en') return saved;
    return /^ru(?:[-_]|$)/i.test(c.getCurrentLocale?.() ?? '') ? 'ru' : 'en';
}
export function saveInterfaceLanguage(c,language) {
    if(!Object.hasOwn(languageNames,language)) return;
    c.extensionSettings[key] ??= {};
    c.extensionSettings[key].uiLanguage=language;
    c.saveSettingsDebounced();
}
const ru={
    'Load shared settings':'Подставить общие настройки',
    'Saving a model updates defaults for new chats. Enabling memory applies only to this chat.':'При сохранении настроек с ID модели они станут общими для новых чатов. Память включается отдельно в каждом чате.',
    'Initialize relationships':'Инициализировать отношения',
    'Memory':'Память', 'Recap':'Пересказ', 'Archive':'Архив', 'Settings':'Настройки',
    'Observer':'Наблюдатель', 'Simulator':'Симулятор', 'Director':'Режиссёр',
    'Off':'Выключено', 'Stop':'Остановить', 'Update':'Обновить', '+ Add entry':'+ Запись',
    'Pending':'В очереди', 'Auto':'Авто', 'Prompt':'В контекст', 'tokens':'ток.',
    'Set a model ID in Settings to analyze replies. You can already browse the recap.':'Для анализа ответов укажи ID модели в настройках. Пересказ уже можно читать.',
    'Update sends one request using the selected connection.':'Кнопка «Обновить» отправит один запрос через выбранное подключение.',
    'Review batch':'Разобрать часть', 'Load file':'Из файла', 'Use chat':'Из чата',
    'Imported file':'Загруженный файл', 'Chat message #':'Сообщение №', 'No recap found':'Пересказ не найден',
    'Entries':'Записей', 'Pending review':'Осталось разобрать',
    'Review batch sends one batch to the model. Local parsing is free.':'Кнопка «Разобрать часть» отправит модели одну часть пересказа. Локальный разбор бесплатный.',
    'Hide spoilers':'Скрыть спойлеры', 'Show entries':'Показать записи', 'Search':'Поиск', 'All':'Все',
    'No entries yet.':'Записей пока нет.', 'Manual':'Вручную', 'Known by':'Кто знает', 'unknown':'не указано',
    'Characters':'Персонажи', 'Mentions':'Упоминания', 'Timeline':'Хронология', 'Locations':'Места',
    'Secrets':'Секреты', 'Relationships':'Отношения', 'Plans':'Планы', 'Active quests':'Текущие задачи',
    'Character':'Персонаж', 'Relationship':'Отношения', 'Intention':'Намерение', 'Event':'Событие', 'Secret':'Секрет',
    'Private motive':'Личный мотив', 'Potential NPC':'Возможный NPC',
    'Edit':'Изменить', 'Unpin':'Открепить', 'Pin':'Закрепить', 'Restore':'Вернуть', 'Archive entry':'В архив',
    'Delete':'Удалить', 'Delete this entry?':'Удалить эту запись?', 'From → To':'Кто → к кому',
    'Type':'Тип', 'Participants':'Участники', 'Description':'Описание', 'Story date':'Игровая дата',
    'Save':'Сохранить', 'Cancel':'Отмена', 'Close':'Закрыть',
    'Current Chat Completion proxy':'Текущий прокси Chat Completion', 'Profile unavailable':'Профиль недоступен',
    'Interface language':'Язык интерфейса', 'Memory language':'Язык записей',
    'Enable memory for this chat':'Включить память в этом чате', 'Connection':'Подключение',
    'Model ID':'ID модели', 'Exact model ID from your proxy':'Точный ID модели на прокси',
    'Applies to new and updated entries. Existing entries and the source recap stay as written.':'Язык применяется к новым и обновляемым записям. Старые записи и сам пересказ сохраняют исходный язык.',
    'Mode':'Режим', 'Intensity':'Интенсивность', 'Low':'Низкая', 'Medium':'Средняя', 'High':'Высокая',
    'Frequency':'Частота', 'Manual only':'Только вручную', 'Every reply':'Каждый ответ',
    'Every 3 replies':'Каждые 3 ответа', 'Every 5 replies':'Каждые 5 ответов',
    'Input budget (tokens)':'Лимит входа (ток.)', 'Max output (tokens)':'Лимит ответа (ток.)',
    'Main prompt budget (tokens)':'В основной промт (ток.)', 'Hide spoilers by default':'Скрывать спойлеры по умолчанию',
    'Analysis sends selected chat excerpts, thoughts and facts to the chosen model. Charges may apply. SillyTavern saves this chat’s memory on its server.':'При анализе выбранная модель получает фрагменты чата, мысли и факты. Запросы могут быть платными. Память чата хранится на сервере SillyTavern.',
    'Save settings':'Сохранить настройки', 'Successful requests':'Успешных запросов', 'input':'вход', 'output':'выход',
    'Export JSON':'Экспорт JSON', 'Import JSON':'Импорт JSON', 'Reload file':'Перечитать файл',
    'Replace this chat’s memory with the contents of the JSON file?':'Заменить память этого чата данными из JSON-файла?',
    'Loading memory…':'Загружаю память…', 'Open a chat to get started.':'Открой чат, чтобы начать.',
    'Ready':'Готово', 'Canceled':'Отменено', 'Error':'Ошибка', 'Saved to disk':'Сохранено на диске',
    'Invalid JSON. No changes were saved.':'Некорректный JSON. Изменения не сохранены.',
    'Chat history changed. Affected automatic updates were undone.':'История чата изменилась. Связанные с ней автоматические правки отменены.',
    'Invalid message reference.':'Неверная ссылка на сообщение.',
    'Reviewing a recap batch…':'Разбираю часть пересказа…', 'Analyzing recent turns…':'Анализирую новые ходы…',
    'The chat changed during analysis. Result discarded.':'За время анализа чат изменился. Ответ пропущен.',
    'Enter the model ID used by your proxy.':'Укажи ID модели на прокси.',
    'No valid recap sections found.':'Не удалось найти разделы пересказа.',
    'Select an available Chat Completion profile.':'Выбери доступный профиль Chat Completion.',
    'Select a Chat Completion connection.':'Выбери подключение Chat Completion.',
    'Configure a reverse proxy or select a separate profile.':'Настрой обратный прокси или выбери отдельный профиль.',
    'Check the model ID and save the connection settings.':'Проверь ID модели и сохрани настройки подключения.',
    'Request canceled.':'Запрос отменён.',
    'The model returned no text. Check the ID, connection and output limit.':'Модель вернула пустой ответ. Проверь ID, подключение и лимит ответа.',
    'Another tab changed this file. Reload it to continue.':'Файл изменился в другой вкладке. Перечитай его, чтобы продолжить.',
    'No new replies to analyze.':'Нет новых ответов для анализа.',
    'Increase the input limit to fit the longest recap entry.':'Увеличь лимит входа, чтобы вместить самую длинную запись пересказа.',
    'No new recap entries.':'В пересказе нет новых записей.', 'The input limit is too low.':'Слишком маленький лимит входа.',
    'Invalid Social Memory file.':'Некорректный файл Social Memory.',
    'Check the entry type, participants and description.':'Проверь тип записи, участников и описание.',
    'Expected JSON with a changes array of up to 3 operations.':'Ожидался JSON с массивом changes до трёх операций.',
    'Unknown operation.':'Неизвестная операция.', 'Unknown or duplicate ID.':'Неизвестный или повторный ID.',
    'Saving settings…':'Сохраняю настройки…',
    'Preparing initialization…':'Подготовка к инициализации…',
    'File operation timed out. Reload the file and verify settings.':'Таверна не ответила вовремя. Перечитай файл и проверь настройки.',
    'Match names':'Сверить имена',
    'Replace names in recap records? Check spelling and case.':'Заменить имена в записях из пересказа? Проверь совпадения. В описаниях может понадобиться поправить падежи.',
    'Review mirrors':'Проверить дубли',
    'Mark the first as shared (↔) and archive the second? Cancel skips this pair.':'Сделать первую запись общей (↔) и отправить вторую в архив? «Отмена» пропустит эту пару.',
    'Neon thinking':'Размышления Neon', 'Low effort':'Низкий уровень', '1024 tokens':'1024 токена', 'Provider default':'По умолчанию у провайдера',
    'Google AI Studio may require the optional Neon server patch. Budget support depends on your proxy.':'Для Google AI Studio может понадобиться серверный патч Neon. Поддержка лимита зависит от прокси.',
    'Incomplete entry.':'Неполная запись.',
};
export function translate(language,text) {
    return language==='ru' && Object.hasOwn(ru,text) ? ru[text] : text;
}
export function statusText(language,message) {
    if(language!=='ru') return message;
    return translate(language,message)
        .replace(/^Recap #(\d+) · entries: (\d+)$/, 'Пересказ №$1 · записей: $2')
        .replace(/^Changes: (\d+) · input (\d+) \/ output (\d+)$/, 'Изменений: $1 · вход $2 / выход $3')
        .replace(/^SillyTavern counted (\d+) tokens\. Increase the input budget\.$/, 'SillyTavern насчитал $1 ток. Увеличь лимит входа.')
        .replace(/^Could not read (.+ · HTTP \d+)$/, 'Не удалось прочитать $1')
        .replace(/^Could not save (.+ · HTTP \d+)$/, 'Не удалось сохранить $1');
}
