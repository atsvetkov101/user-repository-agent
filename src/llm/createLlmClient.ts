import { ChatOpenAI } from '@langchain/openai';
import { ConfigError } from '../core/errors.js';
import type { LlmConfig } from '../config/types.js';
import type { LlmClient } from '../domain/llm.js';
import { LangChainLlmClient } from './langChainLlmClient.js';

/** Настройки, передаваемые в ChatOpenAI. */
export interface ChatOpenAiSettings {
  readonly model: string;
  readonly apiKey: string;
  readonly temperature: number;
  readonly timeout: number;
  readonly maxRetries: number;
  readonly configuration?: { readonly baseURL: string };
  readonly maxTokens?: number;
}

/** Создаёт LLM-клиент по конфигурации, проверяя наличие API-ключа. */
export function createLlmClient(llm: LlmConfig, requestTimeoutMs: number): LlmClient {
  const apiKey = llm.apiKey;
  if (apiKey === undefined || apiKey.trim().length === 0) {
    throw new ConfigError('Не задан APP_LLM_API_KEY для выполнения запроса к LLM', {
      context: { variable: 'APP_LLM_API_KEY' },
    });
  }

  switch (llm.provider) {
    case 'openai': {
      const settings = buildChatOpenAiSettings(llm, apiKey, requestTimeoutMs);
      const model = new ChatOpenAI(settings);

      return new LangChainLlmClient({ invoke: (messages) => model.invoke(messages) });
    }

    default:
      throw new ConfigError('Неподдерживаемый LLM-провайдер', {
        context: { provider: llm.provider },
      });
  }
}

/**
 * Собирает настройки ChatOpenAI. Необязательные поля добавляются только
 * при наличии значений из-за exactOptionalPropertyTypes.
 */
export function buildChatOpenAiSettings(
  llm: LlmConfig,
  apiKey: string,
  requestTimeoutMs: number,
): ChatOpenAiSettings {
  return {
    model: llm.model,
    apiKey,
    temperature: llm.temperature,
    timeout: requestTimeoutMs,
    maxRetries: 0,
    ...(llm.baseUrl === undefined ? {} : { configuration: { baseURL: llm.baseUrl } }),
    ...(llm.maxTokens === undefined ? {} : { maxTokens: llm.maxTokens }),
  };
}
