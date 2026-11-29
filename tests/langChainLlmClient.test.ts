import { AIMessage, HumanMessage, SystemMessage, ToolMessage } from '@langchain/core/messages';
import type { BaseMessage } from '@langchain/core/messages';
import { describe, expect, it, vi } from 'vitest';
import { LlmError } from '../src/core/errors.js';
import type { LlmTool } from '../src/domain/llm.js';
import {
  LangChainLlmClient,
  extractMessageText,
  mapLlmError,
  toLangChainMessages,
  toLangChainToolDefinition,
} from '../src/llm/langChainLlmClient.js';
import type { ChatModelPort, ChatModelResponse } from '../src/llm/langChainLlmClient.js';

interface SequenceModel extends ChatModelPort {
  readonly conversations: BaseMessage[][];
  readonly boundTools: (readonly Record<string, unknown>[])[];
}

/** Фейковая модель, отдающая заранее заданные ответы по порядку. */
function createSequenceModel(responses: readonly ChatModelResponse[]): SequenceModel {
  const queue = [...responses];
  const conversations: BaseMessage[][] = [];
  const boundTools: (readonly Record<string, unknown>[])[] = [];

  const model: SequenceModel = {
    conversations,
    boundTools,
    invoke: async (messages) => {
      conversations.push([...messages]);
      const next = queue.shift();
      if (next === undefined) {
        throw new Error('Сценарий ответов модели исчерпан');
      }

      return next;
    },
    bindTools: (tools) => {
      boundTools.push(tools);
      return model;
    },
  };

  return model;
}

function createTool(overrides: Partial<LlmTool> = {}): LlmTool {
  return {
    name: 'users_list',
    description: 'Возвращает список пользователей',
    parameters: { type: 'object', properties: {} },
    execute: async () => [{ id: '1', name: 'Иван' }],
    ...overrides,
  };
}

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

describe('toLangChainToolDefinition', () => {
  it('приводит инструмент к формату функции', () => {
    const definition = toLangChainToolDefinition(createTool());

    expect(definition).toMatchObject({
      type: 'function',
      function: {
        name: 'users_list',
        description: 'Возвращает список пользователей',
      },
    });
  });
});

describe('LangChainLlmClient', () => {
  it('возвращает обрезанный текст ответа', async () => {
    const model: ChatModelPort = { invoke: async () => ({ content: '  ответ  ' }) };
    const client = new LangChainLlmClient(model, { maxToolSteps: 3 });

    await expect(client.complete([{ role: 'user', content: 'вопрос' }])).resolves.toBe('ответ');
  });

  it('бросает LlmError при пустом ответе', async () => {
    const model: ChatModelPort = { invoke: async () => ({ content: '   ' }) };
    const client = new LangChainLlmClient(model, { maxToolSteps: 3 });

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
    const client = new LangChainLlmClient(model, { maxToolSteps: 3 });

    await expect(client.complete([{ role: 'user', content: 'вопрос' }])).rejects.toBeInstanceOf(
      LlmError,
    );
  });
});

