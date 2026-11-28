# CLI Агент для работы с репозиториями пользователей на LangChain

CLI-приложение на TypeScript для работы с пользователями и выполнения текстовых запросов к LLM через LangChain. Пользователи хранятся в XML-файле, запросы к LLM выполняются командой `ask`. Инструменты (tool calling), агенты и интеграция с GitHub появятся на следующих этапах.

## Технологии

- TypeScript (strict, ESM, `moduleResolution: NodeNext`)
- Node.js >= 24
- pnpm
- LangChain (`@langchain/core`, `@langchain/openai`)
- vitest
- ESLint 9 + Prettier

## Требования

- Node.js 24 или новее
- pnpm. Если pnpm не установлен, используйте corepack: `corepack pnpm <команда>`

## Установка и сборка

```bash
pnpm install
pnpm build
```

## Команды разработки

| Команда | Назначение |
| --- | --- |
| `pnpm build` | Сборка в `dist/` через `tsc` |
| `pnpm start` | Запуск собранного CLI |
| `pnpm dev` | Сборка и запуск CLI |
| `pnpm typecheck` | Проверка типов без эмита |
| `pnpm lint` | Проверка ESLint |
| `pnpm lint:fix` | Автоисправление замечаний ESLint |
| `pnpm format` | Форматирование Prettier |
| `pnpm format:check` | Проверка форматирования |
| `pnpm test` | Однократный прогон тестов |
| `pnpm test:watch` | Тесты в режиме наблюдения |
| `pnpm test:coverage` | Тесты с покрытием |

## Использование CLI

```bash
node dist/index.js --help
node dist/index.js --version
node dist/index.js users list
node dist/index.js users add --name "Иван" --email ivan@example.com
node dist/index.js users show <id>
node dist/index.js ask "Объясни, что такое ESM"
```

Флаг `--json` включает машиночитаемый вывод для команд `users list`, `users add`, `users show` и `ask`:

```bash
node dist/index.js users list --json
node dist/index.js ask "Кратко: что такое ESM?" --json
```

### Пример работы

```bash
node dist/index.js users add --name "Иван" --email ivan@example.com
```

Вывод:

```text
Пользователь добавлен
ID: 3f1c0f7e-6a4b-4f1e-9c2a-8b5d0e7a1c33
Имя: Иван
Email: ivan@example.com
Создан: 2026-01-01T00:00:00.000Z
```

## Конфигурация

Конфигурация читается из переменных окружения. Дефолты заданы в [`src/config/config.ts`](src/config/config.ts), пример — в [`.env.example`](.env.example). Файл `.env` не коммитится; его можно передать через `node --env-file=.env dist/index.js`.

| Переменная | Тип | Дефолт | Описание |
| --- | --- | --- | --- |
| `APP_LOG_LEVEL` | `debug \| info \| warn \| error` | `info` | Минимальный уровень логирования |
| `APP_LOG_FORMAT` | `text \| json` | `text` | Формат вывода логов |
| `APP_WORKSPACE_ROOT` | путь | текущий каталог | Корень, внутри которого разрешены операции с путями |
| `APP_USERS_FILE` | путь | `data/users.xml` | Путь к XML-файлу пользователей относительно `APP_WORKSPACE_ROOT`; выход за корень запрещён |
| `APP_REQUEST_TIMEOUT_MS` | целое > 0 | `30000` | Таймаут внешних запросов, мс |
| `APP_SEED_USERS` | JSON-массив `{ "name", "email" }` | `[]` | Пользователи, добавляемые при старте, если такого email ещё нет |
| `APP_LLM_PROVIDER` | `openai` | `openai` | LLM-провайдер |
| `APP_LLM_MODEL` | строка | `gpt-4o-mini` | Имя модели |
| `APP_LLM_API_KEY` | строка | — | Ключ API; обязателен только для `ask`, не логируется |
| `APP_LLM_BASE_URL` | URL | — | OpenAI-совместимый endpoint |
| `APP_LLM_TEMPERATURE` | число от `0` до `2` | `0.2` | Температура генерации |
| `APP_LLM_MAX_TOKENS` | целое > 0 | — | Лимит токенов ответа; по умолчанию — настройка провайдера |

