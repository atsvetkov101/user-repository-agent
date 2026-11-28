import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { run } from '../src/cli/main.js';

interface ExecutionResult {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

async function executeIn(
  workspace: string,
  argv: readonly string[],
  env: NodeJS.ProcessEnv = {},
): Promise<ExecutionResult> {
  const stdout: string[] = [];
  const stderr: string[] = [];

  const code = await run({
    argv,
    version: '0.1.0',
    env: { APP_WORKSPACE_ROOT: workspace, ...env },
    stdout: (text) => {
      stdout.push(text);
    },
    stderr: (text) => {
      stderr.push(text);
    },
  });

  return { code, stdout: stdout.join('\n'), stderr: stderr.join('\n') };
}

async function execute(
  argv: readonly string[],
  env: NodeJS.ProcessEnv = {},
): Promise<ExecutionResult> {
  const workspace = await mkdtemp(path.join(os.tmpdir(), 'ura-cli-'));

  try {
    return await executeIn(workspace, argv, env);
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
}

describe('CLI', () => {
  it('печатает справку без аргументов и завершается успешно', async () => {
    const result = await execute([]);

    expect(result.code).toBe(0);
    expect(result.stdout).toContain('Использование:');
  });

  it('печатает справку по флагу --help', async () => {
    const result = await execute(['--help']);

    expect(result.code).toBe(0);
    expect(result.stdout).toContain('users list');
  });

  it('печатает версию по флагу --version', async () => {
    const result = await execute(['--version']);

    expect(result.code).toBe(0);
    expect(result.stdout).toContain('0.1.0');
  });

  it('возвращает код 2 для неизвестной команды', async () => {
    const result = await execute(['unknown']);

    expect(result.code).toBe(2);
    expect(result.stderr).toContain('Неизвестная команда');
  });

  it('возвращает код 2 для users без подкоманды', async () => {
    const result = await execute(['users']);

    expect(result.code).toBe(2);
    expect(result.stderr).toContain('Не указана подкоманда');
  });

  it('возвращает код 1 при некорректной конфигурации', async () => {
    const result = await execute([], { APP_LOG_LEVEL: 'verbose' });

    expect(result.code).toBe(1);
    expect(result.stderr).toContain('Недопустимый уровень логирования');
  });

  it('возвращает код 1 при некорректном APP_SEED_USERS', async () => {
    const result = await execute(['users', 'list'], { APP_SEED_USERS: '[{"name":"Иван"}]' });

    expect(result.code).toBe(1);
    expect(result.stderr).toContain('APP_SEED_USERS');
  });

  it('возвращает код 1, если файл пользователей вне рабочего корня', async () => {
    const result = await execute(['users', 'list'], { APP_USERS_FILE: '../outside.xml' });

    expect(result.code).toBe(1);
    expect(result.stderr).toContain('выходит за пределы');
  });
});
