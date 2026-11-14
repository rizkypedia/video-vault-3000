import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
import path from 'node:path';
import * as accounts from '../services/accounts.ts';
import * as catalog from '../services/catalog.ts';
import * as playback from '../services/playback.ts';
import { roots, AppError } from '../util/config.ts';
import { toVtt } from '../util/subtitles.ts';
import { readJson } from '../util/request.ts';

const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

export async function handler(req: Request) {
  try {
    const url = new URL(req.url);
    const route = url.pathname.replace('/api/', '');
    const token =
      (req.headers.get('cookie') || '')
        .split(';')
        .map((s) => s.trim())
        .find((s) => s.startsWith('vault='))
        ?.slice(6) || '';
    if (
      req.method !== 'GET' &&
      req.headers.get('origin') !== url.protocol + '//' + (req.headers.get('host') || url.host)
    ) {
      throw new AppError('Invalid request origin', 403);
    }
    const body = req.method === 'POST' ? await readJson(req) : {};
    if (route === 'status') {
      return json({ setup: !accounts.initialized() });
    }
    if (route === 'setup' && req.method === 'POST') {
      accounts.setup(body);
      return json({ ok: true });
    }
    if (route === 'login' && req.method === 'POST') {
      if (
        typeof body.username !== 'string' ||
        typeof body.password !== 'string' ||
        body.password.length > 256
      ) {
        throw new AppError('Invalid credentials', 401);
      }
      const token = accounts.login(body.username, body.password);
      const response = json({ ok: true });
      response.headers.set(
        'Set-Cookie',
        `vault=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200${url.protocol === 'https:' ? '; Secure' : ''}`,
      );
      return response;
    }
    const u = accounts.user(token);
    if (route === 'logout' && req.method === 'POST') {
      accounts.logout(token);
      const response = json({ ok: true });
      response.headers.set('Set-Cookie', 'vault=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
      return response;
    }
    if (route === 'me') {
      if (req.method === 'POST') {
        accounts.changeProfile(u, body);
        return json({ ok: true, relogin: !!body.password });
      }
      return json(accounts.publicUser(u));
    }
    if (u.mustChange) {
      throw new AppError('Change your initial password in Profile before continuing', 403);
    }
    if (route === 'library') {
      return json({
        movies: catalog.movies(),
        categories: catalog.categories(),
        roots: roots().map(({ id, label }) => ({ id, label })),
      });
    }
    if (route === 'admin/users') {
      if (u.role !== 'admin') {
        throw new AppError('Administrator access required', 403);
      }
      if (req.method === 'POST') {
        accounts.manage(body);
        return json({ ok: true });
      }
      return json(accounts.accounts());
    }
    if (route === 'admin/sync' && req.method === 'POST') {
      if (u.role !== 'admin') {
        throw new AppError('Administrator access required', 403);
      }
      return json(
        await catalog.synchronize(
          String(body.root || ''),
          body.category ? String(body.category) : undefined,
        ),
      );
    }
    if (route === 'play' && req.method === 'POST') {
      return json(
        await playback.start(String(body.movie || ''), u.id, token, body.forceConvert === true),
      );
    }
    if (route === 'stop' && req.method === 'POST') {
      await playback.stop(String(body.id || ''), u.id);
      return json({ ok: true });
    }
    if (route === 'playback') {
      const s = playback.playback(url.searchParams.get('id') || '', u.id);
      return json({ ready: s.ready });
    }
    if (route === 'stream') {
      const s = playback.playback(url.searchParams.get('id') || '', u.id);
      if (!s.ready) {
        throw new AppError('Conversion in progress; retry shortly', 503);
      }
      const m = catalog.movie(s.movie);
      try {
        await catalog.safeFile(m.root, path.join(m.folder, m.video));
      } catch {
        throw new AppError('Source unavailable; reconnect the drive and retry', 503);
      }
      return await stream(req, s.file, 'video/mp4', () => {
        try {
          accounts.user(token);
          return true;
        } catch {
          return false;
        }
      });
    }
    if (['art', 'subtitles'].includes(route)) {
      const id = url.searchParams.get('id') || '';
      let root: string;
      let relative: string;
      if (route === 'art' && url.searchParams.get('category') === '1') {
        const c = catalog.categories().find((c) => c.id === id);
        if (!c) {
          throw new AppError('Category not found', 404);
        }
        root = c.root as string;
        relative = path.join(c.name as string, `${c.name}_image`);
      } else {
        const m = catalog.movie(id);
        root = m.root;
        relative = path.join(
          m.folder,
          `${path.basename(m.folder)}_${route === 'art' ? 'cover' : 'subtitle.srt'}`,
        );
      }
      let file: string;
      try {
        file =
          route === 'art'
            ? await catalog.artworkFile(root, relative)
            : await catalog.safeFile(root, relative);
      } catch {
        throw new AppError(route === 'art' ? 'Artwork unavailable' : 'Subtitles unavailable', 404);
      }
      if (route === 'subtitles') {
        try {
          return new Response(toVtt(await fs.readFile(file, 'utf8')), {
            headers: { 'Content-Type': 'text/vtt', 'Cache-Control': 'no-store' },
          });
        } catch {
          throw new AppError('Subtitle error: invalid SRT; video can still play', 422);
        }
      }
      return await stream(req, file, path.extname(file) === '.png' ? 'image/png' : 'image/jpeg');
    }
    throw new AppError('Not found', 404);
  } catch (e) {
    const error = e as Error;
    return json(
      {
        error: error.message.includes('UNIQUE constraint')
          ? 'Username or email already exists'
          : error instanceof AppError
            ? error.message
            : 'Operation failed: ' + error.message,
      },
      error instanceof AppError
        ? error.status
        : error.message.includes('UNIQUE constraint')
          ? 409
          : 500,
    );
  }
}

async function stream(req: Request, file: string, type: string, authorized?: () => boolean) {
  let stat;
  try {
    stat = await fs.stat(file);
  } catch {
    throw new AppError('Source unavailable; reconnect the drive and retry', 503);
  }
  const range = req.headers.get('range');
  let start = 0;
  let end = stat.size - 1;
  let status = 200;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match || (!match[1] && !match[2])) {
      return new Response(null, {
        status: 416,
        headers: { 'Content-Range': `bytes */${stat.size}` },
      });
    }
    if (!match[1]) {
      start = Math.max(0, stat.size - Number(match[2]));
    } else {
      start = Number(match[1]);
      if (match[2]) {
        end = Math.min(end, Number(match[2]));
      }
    }
    if (start > end || start >= stat.size) {
      return new Response(null, {
        status: 416,
        headers: { 'Content-Range': `bytes */${stat.size}` },
      });
    }
    status = 206;
  }
  const headers: Record<string, string> = {
    'Content-Type': type,
    'Accept-Ranges': 'bytes',
    'Content-Length': String(end - start + 1),
    'Cache-Control': 'no-store',
  };
  if (status === 206) {
    headers['Content-Range'] = `bytes ${start}-${end}/${stat.size}`;
  }
  if (stat.size === 0) {
    return new Response(null, { headers });
  }
  const source = createReadStream(file, { start, end });
  if (authorized) {
    const timer = setInterval(() => {
      if (!authorized()) {
        source.destroy(new Error('Session invalidated'));
      }
    }, 1000);
    source.once('close', () => clearInterval(timer));
    source.once('end', () => clearInterval(timer));
  }
  return new Response(Readable.toWeb(source) as ReadableStream, { status, headers });
}
