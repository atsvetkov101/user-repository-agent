# План: инструменты users list/add/show для LLM через LangChain

Статус: реализован
Задача: подключить вызовы `users list`, `users add`, `users show` как tools к обработке сообщений LLM через LangChain
Этап: 4 (tool calling без агентов, памяти и стриминга)

## 1. Контекст

На этапе 3 команда `ask` отправляет один текстовый запрос в LLM через [`LangChainLlmClient`](../src/llm/langChainLlmClient.ts) и [`ChatService`](../src/services/chatService.ts). Инструменты не используются: модель не может прочитать или изменить репозиторий пользователей (см. [README.md](../README.md), раздел «Запросы к LLM»).

Операции над пользователями уже реализованы в [`UserService`](../src/services/userService.ts): `listUsers`, `addUser`, `getUser`. Их нужно предоставить модели как инструменты LangChain и выполнять в цикле tool calling, пока модель не вернёт финальный текстовый ответ.

## 2. Цель

- Дать LLM три инструмента: `users_list`, `users_add`, `users_show`.
- Выполнять вызовы инструментов внутри одного запроса `ask` через LangChain (`bindTools`, `tool_calls`, `ToolMessage`).
- Ограничить число шагов цикла значением из конфигурации.
- Возвращать модели результат инструмента, а пользователю — финальный текст ответа.
- Не раскрывать секреты и не менять формат вывода `ask` (`text` или `{ "text": "..." }`).

## 3. Границы

### Входит

- Расширение доменного порта [`src/domain/llm.ts`](../src/domain/llm.ts): описание инструмента, результат вызова, отдельный порт `LlmToolClient`.
- Инструменты пользователей в [`src/services/userTools.ts`](../src/services/userTools.ts).
- Цикл tool calling в [`src/llm/langChainLlmClient.ts`](../src/llm/langChainLlmClient.ts).
- Новая переменная `APP_LLM_MAX_TOOL_STEPS` с дефолтом.
- Метод `ChatService.askWithTools` и подключение инструментов в CLI-команде `ask`.
- Системный промт по умолчанию, подсказывающий модели использовать инструменты.
- Тесты: инструменты, цикл вызовов, сервис, CLI.
- Обновление README, `.env.example`, справки CLI, WORKLOG, PROMTS.

### Не входит

- LangGraph, готовые агенты, MCP.
- Память диалога, сессии, стриминг.
- Новые операции над пользователями (редактирование, удаление, поиск, пагинация).
- Изменение поведения команд `users` и формата их вывода.
- Прямое подключение LangChain в домен или сервисный слой.

## 4. Технические решения

| Решение | Значение | Обоснование |
| --- | --- | --- |
| Инструменты | `users_list`, `users_add`, `users_show` | snake_case ожидается провайдерами и читаем моделью |
| Описание инструмента в домене | имя, описание, JSON Schema параметров, `execute` | домен не зависит от LangChain и zod |
| Реализация инструментов | [`src/services/userTools.ts`](../src/services/userTools.ts) поверх `UserService` | переиспользуется существующая бизнес-логика и валидация |
| Интеграция LangChain | `model.bindTools(...)`, разбор `AIMessage.tool_calls`, ответ через `ToolMessage` | штатный tool calling без агентов и LangGraph |
| Формат инструментов | OpenAI-совместимый `{ type: 'function', function: {...} }` | принимается `ChatOpenAI.bindTools`, не требует zod |
| Цикл вызовов | до `APP_LLM_MAX_TOOL_STEPS` итераций | лимит берётся из конфига, без «магических» чисел |
| Ошибка инструмента | текст `Ошибка: <сообщение>` в `ToolMessage` | модель может объяснить проблему пользователю, запрос не падает |
| Неизвестный инструмент | ответ об ошибке в `ToolMessage` | модель исправляет вызов |
| Порт | отдельный `LlmToolClient extends LlmClient` | существующие фейковые клиенты с `complete` остаются валидными |
| Системный промт | константа в `userTools.ts`, используется как `defaultSystemPrompt` | повышает вероятность вызова инструментов; `--system` его переопределяет |
| Вывод | без изменений: текст или `{ "text": "..." }` | не ломает пайпы и существующие тесты |

## 5. Конфигурация

| Переменная | Тип | Дефолт | Валидация | Описание |
| --- | --- | --- | --- | --- |
| `APP_LLM_MAX_TOOL_STEPS` | целое > 0 | `4` | целое число больше нуля | максимум шагов цикла вызова инструментов |

