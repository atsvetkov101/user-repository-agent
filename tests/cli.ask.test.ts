import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { run } from '../src/cli/main.js';
import { LlmError } from '../src/core/errors.js';
import type { LlmClient, LlmMessage } from '../src/domain/llm.js';

interface ExecutionResult {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

interface ExecuteOptions {
  readonly env?: NodeJS.ProcessEnv;
  readonly client?: LlmClient;
  readonly readStdin?: () => Promise<string>;
}

async function execute(
  argv: readonly string[],
  options: ExecuteOptions = {},
): Promise<ExecutionResult> {
  const workspace = await mkdtemp(path.join(os.tmpdir(), 'ura-ask-'));
  const stdout: string[] = [];
  const stderr: string[] = [];
  const client = options.client;
  const readStdin = options.readStdin;

  try {
    const code = await run({
      argv,
      version: '0.1.0',
      env: { APP_WORKSPACE_ROOT: workspace, ...options.env },
      stdout: (text) => {
        stdout.push(text);
      },
      stderr: (text) => {
        stderr.push(text);
      },
      ...(client === undefined ? {} : { llmClientFactory: () => client }),
      ...(readStdin === undefined ? {} : { readStdin }),
    });

    return { code, stdout: stdout.join('\n'), stderr: stderr.join('\n') };
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
}

interface RecordingClient {
  readonly client: LlmClient;
  readonly messages: LlmMessage[][];
}

function createRecordingClient(response = 'Ответ LLM'): RecordingClient {
  const messages: LlmMessage[][] = [];
  const client: LlmClient = {
    complete: async (incoming) => {
      messages.push([...incoming]);
      return response;
    },
  };

  return { client, messages };
}

describe('CLI: ask', () => {
  it('печатает ответ LLM', async () => {
    const result = await execute(['ask', 'Привет'], {
      client: { complete: async () => 'Ответ LLM' },
    });

    expect(result.code).toBe(0);
    expect(result.stdout).toBe('Ответ LLM');
    expect(result.stderr).toBe('');
  });

  it('печатает ответ в формате JSON', async () => {
    const result = await execute(['ask', 'Привет', '--json'], {
      client: { complete: async () => 'Ответ' },
    });

    expect(result.code).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual({ text: 'Ответ' });
  });

  it('объединяет позиционные аргументы и передаёт system', async () => {
    const { client, messages } = createRecordingClient();
    const result = await execute(['ask', 'Привет', 'мир', '--system', 'Отвечай кратко'], {
      client,
    });

    expect(result.code).toBe(0);
    expect(messages[0]).toEqual([
      { role: 'system', content: 'Отвечай кратко' },
      { role: 'user', content: 'Привет мир' },
    ]);
  });

  it('читает промт из stdin', async () => {
    const { client, messages } = createRecordingClient('Из stdin');
    const result = await execute(['ask'], {
      client,
      readStdin: async () => '  Вопрос из stdin  ',
    });

    expect(result.code).toBe(0);
    expect(result.stdout).toBe('Из stdin');
    expect(messages[0]).toEqual([{ role: 'user', content: 'Вопрос из stdin' }]);
  });

  it('поддерживает терминатор --', async () => {
    const { client, messages } = createRecordingClient();
    const result = await execute(['ask', '--', '--не-флаг'], { client });

    expect(result.code).toBe(0);
    expect(messages[0]).toEqual([{ role: 'user', content: '--не-флаг' }]);
  });

  it('возвращает код 2 для пустого промта', async () => {
    const result = await execute(['ask'], { readStdin: async () => '   ' });

    expect(result.code).toBe(2);
    expect(result.stderr).toContain('текст запроса');
  });

  it('возвращает код 2 для неизвестного флага', async () => {
    const result = await execute(['ask', 'Привет', '--foo'], {
      client: { complete: async () => 'Ответ' },
    });

    expect(result.code).toBe(2);
    expect(result.stderr).toContain('Неизвестный флаг');
  });

  it('возвращает код 1 без APP_LLM_API_KEY', async () => {
    const result = await execute(['ask', 'Привет']);

    expect(result.code).toBe(1);
    expect(result.stderr).toContain('APP_LLM_API_KEY');
  });

  it('возвращает код 1 при ошибке провайдера', async () => {
    const result = await execute(['ask', 'Привет'], {
      client: {
        complete: async () => {
          throw new LlmError('Ошибка авторизации LLM-провайдера');
        },
      },
    });

    expect(result.code).toBe(1);
    expect(result.stderr).toContain('Ошибка авторизации');
  });

  it('команды users работают без LLM-окружения', async () => {
    const result = await execute(['users', 'list']);

    expect(result.code).toBe(0);
    expect(result.stdout).toContain('Список пользователей пуст');
  });
});
