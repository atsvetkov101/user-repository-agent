import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { XMLBuilder, XMLParser, XMLValidator } from 'fast-xml-parser';
import { DuplicateUserError, StorageError } from '../core/errors.js';
import type { User } from '../domain/user.js';
import type { UserRepository } from '../domain/userRepository.js';

const XML_DECLARATION = '<?xml version="1.0" encoding="UTF-8"?>';

const parser = new XMLParser({
  ignoreAttributes: true,
  parseTagValue: false,
  trimValues: true,
});

const builder = new XMLBuilder({
  ignoreAttributes: true,
  format: true,
  indentBy: '  ',
  suppressEmptyNode: true,
});

/**
 * Репозиторий пользователей, хранящий данные в XML-файле.
 * Файл читается при каждой операции, запись выполняется атомарно через временный файл.
 */
export class XmlUserRepository implements UserRepository {
  private readonly filePath: string;

  constructor(filePath: string) {
    this.filePath = path.resolve(filePath);
  }

  async findAll(): Promise<User[]> {
    return this.loadUsers();
  }

  async findById(id: string): Promise<User | undefined> {
    const users = await this.loadUsers();
    return users.find((user) => user.id === id);
  }

  async findByEmail(email: string): Promise<User | undefined> {
    const normalizedEmail = email.toLowerCase();
    const users = await this.loadUsers();
    return users.find((user) => user.email.toLowerCase() === normalizedEmail);
  }

  async add(user: User): Promise<User> {
    const users = await this.loadUsers();

    if (users.some((existing) => existing.id === user.id)) {
      throw new DuplicateUserError('Пользователь с таким идентификатором уже существует', {
        context: { id: user.id },
      });
    }

    if (users.some((existing) => existing.email.toLowerCase() === user.email.toLowerCase())) {
      throw new DuplicateUserError('Пользователь с таким email уже существует', {
        context: { email: user.email },
      });
    }

    await this.saveUsers([...users, user]);
    return user;
  }

  private async loadUsers(): Promise<User[]> {
    let content: string;

    try {
      content = await readFile(this.filePath, 'utf8');
    } catch (cause) {
      if (isNotFoundError(cause)) {
        return [];
      }

      throw new StorageError('Не удалось прочитать файл пользователей', {
        context: { filePath: this.filePath },
        cause,
      });
    }

    if (content.trim().length === 0) {
      return [];
    }

    const validation = XMLValidator.validate(content);
    if (validation !== true) {
      throw new StorageError('XML-файл пользователей имеет некорректную структуру', {
        context: { filePath: this.filePath, reason: validation.err },
      });
    }

    let document: unknown;
    try {
      document = parser.parse(content);
    } catch (cause) {
      throw new StorageError('Не удалось разобрать XML-файл пользователей', {
        context: { filePath: this.filePath },
        cause,
      });
    }

    return extractUsers(document, this.filePath);
  }

  private async saveUsers(users: readonly User[]): Promise<void> {
    const directory = path.dirname(this.filePath);
    const temporaryPath = `${this.filePath}.${process.pid}.tmp`;
    const content = serializeUsers(users);

    try {
      await mkdir(directory, { recursive: true });
      await writeFile(temporaryPath, content, 'utf8');
      await rename(temporaryPath, this.filePath);
    } catch (cause) {
      throw new StorageError('Не удалось сохранить файл пользователей', {
        context: { filePath: this.filePath },
        cause,
      });
    }
  }
}

function extractUsers(document: unknown, filePath: string): User[] {
  if (typeof document !== 'object' || document === null) {
    throw new StorageError('XML-файл пользователей должен содержать корневой элемент users', {
      context: { filePath },
    });
  }

  const root = (document as Record<string, unknown>).users;
  if (root === undefined || root === '') {
    return [];
  }

  if (typeof root !== 'object' || root === null) {
    throw new StorageError('Корневой элемент users имеет некорректное содержимое', {
      context: { filePath },
    });
  }

  const rawUsers = (root as Record<string, unknown>).user;
  if (rawUsers === undefined) {
    return [];
  }

  const items = Array.isArray(rawUsers) ? rawUsers : [rawUsers];
  return items.map((item, index) => toUser(item, index, filePath));
}

function toUser(item: unknown, index: number, filePath: string): User {
  if (typeof item !== 'object' || item === null) {
    throw new StorageError('Элемент user должен содержать поля пользователя', {
      context: { filePath, index },
    });
  }

  const candidate = item as Record<string, unknown>;
  const { id, name, email, createdAt } = candidate;

  if (
    typeof id !== 'string' ||
    typeof name !== 'string' ||
    typeof email !== 'string' ||
    typeof createdAt !== 'string'
  ) {
    throw new StorageError(
      'Элемент user должен содержать строковые поля id, name, email, createdAt',
      {
        context: { filePath, index },
      },
    );
  }

  return { id, name, email, createdAt };
}

function serializeUsers(users: readonly User[]): string {
  const document =
    users.length === 0
      ? { users: '' }
      : {
          users: {
            user: users.map((user) => ({
              id: user.id,
              name: user.name,
              email: user.email,
              createdAt: user.createdAt,
            })),
          },
        };

  return `${XML_DECLARATION}\n${builder.build(document)}\n`;
}

function isNotFoundError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'ENOENT'
  );
}
