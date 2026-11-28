import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { run } from '../src/cli/main.js';
import { runUsersShow } from '../src/cli/commands/usersShow.js';
import type { User } from '../src/domain/user.js';
import { InMemoryUserRepository } from '../src/repositories/inMemoryUserRepository.js';
import { UserService } from '../src/services/userService.js';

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

async function withWorkspace(callback: (workspace: string) => Promise<void>): Promise<void> {
  const workspace = await mkdtemp(path.join(os.tmpdir(), 'ura-cli-'));

  try {
    await callback(workspace);
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
}

const SEED_USERS = JSON.stringify([{ name: 'Иван', email: 'ivan@example.com' }]);

describe('CLI: users list', () => {
  it('показывает пустой список', async () => {
    const result = await execute(['users', 'list']);

    expect(result.code).toBe(0);
    expect(result.stdout).toContain('Список пользователей пуст');
  });

  it('показывает пользователей из APP_SEED_USERS', async () => {
    const result = await execute(['users', 'list'], { APP_SEED_USERS: SEED_USERS });

    expect(result.code).toBe(0);
    expect(result.stdout).toContain('Пользователи (1):');
    expect(result.stdout).toContain('Иван');
    expect(result.stdout).toContain('ivan@example.com');
  });

  it('выводит JSON по флагу --json', async () => {
    const result = await execute(['users', 'list', '--json'], { APP_SEED_USERS: SEED_USERS });

    expect(result.code).toBe(0);
    const users = JSON.parse(result.stdout) as User[];
    expect(users).toHaveLength(1);
    expect(users[0]).toMatchObject({ name: 'Иван', email: 'ivan@example.com' });
  });

  it('возвращает код 2 для неизвестного флага', async () => {
    const result = await execute(['users', 'list', '--verbose']);

    expect(result.code).toBe(2);
    expect(result.stderr).toContain('Неизвестный флаг');
  });

  it('возвращает код 1 для повреждённого XML-файла', async () => {
    await withWorkspace(async (workspace) => {
      const { writeFile, mkdir } = await import('node:fs/promises');
      await mkdir(path.join(workspace, 'data'), { recursive: true });
      await writeFile(path.join(workspace, 'data', 'users.xml'), '<users><user>', 'utf8');

      const result = await executeIn(workspace, ['users', 'list']);

      expect(result.code).toBe(1);
      expect(result.stderr).toContain('некорректную структуру');
    });
  });
});

describe('CLI: users add', () => {
  it('добавляет пользователя и печатает его', async () => {
    const result = await execute(['users', 'add', '--name', 'Пётр', '--email', 'petr@example.com']);

    expect(result.code).toBe(0);
    expect(result.stdout).toContain('Пользователь добавлен');
    expect(result.stdout).toContain('petr@example.com');
  });

  it('нормализует данные и выводит JSON по флагу --json', async () => {
    const result = await execute([
      'users',
      'add',
      '--name=  Пётр  ',
      '--email= PETR@Example.com ',
      '--json',
    ]);

    expect(result.code).toBe(0);
    const user = JSON.parse(result.stdout) as User;
    expect(user.name).toBe('Пётр');
    expect(user.email).toBe('petr@example.com');
    expect(user.id).toBeTruthy();
    expect(user.createdAt).toBeTruthy();
  });

  it('сохраняет пользователя между запусками', async () => {
    await withWorkspace(async (workspace) => {
      const added = await executeIn(workspace, [
        'users',
        'add',
        '--name',
        'Пётр',
        '--email',
        'petr@example.com',
        '--json',
      ]);
      expect(added.code).toBe(0);

      const listed = await executeIn(workspace, ['users', 'list', '--json']);
      expect(listed.code).toBe(0);
      const users = JSON.parse(listed.stdout) as User[];
      expect(users).toHaveLength(1);
      expect(users[0]).toMatchObject({ name: 'Пётр', email: 'petr@example.com' });
    });
  });

  it('не дублирует пользователей из APP_SEED_USERS при повторном запуске', async () => {
    await withWorkspace(async (workspace) => {
      const env = { APP_SEED_USERS: SEED_USERS };

      const first = await executeIn(workspace, ['users', 'list', '--json'], env);
      const second = await executeIn(workspace, ['users', 'list', '--json'], env);

      expect(first.code).toBe(0);
      expect(second.code).toBe(0);
      expect(JSON.parse(second.stdout) as User[]).toHaveLength(1);
    });
  });

  it('возвращает код 2 без обязательных флагов', async () => {
    const result = await execute(['users', 'add', '--name', 'Пётр']);

    expect(result.code).toBe(2);
    expect(result.stderr).toContain('--name и --email');
  });

  it('возвращает код 1 при невалидном email', async () => {
    const result = await execute(['users', 'add', '--name', 'Пётр', '--email', 'petr']);

    expect(result.code).toBe(1);
    expect(result.stderr).toContain('Некорректный email');
  });
});

describe('CLI: users show', () => {
  it('возвращает код 1 для неизвестного идентификатора', async () => {
    const result = await execute(['users', 'show', 'missing-id']);

    expect(result.code).toBe(1);
    expect(result.stderr).toContain('Пользователь не найден');
  });

  it('возвращает код 2 без идентификатора', async () => {
    const result = await execute(['users', 'show']);

    expect(result.code).toBe(2);
    expect(result.stderr).toContain('требуется идентификатор');
  });

  it('печатает пользователя в текстовом и JSON-формате', async () => {
    const repository = new InMemoryUserRepository();
    const service = new UserService(repository, {
      idFactory: () => 'fixed-id',
      clock: () => new Date('2026-01-01T00:00:00.000Z'),
    });
    await service.addUser({ name: 'Иван', email: 'ivan@example.com' });

    const textLines: string[] = [];
    await runUsersShow({
      service,
      write: (text) => {
        textLines.push(text);
      },
      json: false,
      id: 'fixed-id',
    });
    expect(textLines.join('\n')).toContain('ID: fixed-id');

    const jsonLines: string[] = [];
    await runUsersShow({
      service,
      write: (text) => {
        jsonLines.push(text);
      },
      json: true,
      id: 'fixed-id',
    });
    const user = JSON.parse(jsonLines[0] ?? '{}') as User;
    expect(user).toMatchObject({ id: 'fixed-id', name: 'Иван', email: 'ivan@example.com' });
  });
});
