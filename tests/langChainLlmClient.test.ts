import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import { describe, expect, it } from 'vitest';
import { LlmError } from '../src/core/errors.js';
import {
  LangChainLlmClient,
  extractMessageText,
  mapLlmError,
  toLangChainMessages,
} from '../src/llm/langChainLlmClient.js';
import type { ChatModelPort } from '../src/llm/langChainLlmClient.js';

describe('toLangChainMessages', () => {
  it('преобразует роли в сообщения LangChain', () => {
    const messages = toLangChainMessages([
      { role: 'system', content: 'система' },
      { role: 'user', content: 'вопрос' },
    ]);

    expect(messages).toHaveLength(2);
    expect(messages[0]).toBeInstanceOf(SystemMessage);
    expect(messages[0]?.content).toBe('система');
    expect(messages[1]).toBeInstanceOf(HumanMessage);
    expect(messages[1]?.content).toBe('вопрос');
  });
});

describe('extractMessageText', () => {
  it('предпочитает готовый text', () => {
    expect(extractMessageText({ content: 'content', text: 'text' })).toBe('text');
  });

  it('поддерживает строковый content', () => {
    expect(extractMessageText({ content: 'content' })).toBe('content');
  });

  it('собирает текстовые блоки', () => {
    const text = extractMessageText({
      content: [
        { type: 'text', text: 'Привет, ' },
        { type: 'image_url', image_url: 'https://example.com/image.png' },
        { type: 'text', text: 'мир' },
      ],
    });

    expect(text).toBe('Привет, мир');
  });

  it('возвращает пустую строку для неизвестного формата', () => {
    expect(extractMessageText({ content: 42 })).toBe('');
  });
});

describe('LangChainLlmClient', () => {
  it('возвращает обрезанный текст ответа', async () => {
    const model: ChatModelPort = { invoke: async () => ({ content: '  ответ  ' }) };
    const client = new LangChainLlmClient(model);

    await expect(client.complete([{ role: 'user', content: 'вопрос' }])).resolves.toBe('ответ');
  });

  it('бросает LlmError при пустом ответе', async () => {
    const model: ChatModelPort = { invoke: async () => ({ content: '   ' }) };
    const client = new LangChainLlmClient(model);

    await expect(client.complete([{ role: 'user', content: 'вопрос' }])).rejects.toThrow(
      'пустой ответ',
    );
  });

  it('оборачивает ошибку модели в LlmError', async () => {
    const model: ChatModelPort = {
      invoke: async () => {
        throw Object.assign(new Error('unauthorized'), { status: 401 });
      },
    };
    const client = new LangChainLlmClient(model);

    await expect(client.complete([{ role: 'user', content: 'вопрос' }])).rejects.toBeInstanceOf(
      LlmError,
    );
  });
});

describe('mapLlmError', () => {
  it('распознаёт ошибку авторизации', () => {
    const error = mapLlmError(Object.assign(new Error('unauthorized'), { status: 401 }));

    expect(error.code).toBe('LLM_ERROR');
    expect(error.message).toContain('APP_LLM_API_KEY');
  });

  it('распознаёт статус во вложенном response', () => {
    const error = mapLlmError({ response: { status: 403 } });

    expect(error.message).toContain('авторизации');
  });

  it('распознаёт превышение лимита запросов', () => {
    const error = mapLlmError(Object.assign(new Error('rate limit'), { status: 429 }));

    expect(error.message).toContain('лимит');
  });

  it('распознаёт таймаут', () => {
    const error = mapLlmError(Object.assign(new Error('timeout'), { name: 'TimeoutError' }));

    expect(error.message).toContain('время ожидания');
  });

  it('распознаёт сетевую ошибку', () => {
    const error = mapLlmError(Object.assign(new Error('network'), { code: 'ECONNREFUSED' }));

    expect(error.message).toContain('Не удалось получить ответ');
  });

  it('возвращает безопасное сообщение для прочих ошибок', () => {
    const cause = new Error('raw provider response with secret');
    const error = mapLlmError(cause);

    expect(error.message).toBe('Не удалось получить ответ от LLM-провайдера');
    expect(error.cause).toBe(cause);
  });
});
