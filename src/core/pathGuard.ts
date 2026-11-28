import path from 'node:path';
import { PathAccessError } from './errors.js';

/**
 * Приводит целевой путь к абсолютному виду и проверяет, что он находится
 * внутри разрешённого корневого каталога.
 */
export function resolveInsideRoot(root: string, target: string): string {
  const resolvedRoot = path.resolve(root);
  const resolvedTarget = path.resolve(resolvedRoot, target);
  const relative = path.relative(resolvedRoot, resolvedTarget);
  const isInside =
    relative.length === 0 || (!relative.startsWith('..') && !path.isAbsolute(relative));

  if (!isInside) {
    throw new PathAccessError('Путь выходит за пределы разрешённого корня', {
      context: { root: resolvedRoot, target },
    });
  }

  return resolvedTarget;
}

/** Проверяет путь и бросает PathAccessError при выходе за пределы корня. */
export function assertInsideRoot(root: string, target: string): void {
  resolveInsideRoot(root, target);
}
