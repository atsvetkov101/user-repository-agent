#!/usr/bin/env node
import { run } from './cli/main.js';
import { readAppVersion } from './cli/version.js';
import { EXIT_CODES } from './cli/exitCodes.js';
import type { ExitCode } from './cli/exitCodes.js';
import { isAppError } from './core/errors.js';

async function main(): Promise<ExitCode> {
  try {
    const version = readAppVersion();
    return await run({ argv: process.argv.slice(2), version });
  } catch (error) {
    const message =
      isAppError(error) || error instanceof Error ? error.message : 'Неизвестная ошибка';
    process.stderr.write(`${message}\n`);
    return EXIT_CODES.failure;
  }
}

process.exitCode = await main();
