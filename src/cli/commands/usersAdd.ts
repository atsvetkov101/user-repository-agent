import type { UserService } from '../../services/userService.js';
import { renderJson, renderUser } from '../render.js';

export interface UsersAddOptions {
  readonly service: UserService;
  readonly write: (text: string) => void;
  readonly json: boolean;
  readonly name: string;
  readonly email: string;
}

/** Выполняет команду users add. */
export async function runUsersAdd(options: UsersAddOptions): Promise<void> {
  const user = await options.service.addUser({ name: options.name, email: options.email });

  if (options.json) {
    options.write(renderJson(user));
    return;
  }

  options.write(`Пользователь добавлен\n${renderUser(user)}`);
}
