import { db, transaction } from './store.ts';
import { AppError } from '../util/config.ts';
import type { Category, Movie } from '../util/types.ts';

export function movies() {
  return db
    .prepare('SELECT * FROM catalog ORDER BY category,folder')
    .all()
    .map((row) => ({ ...row, metadata: JSON.parse(row.metadata as string) })) as Movie[];
}

export const categories = () =>
  db.prepare('SELECT * FROM categories ORDER BY name').all() as Category[];

export function acquireScan(owner: string) {
  transaction(() => {
    db.prepare('DELETE FROM locks WHERE expires<?').run(Date.now());
    try {
      db.prepare('INSERT INTO locks VALUES(?,?,?)').run('scan', owner, Date.now() + 60000);
    } catch (e) {
      if ((e as Error).message.includes('UNIQUE constraint')) {
        throw new AppError('A synchronization is already running', 409);
      }
      throw e;
    }
  });
}

export function renewScan(owner: string) {
  db.prepare('UPDATE locks SET expires=? WHERE name=? AND owner=?').run(
    Date.now() + 60000,
    'scan',
    owner,
  );
}

export function releaseScan(owner: string) {
  db.prepare('DELETE FROM locks WHERE name=? AND owner=?').run('scan', owner);
}

export function replaceScope(
  root: string,
  category: string | undefined,
  names: string[],
  candidates: Movie[],
  owner: string,
) {
  transaction(() => {
    if (!db.prepare('SELECT name FROM locks WHERE name=? AND owner=?').get('scan', owner)) {
      throw new AppError('Scan lease expired; please retry', 409);
    }
    if (category) {
      db.prepare('DELETE FROM catalog WHERE root=? AND category=?').run(root, category);
      db.prepare('DELETE FROM categories WHERE root=? AND name=?').run(root, category);
    } else {
      db.prepare('DELETE FROM catalog WHERE root=?').run(root);
      db.prepare('DELETE FROM categories WHERE root=?').run(root);
    }
    for (const name of names) {
      db.prepare('INSERT INTO categories VALUES(?,?,?)').run(
        JSON.stringify([root, name]),
        root,
        name,
      );
    }
    for (const m of candidates) {
      db.prepare('INSERT INTO catalog VALUES(?,?,?,?,?,?)').run(
        m.id,
        m.root,
        m.category,
        m.folder,
        m.video,
        JSON.stringify(m.metadata),
      );
    }
  });
}

export function recoverInterruptedScan() {
  db.prepare('DELETE FROM locks WHERE name=?').run('scan');
}
