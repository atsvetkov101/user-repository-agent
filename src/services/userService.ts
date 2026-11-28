import { randomUUID } from 'node:crypto';
import { DuplicateUserError, UserNotFoundError } from '../core/errors.js';
import type { CreateUserInput, User } from '../domain/user.js';
import { assertValidCreateUserInput, normalizeCreateUserInput } from '../domain/user.js';
import type { UserRepository } from '../domain/userRepository.js';

export interface UserServiceOptions {
  readonly idFactory?: () => string;
  readonly clock?: () => Date;
}

/** Бизнес-операции над пользователями. */
export class UserService {
  private readonly repository: UserRepository;
  private readonly idFactory: () => string;
  private readonly clock: () => Date;

  constructor(repository: UserRepository, options: UserServiceOptions = {}) {
    this.repository = repository;
    this.idFactory = options.idFactory ?? (() => randomUUID());
    this.clock = options.clock ?? (() => new Date());
  }

  /** Возвращает всех пользователей в порядке добавления. */
  async listUsers(): Promise<User[]> {
    return this.repository.findAll();
  }

  /** Добавляет пользователя, проверяя входные данные и уникальность email. */
  async addUser(input: CreateUserInput): Promise<User> {
    const normalized = normalizeCreateUserInput(input);
    assertValidCreateUserInput(normalized);

    const existing = await this.repository.findByEmail(normalized.email);
    if (existing !== undefined) {
      throw new DuplicateUserError('Пользователь с таким email уже существует', {
        context: { email: normalized.email },
      });
    }

    const user: User = {
      id: this.idFactory(),
      name: normalized.name,
      email: normalized.email,
      createdAt: this.clock().toISOString(),
    };

    return this.repository.add(user);
  }

  /** Возвращает пользователя по идентификатору или бросает UserNotFoundError. */
  async getUser(id: string): Promise<User> {
    const user = await this.repository.findById(id);
    if (user === undefined) {
      throw new UserNotFoundError('Пользователь не найден', { context: { id } });
    }

    return user;
  }
}
