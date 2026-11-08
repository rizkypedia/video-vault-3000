import fs from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import path from 'node:path';
import { spawn, execFile, type ChildProcess } from 'node:child_process';
import { promisify } from 'node:util';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { randomUUID, createHash } from 'node:crypto';
import { dataDir, AppError, positiveLimit, roots } from '../util/config.ts';
import { activeSession } from '../DB/accounts.ts';
import { movie, safeFile } from './catalog.ts';

const exec = promisify(execFile);
const temp = process.env.CONVERSION_DIR || path.join(dataDir, 'conversion');

type Playback = {
  id: string;
  user: number;
  auth: string;
  movie: string;
  file: string;
  converted: boolean;
  expires: number;
  process?: ChildProcess;
  ready: boolean;
  bytes: number;
  error?: string;
};

const sessions = new Map<string, Playback>();
const stopping = new Map<string, Promise<void>>();
let initialization: Promise<void> | undefined;
let allocatedBytes = 0;
const failures = new Map<
  string,
  {
    user: number;
    message: string;
    expires: number;
  }
>();
const limit = () => positiveLimit('MAX_TEMP_BYTES', 10737418240);

export function initializePlayback(): Promise<void> {
  if (initialization) {
    return initialization;
  }
  initialization = (async () => {
    await fs.mkdir(temp, { recursive: true });
    const resolved = await fs.realpath(/*turbopackIgnore: true*/ temp);
    const state = await fs.realpath(/*turbopackIgnore: true*/ dataDir);
    if (resolved === state || state.startsWith(resolved + path.sep)) {
      throw new Error('Conversion storage must be a dedicated directory');
    }
    for (const root of roots()) {
      const media = await fs
        .realpath(/*turbopackIgnore: true*/ root.path)
        .catch(() => path.resolve(root.path));
      if (resolved === media || resolved.startsWith(media + path.sep)) {
        throw new Error('Conversion storage must be outside media roots');
      }
    }
    for (const file of await fs.readdir(/*turbopackIgnore: true*/ resolved)) {
      if (/^vault-[0-9a-f-]{36}\.mp4$/.test(file)) {
        await fs.unlink(path.join(resolved, file));
      }
    }
  })().catch((e) => {
    initialization = undefined;
    throw e;
  });
  return initialization;
}

function authorized(s: Playback) {
  return activeSession(s.auth, s.user);
}

export async function stop(id: string, user: number): Promise<void> {
  const s = sessions.get(id);
  if (!s || s.user !== user) {
    return;
  }
  const pending = stopping.get(id);
  if (pending) {
    return pending;
  }
  s.error ??= 'Playback stopped';
  const cleanup = (async () => {
    if (s.process) {
      const child = s.process;
      if (child.exitCode === null && child.signalCode === null) {
        await new Promise<void>((resolve) => {
          child.once('close', () => resolve());
          child.kill('SIGKILL');
        });
      }
      s.process = undefined;
    }
    if (s.converted) {
      try {
        await fs.rm(s.file, { force: true });
      } catch {
        throw new AppError('Temporary output cleanup failed; check storage and retry', 503);
      }
      allocatedBytes -= s.bytes;
    }
    sessions.delete(id);
  })();
  stopping.set(id, cleanup);
  try {
    await cleanup;
  } finally {
    stopping.delete(id);
  }
}

