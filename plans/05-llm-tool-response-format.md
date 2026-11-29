# План: фиксированный формат ответа LLM при вызове инструментов

## Цель

Сделать результат вызова инструментов LLM структурированным и единообразным:

- в [`LlmToolInvocation`](src/domain/llm.ts:24) заменить `ok: boolean` на `status: 'success' | 'error'`;
- хранить в записи о вызове ошибки, которые произошли при выполнении инструмента;
- хранить результат инструмента (`data`), чтобы его можно было логировать;
- логировать каждый вызов инструмента в фиксированном формате:

```text
Status: success | error
Action: <описание действия>
Data: <результат API>
Errors: <если есть>
```

## Изменения по файлам

1. [`src/domain/llm.ts`](src/domain/llm.ts)
   - тип `LlmToolStatus = 'success' | 'error'`;
   - поля `status`, `data`, `errors` в `LlmToolInvocation`; поле `ok` удаляется.

2. [`src/llm/langChainLlmClient.ts`](src/llm/langChainLlmClient.ts)
   - `executeToolCall` возвращает `content`, `data`, `status`, `errors`;
   - неизвестный инструмент и исключение инструмента дают `status: 'error'` и текст ошибки в `errors`;
   - успешный вызов даёт `status: 'success'`, сериализованный результат в `data` и пустой `errors`.

3. [`src/cli/render.ts`](src/cli/render.ts)
   - функция `renderToolInvocationLog`, собирающая запись в фиксированном формате;
   - `Action` — имя инструмента и его аргументы, `Data` — результат, `Errors` — только при наличии ошибок.

4. [`src/cli/main.ts`](src/cli/main.ts)
   - вместо агрегированной строки «Вызовы инструментов LLM» логировать каждый вызов через `renderToolInvocationLog` на уровне `debug`.

5. Тесты
   - обновить ожидания в [`tests/langChainLlmClient.test.ts`](tests/langChainLlmClient.test.ts);
   - добавить проверки формата логирования.

6. Документация
   - обновить README (описание debug-логов), REPORT.md (примеры выводов), WORKLOG.md.

## Проверки

- `pnpm typecheck`
- `pnpm lint`
- `pnpm test`
- `pnpm build`
- повторный прогон `node scripts/llmDemo.mjs` с `DEMO_LOG_LEVEL=debug`

## Definition of Done

- `ok` в коде и тестах отсутствует;
- каждый вызов инструмента логируется четырьмя полями в заданном порядке;
- ошибки инструментов попадают и в `ToolMessage` для модели, и в `errors` записи вызова;
- сборка, линт и все тесты проходят.
