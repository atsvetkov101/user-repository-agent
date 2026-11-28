import { describe, expect, it } from 'vitest';
import { DuplicateUserError, UserNotFoundError, ValidationError } from '../src/core/errors.js';
import { InMemoryUserRepository } from '../src/repositories/inMemoryUserRepository.js';
import { UserService } from '../src/services/userService.js';

const FIXED_TIME = new Date('2026-01-01T00:00:00.000Z');

function createService(): UserService {
  return new UserService(new InMemoryUserRepository(), {
    idFactory: () => 'fixed-id',
    clock: () => FIXED_TIME,
  });
}

describe('UserService', () => {
  it('добавляет пользователя, нормализуя имя и email', async () => {
    const service = createService();

    const user = await service.addUser({ name: '  Иван  ', email: 'IVAN@Example.COM ' });

    expect(user).toEqual({
      id: 'fixed-id',
      name: 'Иван',
      email: 'ivan@example.com',
      createdAt: FIXED_TIME.toISOString(),
    });
  });

  it('возвращает список пользователей', async () => {
    const service = createService();
    const user = await service.addUser({ name: 'Иван', email: 'ivan@example.com' });

    expect(await service.listUsers()).toEqual([user]);
  });

  it('возвращает пользователя по идентификатору', async () => {
    const service = createService();
    const user = await service.addUser({ name: 'Иван', email: 'ivan@example.com' });

    expect(await service.getUser(user.id)).toEqual(user);
  });

  it('бросает UserNotFoundError для неизвестного идентификатора', async () => {
    const service = createService();

    await expect(service.getUser('missing')).rejects.toThrow(UserNotFoundError);
  });

  it('бросает ValidationError для пустого имени', async () => {
    const service = createService();

    await expect(service.addUser({ name: '   ', email: 'ivan@example.com' })).rejects.toThrow(
      ValidationError,
    );
  });

  it.each(['ivan', 'ivan@', '@example.com', 'ivan example.com'])(
    'бросает ValidationError для некорректного email %s',
    async (email) => {
      const service = createService();

      await expect(service.addUser({ name: 'Иван', email })).rejects.toThrow(ValidationError);
    },
  );

  it('бросает DuplicateUserError при повторном email', async () => {
    const service = createService();
    await service.addUser({ name: 'Иван', email: 'ivan@example.com' });

    await expect(
      service.addUser({ name: 'Иван Второй', email: 'IVAN@example.com' }),
    ).rejects.toThrow(DuplicateUserError);
  });
});
