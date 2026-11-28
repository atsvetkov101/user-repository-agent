import { readFileSync } from 'node:fs';
import { UnexpectedError } from '../core/errors.js';

interface PackageManifest {
  readonly version?: unknown;
}

/** Читает версию приложения из package.json рядом с собранным кодом. */
export function readAppVersion(): string {
  const manifestUrl = new URL('../../package.json', import.meta.url);

  try {
    const parsed = JSON.parse(readFileSync(manifestUrl, 'utf8')) as PackageManifest;
    if (typeof parsed.version !== 'string' || parsed.version.length === 0) {
      throw new Error('Поле version отсутствует или пустое');
    }

    return parsed.version;
  } catch (cause) {
    throw new UnexpectedError('Не удалось прочитать версию приложения из package.json', {
      cause,
    });
  }
}
