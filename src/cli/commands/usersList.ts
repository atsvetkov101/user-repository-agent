import type { UserService } from '../../services/userService.js';
import { renderJson, renderUserList } from '../render.js';

export interface UsersListOptions {
  readonly service: UserService;
  readonly write: (text: string) => void;
  readonly json: boolean;
}

/** Выполняет команду users list. */
export async function runUsersList(options: UsersListOptions): Promise<void> {
  const users = await options.service.listUsers();
  options.write(options.json ? renderJson(users) : renderUserList(users));
}
