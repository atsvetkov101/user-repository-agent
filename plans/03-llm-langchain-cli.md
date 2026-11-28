# План: подключение LangChain и CLI-команда текстовых запросов к LLM

Статус: реализован
Задача: подключить LangChain для выполнения запросов к LLM и расширить CLI командой текстового запроса
Этап: 3 (только текстовые запросы, без инструментов и агентов)

## 1. Контекст

Сейчас проект умеет работать только с пользователями: [`src/cli/main.ts`](../src/cli/main.ts) разбирает аргументы и диспетчеризует команды `users`, а LangChain и LLM-провайдеры не подключены (см. [README.md](../README.md), раздел «Ограничения текущего этапа»).

Первый шаг интеграции — научить CLI отправлять один текстовый запрос в LLM и печатать ответ. Без инструментов (tool calling), агентов, памяти диалога и стриминга. Это позволит проверить сквозной путь «CLI → сервис → порт → LangChain → провайдер» и заложить основу для следующих этапов.

## 2. Цель

Добавить команду `ask`, которая:

- принимает текст запроса из аргументов или stdin;
- опционально принимает системный промт через `--system`;
- отправляет сообщения в LLM через LangChain;
- печатает ответ в stdout (в текстовом или JSON-виде);
- корректно обрабатывает ошибки конфигурации, сети и провайдера, не раскрывая секреты.

При этом существующие команды `users` продолжают работать без переменных окружения LLM.

## 3. Границы

### Входит

- Зависимости `@langchain/core` и `@langchain/openai`.
- Конфигурация LLM из env с дефолтами и валидацией.
- Доменный порт `LlmClient` и тип сообщений.
- Инфраструктурный адаптер `LangChainLlmClient` на `ChatOpenAI`.
- Фабрика `createLlmClient` с ленивой проверкой API-ключа.
- Сервис `ChatService` с валидацией запроса.
- CLI-команда `ask` с флагами `--system`, `--json` и чтением промта из stdin.
- Новый класс ошибки `LlmError` с кодом `LLM_ERROR`.
- Тесты без сетевых вызовов: фейковый `LlmClient` и фейковая chat-модель.
- Обновление `.env.example`, README, WORKLOG, PROMTS.

### Не входит

- Инструменты, tool calling, LangGraph, агенты и MCP.
- Стриминг ответа.
- История диалога, сессии, память.
- RAG, embeddings, векторные хранилища.
- Провайдеры кроме OpenAI и OpenAI-совместимых endpoint'ов.
- GitHub API и работа с репозиториями.
- Ретраи, кэширование, учёт токенов и стоимости.
- Изменение поведения команд `users`.

## 4. Технические решения

| Решение | Значение | Обоснование |
| --- | --- | --- |
| Интеграция LangChain | `@langchain/openai` + `@langchain/core` | для одиночного chat-запроса достаточно этих пакетов |
| Umbrella-пакет `langchain` | не подключаем | меньше зависимостей, не нужны агенты и tools |
| Изоляция LangChain | адаптер за портом `LlmClient` | домен и сервис не зависят от библиотеки, легко тестировать и заменить |
| Провайдер | `openai` + необязательный `baseURL` | покрывает OpenAI, OpenRouter, Ollama, vLLM, LM Studio и другие OpenAI-совместимые API |
| Метод запроса | `model.invoke(messages)` без стриминга | минимальный объём для первого шага |
| Сообщения | `SystemMessage` / `HumanMessage`, текст ответа через `message.text` с fallback на строковый `content` | учитывает разные форматы content blocks |
| Таймаут | `config.requestTimeoutMs` → `ChatOpenAI.timeout` | переиспользуем существующую настройку, без «магических» чисел |
| Ретраи | `maxRetries: 0` | CLI не должен молча повторять платные запросы |
| API-ключ | проверяется лениво в фабрике, а не в `loadConfig` | команды `users` и `--help` работают без LLM-окружения |
| Ошибки провайдера | `LlmError` (`LLM_ERROR`), исходная ошибка в `cause` | единый контракт ошибок приложения |
| Вывод | только ответ в stdout, диагностика в stderr | вывод пригоден для пайпов |
| Тесты | внедрение фейкового `LlmClient` / chat-модели | никаких сетевых вызовов в CI |

## 5. Конфигурация

Новые переменные окружения (дефолты — константы в [`src/config/config.ts`](../src/config/config.ts)):

