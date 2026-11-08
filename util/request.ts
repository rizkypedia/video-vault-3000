import { AppError } from './config.ts';

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  const limit = 16384;
  if (Number(req.headers.get('content-length')) > limit) {
    throw new AppError('Request too large', 413);
  }
  const reader = req.body?.getReader();
  if (!reader) {
    throw new AppError('JSON request body required');
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new AppError('Request too large', 413);
    }
    chunks.push(value);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error();
    }
    return value;
  } catch {
    throw new AppError('Invalid JSON request');
  }
}