Правила:

- значение читается в `loadConfig` и хранится в `LlmConfig.maxToolSteps`;
- `createLlmClient` передаёт его в `LangChainLlmClient`;
- при превышении лимита бросается `LlmError` с понятным сообщением;
- переменная не является секретом и может логироваться.

## 6. Архитектура

```mermaid
flowchart TD
  A[cli/main.ts ask] --> B[commands/ask.ts]
  B --> C[ChatService.askWithTools]
  C --> D[LlmToolClient порт]
  D --> E[LangChainLlmClient]
  E -->|bindTools| F[ChatOpenAI]
  F --> G[LLM API]
  E -->|tool_calls| H[LlmTool.execute]
  H --> I[userTools.ts]
  I --> J[UserService]
  J --> K[UserRepository]
```

Направление зависимостей сохраняется: `cli → services → domain ← llm`. LangChain остаётся только в `src/llm`.

## 7. Контракты

```ts
// src/domain/llm.ts
export interface LlmTool {
  readonly name: string;
  readonly description: string;
  /** JSON Schema параметров инструмента. */
  readonly parameters: Readonly<Record<string, unknown>>;
  execute(input: Readonly<Record<string, unknown>>): Promise<unknown> | unknown;
}

export interface LlmToolInvocation {
  readonly tool: string;
  readonly input: Readonly<Record<string, unknown>>;
  readonly ok: boolean;
}

export interface LlmAnswer {
  readonly text: string;
  readonly toolInvocations: readonly LlmToolInvocation[];
}

export interface LlmToolClient extends LlmClient {
  completeWithTools(
    messages: readonly LlmMessage[],
    tools: readonly LlmTool[],
  ): Promise<LlmAnswer>;
}
```

```ts
// src/services/userTools.ts
export const USER_TOOLS = {
  list: 'users_list',
  add: 'users_add',
  show: 'users_show',
} as const;

export const USER_TOOLS_SYSTEM_PROMPT: string;

export function createUserTools(service: UserService): readonly LlmTool[];
```

```ts
// src/services/chatService.ts
export class ChatService {
  ask(prompt: string, systemPrompt?: string): Promise<string>;
  askWithTools(
    prompt: string,
    tools: readonly LlmTool[],
    systemPrompt?: string,
  ): Promise<LlmAnswer>;
}
```

```ts
// src/llm/langChainLlmClient.ts
export interface ChatModelPort {
  invoke(messages: BaseMessage[]): Promise<ChatModelResponse>;
  bindTools?(tools: readonly Record<string, unknown>[]): ChatModelPort;
}

export interface LangChainLlmClientOptions {
  readonly maxToolSteps: number;
}

export class LangChainLlmClient implements LlmToolClient {
  constructor(model: ChatModelPort, options: LangChainLlmClientOptions);
}
```

Поведение `completeWithTools`:

1. Если инструментов нет — вызывает `complete`.
2. Приводит доменные инструменты к OpenAI-совместимым определениям и вызывает `bindTools`.
3. На каждом шаге вызывает модель; если `tool_calls` пусты — возвращает текст и историю вызовов.
4. Для каждого вызова находит инструмент, выполняет его, сериализует результат в JSON и добавляет `ToolMessage` с `tool_call_id`.
5. Ошибки инструмента превращаются в текст `Ошибка: ...`, а не пробрасываются наружу.
6. Если шаги закончились — `LlmError` о превышении лимита.

## 8. Инструменты

| Имя | Параметры | Результат |
| --- | --- | --- |
| `users_list` | нет | JSON-массив пользователей |
| `users_add` | `name`, `email` (обязательные строки) | JSON созданного пользователя |
| `users_show` | `id` (обязательная строка) | JSON найденного пользователя |

- Параметры валидируются в инструменте; пустые строки дают `ValidationError`.
- Бизнес-ошибки `UserNotFoundError` и `DuplicateUserError` попадают в `ToolMessage` как текст ошибки.
- Инструменты не логируют данные пользователей.

## 9. CLI

- Команда `ask` всегда создаёт инструменты из текущего `UserService` и вызывает `ChatService.askWithTools`.
- `--system` по-прежнему переопределяет системный промт; без него используется `USER_TOOLS_SYSTEM_PROMPT`.
- `--json` печатает `{ "text": "..." }` без изменений.
- При `--log-level debug` (через env) в stderr/stdout выводятся имена вызванных инструментов без аргументов.

