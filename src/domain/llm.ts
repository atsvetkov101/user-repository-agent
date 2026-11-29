/** Роли сообщений, которые поддерживаются на текущем этапе. */
export type LlmRole = 'system' | 'user';

/** Сообщение для LLM-клиента. */
export interface LlmMessage {
  readonly role: LlmRole;
  readonly content: string;
}

/**
 * Инструмент, который LLM может вызвать.
 * Описание не зависит от LangChain: параметры задаются JSON Schema,
 * а выполнение делегируется функции execute.
 */
export interface LlmTool {
  readonly name: string;
  readonly description: string;
  /** JSON Schema параметров инструмента. */
  readonly parameters: Readonly<Record<string, unknown>>;
  execute(input: Readonly<Record<string, unknown>>): Promise<unknown> | unknown;
}

/** Статус выполнения вызова инструмента. */
export type LlmToolStatus = 'success' | 'error';

/** Зафиксированный вызов инструмента в рамках одного запроса. */
export interface LlmToolInvocation {
  readonly tool: string;
  readonly input: Readonly<Record<string, unknown>>;
  /** Итоговый статус вызова. */
  readonly status: LlmToolStatus;
  /** Результат, переданный модели; при ошибке — пустая строка. */
  readonly data: string;
  /** Ошибки, возникшие при выполнении инструмента. */
  readonly errors: readonly string[];
}

/** Ответ LLM вместе с историей вызовов инструментов. */
export interface LlmAnswer {
  readonly text: string;
  readonly toolInvocations: readonly LlmToolInvocation[];
}

/**
 * Порт клиента LLM.
 * Реализация может быть на LangChain, HTTP или фейковой в тестах.
 */
export interface LlmClient {
  complete(messages: readonly LlmMessage[]): Promise<string>;
}

/** Порт клиента LLM с поддержкой вызова инструментов. */
export interface LlmToolClient extends LlmClient {
  completeWithTools(messages: readonly LlmMessage[], tools: readonly LlmTool[]): Promise<LlmAnswer>;
}