| Переменная | Тип | Дефолт | Валидация | Описание |
| --- | --- | --- | --- | --- |
| `APP_LLM_PROVIDER` | `openai` | `openai` | только известные значения | провайдер LLM |
| `APP_LLM_MODEL` | строка | `gpt-4o-mini` | непустая | имя модели |
| `APP_LLM_API_KEY` | строка | — | проверяется при вызове `ask` | ключ API; не логируется |
| `APP_LLM_BASE_URL` | URL | — | абсолютный `http(s)` URL | OpenAI-совместимый endpoint |
| `APP_LLM_TEMPERATURE` | число | `0.2` | от `0` до `2` | температура генерации |
| `APP_LLM_MAX_TOKENS` | целое > 0 | — | если задано | лимит токенов ответа; по умолчанию — настройка провайдера |
| `APP_REQUEST_TIMEOUT_MS` | целое > 0 | `30000` | существующая | таймаут запроса к LLM |

Правила:

- `loadConfig` валидирует формат и диапазоны LLM-настроек, но **не требует** `APP_LLM_API_KEY`.
- `createLlmClient` бросает `ConfigError` с указанием переменной `APP_LLM_API_KEY`, если ключ не задан, — только при выполнении `ask`.
- Для локальных OpenAI-совместимых серверов без авторизации допускается любой непустой плейсхолдер в `APP_LLM_API_KEY`; это документируется в README.
- Секреты не попадают в логи: логгер уже маскирует поля с именами, содержащими `key`/`token`/`secret`/`password`, а конфигурация целиком не логируется.
- Пустые значения переменных трактуются как «не задано».

## 6. Архитектура

```mermaid
flowchart TD
  A[cli/main.ts] -->|ask| B[commands/ask.ts]
  B --> C[ChatService]
  C --> D[LlmClient порт]
  D --> E[LangChainLlmClient]
  E --> F[ChatOpenAI @langchain/openai]
  F --> G[LLM API]
  A --> H[createLlmClient фабрика]
  H --> E
  A --> I[config/loadConfig]
  C --> J[core/errors LlmError]
  B --> K[cli/render.ts text/json]
```

Направление зависимостей: `cli → services → domain ← llm` (адаптер). Слой `src/llm` — инфраструктурный, как `src/repositories`: реализует доменный порт и знает про внешнюю библиотеку, а сервис и CLI — нет.

## 7. Контракты

```ts
// src/domain/llm.ts
export type LlmRole = 'system' | 'user';

export interface LlmMessage {
  readonly role: LlmRole;
  readonly content: string;
}

/** Порт клиента LLM: реализация может быть LangChain, HTTP или фейковой в тестах. */
export interface LlmClient {
  complete(messages: readonly LlmMessage[]): Promise<string>;
}
```

```ts
// src/services/chatService.ts
export interface ChatServiceOptions {
  readonly client: LlmClient;
  readonly defaultSystemPrompt?: string;
}

export class ChatService {
  constructor(options: ChatServiceOptions);

  /** Валидирует запрос, собирает сообщения и возвращает текст ответа. */
  ask(prompt: string, systemPrompt?: string): Promise<string>;
}
```

```ts
// src/llm/langChainLlmClient.ts
import type { BaseMessage } from '@langchain/core/messages';
import type { LlmClient, LlmMessage } from '../domain/llm.js';

export interface ChatModelPort {
  invoke(messages: BaseMessage[]): Promise<{ content: unknown; text?: string }>;
}

export function toLangChainMessages(messages: readonly LlmMessage[]): BaseMessage[];
export function extractMessageText(message: { content: unknown; text?: string }): string;

export class LangChainLlmClient implements LlmClient {
  constructor(model: ChatModelPort);
  complete(messages: readonly LlmMessage[]): Promise<string>;
}
```

```ts
// src/llm/createLlmClient.ts
export function createLlmClient(
  llm: LlmConfig,
  requestTimeoutMs: number,
): LlmClient;
```

Фабрика:

- проверяет наличие `apiKey`, иначе `ConfigError`;
- создаёт `ChatOpenAI` с `model`, `apiKey`, `temperature`, `timeout: requestTimeoutMs`, `maxRetries: 0`;
- добавляет `configuration: { baseURL }` и `maxTokens` только если они заданы (требование `exactOptionalPropertyTypes`);
- для неизвестного провайдера бросает `ConfigError`.

## 8. CLI

### Использование

```bash
user-repository-agent ask "Объясни, что такое LangChain"
user-repository-agent ask "Придумай имя" --system "Отвечай одним словом"
echo "Переведи на английский: привет" | user-repository-agent ask
user-repository-agent ask "Кратко: что такое ESM?" --json
```

