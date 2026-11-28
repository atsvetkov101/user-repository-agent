/** Роли сообщений, которые поддерживаются на текущем этапе. */
export type LlmRole = 'system' | 'user';

/** Сообщение для LLM-клиента. */
export interface LlmMessage {
  readonly role: LlmRole;
  readonly content: string;
}

/**
 * Порт клиента LLM.
 * Реализация может быть на LangChain, HTTP или фейковой в тестах.
 */
export interface LlmClient {
  complete(messages: readonly LlmMessage[]): Promise<string>;
}
