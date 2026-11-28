import { describe, expect, it } from 'vitest';
import { ValidationError } from '../src/core/errors.js';
import type { LlmClient, LlmMessage } from '../src/domain/llm.js';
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
});
