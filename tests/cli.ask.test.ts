import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { run } from '../src/cli/main.js';
import { LlmError } from '../src/core/errors.js';
import type { LlmMessage, LlmTool, LlmToolClient } from '../src/domain/llm.js';

interface ExecutionResult {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

interface ExecuteOptions {
  readonly env?: NodeJS.ProcessEnv;
  readonly client?: LlmToolClient;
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
  readonly client: LlmToolClient;
  readonly messages: LlmMessage[][];
  readonly tools: (readonly LlmTool[])[];
}

function createRecordingClient(response = 'Ответ LLM'): RecordingClient {
  const messages: LlmMessage[][] = [];
  const tools: (readonly LlmTool[])[] = [];
  const client: LlmToolClient = {
    complete: async (incoming) => {
      messages.push([...incoming]);
      return response;
    },
    completeWithTools: async (incoming, incomingTools) => {
      messages.push([...incoming]);
      tools.push([...incomingTools]);
      return { text: response, toolInvocations: [] };
    },
  };

  return { client, messages, tools };
}

function createStaticClient(response: string): LlmToolClient {
  return {
    complete: async () => response,
    completeWithTools: async () => ({ text: response, toolInvocations: [] }),
  };
}

function createFailingClient(error: Error): LlmToolClient {
  return {
    complete: async () => {
      throw error;
    },
    completeWithTools: async () => {
      throw error;
    },
  };
}

describe('CLI: ask', () => {
  it('печатает ответ LLM', async () => {
    const result = await execute(['ask', 'Привет'], {
      client: createStaticClient('Ответ LLM'),
    });

    expect(result.code).toBe(0);
    expect(result.stdout).toBe('Ответ LLM');
    expect(result.stderr).toBe('');
  });

  it('печатает ответ в формате JSON', async () => {
    const result = await execute(['ask', 'Привет', '--json'], {
      client: createStaticClient('Ответ'),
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

  it('передаёт инструменты users list/add/show в LLM', async () => {
    const { client, tools } = createRecordingClient('Готово');
    const result = await execute(['ask', 'Покажи пользователей'], { client });

    expect(result.code).toBe(0);
    expect(result.stdout).toBe('Готово');
    expect(tools[0]?.map((tool) => tool.name)).toEqual(['users_list', 'users_add', 'users_show']);
  });

  it('позволяет LLM добавить пользователя через инструмент', async () => {
    let createdName: unknown;
    const client: LlmToolClient = {
      complete: async () => 'Ответ',
      completeWithTools: async (_messages, tools) => {
        const addTool = tools.find((tool) => tool.name === 'users_add');
        const created = await addTool?.execute({ name: 'Иван', email: 'ivan@example.com' });
        createdName = (created as { name?: string } | undefined)?.name;

        return { text: 'Пользователь добавлен', toolInvocations: [] };
      },
    };

    const result = await execute(['ask', 'Добавь пользователя'], { client });

    expect(result.code).toBe(0);
    expect(result.stdout).toBe('Пользователь добавлен');
    expect(createdName).toBe('Иван');
  });

  it('читает промт из stdin', async () => {
    const { client, messages } = createRecordingClient('Из stdin');
    const result = await execute(['ask'], {
      client,
      readStdin: async () => '  Вопрос из stdin  ',
    });

    expect(result.code).toBe(0);
    expect(result.stdout).toBe('Из stdin');
    expect(messages[0]?.at(-1)).toEqual({ role: 'user', content: 'Вопрос из stdin' });
  });

  it('поддерживает терминатор --', async () => {
    const { client, messages } = createRecordingClient();
    const result = await execute(['ask', '--', '--не-флаг'], { client });

    expect(result.code).toBe(0);
    expect(messages[0]?.at(-1)).toEqual({ role: 'user', content: '--не-флаг' });
  });

  it('возвращает код 2 для пустого промта', async () => {
    const result = await execute(['ask'], { readStdin: async () => '   ' });

    expect(result.code).toBe(2);
    expect(result.stderr).toContain('текст запроса');
  });

  it('возвращает код 2 для неизвестного флага', async () => {
    const result = await execute(['ask', 'Привет', '--foo'], {
      client: createStaticClient('Ответ'),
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
      client: createFailingClient(new LlmError('Ошибка авторизации LLM-провайдера')),
    });

    expect(result.code).toBe(1);
    expect(result.stderr).toContain('Ошибка авторизации');
  });

  it('логирует успешный вызов инструмента в фиксированном формате', async () => {
    const client: LlmToolClient = {
      complete: async () => 'Ответ',
      completeWithTools: async () => ({
        text: 'Готово',
        toolInvocations: [
          {
            tool: 'users_list',
            input: {},
            status: 'success',
            data: '[{"name":"Иван"}]',
            errors: [],
          },
        ],
      }),
    };

    const result = await execute(['ask', 'Покажи'], {
      client,
      env: { APP_LOG_LEVEL: 'debug' },
    });

    expect(result.code).toBe(0);
    expect(result.stdout).toContain('Status: success');
    expect(result.stdout).toContain('Action: users_list');
    expect(result.stdout).toContain('Data: [{"name":"Иван"}]');
    expect(result.stdout).not.toContain('Errors:');
  });

  it('логирует ошибку инструмента в фиксированном формате', async () => {
    const client: LlmToolClient = {
      complete: async () => 'Ответ',
      completeWithTools: async () => ({
        text: 'Не удалось',
        toolInvocations: [
          {
            tool: 'users_show',
            input: { id: 'missing' },
            status: 'error',
            data: '',
            errors: ['Пользователь не найден'],
          },
        ],
      }),
    };

    const result = await execute(['ask', 'Покажи'], {
      client,
      env: { APP_LOG_LEVEL: 'debug' },
    });

    expect(result.code).toBe(0);
    expect(result.stdout).toContain('Status: error');
    expect(result.stdout).toContain('Action: users_show {"id":"missing"}');
    expect(result.stdout).toContain('Data: —');
    expect(result.stdout).toContain('Errors: Пользователь не найден');
  });

  it('команды users работают без LLM-окружения', async () => {
    const result = await execute(['users', 'list']);

    expect(result.code).toBe(0);
    expect(result.stdout).toContain('Список пользователей пуст');
  });
});
