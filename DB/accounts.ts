import { db } from './store.ts';
import type { User } from '../util/types.ts';

export type UserRecord = User & { password: string };

export const hasUsers = () => !!db.prepare('SELECT id FROM users LIMIT 1').get();
export const byUsername = (username: string) =>
  db.prepare('SELECT * FROM users WHERE username=?').get(username) as UserRecord | undefined;
export const byId = (id: number) =>
  db.prepare('SELECT * FROM users WHERE id=?').get(id) as UserRecord | undefined;

export function insert(
  username: string,
  email: string,
  password: string,
  role: string,
  mustChange = 0,
) {
  db.prepare('INSERT INTO users(username,email,password,role,mustChange) VALUES(?,?,?,?,?)').run(
    username,
    email,
    password,
    role,
    mustChange,
  );
}

export function updateProfile(id: number, username: string, email: string, password: string) {
  db.prepare('UPDATE users SET username=?,email=?,password=?,mustChange=0 WHERE id=?').run(
    username,
    email,
    password,
    id,
  );
}

export const adminCount = () =>
  Number(db.prepare("SELECT count(*) n FROM users WHERE role='admin'").get()!.n);

export function remove(id: number) {
  db.prepare('DELETE FROM users WHERE id=?').run(id);
}

export function setRole(id: number, role: string) {
  db.prepare('UPDATE users SET role=? WHERE id=?').run(role, id);
}

export function resetPassword(id: number, password: string) {
  db.prepare('UPDATE users SET password=?,mustChange=1 WHERE id=?').run(password, id);
}

export const all = () => db.prepare('SELECT * FROM users ORDER BY username').all() as UserRecord[];

export function createSession(token: string, userId: number, expires: number) {
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(token, userId, expires);
}

export const sessionUser = (token: string) =>
  db
    .prepare(
      'SELECT u.* FROM users u JOIN sessions s ON s.userId=u.id WHERE s.token=? AND s.expires>?',
    )
    .get(token, Date.now()) as UserRecord | undefined;
export const activeSession = (token: string, userId: number) =>
  !!db
    .prepare('SELECT token FROM sessions WHERE token=? AND userId=? AND expires>?')
    .get(token, userId, Date.now());

export function deleteSession(token: string) {
  db.prepare('DELETE FROM sessions WHERE token=?').run(token);
}

export function invalidate(id: number) {
  db.prepare('DELETE FROM sessions WHERE userId=?').run(id);
}