## 10. Структура изменений

```text
.env.example                         # + APP_LLM_MAX_TOOL_STEPS
README.md                            # tools, конфигурация, ограничения
WORKLOG.md                           # запись по этапу
src/
├── config/
│   ├── types.ts                     # + LlmConfig.maxToolSteps
│   └── config.ts                    # + парсинг APP_LLM_MAX_TOOL_STEPS
├── domain/
│   └── llm.ts                       # + LlmTool, LlmAnswer, LlmToolClient
├── llm/
│   ├── langChainLlmClient.ts        # + completeWithTools, цикл tool calling
│   └── createLlmClient.ts           # + передача maxToolSteps
├── services/
│   ├── chatService.ts               # + askWithTools
│   └── userTools.ts                 # новый: инструменты пользователей
└── cli/
    ├── main.ts                      # + инструменты в dispatchAsk
    ├── usage.ts                     # + APP_LLM_MAX_TOOL_STEPS
    └── commands/ask.ts              # + вызов askWithTools
tests/
├── userTools.test.ts                # новый
├── langChainLlmClient.test.ts       # + цикл tool calling
├── chatService.test.ts              # + askWithTools
├── createLlmClient.test.ts          # + maxToolSteps
├── config.test.ts                   # + APP_LLM_MAX_TOOL_STEPS
└── cli.ask.test.ts                  # + инструменты в сквозном сценарии
```

## 11. Шаги

1. Расширить [`src/domain/llm.ts`](../src/domain/llm.ts).
2. Добавить [`src/services/userTools.ts`](../src/services/userTools.ts).
3. Реализовать `completeWithTools` в [`src/llm/langChainLlmClient.ts`](../src/llm/langChainLlmClient.ts).
4. Расширить конфигурацию и [`src/llm/createLlmClient.ts`](../src/llm/createLlmClient.ts).
5. Добавить `ChatService.askWithTools`.
6. Подключить инструменты в [`src/cli/main.ts`](../src/cli/main.ts) и [`src/cli/commands/ask.ts`](../src/cli/commands/ask.ts).
7. Обновить справку, `.env.example`, README, WORKLOG.
8. Добавить и обновить тесты.
9. Прогнать `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test`.

## 12. Тесты

| Файл | Проверки |
| --- | --- |
| `tests/userTools.test.ts` | имена и схемы инструментов; `list`/`add`/`show` вызывают сервис; пустые параметры дают `ValidationError` |
| `tests/langChainLlmClient.test.ts` | вызов `bindTools`; выполнение `tool_calls` и отправка `ToolMessage`; финальный текст; ошибка инструмента не роняет запрос; лимит шагов |
| `tests/chatService.test.ts` | `askWithTools` собирает сообщения и передаёт инструменты; пустой промт — `ValidationError` |
| `tests/createLlmClient.test.ts` | `maxToolSteps` передаётся в клиент |
| `tests/config.test.ts` | дефолт и валидация `APP_LLM_MAX_TOOL_STEPS` |
| `tests/cli.ask.test.ts` | инструменты передаются в клиент; `users_add` через tool обновляет репозиторий; вывод не изменился |

Все тесты используют фейковые модели и не обращаются к сети.

## 13. Критерии приёмки

- `ask "Покажи всех пользователей"` даёт модели инструмент `users_list`, а ответ основан на данных репозитория.
- `ask "Добавь пользователя Иван ivan@example.com"` вызывает `users_add` и создаёт запись в XML.
- `ask "Покажи пользователя <id>"` вызывает `users_show`.
- Ошибки инструментов возвращаются модели как текст, а не как падение CLI.
- Число шагов ограничено `APP_LLM_MAX_TOOL_STEPS`.
- `ask --json` по-прежнему печатает `{ "text": "..." }`.
- `pnpm build`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test` — без ошибок.
- README, `.env.example`, WORKLOG и PROMTS обновлены.

## 14. Риски

- **Модель не вызывает инструменты.** Системный промт и явные описания повышают вероятность; при необходимости пользователь уточняет запрос.
- **Разные форматы `tool_calls`.** Используется штатное поле `AIMessage.tool_calls` LangChain; ответы без него обрабатываются как финальный текст.
- **Зацикливание.** Жёсткий лимит шагов из конфигурации.
- **Ошибки провайдера.** Оборачиваются в `LlmError` существующим `mapLlmError`.
- **Секреты.** Аргументы инструментов не логируются, ключ API не попадает в вывод.
