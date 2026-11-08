import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { transaction } from '../DB/store.ts';
import * as repository from '../DB/accounts.ts';
import type { UserRecord } from '../DB/accounts.ts';
import { AppError } from '../util/config.ts';

export const initialized = repository.hasUsers;

export function publicUser(user: UserRecord) {
  const { password, ...safe } = user;
  return safe;
}

export function hash(password: string) {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
}

export function verify(password: string, stored: string) {
  const [salt, key] = stored.split(':');
  return timingSafeEqual(scryptSync(password, salt, 64), Buffer.from(key, 'hex'));
}

export function validate(input: Record<string, unknown>, passwordRequired = true) {
  if (typeof input.username !== 'string' || !/^[a-zA-Z0-9_.-]{3,64}$/.test(input.username)) {
    throw new AppError('Username must contain 3–64 letters, numbers, dots, underscores or hyphens');
  }
  if (
    typeof input.email !== 'string' ||
    input.email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)
  ) {
    throw new AppError('A valid email is required');
  }
  if (
    passwordRequired &&
    (typeof input.password !== 'string' ||
      input.password.length < 12 ||
      input.password.length > 256)
  ) {
    throw new AppError('Password must contain 12–256 characters');
  }
}

export function setup(input: Record<string, unknown>) {
  validate(input);
  return transaction(() => {
    if (repository.hasUsers()) {
      throw new AppError('Setup already completed', 409);
    }
    repository.insert(
      input.username as string,
      input.email as string,
      hash(input.password as string),
      'admin',
    );
  });
}

const digest = (token: string) => createHash('sha256').update(token).digest('hex');

export function login(username: string, password: string) {
  const u = repository.byUsername(username);
  if (!u || !verify(password, u.password)) {
    throw new AppError('Invalid credentials', 401);
  }
  const token = randomBytes(32).toString('hex');
  repository.createSession(digest(token), u.id, Date.now() + 12 * 3600000);
  return token;
}

export function user(token: string) {
  const u = repository.sessionUser(digest(token));
  if (!u) {
    throw new AppError('Please log in', 401);
  }
  return u;
}

export function logout(token: string) {
  repository.deleteSession(digest(token));
}

export function changeProfile(u: UserRecord, input: Record<string, unknown>) {
  if (
    typeof input.currentPassword !== 'string' ||
    input.currentPassword.length > 256 ||
    !verify(input.currentPassword, u.password)
  ) {
    throw new AppError('Current password is incorrect', 403);
  }
  validate(input, !!input.password);
  if (u.mustChange && !input.password) {
    throw new AppError('Choose a new password');
  }
  transaction(() => {
    repository.updateProfile(
      u.id,
      input.username as string,
      input.email as string,
      input.password ? hash(input.password as string) : u.password,
    );
    if (input.password) {
      repository.invalidate(u.id);
    }
  });
}

export function manage(input: Record<string, unknown>) {
  transaction(() => {
    if (input.action === 'create') {
      validate(input);
      if (!['admin', 'viewer'].includes(input.role as string)) {
        throw new AppError('Invalid role');
      }
      repository.insert(
        input.username as string,
        input.email as string,
        hash(input.password as string),
        input.role as string,
        1,
      );
      return;
    }
    if (!Number.isSafeInteger(Number(input.id)) || Number(input.id) < 1) {
      throw new AppError('Invalid account ID');
    }
    const target = repository.byId(Number(input.id));
    if (!target) {
      throw new AppError('Account not found', 404);
    }
    if (
      (input.action === 'delete' || (input.action === 'role' && input.role !== 'admin')) &&
      target.role === 'admin' &&
      repository.adminCount() <= 1
    ) {
      throw new AppError('The final administrator cannot be deleted or demoted', 409);
    }
    if (input.action === 'delete') {
      repository.remove(target.id);
    } else if (input.action === 'role') {
      if (!['admin', 'viewer'].includes(input.role as string)) {
        throw new AppError('Invalid role');
      }
      repository.setRole(target.id, input.role as string);
    } else if (input.action === 'reset') {
      validate({ ...target, password: input.password });
      repository.resetPassword(target.id, hash(input.password as string));
    } else {
      throw new AppError('Invalid account action');
    }
    repository.invalidate(target.id);
  });
}

export function accounts() {
  return repository.all().map(publicUser);
}