export async function start(movieId: string, user: number, token: string, forceConvert = false) {
  await initializePlayback();
  const m = movie(movieId);
  let source: string;
  try {
    source = await safeFile(m.root, path.join(m.folder, m.video));
  } catch {
    throw new AppError('Source unavailable; reconnect the drive and retry', 503);
  }
  let probe;
  try {
    probe = JSON.parse(
      (
        await exec(
          'ffprobe',
          ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', source],
          { timeout: 30000 },
        )
      ).stdout,
    );
  } catch {
    throw new AppError('Media is unreadable or corrupt; repair the source and retry', 503);
  }
  const video = probe.streams.find((s: { codec_type: string }) => s.codec_type === 'video');
  const audio = probe.streams.filter((s: { codec_type: string }) => s.codec_type === 'audio');
  if (!video) {
    throw new AppError('No playable video stream', 422);
  }
  const direct =
    !forceConvert &&
    video.codec_name === 'h264' &&
    ['yuv420p', 'yuvj420p'].includes(video.pix_fmt) &&
    audio.every((s: { codec_name: string }) => s.codec_name === 'aac') &&
    String(probe.format.format_name).includes('mp4');
  const s: Playback = {
    id: randomUUID(),
    user,
    auth: createHash('sha256').update(token).digest('hex'),
    movie: movieId,
    file: source,
    converted: !direct,
    expires: Date.now() + 12 * 3600000,
    ready: direct,
    bytes: 0,
  };
  if (!authorized(s)) {
    throw new AppError('Please log in again', 401);
  }
  if (!direct) {
    if (
      [...sessions.values()].filter((x) => x.converted && !x.ready && !x.error).length >=
      positiveLimit('MAX_CONVERSIONS', 2, true)
    ) {
      throw new AppError('Conversion capacity reached; retry later', 503);
    }
    if (allocatedBytes >= limit()) {
      throw new AppError('Temporary storage full; retry later', 503);
    }
    s.file = path.join(temp, 'vault-' + s.id + '.mp4');
    const child = spawn('ffmpeg', [
      '-v',
      'error',
      '-i',
      source,
      '-map',
      '0:v:0',
      '-map',
      '0:a:0?',
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-movflags',
      'frag_keyframe+empty_moov',
      '-f',
      'mp4',
      'pipe:1',
    ]);
    s.process = child;
    let conversionError = '';
    child.stderr?.on('data', (chunk) => {
      conversionError = (conversionError + chunk).slice(-1000);
    });
    const exit = new Promise<void>((resolve, reject) => {
      child.once('error', reject);
      child.once('close', (code) =>
        code === 0
          ? resolve()
          : reject(new Error('Conversion failed; check the source and retry. ' + conversionError)),
      );
    });
    const quota = new Transform({
      transform(chunk, _encoding, callback) {
        if (s.error) {
          return callback(new Error(s.error));
        }
        if (allocatedBytes + chunk.length > limit()) {
          return callback(new Error('Temporary storage limit reached; retry later'));
        }
        allocatedBytes += chunk.length;
        s.bytes += chunk.length;
        callback(null, chunk);
      },
    });
    sessions.set(s.id, s);
    void Promise.all([
      exit,
      pipeline(child.stdout!, quota, createWriteStream(s.file, { flags: 'wx' })),
    ])
      .then(() => {
        if (!s.error) {
          s.ready = true;
          s.process = undefined;
        }
      })
      .catch(async (e) => {
        if (stopping.has(s.id) || !sessions.has(s.id)) {
          return;
        }
        s.error = (e as Error).message;
        failures.set(s.id, { user: s.user, message: s.error, expires: Date.now() + 60000 });
        try {
          await stop(s.id, s.user);
        } catch (cleanupError) {
          s.error = (cleanupError as Error).message;
        }
      });
  } else {
    sessions.set(s.id, s);
  }
  return { id: s.id, ready: direct };
}

export function playback(id: string, user: number) {
  const failure = failures.get(id);
  if (failure && failure.user === user) {
    throw new AppError(failure.message, 503);
  }
  const s = sessions.get(id);
  if (!s || s.user !== user || s.expires < Date.now() || !authorized(s)) {
    throw new AppError('Playback session expired or failed; start again', 404);
  }
  if (s.error) {
    throw new AppError(s.error, 503);
  }
  return s;
}

setInterval(() => {
  for (const [id, f] of failures) {
    if (f.expires < Date.now()) {
      failures.delete(id);
    }
  }
  for (const s of sessions.values()) {
    try {
      if (s.error || s.expires < Date.now() || !authorized(s)) {
        void stop(s.id, s.user).catch(() => {});
      }
    } catch {
      s.error = 'Session storage unavailable; retry playback when storage recovers';
      void stop(s.id, s.user).catch(() => {});
    }
  }
}, 1000).unref();
