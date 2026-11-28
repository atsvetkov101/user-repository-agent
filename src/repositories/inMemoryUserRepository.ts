import { DuplicateUserError } from '../core/errors.js';
import type { User } from '../domain/user.js';
import type { UserRepository } from '../domain/userRepository.js';

/** In-memory реализация репозитория пользователей. Данные живут в рамках процесса. */
export class InMemoryUserRepository implements UserRepository {
  private readonly usersById = new Map<string, User>();
  private readonly idsByEmail = new Map<string, string>();

  async findAll(): Promise<User[]> {
    return [...this.usersById.values()];
  }

  async findById(id: string): Promise<User | undefined> {
    return this.usersById.get(id);
  }

  async findByEmail(email: string): Promise<User | undefined> {
    const id = this.idsByEmail.get(email.toLowerCase());
    return id === undefined ? undefined : this.usersById.get(id);
  }

  async add(user: User): Promise<User> {
    const normalizedEmail = user.email.toLowerCase();

    if (this.usersById.has(user.id)) {
      throw new DuplicateUserError('Пользователь с таким идентификатором уже существует', {
        context: { id: user.id },
      });
    }

    if (this.idsByEmail.has(normalizedEmail)) {
      throw new DuplicateUserError('Пользователь с таким email уже существует', {
        context: { email: normalizedEmail },
      });
    }

    this.usersById.set(user.id, user);
    this.idsByEmail.set(normalizedEmail, user.id);

    return user;
  }
}
