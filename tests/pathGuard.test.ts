import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PathAccessError } from '../src/core/errors.js';
import { assertInsideRoot, resolveInsideRoot } from '../src/core/pathGuard.js';

const ROOT = path.resolve('workspace');

describe('resolveInsideRoot', () => {
  it('возвращает абсолютный путь внутри корня', () => {
    expect(resolveInsideRoot(ROOT, 'users.json')).toBe(path.join(ROOT, 'users.json'));
  });

  it('разрешает вложенные каталоги внутри корня', () => {
    expect(resolveInsideRoot(ROOT, path.join('data', 'users.json'))).toBe(
      path.join(ROOT, 'data', 'users.json'),
    );
  });

  it('возвращает корень при пустом целевом пути', () => {
    expect(resolveInsideRoot(ROOT, '.')).toBe(ROOT);
  });

  it('запрещает выход за корень через сегменты ..', () => {
    expect(() => resolveInsideRoot(ROOT, '../secret.txt')).toThrow(PathAccessError);
    expect(() => resolveInsideRoot(ROOT, path.join('data', '..', '..', 'secret.txt'))).toThrow(
      PathAccessError,
    );
  });

  it('запрещает абсолютный путь вне корня', () => {
    expect(() => resolveInsideRoot(ROOT, path.resolve('outside.txt'))).toThrow(PathAccessError);
  });
});

describe('assertInsideRoot', () => {
  it('не бросает ошибку для пути внутри корня', () => {
    expect(() => assertInsideRoot(ROOT, 'users.json')).not.toThrow();
  });

  it('бросает PathAccessError для пути вне корня', () => {
    expect(() => assertInsideRoot(ROOT, '../outside.txt')).toThrow(PathAccessError);
  });
});