describe('LangChainLlmClient.completeWithTools', () => {
  it('выполняет tool_calls и возвращает финальный ответ', async () => {
    const execute = vi.fn(async () => [{ id: '1', name: 'Иван' }]);
    const tool = createTool({ execute });
    const model = createSequenceModel([
      new AIMessage({
        content: '',
        tool_calls: [{ name: 'users_list', args: {}, id: 'call_1' }],
      }),
      new AIMessage('В репозитории один пользователь'),
    ]);
    const client = new LangChainLlmClient(model, { maxToolSteps: 3 });

    const answer = await client.completeWithTools(
      [{ role: 'user', content: 'Покажи пользователей' }],
      [tool],
    );

    expect(answer.text).toBe('В репозитории один пользователь');
    expect(answer.toolInvocations).toEqual([
      {
        tool: 'users_list',
        input: {},
        status: 'success',
        data: JSON.stringify([{ id: '1', name: 'Иван' }]),
        errors: [],
      },
    ]);
    expect(execute).toHaveBeenCalledTimes(1);
    expect(model.boundTools[0]?.[0]).toMatchObject({
      type: 'function',
      function: { name: 'users_list' },
    });
  });

  it('передаёт результат инструмента в ToolMessage', async () => {
    const result = [{ id: '1', name: 'Иван' }];
    const model = createSequenceModel([
      new AIMessage({
        content: '',
        tool_calls: [{ name: 'users_list', args: {}, id: 'call_1' }],
      }),
      new AIMessage('Готово'),
    ]);
    const client = new LangChainLlmClient(model, { maxToolSteps: 3 });

    await client.completeWithTools(
      [{ role: 'user', content: 'Покажи' }],
      [createTool({ execute: async () => result })],
    );

    const secondConversation = model.conversations[1] ?? [];
    const toolMessage = secondConversation.find((message) => message instanceof ToolMessage);

    expect(toolMessage).toBeInstanceOf(ToolMessage);
    expect(toolMessage?.content).toBe(JSON.stringify(result));
    expect((toolMessage as ToolMessage | undefined)?.tool_call_id).toBe('call_1');
  });

  it('превращает ошибку инструмента в текст и продолжает запрос', async () => {
    const tool = createTool({
      execute: () => {
        throw new Error('нет доступа');
      },
    });
    const model = createSequenceModel([
      new AIMessage({
        content: '',
        tool_calls: [{ name: 'users_list', args: {}, id: 'call_1' }],
      }),
      new AIMessage('Не удалось получить список'),
    ]);
    const client = new LangChainLlmClient(model, { maxToolSteps: 3 });

    const answer = await client.completeWithTools([{ role: 'user', content: 'Покажи' }], [tool]);

    expect(answer.toolInvocations).toEqual([
      {
        tool: 'users_list',
        input: {},
        status: 'error',
        data: '',
        errors: ['нет доступа'],
      },
    ]);

    const toolMessage = (model.conversations[1] ?? []).find(
      (message) => message instanceof ToolMessage,
    );
    expect(toolMessage?.content).toBe('Ошибка: нет доступа');
  });

  it('возвращает ошибку для неизвестного инструмента', async () => {
    const model = createSequenceModel([
      new AIMessage({
        content: '',
        tool_calls: [{ name: 'unknown_tool', args: {}, id: 'call_1' }],
      }),
      new AIMessage('Инструмент недоступен'),
    ]);
    const client = new LangChainLlmClient(model, { maxToolSteps: 3 });

    const answer = await client.completeWithTools(
      [{ role: 'user', content: 'Тест' }],
      [createTool()],
    );

    expect(answer.toolInvocations[0]?.status).toBe('error');
    expect(answer.toolInvocations[0]?.errors).toEqual(['Неизвестный инструмент unknown_tool']);
  });

  it('ограничивает количество шагов вызова инструментов', async () => {
    const toolCall = new AIMessage({
      content: '',
      tool_calls: [{ name: 'users_list', args: {}, id: 'call_1' }],
    });
    const model = createSequenceModel([toolCall, toolCall, toolCall]);
    const client = new LangChainLlmClient(model, { maxToolSteps: 2 });

    await expect(
      client.completeWithTools([{ role: 'user', content: 'Покажи' }], [createTool()]),
    ).rejects.toThrow('количество шагов');
  });

  it('бросает LlmError, если модель не поддерживает инструменты', async () => {
    const model: ChatModelPort = { invoke: async () => ({ content: 'ответ' }) };
    const client = new LangChainLlmClient(model, { maxToolSteps: 3 });

    await expect(
      client.completeWithTools([{ role: 'user', content: 'Покажи' }], [createTool()]),
    ).rejects.toBeInstanceOf(LlmError);
  });

  it('без инструментов использует обычный запрос', async () => {
    const model = createSequenceModel([new AIMessage('Ответ')]);
    const client = new LangChainLlmClient(model, { maxToolSteps: 3 });

    const answer = await client.completeWithTools([{ role: 'user', content: 'Привет' }], []);

    expect(answer).toEqual({ text: 'Ответ', toolInvocations: [] });
    expect(model.boundTools).toHaveLength(0);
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
