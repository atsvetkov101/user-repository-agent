import type { User } from './user.js';

/** Хранилище пользователей. Реализация может быть in-memory, файловой или удалённой. */
export interface UserRepository {
  findAll(): Promise<User[]>;
  findById(id: string): Promise<User | undefined>;
  findByEmail(email: string): Promise<User | undefined>;
  add(user: User): Promise<User>;
}
