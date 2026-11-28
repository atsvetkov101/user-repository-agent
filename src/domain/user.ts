import { ValidationError } from '../core/errors.js';

/** Пользователь, хранимый в репозитории. */
export interface User {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly createdAt: string;
}

/** Входные данные для создания пользователя. */
export interface CreateUserInput {
  readonly name: string;
  readonly email: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Убирает лишние пробелы и приводит email к нижнему регистру. */
export function normalizeCreateUserInput(input: CreateUserInput): CreateUserInput {
  return {
    name: input.name.trim(),
    email: input.email.trim().toLowerCase(),
  };
}

/** Проверяет бизнес-правила входных данных пользователя. */
export function assertValidCreateUserInput(input: CreateUserInput): void {
  if (input.name.length === 0) {
    throw new ValidationError('Имя пользователя не может быть пустым', {
      context: { field: 'name' },
    });
  }

  if (!EMAIL_PATTERN.test(input.email)) {
    throw new ValidationError('Некорректный email', {
      context: { field: 'email', value: input.email },
    });
  }
}
