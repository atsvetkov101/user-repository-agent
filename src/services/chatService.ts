import { ValidationError } from '../core/errors.js';
import type { LlmClient, LlmMessage } from '../domain/llm.js';

export interface ChatServiceOptions {
  readonly client: LlmClient;
  readonly defaultSystemPrompt?: string;
}

/** Бизнес-операции текстового взаимодействия с LLM. */
export class ChatService {
  private readonly client: LlmClient;
  private readonly defaultSystemPrompt: string | undefined;

  constructor(options: ChatServiceOptions) {
    this.client = options.client;
    this.defaultSystemPrompt = options.defaultSystemPrompt;
  }

  /** Валидирует запрос, собирает сообщения и возвращает текст ответа. */
  async ask(prompt: string, systemPrompt?: string): Promise<string> {
    const normalizedPrompt = prompt.trim();
    if (normalizedPrompt.length === 0) {
      throw new ValidationError('Текст запроса не может быть пустым');
    }

    const system = normalizeOptional(systemPrompt) ?? normalizeOptional(this.defaultSystemPrompt);
    const messages: LlmMessage[] = [];

    if (system !== undefined) {
      messages.push({ role: 'system', content: system });
    }

    messages.push({ role: 'user', content: normalizedPrompt });

    return this.client.complete(messages);
  }
}

function normalizeOptional(value: string | undefined): string | undefined {
  if (value === undefined) {
    return undefined;
  }

  const trimmed = value.trim();
  return trimmed.length === 0 ? undefined : trimmed;
}
