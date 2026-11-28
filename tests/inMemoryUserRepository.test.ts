import { describe, expect, it } from 'vitest';
import { DuplicateUserError } from '../src/core/errors.js';
import type { User } from '../src/domain/user.js';
import { InMemoryUserRepository } from '../src/repositories/inMemoryUserRepository.js';

function createUser(overrides: Partial<User> = {}): User {
  return {
    id: 'user-1',
    name: 'Иван',
    email: 'ivan@example.com',
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('InMemoryUserRepository', () => {
  it('добавляет пользователя и возвращает его из findAll в порядке добавления', async () => {
    const repository = new InMemoryUserRepository();
    const first = createUser();
    const second = createUser({ id: 'user-2', email: 'petr@example.com', name: 'Пётр' });

    await repository.add(first);
    await repository.add(second);

    expect(await repository.findAll()).toEqual([first, second]);
  });

  it('находит пользователя по идентификатору', async () => {
    const repository = new InMemoryUserRepository();
    const user = createUser();
    await repository.add(user);

    expect(await repository.findById(user.id)).toEqual(user);
    expect(await repository.findById('missing')).toBeUndefined();
  });

  it('находит пользователя по email без учёта регистра', async () => {
    const repository = new InMemoryUserRepository();
    const user = createUser();
    await repository.add(user);

    expect(await repository.findByEmail('IVAN@EXAMPLE.COM')).toEqual(user);
    expect(await repository.findByEmail('missing@example.com')).toBeUndefined();
  });

  it('запрещает дублирование email без учёта регистра', async () => {
    const repository = new InMemoryUserRepository();
    await repository.add(createUser());

    await expect(
      repository.add(createUser({ id: 'user-2', email: 'IVAN@EXAMPLE.COM' })),
    ).rejects.toThrow(DuplicateUserError);
  });

  it('запрещает дублирование идентификатора', async () => {
    const repository = new InMemoryUserRepository();
    await repository.add(createUser());

    await expect(
      repository.add(createUser({ id: 'user-1', email: 'other@example.com' })),
    ).rejects.toThrow(DuplicateUserError);
  });
});
