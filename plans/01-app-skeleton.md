# План: каркас приложения

Статус: согласован и реализован
Задача: создание каркаса приложения
Этап: 1 (без LangChain)

## 1. Контекст

Проект — CLI-агент для работы с репозиториями пользователей (см. [README.md](../README.md)). Сейчас в репозитории присутствуют только [`README.md`](../README.md) и [`AGENTS.md`](../AGENTS.md), кода нет.

На первом этапе создаётся инфраструктурный каркас: сборка, линт, тесты, конфигурация, базовые примитивы (ошибки, логгер, защита путей), CLI-заглушка, а также **минимальная бизнес-логика — базовые операции над списком пользователей на in-memory репозитории**. LangChain, провайдеры LLM и доступ к GitHub API в этот этап **не входят**.

## 2. Цель этапа

Получить собираемый, линтуемый и покрытый тестами TypeScript-проект, который:
- запускается как CLI и корректно обрабатывает `--help`, `--version` и ошибочные аргументы;
- предоставляет операции над пользователями: показать список, добавить пользователя, посмотреть информацию о пользователе;
- хранит пользователей в in-memory репозитории за интерфейсом, чтобы позже заменить хранилище без изменения бизнес-логики и CLI.

## 3. Границы этапа

### Входит в этап
- pnpm-проект, Node.js >= 24, TypeScript strict, ESM (`moduleResolution: NodeNext`).
- Сборка через `tsc` в `dist/`, запуск через `bin`.
- ESLint 9 (flat config) + `typescript-eslint` + Prettier.
- vitest + покрытие ключевых модулей.
- Конфигурация из env-переменных с дефолтами в одном месте, валидация значений.
- `errors.ts` — иерархия ошибок приложения.
- `logger.ts` — уровни логирования, форматы `text`/`json`, маскирование секретов.
- `pathGuard.ts` — защита от выхода за пределы разрешённого корня.
- Доменный слой пользователей: модель, интерфейс репозитория, in-memory реализация, сервис с валидацией.
- CLI-команды: `users list`, `users add`, `users show <id>`, плюс `--help`, `--version`, коды выхода.
- `.env.example`, `.gitignore`, обновление README, `WORKLOG.md`.

### Не входит в этап
- LangChain и любые LLM-провайдеры.
- GitHub API, клонирование и анализ репозиториев.
- Персистентность пользователей (БД, файлы) — только in-memory.
- Редактирование и удаление пользователей, пагинация, поиск и сортировка.
- Публикация пакета в реестр, CI-пайплайн (обсуждается отдельно).

## 4. Технические решения

| Решение | Значение | Обоснование |
| --- | --- | --- |
| Пакетный менеджер | pnpm | указан в README |
| Модульная система | ESM, `"type": "module"` | требование AGENTS.md |
| TypeScript | `strict`, `moduleResolution: NodeNext`, `target: ES2022` | требование AGENTS.md |
| Сборка | `tsc -p tsconfig.build.json`, `outDir: dist`, source maps | без бандлера, минимум зависимостей |
| CLI-парсер | собственный разбор `process.argv` | этап 1 — минимум зависимостей; замена на библиотеку не затрагивает остальной код |
| Логирование | собственный логгер на `node:util` | без зависимостей, легко тестируется |
| Тесты | vitest | требование AGENTS.md |
| Линт/формат | ESLint 9 flat config + Prettier | стандарт экосистемы |
| Префикс env | `APP_` | единая конфигурационная область |
| Коды выхода | именованные константы: 0 — успех, 1 — ошибка приложения, 2 — ошибка использования | без «магических» чисел |
| Хранилище | in-memory репозиторий за интерфейсом `UserRepository` | позволяет заменить на БД/API без правок сервиса и CLI |
| Связывание слоёв | ручное внедрение зависимостей в `main.ts` | без DI-контейнера на этапе каркаса |

## 5. Структура проекта

