import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import type { BaseMessage } from '@langchain/core/messages';
import { LlmError } from '../core/errors.js';
import type { LlmClient, LlmMessage } from '../domain/llm.js';

/** Минимальный контракт chat-модели, достаточный для адаптера и тестов. */
export interface ChatModelPort {
  invoke(messages: BaseMessage[]): Promise<ChatModelResponse>;
}

/** Ответ модели в объёме, который использует адаптер. */
export interface ChatModelResponse {
  readonly content: unknown;
  readonly text?: string;
}

/** Преобразует доменные сообщения в сообщения LangChain. */
export function toLangChainMessages(messages: readonly LlmMessage[]): BaseMessage[] {
  return messages.map((message) =>
    message.role === 'system'
      ? new SystemMessage(message.content)
      : new HumanMessage(message.content),
  );
}

/**
 * Извлекает текст ответа. Поддерживает строковый content и массив
 * текстовых блоков, а также готовый геттер text у сообщений LangChain.
 */
export function extractMessageText(message: ChatModelResponse): string {
  if (typeof message.text === 'string' && message.text.trim().length > 0) {
    return message.text;
  }

  if (typeof message.content === 'string') {
    return message.content;
  }

  if (Array.isArray(message.content)) {
    return message.content.map(extractTextBlock).join('');
  }

  return '';
}

/** Адаптер LangChain за доменным портом LlmClient. */
export class LangChainLlmClient implements LlmClient {
  private readonly model: ChatModelPort;

  constructor(model: ChatModelPort) {
    this.model = model;
  }

  async complete(messages: readonly LlmMessage[]): Promise<string> {
    let response: ChatModelResponse;

    try {
      response = await this.model.invoke(toLangChainMessages(messages));
    } catch (cause) {
      throw mapLlmError(cause);
    }

    const text = extractMessageText(response).trim();
    if (text.length === 0) {
      throw new LlmError('LLM-провайдер вернул пустой ответ', {
        context: { reason: 'empty_response' },
      });
    }

    return text;
  }
}

/** Преобразует ошибку провайдера в безопасную LlmError без утечки секретов. */
export function mapLlmError(cause: unknown): LlmError {
  const status = readErrorStatus(cause);

  if (status === 401 || status === 403) {
    return new LlmError('Ошибка авторизации LLM-провайдера. Проверьте APP_LLM_API_KEY', {
      context: { status },
      cause,
    });
  }

  if (status === 429) {
    return new LlmError('Превышен лимит запросов к LLM-провайдеру', {
      context: { status },
      cause,
    });
  }

  if (isTimeoutError(cause)) {
    return new LlmError('Превышено время ожидания ответа LLM-провайдера', { cause });
  }

  if (isNetworkError(cause)) {
    return new LlmError('Не удалось получить ответ от LLM-провайдера', { cause });
  }

  return new LlmError('Не удалось получить ответ от LLM-провайдера', { cause });
}

function extractTextBlock(block: unknown): string {
  if (typeof block === 'string') {
    return block;
  }

  if (typeof block === 'object' && block !== null) {
    const candidate = block as Record<string, unknown>;
    if (candidate.type === 'text' && typeof candidate.text === 'string') {
      return candidate.text;
    }
  }

  return '';
}

function readErrorStatus(cause: unknown): number | undefined {
  if (typeof cause !== 'object' || cause === null) {
    return undefined;
  }

  const record = cause as Record<string, unknown>;
  const response =
    typeof record.response === 'object' && record.response !== null
      ? (record.response as Record<string, unknown>)
      : undefined;

  const candidates = [record.status, record.statusCode, response?.status, response?.statusCode];

  for (const candidate of candidates) {
    const parsed = parseStatus(candidate);
    if (parsed !== undefined) {
      return parsed;
    }
  }

  return undefined;
}

function parseStatus(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isInteger(value)) {
    return value;
  }

  if (typeof value === 'string') {
    const parsed = Number(value);
    return Number.isInteger(parsed) ? parsed : undefined;
  }

  return undefined;
}

function isTimeoutError(cause: unknown): boolean {
  return readErrorField(cause, 'name') === 'TimeoutError' || readErrorCode(cause) === 'ETIMEDOUT';
}

function isNetworkError(cause: unknown): boolean {
  const code = readErrorCode(cause);
  return (
    code === 'ECONNREFUSED' ||
    code === 'ENOTFOUND' ||
    code === 'ECONNRESET' ||
    code === 'EAI_AGAIN' ||
    code === 'ECONNABORTED'
  );
}

function readErrorCode(cause: unknown): string | undefined {
  const code = readErrorField(cause, 'code');
  return typeof code === 'string' ? code : undefined;
}

function readErrorField(cause: unknown, field: string, depth = 0): unknown {
  if (typeof cause !== 'object' || cause === null || depth > 3) {
    return undefined;
  }

  const record = cause as Record<string, unknown>;
  if (record[field] !== undefined) {
    return record[field];
  }

  return readErrorField(record.cause, field, depth + 1);
}
