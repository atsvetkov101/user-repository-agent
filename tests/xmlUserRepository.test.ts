import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DuplicateUserError, StorageError } from '../src/core/errors.js';
import type { User } from '../src/domain/user.js';
import { XmlUserRepository } from '../src/repositories/xmlUserRepository.js';

let workspace: string;
let filePath: string;

beforeEach(async () => {
  workspace = await mkdtemp(path.join(os.tmpdir(), 'ura-xml-'));
  filePath = path.join(workspace, 'data', 'users.xml');
  await mkdir(path.dirname(filePath), { recursive: true });
});

afterEach(async () => {
  await rm(workspace, { recursive: true, force: true });
});

function createUser(overrides: Partial<User> = {}): User {
  return {
    id: 'user-1',
    name: 'Иван',
    email: 'ivan@example.com',
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('XmlUserRepository', () => {
  it('возвращает пустой список, если файла ещё нет', async () => {
    const repository = new XmlUserRepository(filePath);

    expect(await repository.findAll()).toEqual([]);
  });

  it('создаёт файл вместе с каталогом и сохраняет пользователя', async () => {
    const repository = new XmlUserRepository(filePath);
    const user = createUser();

    await repository.add(user);

    const content = await readFile(filePath, 'utf8');
    expect(content).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(content).toContain('<users>');
    expect(content).toContain('<name>Иван</name>');
  });

  it('читает сохранённых пользователей новым экземпляром репозитория', async () => {
    const first = createUser();
    const second = createUser({ id: 'user-2', name: 'Пётр', email: 'petr@example.com' });

    await new XmlUserRepository(filePath).add(first);
    await new XmlUserRepository(filePath).add(second);

    const repository = new XmlUserRepository(filePath);
    expect(await repository.findAll()).toEqual([first, second]);
  });

  it('находит пользователя по идентификатору и email без учёта регистра', async () => {
    const user = createUser();
    const repository = new XmlUserRepository(filePath);
    await repository.add(user);

    expect(await repository.findById(user.id)).toEqual(user);
    expect(await repository.findByEmail('IVAN@EXAMPLE.COM')).toEqual(user);
    expect(await repository.findById('missing')).toBeUndefined();
    expect(await repository.findByEmail('missing@example.com')).toBeUndefined();
  });

  it('запрещает дублирование email без учёта регистра', async () => {
    const repository = new XmlUserRepository(filePath);
    await repository.add(createUser());

    await expect(
      repository.add(createUser({ id: 'user-2', email: 'IVAN@example.com' })),
    ).rejects.toThrow(DuplicateUserError);
  });

  it('запрещает дублирование идентификатора', async () => {
    const repository = new XmlUserRepository(filePath);
    await repository.add(createUser());

    await expect(repository.add(createUser({ email: 'other@example.com' }))).rejects.toThrow(
      DuplicateUserError,
    );
  });

  it('корректно сохраняет специальные символы', async () => {
    const repository = new XmlUserRepository(filePath);
    const user = createUser({
      name: 'Иван & <друзья> "кавычки"',
      email: 'ivan+tag@example.com',
    });

    await repository.add(user);

    expect(await repository.findAll()).toEqual([user]);
  });

  it('трактует пустой файл как пустой список', async () => {
    await writeFile(filePath, '   \n', 'utf8');

    expect(await new XmlUserRepository(filePath).findAll()).toEqual([]);
  });

  it('бросает StorageError для битого XML', async () => {
    await writeFile(filePath, '<users><user>', 'utf8');

    await expect(new XmlUserRepository(filePath).findAll()).rejects.toThrow(StorageError);
  });

  it('бросает StorageError, если у пользователя нет обязательных полей', async () => {
    await writeFile(
      filePath,
      '<?xml version="1.0" encoding="UTF-8"?><users><user><id>1</id><name>Иван</name></user></users>',
      'utf8',
    );

    await expect(new XmlUserRepository(filePath).findAll()).rejects.toThrow(StorageError);
  });

  it('трактует отсутствующий корневой элемент users как пустой список', async () => {
    await writeFile(filePath, '<?xml version="1.0"?><items></items>', 'utf8');

    expect(await new XmlUserRepository(filePath).findAll()).toEqual([]);
  });
});