```
.
├── .env.example
├── .gitignore
├── .prettierignore
├── .prettierrc.json
├── eslint.config.js
├── package.json
├── tsconfig.json
├── tsconfig.build.json
├── vitest.config.ts
├── plans/
│   └── 01-app-skeleton.md
├── src/
│   ├── index.ts                      # точка входа bin, shebang
│   ├── cli/
│   │   ├── main.ts                   # разбор аргументов, диспетчеризация, DI
│   │   ├── usage.ts                  # текст справки
│   │   ├── exitCodes.ts              # коды выхода
│   │   ├── render.ts                 # форматирование вывода text/json
│   │   └── commands/
│   │       ├── usersList.ts          # users list
│   │       ├── usersAdd.ts           # users add
│   │       └── usersShow.ts          # users show <id>
│   ├── config/
│   │   ├── config.ts                 # loadConfig(env): AppConfig
│   │   └── types.ts                  # AppConfig, LogLevel, LogFormat
│   ├── domain/
│   │   ├── user.ts                   # User, CreateUserInput, валидация полей
│   │   └── userRepository.ts         # интерфейс UserRepository
│   ├── repositories/
│   │   └── inMemoryUserRepository.ts # реализация на Map
│   ├── services/
│   │   └── userService.ts            # бизнес-операции над пользователями
│   └── core/
│       ├── errors.ts                 # AppError и наследники, isAppError
│       ├── logger.ts                 # createLogger(config)
│       └── pathGuard.ts              # resolveInsideRoot / assertInsideRoot
├── tests/
│   ├── cli.main.test.ts
│   ├── cli.users.test.ts
│   ├── config.test.ts
│   ├── errors.test.ts
│   ├── inMemoryUserRepository.test.ts
│   ├── logger.test.ts
│   ├── pathGuard.test.ts
│   └── userService.test.ts
├── PROMTS.md
├── WORKLOG.md
└── README.md
```

## 6. Архитектура

```mermaid
flowchart TD
  A[process.argv] --> B[src/index.ts]
  B --> C[cli/main.ts разбор аргументов]
  C -->|--help| D[usage.ts]
  C -->|--version| E[версия из package.json]
  C -->|users list| F[commands/usersList.ts]
  C -->|users add| G[commands/usersAdd.ts]
  C -->|users show id| H[commands/usersShow.ts]
  C -->|неизвестная команда| I[CliUsageError код 2]
  F --> J[UserService]
  G --> J
  H --> J
  J --> K[UserRepository интерфейс]
  K --> L[InMemoryUserRepository Map]
  C --> M[config/loadConfig]
  M --> N[core/logger]
  J --> O[core/errors]
  F --> P[cli/render.ts text или json]
  G --> P
  H --> P
```

Слои и направление зависимостей: `cli → services → domain ← repositories`. Домен не знает про CLI, логгер и конфигурацию. Репозиторий подставляется в сервис через конструктор в `cli/main.ts`.

## 7. Бизнес-логика: пользователи

### Модель
```ts
// domain/user.ts
interface User {
  id: string;        // crypto.randomUUID()
  name: string;      // непустая строка, trim
  email: string;     // валидный email, уникальный
  createdAt: string; // ISO 8601
}

interface CreateUserInput {
  name: string;
  email: string;
}
```

### Репозиторий
```ts
// domain/userRepository.ts
interface UserRepository {
  findAll(): Promise<User[]>;
  findById(id: string): Promise<User | undefined>;
  findByEmail(email: string): Promise<User | undefined>;
  add(user: User): Promise<User>;
}
```
Реализация [`InMemoryUserRepository`](../src/repositories/inMemoryUserRepository.ts) хранит данные в `Map<string, User>`, порядок добавления сохраняется для стабильного вывода списка. Данные живут в рамках процесса.

### Сервис
`UserService` — единственная точка бизнес-операций:
- `listUsers(): Promise<User[]>` — все пользователи.
- `addUser(input: CreateUserInput): Promise<User>` — валидация (`name` не пустое, `email` корректен), проверка уникальности email, генерация `id` и `createdAt`.
- `getUser(id: string): Promise<User>` — пользователь по id, иначе `UserNotFoundError`.

