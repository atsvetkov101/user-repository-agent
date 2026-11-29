import { describe, expect, it } from 'vitest';
import { LlmError, ValidationError } from '../src/core/errors.js';
import type { LlmClient, LlmMessage, LlmTool, LlmToolClient } from '../src/domain/llm.js';
import { ChatService } from '../src/services/chatService.js';

interface RecordingClient {
  readonly client: LlmClient;
  readonly calls: LlmMessage[][];
}

function createRecordingClient(response = 'ответ'): RecordingClient {
  const calls: LlmMessage[][] = [];
  const client: LlmClient = {
    complete: async (messages) => {
      calls.push([...messages]);
      return response;
    },
  };

  return { client, calls };
}

interface RecordingToolClient {
  readonly client: LlmToolClient;
  readonly calls: { readonly messages: LlmMessage[]; readonly tools: readonly LlmTool[] }[];
}

function createRecordingToolClient(response = 'ответ'): RecordingToolClient {
  const calls: { messages: LlmMessage[]; tools: readonly LlmTool[] }[] = [];
  const client: LlmToolClient = {
    complete: async () => response,
    completeWithTools: async (messages, tools) => {
      calls.push({ messages: [...messages], tools: [...tools] });
      return { text: response, toolInvocations: [] };
    },
  };

  return { client, calls };
}

const USER_TOOL: LlmTool = {
  name: 'users_list',
  description: 'Список пользователей',
  parameters: { type: 'object', properties: {} },
  execute: async () => [],
};

describe('ChatService', () => {
  it('отправляет только пользовательское сообщение без system', async () => {
    const { client, calls } = createRecordingClient('Ответ');
    const service = new ChatService({ client });

    const answer = await service.ask('  Привет  ');

    expect(answer).toBe('Ответ');
    expect(calls).toEqual([[{ role: 'user', content: 'Привет' }]]);
  });

  it('добавляет системное сообщение перед пользовательским', async () => {
    const { client, calls } = createRecordingClient();
    const service = new ChatService({ client });

    await service.ask('Вопрос', '  Отвечай кратко  ');

    expect(calls).toEqual([
      [
        { role: 'system', content: 'Отвечай кратко' },
        { role: 'user', content: 'Вопрос' },
      ],
    ]);
  });

  it('использует системный промт по умолчанию', async () => {
    const { client, calls } = createRecordingClient();
    const service = new ChatService({ client, defaultSystemPrompt: 'Ты помощник' });

    await service.ask('Вопрос');

    expect(calls[0]?.[0]).toEqual({ role: 'system', content: 'Ты помощник' });
  });

  it('предпочитает явный системный промт промту по умолчанию', async () => {
    const { client, calls } = createRecordingClient();
    const service = new ChatService({ client, defaultSystemPrompt: 'По умолчанию' });

    await service.ask('Вопрос', 'Явный');

    expect(calls[0]?.[0]).toEqual({ role: 'system', content: 'Явный' });
  });

  it('игнорирует пустой системный промт и использует значение по умолчанию', async () => {
    const { client, calls } = createRecordingClient();
    const service = new ChatService({ client, defaultSystemPrompt: 'По умолчанию' });

    await service.ask('Вопрос', '   ');

    expect(calls[0]?.[0]).toEqual({ role: 'system', content: 'По умолчанию' });
  });

  it('бросает ValidationError для пустого запроса', async () => {
    const { client } = createRecordingClient();
    const service = new ChatService({ client });

    await expect(service.ask('   ')).rejects.toBeInstanceOf(ValidationError);
  });

  it('передаёт инструменты и сообщения в клиент с инструментами', async () => {
    const { client, calls } = createRecordingToolClient('Готово');
    const service = new ChatService({ client, defaultSystemPrompt: 'Ты помощник' });

    const answer = await service.askWithTools('Покажи пользователей', [USER_TOOL]);

    expect(answer.text).toBe('Готово');
    expect(calls[0]?.tools).toEqual([USER_TOOL]);
    expect(calls[0]?.messages).toEqual([
      { role: 'system', content: 'Ты помощник' },
      { role: 'user', content: 'Покажи пользователей' },
    ]);
  });

  it('предпочитает явный системный промт при вызове инструментов', async () => {
    const { client, calls } = createRecordingToolClient();
    const service = new ChatService({ client, defaultSystemPrompt: 'По умолчанию' });

    await service.askWithTools('Вопрос', [USER_TOOL], 'Явный');

    expect(calls[0]?.messages[0]).toEqual({ role: 'system', content: 'Явный' });
  });

  it('бросает ValidationError для пустого запроса с инструментами', async () => {
    const { client } = createRecordingToolClient();
    const service = new ChatService({ client });

    await expect(service.askWithTools('   ', [USER_TOOL])).rejects.toBeInstanceOf(ValidationError);
  });

  it('бросает LlmError, если клиент не поддерживает инструменты', async () => {
    const { client } = createRecordingClient();
    const service = new ChatService({ client });

    await expect(service.askWithTools('Вопрос', [USER_TOOL])).rejects.toBeInstanceOf(LlmError);
  });
});
