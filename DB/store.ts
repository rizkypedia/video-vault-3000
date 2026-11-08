import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { dataDir } from '../util/config.ts';

mkdirSync(dataDir, { recursive: true });
export const db = new DatabaseSync(path.join(dataDir, 'vault.sqlite'));
db.exec(`PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,username TEXT UNIQUE COLLATE NOCASE NOT NULL,email TEXT UNIQUE COLLATE NOCASE NOT NULL,password TEXT NOT NULL,role TEXT NOT NULL CHECK(role IN ('admin','viewer')),mustChange INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,userId INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS catalog(id TEXT PRIMARY KEY,root TEXT NOT NULL,category TEXT NOT NULL,folder TEXT NOT NULL,video TEXT NOT NULL,metadata TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS categories(id TEXT PRIMARY KEY,root TEXT NOT NULL,name TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS locks(name TEXT PRIMARY KEY,owner TEXT,expires INTEGER);
`);

export function transaction<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