### Поведение

- Промт собирается из позиционных аргументов через пробел и обрезается по краям.
- Если позиционных аргументов нет — промт читается из stdin до EOF.
- Если после этого промт пуст — `CliUsageError` и код выхода `2`.
- `--system <text>` задаёт системное сообщение; пустое значение игнорируется.
- `--json` печатает `{ "text": "..." }`.
- Без `--json` в stdout печатается только текст ответа.
- Поддерживается терминатор `--`: все последующие аргументы считаются частью промта (промт может начинаться с `--`).
- `--system` добавляется в список value-флагов; команды `users` отклоняют его через существующий `assertOnlyFlags`.
- Никаких info-логов в stdout на успешном пути, чтобы не ломать пайпы; ошибки идут в stderr.

### Коды выхода

| Код | Когда |
| --- | --- |
| `0` | ответ получен и напечатан |
| `1` | ошибка конфигурации LLM, ошибка провайдера, таймаут, пустой ответ |
| `2` | пустой промт, неизвестный флаг, некорректное использование CLI |

## 9. Обработка ошибок

Добавляется `LlmError` с кодом `LLM_ERROR`. Маппинг ошибок провайдера в сообщения на русском:

| Ситуация | Результат |
| --- | --- |
| Не задан `APP_LLM_API_KEY` | `ConfigError`, сообщение содержит имя переменной |
| HTTP 401/403 | `LlmError`: «Ошибка авторизации LLM-провайдера. Проверьте APP_LLM_API_KEY» |
| HTTP 429 | `LlmError`: «Превышен лимит запросов к LLM-провайдеру» |
| Таймаут / сетевая ошибка | `LlmError`: «Не удалось получить ответ от LLM-провайдера» |
| Пустой текст ответа | `LlmError`: «LLM-провайдер вернул пустой ответ» |
| Прочее | `LlmError` с исходной ошибкой в `cause` |

Правила:

- в сообщения и логи не попадают заголовки запроса, ключ и тело ответа провайдера;
- исходная ошибка сохраняется в `cause` для отладки на уровне `debug`;
- все ошибки обрабатываются существующим механизмом в [`src/cli/main.ts`](../src/cli/main.ts), код выхода — `1`.

## 10. Структура изменений

```text
package.json                      # + @langchain/core, @langchain/openai
.env.example                      # + APP_LLM_*
src/
├── config/
│   ├── types.ts                  # + LlmProvider, LlmConfig, AppConfig.llm
│   └── config.ts                 # + парсинг и валидация APP_LLM_*
├── core/
│   └── errors.ts                 # + LlmError, код LLM_ERROR
├── domain/
│   └── llm.ts                    # новый: LlmMessage, LlmClient
├── llm/
│   ├── langChainLlmClient.ts     # новый: адаптер ChatOpenAI
│   └── createLlmClient.ts        # новый: фабрика с ленивой проверкой ключа
├── services/
│   └── chatService.ts            # новый: валидация запроса и сборка сообщений
└── cli/
    ├── main.ts                   # + dispatch ask, --system, --, stdin, инъекция клиента
    ├── usage.ts                  # + описание ask
    ├── render.ts                 # + renderChatResponse
    └── commands/
        └── ask.ts                # новый: выполнение команды ask
tests/
├── config.test.ts                # + APP_LLM_*
├── chatService.test.ts           # новый
├── langChainLlmClient.test.ts    # новый: маппинг сообщений/ответа/ошибок
├── createLlmClient.test.ts       # новый: проверка ключа и настроек без сети
└── cli.ask.test.ts               # новый: сквозные тесты CLI с фейковым LlmClient
```

## 11. Шаги

