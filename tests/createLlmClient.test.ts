import { describe, expect, it } from 'vitest';
import type { LlmConfig } from '../src/config/types.js';
import { ConfigError } from '../src/core/errors.js';
import { buildChatOpenAiSettings, createLlmClient } from '../src/llm/createLlmClient.js';

const BASE_CONFIG: LlmConfig = {
  provider: 'openai',
  model: 'gpt-4o-mini',
  temperature: 0.2,
  maxToolSteps: 4,
};

describe('buildChatOpenAiSettings', () => {
  it('задаёт базовые настройки и отключает ретраи', () => {
    const settings = buildChatOpenAiSettings(BASE_CONFIG, 'secret', 5000);

    expect(settings).toEqual({
      model: 'gpt-4o-mini',
      apiKey: 'secret',
      temperature: 0.2,
      timeout: 5000,
      maxRetries: 0,
    });
  });

  it('добавляет baseURL и maxTokens при наличии', () => {
    const settings = buildChatOpenAiSettings(
      { ...BASE_CONFIG, baseUrl: 'https://example.com/v1', maxTokens: 256 },
      'secret',
      1000,
    );

    expect(settings.configuration).toEqual({ baseURL: 'https://example.com/v1' });
    expect(settings.maxTokens).toBe(256);
  });
});

describe('createLlmClient', () => {
  it('бросает ConfigError без API-ключа', () => {
    expect(() => createLlmClient(BASE_CONFIG, 1000)).toThrow(ConfigError);
  });

  it('бросает ConfigError для пустого API-ключа', () => {
    expect(() => createLlmClient({ ...BASE_CONFIG, apiKey: '   ' }, 1000)).toThrow(ConfigError);
  });

  it('создаёт клиент для провайдера openai', () => {
    const client = createLlmClient({ ...BASE_CONFIG, apiKey: 'secret' }, 1000);

    expect(typeof client.complete).toBe('function');
    expect(typeof client.completeWithTools).toBe('function');
  });

  it('бросает ConfigError для неизвестного провайдера', () => {
    const config = {
      ...BASE_CONFIG,
      apiKey: 'secret',
      provider: 'anthropic',
    } as unknown as LlmConfig;

    expect(() => createLlmClient(config, 1000)).toThrow(ConfigError);
  });
});
