# CLI Агент для работы с репозиториями пользователей на LangChain

CLI-приложение на TypeScript для работы с пользователями. На текущем этапе реализован каркас приложения и базовые операции над списком пользователей на in-memory репозитории. LangChain и интеграция с GitHub появятся на следующих этапах.

## Технологии

- TypeScript (strict, ESM, `moduleResolution: NodeNext`)
- Node.js >= 24
- pnpm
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
```

Флаг `--json` включает машиночитаемый вывод для команд `users list`, `users add` и `users show`:

```bash
node dist/index.js users list --json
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

## Коды выхода

| Код | Значение |
| --- | --- |
| `0` | Успех |
| `1` | Ошибка приложения: конфигурация, валидация, пользователь не найден |
| `2` | Ошибка использования CLI: неизвестная команда или флаг, отсутствующий аргумент |

## Ограничения текущего этапа

- Нет блокировок файла между процессами и кэширования: каждая операция читает файл заново.
- Не реализованы редактирование и удаление пользователей, пагинация, поиск и сортировка.
- Нет интеграции с LangChain, LLM-провайдерами и GitHub API.

## Структура проекта

```text
src/
├── index.ts                  # точка входа CLI
├── cli/                      # разбор аргументов, команды, вывод
├── config/                   # конфигурация из env
├── core/                     # ошибки, логгер, защита путей
├── domain/                   # модель пользователя и интерфейс репозитория
├── repositories/             # XML-хранилище и in-memory реализация
└── services/                 # бизнес-операции над пользователями
```

## Тестирование

```bash
pnpm test
```

Тесты расположены в `tests/` и покрывают конфигурацию, ошибки, логгер, защиту путей, репозиторий, сервис и CLI.