1. Добавить зависимости `@langchain/core` и `@langchain/openai` через `pnpm add`.
2. Добавить `LlmError` и код `LLM_ERROR` в [`src/core/errors.ts`](../src/core/errors.ts).
3. Расширить [`src/config/types.ts`](../src/config/types.ts) и [`src/config/config.ts`](../src/config/config.ts): `LlmProvider`, `LlmConfig`, парсинг `APP_LLM_*`, константы дефолтов.
4. Добавить доменный порт [`src/domain/llm.ts`](../src/domain/llm.ts).
5. Реализовать [`src/llm/langChainLlmClient.ts`](../src/llm/langChainLlmClient.ts): маппинг сообщений, извлечение текста, маппинг ошибок.
6. Реализовать [`src/llm/createLlmClient.ts`](../src/llm/createLlmClient.ts) с ленивой проверкой ключа и настройкой `ChatOpenAI`.
7. Реализовать [`src/services/chatService.ts`](../src/services/chatService.ts) с валидацией промта.
8. Добавить [`src/cli/commands/ask.ts`](../src/cli/commands/ask.ts) и `renderChatResponse` в [`src/cli/render.ts`](../src/cli/render.ts).
9. Расширить [`src/cli/main.ts`](../src/cli/main.ts): команда `ask`, `--system`, терминатор `--`, чтение stdin, ленивое создание клиента, опция `llmClientFactory` для тестов.
10. Обновить [`src/cli/usage.ts`](../src/cli/usage.ts).
11. Добавить тесты: конфигурация, сервис, адаптер, фабрика, CLI.
12. Обновить `.env.example`, README (команда, конфигурация, безопасность, ограничения), WORKLOG.
13. Прогнать `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test` и ручную проверку `ask` с реальным провайдером.

## 12. Тесты

| Файл | Проверки |
| --- | --- |
| `tests/config.test.ts` | дефолты LLM; парсинг провайдера, модели, base URL, температуры, max tokens; ошибки диапазонов; отсутствие ключа не ломает `loadConfig` |
| `tests/chatService.test.ts` | сборка `system`/`user` сообщений; приоритет явного system-промта над дефолтным; ошибка на пустой промт; возврат текста клиента |
| `tests/langChainLlmClient.test.ts` | маппинг ролей в `SystemMessage`/`HumanMessage`; извлечение текста из строки и content blocks; `LlmError` при ошибке модели и пустом ответе |
| `tests/createLlmClient.test.ts` | `ConfigError` без ключа; передача модели, температуры, таймаута, `maxRetries: 0`; условная передача `baseURL`/`maxTokens`; неизвестный провайдер |
| `tests/cli.ask.test.ts` | успешный ответ в text и `--json`; `--system`; промт из stdin; пустой промт → код `2`; отсутствие ключа → код `1`; ошибка провайдера → код `1`; `users` работают без LLM-переменных |

Все тесты используют внедрённый фейковый `LlmClient`/chat-модель и не обращаются к сети.

## 13. Критерии приёмки

- `ask "..."` возвращает текст ответа и код `0`; вывод пригоден для пайпа.
- `ask "..." --json` печатает валидный JSON вида `{ "text": "..." }`.
- `--system` влияет на отправляемые сообщения.
- Промт читается из stdin, если не передан аргументом.
- Без `APP_LLM_API_KEY` команда `ask` завершается кодом `1` с понятным сообщением, а `users list` работает.
- Ошибки 401/403/429, таймаут и пустой ответ дают код `1` и сообщение на русском без секретов.
- `APP_LLM_BASE_URL` позволяет подключить OpenAI-совместимый endpoint.
- `pnpm build`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test` — без ошибок.
- README, `.env.example`, WORKLOG и PROMTS обновлены.

## 14. Открытые вопросы

Предложены варианты по умолчанию; если возражений нет, реализуем именно так.

1. **Имя команды.** Предлагаю `ask` (коротко: `user-repository-agent ask "..."`). Альтернатива — `llm ask` для группировки будущих LLM-команд.
2. **Модель по умолчанию.** Предлагаю `gpt-4o-mini`. Альтернатива — сделать `APP_LLM_MODEL` обязательной, чтобы не навязывать провайдера.
3. **stdin.** Предлагаю поддержать чтение промта из stdin при отсутствии аргумента. Альтернатива — только аргумент.
4. **Стриминг.** Предлагаю вынести в следующий этап. Альтернатива — сделать сразу с флагом `--stream`.
5. **Провайдеры.** Предлагаю на этом этапе только `openai` + `baseURL`; `anthropic` и другие — позже через фабрику.

## 15. Риски

- **Нестабильность API LangChain.** Версии фиксируются lockfile, интеграция изолирована адаптером — при обновлении меняется только `src/llm`.
- **Разные форматы ответа моделей.** `content` может быть строкой или массивом блоков; извлечение текста покрывается тестами.
- **Стоимость и лимиты.** Ретраи отключены, таймаут берётся из конфигурации; ключ и настройки не логируются.
- **Длинные промты в argv.** Ограничение ОС на длину командной строки смягчается поддержкой stdin.
- **Секреты в ошибках SDK.** Сообщения провайдера не пробрасываются в stdout/stderr целиком; наружу отдаётся только безопасное сообщение.
