import { describe, expect, it } from 'vitest';
import { DuplicateUserError, UserNotFoundError, ValidationError } from '../src/core/errors.js';
import type { LlmTool } from '../src/domain/llm.js';
import { InMemoryUserRepository } from '../src/repositories/inMemoryUserRepository.js';
import { UserService } from '../src/services/userService.js';
import { createUserTools, USER_TOOLS } from '../src/services/userTools.js';

function createService(): UserService {
  let counter = 0;

  return new UserService(new InMemoryUserRepository(), {
    idFactory: () => `user-${(counter += 1)}`,
    clock: () => new Date('2026-01-01T00:00:00.000Z'),
  });
}

function findTool(tools: readonly LlmTool[], name: string): LlmTool {
  const tool = tools.find((candidate) => candidate.name === name);
  if (tool === undefined) {
    throw new Error(`Инструмент ${name} не найден`);
  }

  return tool;
}

describe('createUserTools', () => {
  it('создаёт инструменты users_list, users_add и users_show', () => {
    const tools = createUserTools(createService());

    expect(tools.map((tool) => tool.name)).toEqual([
      USER_TOOLS.list,
      USER_TOOLS.add,
      USER_TOOLS.show,
    ]);
  });

  it('users_list возвращает список пользователей', async () => {
    const service = createService();
    const tools = createUserTools(service);
    await service.addUser({ name: 'Иван', email: 'ivan@example.com' });

    const result = await findTool(tools, USER_TOOLS.list).execute({});

    expect(result).toEqual([
      {
        id: 'user-1',
        name: 'Иван',
        email: 'ivan@example.com',
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    ]);
  });

  it('users_add добавляет пользователя', async () => {
    const service = createService();
    const tools = createUserTools(service);

    const result = await findTool(tools, USER_TOOLS.add).execute({
      name: '  Иван  ',
      email: 'IVAN@example.com',
    });

    expect(result).toMatchObject({
      id: 'user-1',
      name: 'Иван',
      email: 'ivan@example.com',
    });
    await expect(service.listUsers()).resolves.toHaveLength(1);
  });

  it('users_show возвращает пользователя по идентификатору', async () => {
    const service = createService();
    const tools = createUserTools(service);
    const created = await service.addUser({ name: 'Иван', email: 'ivan@example.com' });

    const result = await findTool(tools, USER_TOOLS.show).execute({ id: created.id });

    expect(result).toEqual(created);
  });

  it('users_show бросает UserNotFoundError для неизвестного идентификатора', async () => {
    const tools = createUserTools(createService());

    await expect(
      findTool(tools, USER_TOOLS.show).execute({ id: 'missing' }),
    ).rejects.toBeInstanceOf(UserNotFoundError);
  });

  it('users_add бросает DuplicateUserError для повторного email', async () => {
    const service = createService();
    const tools = createUserTools(service);
    const addTool = findTool(tools, USER_TOOLS.add);
    await addTool.execute({ name: 'Иван', email: 'ivan@example.com' });

    await expect(
      addTool.execute({ name: 'Пётр', email: 'ivan@example.com' }),
    ).rejects.toBeInstanceOf(DuplicateUserError);
  });

  it('users_add требует непустое имя', async () => {
    const tools = createUserTools(createService());

    await expect(
      findTool(tools, USER_TOOLS.add).execute({ name: '   ', email: 'ivan@example.com' }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('users_show требует непустой идентификатор', async () => {
    const tools = createUserTools(createService());

    await expect(findTool(tools, USER_TOOLS.show).execute({ id: '' })).rejects.toBeInstanceOf(
      ValidationError,
    );
  });
});