Пример предзаполнения:

```bash
APP_SEED_USERS='[{"name":"Иван","email":"ivan@example.com"}]' node dist/index.js users list
```

В PowerShell переменные задаются через `$env:APP_SEED_USERS = '[...]'`.

## Хранение данных

Пользователи хранятся в XML-файле (`APP_USERS_FILE`, по умолчанию `data/users.xml` внутри рабочего корня). Каталог создаётся автоматически, запись выполняется атомарно через временный файл.

Формат файла:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<users>
  <user>
    <id>3f1c0f7e-6a4b-4f1e-9c2a-8b5d0e7a1c33</id>
    <name>Иван</name>
    <email>ivan@example.com</email>
    <createdAt>2026-01-01T00:00:00.000Z</createdAt>
  </user>
</users>
```

Пустой или отсутствующий файл означает пустой список. Повреждённый XML приводит к ошибке хранилища и коду выхода `1`. In-memory реализация репозитория сохранена в проекте и используется в тестах.

## Запросы к LLM

Команда `ask` отправляет один текстовый запрос через LangChain (`ChatOpenAI`) и печатает ответ:

```bash
node dist/index.js ask "Объясни, что такое ESM"
node dist/index.js ask "Придумай имя" --system "Отвечай одним словом"
echo "Переведи на английский: привет" | node dist/index.js ask
node dist/index.js ask "Кратко: что такое ESM?" --json
```

- Скрипт `pnpm ask -- "<запрос>"` автоматически подхватывает переменные из `.env` (Node.js `--env-file-if-exists`); отсутствие файла не является ошибкой.
- Промт собирается из позиционных аргументов; если их нет — читается из stdin.
- `--system <текст>` задаёт системное сообщение.
- `--json` выводит `{ "text": "..." }`.
- Поддерживается терминатор `--`, если промт начинается с дефиса.
- Таймаут запроса задаётся `APP_REQUEST_TIMEOUT_MS`; автоматические ретраи отключены.
- `APP_LLM_BASE_URL` позволяет работать с OpenAI-совместимыми API (OpenRouter, Ollama, vLLM, LM Studio). Для локальных серверов без авторизации укажите любой непустой `APP_LLM_API_KEY`.
- Ошибки авторизации, лимитов, сети и таймаута возвращают код `1` и сообщение на русском. Ключ и заголовки запроса не логируются.
- Инструменты, стриминг, история диалога и агенты не используются.

## Коды выхода

| Код | Значение |
| --- | --- |
| `0` | Успех |
| `1` | Ошибка приложения: конфигурация, валидация, пользователь не найден |
| `2` | Ошибка использования CLI: неизвестная команда или флаг, отсутствующий аргумент |

## Ограничения текущего этапа

- Нет блокировок файла между процессами и кэширования: каждая операция читает файл заново.
- Не реализованы редактирование и удаление пользователей, пагинация, поиск и сортировка.
- LLM используется только для одиночных текстовых запросов: нет инструментов, агентов, стриминга, истории диалога и памяти.
- Нет интеграции с GitHub API.

## Структура проекта

```text
src/
├── index.ts                  # точка входа CLI
├── cli/                      # разбор аргументов, команды, вывод
├── config/                   # конфигурация из env
├── core/                     # ошибки, логгер, защита путей
├── domain/                   # модель пользователя, интерфейс репозитория, порт LlmClient
├── llm/                      # адаптер LangChain и фабрика LLM-клиента
├── repositories/             # XML-хранилище и in-memory реализация
└── services/                 # операции над пользователями и ChatService
```

## Тестирование

```bash
pnpm test
```

Тесты расположены в `tests/` и покрывают конфигурацию, ошибки, логгер, защиту путей, репозиторий, сервис и CLI.
