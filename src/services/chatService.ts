import { LlmError, ValidationError } from '../core/errors.js';
import type { LlmAnswer, LlmClient, LlmMessage, LlmTool, LlmToolClient } from '../domain/llm.js';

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
    const messages = this.buildMessages(prompt, systemPrompt);
    return this.client.complete(messages);
  }

  /** Валидирует запрос и выполняет его с доступными инструментами. */
  async askWithTools(
    prompt: string,
    tools: readonly LlmTool[],
    systemPrompt?: string,
  ): Promise<LlmAnswer> {
    if (!isLlmToolClient(this.client)) {
      throw new LlmError('LLM-клиент не поддерживает вызов инструментов', {
        context: { reason: 'tools_not_supported' },
      });
    }

    const messages = this.buildMessages(prompt, systemPrompt);
    return this.client.completeWithTools(messages, tools);
  }

  /** Собирает системное и пользовательское сообщения, проверяя промт. */
  private buildMessages(prompt: string, systemPrompt?: string): LlmMessage[] {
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

    return messages;
  }
}

/** Проверяет, что клиент умеет вызывать инструменты. */
function isLlmToolClient(client: LlmClient): client is LlmToolClient {
  return typeof (client as Partial<LlmToolClient>).completeWithTools === 'function';
}

function normalizeOptional(value: string | undefined): string | undefined {
  if (value === undefined) {
    return undefined;
  }

  const trimmed = value.trim();
  return trimmed.length === 0 ? undefined : trimmed;
}