### Ошибки домена
Добавляются в [`errors.ts`](../src/core/errors.ts): `ValidationError`, `UserNotFoundError`, `DuplicateUserError` (наследники `AppError`).

## 8. CLI-контракт

| Команда | Поведение | Код выхода |
| --- | --- | --- |
| `--help`, `-h`, без аргументов | справка со списком команд | 0 |
| `--version`, `-v` | версия из `package.json` | 0 |
| `users list` | список пользователей (id, name, email) | 0 |
| `users add --name <name> --email <email>` | добавляет пользователя, выводит созданную запись | 0 |
| `users show <id>` | информация о пользователе | 0 |
| `users show <несуществующий id>` | сообщение об ошибке в stderr | 1 |
| `users add` без обязательных флагов / невалидные данные | сообщение об ошибке в stderr | 2 для аргументов, 1 для валидации |
| неизвестная команда или флаг | сообщение + подсказка `--help` | 2 |

Формат вывода: по умолчанию человекочитаемый текст; флаг `--json` (для `users list`, `users add`, `users show`) выводит одну JSON-структуру. Пустой список — понятное сообщение, а не пустой вывод.

Ограничение этапа: in-memory хранилище не переживает завершение процесса, поэтому `users add` и последующий отдельный запуск `users list` не увидят добавленную запись. Для демонстрации и тестов предусмотрена необязательная env-переменная `APP_SEED_USERS` с JSON-массивом пользователей, загружаемым в репозиторий при старте.

## 9. Конфигурация

Все значения читаются в [`src/config/config.ts`](../src/config/config.ts), дефолты заданы в одном месте, невалидные значения приводят к `ConfigError`.

| Переменная | Тип | Дефолт | Правило валидации |
| --- | --- | --- | --- |
| `APP_LOG_LEVEL` | `debug \| info \| warn \| error` | `info` | одно из перечисленных значений |
| `APP_LOG_FORMAT` | `text \| json` | `text` | одно из перечисленных значений |
| `APP_WORKSPACE_ROOT` | string | `process.cwd()` | непустая строка, приводится к абсолютному пути |
| `APP_REQUEST_TIMEOUT_MS` | number | `30000` | целое число > 0 |
| `APP_SEED_USERS` | JSON-массив `{ name, email }` | `[]` | валидный JSON, каждый элемент проходит валидацию пользователя |

Принципы: содержимое env не логируется; секретные значения маскируются по имени переменной.

## 10. Содержание инфраструктурных модулей

### errors.ts
- `AppError` (базовый, поля `code`, `context`, `cause`) и наследники: `ConfigError`, `CliUsageError`, `PathAccessError`, `ValidationError`, `UserNotFoundError`, `DuplicateUserError`, `UnexpectedError`.
- Функция `isAppError(value): value is AppError`.
- Запрещено бросать строки (требование AGENTS.md).

### logger.ts
- Уровни `debug < info < warn < error`, отсечение по `APP_LOG_LEVEL`.
- Форматы: `text` и `json`.
- `info`/`debug` — в stdout, `warn`/`error` — в stderr.
- Маскирование значений переменных, чьи имена соответствуют `TOKEN|KEY|SECRET|PASSWORD` (регистронезависимо).
- Возможность подменить поток вывода для тестов.

### pathGuard.ts
- `resolveInsideRoot(root, target): string` — абсолютный путь с проверкой, что он внутри `root`.
- `assertInsideRoot(root, target): void` — бросает `PathAccessError` при выходе за корень (включая `..`-сегменты).
- Кросс-платформенная проверка через `path.relative` (Windows и POSIX).

## 11. Шаги выполнения

