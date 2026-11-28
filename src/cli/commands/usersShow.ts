import type { UserService } from '../../services/userService.js';
import { renderJson, renderUser } from '../render.js';

export interface UsersShowOptions {
  readonly service: UserService;
  readonly write: (text: string) => void;
  readonly json: boolean;
  readonly id: string;
}

/** Выполняет команду users show. */
export async function runUsersShow(options: UsersShowOptions): Promise<void> {
  const user = await options.service.getUser(options.id);
  options.write(options.json ? renderJson(user) : renderUser(user));
}
