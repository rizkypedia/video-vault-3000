import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import * as repository from '../DB/catalog.ts';
import { roots, AppError } from '../util/config.ts';
import { metadata } from '../util/metadata.ts';
import type { Movie } from '../util/types.ts';

export async function safeFile(rootId: string, relative: string) {
  const root = roots().find((r) => r.id === rootId);
  if (!root) {
    throw new AppError('Unknown root', 404);
  }
  const base = await fs.realpath(root.path);
  const actual = await fs.realpath(path.resolve(base, relative));
  if (actual !== base && !actual.startsWith(base + path.sep)) {
    throw new AppError('Path escapes media root', 403);
  }
  return actual;
}

export async function artworkFile(rootId: string, stem: string) {
  for (const extension of ['jpeg', 'jpg', 'png']) {
    try {
      const file = await safeFile(rootId, `${stem}.${extension}`);
      if (!(await fs.stat(file)).isFile()) {
        continue;
      }
      await fs.access(file, fs.constants.R_OK);
      return file;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error;
      }
    }
  }
  throw new AppError('Artwork unavailable', 404);
}

export const movies = repository.movies;

export function movie(id: string) {
  const m = movies().find((m) => m.id === id);
  if (!m) {
    throw new AppError('Movie not found', 404);
  }
  return m;
}

export const categories = repository.categories;
const extensions = new Set(['mkv', 'mpeg', 'wmv', 'flv', 'm4v', 'mp4', 'avi']);

export async function synchronize(rootId: string, category?: string) {
  const root = roots().find((r) => r.id === rootId);
  if (!root) {
    throw new AppError('Unknown root');
  }
  if (category && (!category.trim() || path.basename(category) !== category || category === '..')) {
    throw new AppError('Invalid category');
  }
  const owner = randomUUID();
  repository.acquireScan(owner);
  let leaseError: unknown;
  const heartbeat = setInterval(() => {
    try {
      repository.renewScan(owner);
    } catch (e) {
      leaseError = e;
    }
  }, 10000);
  try {
    try {
      await fs.access(root.path, fs.constants.R_OK);
    } catch {
      throw new AppError(
        'Media root unavailable or unreadable. Create the configured folder or reconnect the drive, then retry.',
        503,
      );
    }
    const names = category
      ? [category]
      : (await fs.readdir(root.path, { withFileTypes: true }))
          .filter((d) => d.isDirectory() || d.isSymbolicLink())
          .map((d) => d.name);
    const candidates: Movie[] = [];
    const errors: {
      root: string;
      path: string;
      reason: string;
    }[] = [];
    for (const name of names) {
      const categoryPath = await safeFile(root.id, name);
      const items = await fs.readdir(categoryPath, { withFileTypes: true });
      if (!items.some((d) => d.name === 'movies')) {
        continue;
      }
      const movieDir = await safeFile(root.id, path.join(name, 'movies'));
      for (const entry of await fs.readdir(movieDir, { withFileTypes: true })) {
        if (!entry.isDirectory() && !entry.isSymbolicLink()) {
          continue;
        }
        const folder = path.join(name, 'movies', entry.name);
        const resolved = await safeFile(root.id, folder);
        const files = await fs.readdir(resolved);
        try {
          const videos = files.filter((f) =>
            extensions.has(path.extname(f).slice(1).toLowerCase()),
          );
          if (videos.length !== 1 || path.parse(videos[0]).name !== entry.name) {
            throw new Error('Exactly one supported video matching the movie folder is required');
          }
          const videoFile = await safeFile(root.id, path.join(folder, videos[0]));
          if (!(await fs.stat(videoFile)).isFile()) {
            throw new Error('Video must be a regular file');
          }
          await fs.access(videoFile, fs.constants.R_OK);
          let info: unknown = {};
          try {
            info = JSON.parse(
              await fs.readFile(
                await safeFile(root.id, path.join(folder, `${entry.name}_info.json`)),
                'utf8',
              ),
            );
          } catch (e) {
            if ((e as NodeJS.ErrnoException).code !== 'ENOENT') {
              throw e;
            }
          }
          candidates.push({
            id: JSON.stringify([root.id, folder]),
            root: root.id,
            category: name,
            folder,
            video: videos[0],
            metadata: metadata(info, entry.name),
          });
        } catch (e) {
          errors.push({ root: root.id, path: folder, reason: (e as Error).message });
        }
      }
    }
    const previous = movies().filter(
      (m) => m.root === rootId && (!category || m.category === category),
    );
    const oldIds = new Set(previous.map((m) => m.id));
    const newIds = new Set(candidates.map((m) => m.id));
    if (leaseError) {
      throw leaseError;
    }
    repository.replaceScope(rootId, category, names, candidates, owner);
    return {
      success: true,
      added: candidates.filter((m) => !oldIds.has(m.id)).length,
      updated: candidates.filter((m) => oldIds.has(m.id)).length,
      removed: previous.filter((m) => !newIds.has(m.id)).length,
      skipped: errors.length,
      errors,
    };
  } finally {
    clearInterval(heartbeat);
    repository.releaseScan(owner);
  }
}