1. Инициализировать pnpm-проект: `package.json` (name, version, `"type": "module"`, `engines.node >= 24`, `bin`), скрипты `build`, `start`, `dev`, `typecheck`, `lint`, `lint:fix`, `format`, `format:check`, `test`, `test:watch`.
2. Добавить `tsconfig.json` (strict, NodeNext, ES2022, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) и `tsconfig.build.json` (`outDir: dist`, `rootDir: src`, source maps).
3. Настроить ESLint 9 flat config + `typescript-eslint` + `eslint-config-prettier`, `.prettierrc.json`, `.prettierignore`, `.gitignore`.
4. Настроить vitest: `vitest.config.ts`, окружение Node, покрытие v8.
5. Реализовать [`src/core/errors.ts`](../src/core/errors.ts) со всеми классами ошибок.
6. Реализовать [`src/config/types.ts`](../src/config/types.ts) и [`src/config/config.ts`](../src/config/config.ts) с валидацией, дефолтами и разбором `APP_SEED_USERS`.
7. Реализовать [`src/core/logger.ts`](../src/core/logger.ts).
8. Реализовать [`src/core/pathGuard.ts`](../src/core/pathGuard.ts).
9. Реализовать домен: [`src/domain/user.ts`](../src/domain/user.ts) (модель + валидация) и [`src/domain/userRepository.ts`](../src/domain/userRepository.ts) (интерфейс).
10. Реализовать [`src/repositories/inMemoryUserRepository.ts`](../src/repositories/inMemoryUserRepository.ts).
11. Реализовать [`src/services/userService.ts`](../src/services/userService.ts) с операциями list/add/get и бизнес-валидацией.
12. Реализовать CLI: `exitCodes.ts`, `usage.ts`, `render.ts`, команды `users list` / `users add` / `users show`, диспетчеризацию и DI в [`src/cli/main.ts`](../src/cli/main.ts), точку входа [`src/index.ts`](../src/index.ts) с shebang.
13. Написать тесты: config, errors, logger, pathGuard, inMemoryUserRepository, userService, разбор аргументов и вывод CLI-команд.
14. Создать `.env.example` с описанием переменных и безопасными значениями по умолчанию.
15. Обновить README: назначение, требования, установка, команды, примеры работы с пользователями, конфигурация, поведение CLI и коды выхода.
16. Создать `WORKLOG.md` и внести записи по завершённым пунктам; вести `PROMTS.md`.

## 12. Критерии приёмки

- `pnpm install` выполняется без ошибок, lock-файл закоммичен.
- `pnpm build` проходит без ошибок и предупреждений, в `dist/` есть исполняемый `index.js`.
- `pnpm typecheck` и `pnpm lint` проходят без ошибок и предупреждений.
- `pnpm test` — все тесты зелёные; покрыты: конфигурация (включая `APP_SEED_USERS`), иерархия ошибок, логгер, защита путей, репозиторий, сервис, разбор аргументов и вывод CLI.
- `node dist/index.js --help` и `--version` завершаются кодом 0; неизвестная команда — кодом 2.
- `users add --name Иван --email ivan@example.com` создаёт пользователя и печатает его с кодом 0; повторный email в одном процессе даёт `DuplicateUserError`.
- `APP_SEED_USERS='[{"name":"Иван","email":"ivan@example.com"}]' node dist/index.js users list` показывает пользователя; `users show <id>` выводит информацию, несуществующий id — ошибку с кодом 1.
- `--json` даёт машиночитаемый вывод для всех трёх команд.
- `APP_LOG_LEVEL=invalid node dist/index.js` завершается кодом 1 с понятным сообщением.
- Секреты и локальные пути не попадают в репозиторий; `.env` в `.gitignore`.
- Публичное поведение описано в README; записи в `WORKLOG.md` присутствуют.

## 13. Решения по открытым вопросам

- CI (GitHub Actions) на этом этапе не добавляем.
- Публикация пакета в реестр не нужна; имя пакета и `bin` — `user-repository-agent`.
- Для демонстрации достаточно seed-переменной `APP_SEED_USERS`; файловый репозиторий сейчас не нужен.
