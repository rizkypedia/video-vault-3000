import os from 'node:os';
import path from 'node:path';

export type Root = { id: string; label: string; path: string };

export function roots(): Root[] {
  let result: unknown;
  try {
    result = JSON.parse(
      process.env.MEDIA_ROOTS ||
        JSON.stringify([
          { id: 'videos', label: 'Videos', path: path.join(os.homedir(), 'Videos') },
        ]),
    );
  } catch {
    throw new Error('MEDIA_ROOTS must be a JSON array of configured roots');
  }
  if (
    !Array.isArray(result) ||
    !result.length ||
    result.some(
      (r) =>
        !r ||
        typeof r.id !== 'string' ||
        !r.id ||
        typeof r.label !== 'string' ||
        !r.label ||
        typeof r.path !== 'string' ||
        !path.isAbsolute(r.path),
    ) ||
    new Set(result.map((r) => r.id)).size !== result.length
  ) {
    throw new Error('Invalid MEDIA_ROOTS configuration');
  }
  return result;
}

export const dataDir = process.env.DATA_DIR || path.resolve('data');

export function positiveLimit(name: string, fallback: number, allowZero = false) {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isSafeInteger(value) || value < (allowZero ? 0 : 1)) {
    throw new Error(`${name} must be ${allowZero ? 'a nonnegative' : 'a positive'} integer`);
  }
  return value;
}

export class AppError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}
