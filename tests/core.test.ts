import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'vault-test-'));
process.env.DATA_DIR = path.join(dir, 'db');
process.env.CONVERSION_DIR = path.join(dir, 'conversion');
const root = path.join(dir, 'media');
await fs.mkdir(root);
process.env.MEDIA_ROOTS = JSON.stringify([
  { id: 'test', label: 'Test', path: root },
  { id: 'other', label: 'Other', path: root },
]);
const { metadata } = await import('../util/metadata.ts');
const accounts = await import('../services/accounts.ts');
const { db } = await import('../DB/store.ts');
const catalog = await import('../services/catalog.ts');
const { handler } = await import('../api/handler.ts');
const { toVtt } = await import('../util/subtitles.ts');
after(async () => {
  db.close();
  await fs.rm(dir, { recursive: true, force: true });
});

void test('metadata accepts multiple writers, rejects legacy strings and invalid arrays', () => {
  assert.deepEqual(metadata({ writer: ['A', 'B'] }, 'Folder'), {
    title: 'Folder',
    writer: ['A', 'B'],
  });
  for (const writer of ['A', [1], null]) {
    assert.throws(() => metadata({ writer }, 'Folder'));
  }
  assert.throws(() => metadata([], ''));
  assert.equal(metadata({ title: '' }, 'Fallback').title, 'Fallback');
});

void test('accounts, sessions and transactional final administrator constraint', () => {
  accounts.setup({
    username: 'admin',
    email: 'admin@example.com',
    password: 'very-secret-password',
  });
  assert.throws(() =>
    accounts.setup({
      username: 'other',
      email: 'other@example.com',
      password: 'very-secret-password',
    }),
  );
  const token = accounts.login('admin', 'very-secret-password');
  const u = accounts.user(token);
  assert.throws(() => accounts.manage({ action: 'delete', id: u.id }), /final administrator/);
  accounts.manage({
    action: 'create',
    username: 'viewer',
    email: 'viewer@example.com',
    password: 'initial-password',
    role: 'viewer',
  });
  const vtoken = accounts.login('viewer', 'initial-password');
  const v = accounts.user(vtoken);
  assert.equal(v.mustChange, 1);
  assert.throws(() =>
    accounts.changeProfile(v, {
      username: 'viewer',
      email: 'viewer@example.com',
      currentPassword: 'wrong',
      password: 'replacement-password',
    }),
  );
  accounts.changeProfile(v, {
    username: 'viewer',
    email: 'viewer@example.com',
    currentPassword: 'initial-password',
    password: 'replacement-password',
  });
  assert.throws(() => accounts.user(vtoken));
  assert.throws(() =>
    accounts.manage({
      action: 'create',
      username: 'viewer',
      email: 'different@example.com',
      password: 'initial-password',
      role: 'viewer',
    }),
  );
  accounts.logout(token);
  assert.throws(() => accounts.user(token));
});

void test('catalog scans atomically, validates names and metadata, isolates roots and preserves on traversal failure', async () => {
  const folder = path.join(root, 'Horror', 'movies', 'Example');
  await fs.mkdir(folder, { recursive: true });
  await fs.writeFile(path.join(folder, 'Example.mp4'), 'fake');
  await fs.writeFile(
    path.join(folder, 'Example_info.json'),
    JSON.stringify({ writer: ['A', 'B'] }),
  );
  const result = await catalog.synchronize('test');
  assert.equal(result.added, 1);
  assert.deepEqual(catalog.movies()[0].metadata.writer, ['A', 'B']);
  await catalog.synchronize('other');
  assert.equal(catalog.movies().length, 2);
  await fs.writeFile(path.join(folder, 'Example_info.json'), '{');
  const invalid = await catalog.synchronize('test');
  assert.equal(invalid.skipped, 1);
  assert.equal(invalid.removed, 1);
  assert.equal(catalog.movies().length, 1);
  await fs.rename(root, root + '-missing');
  await assert.rejects(catalog.synchronize('other'));
  assert.equal(catalog.movies().length, 1);
  await fs.rename(root + '-missing', root);
  await fs.symlink(dir, path.join(root, 'escape'));
  await assert.rejects(catalog.safeFile('test', 'escape/db'));
  await fs.unlink(path.join(root, 'escape'));
  db.prepare('INSERT INTO locks VALUES(?,?,?)').run('scan', 'other', Date.now() + 60000);
  await assert.rejects(catalog.synchronize('test'), /already running/);
  db.prepare('DELETE FROM locks').run();
});

void test('protected endpoints reject anonymous and viewer administration, enforce origin and forced password change', async () => {
  for (const route of ['library', 'stream', 'art', 'subtitles', 'admin/users']) {
    assert.equal((await handler(new Request('http://localhost/api/' + route))).status, 401);
  }
  const token = accounts.login('viewer', 'replacement-password');
  const headers = {
    cookie: 'vault=' + token,
    origin: 'http://localhost',
    'Content-Type': 'application/json',
  };
  assert.equal(
    (
      await handler(
        new Request('http://localhost/api/admin/sync', {
          method: 'POST',
          headers,
          body: '{"root":"test"}',
        }),
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await handler(
        new Request('http://localhost/api/logout', {
          method: 'POST',
          headers: { ...headers, origin: 'http://attacker' },
          body: '{}',
        }),
      )
    ).status,
    403,
  );
  assert.equal(
    (await handler(new Request('http://localhost/api/library', { headers }))).status,
    200,
  );
});

void test('SRT conversion and errors', () => {
  assert.match(toVtt('1\n00:00:01,000 --> 00:00:02,000\nHello'), /00:00:01.000/);
  assert.throws(() => toVtt('broken'));
});

void test('sample library scans read-only and supports authenticated byte ranges', async (t) => {
  const sample = path.join(os.homedir(), 'Videos');
  try {
    await fs.access(sample);
  } catch {
    t.skip('Local ~/Videos sample is unavailable');
    return;
  }
  const config = JSON.parse(process.env.MEDIA_ROOTS!);
  process.env.MEDIA_ROOTS = JSON.stringify([
    ...config,
    { id: 'sample', label: 'Sample', path: sample },
  ]);
  const result = await catalog.synchronize('sample');
  assert.equal(result.success, true);
  const m = catalog.movies().find((m) => m.root === 'sample');
  assert.ok(m, 'Expected sample movie');
  const token = accounts.login('admin', 'very-secret-password');
  const u = accounts.user(token);
  const playback = await import('../services/playback.ts');
  const session = await playback.start(m.id, u.id, token);
  assert.equal(session.ready, true);
  const response = await handler(
    new Request('http://localhost/api/stream?id=' + session.id, {
      headers: { cookie: 'vault=' + token, range: 'bytes=0-31' },
    }),
  );
  assert.equal(response.status, 206);
  assert.equal((await response.arrayBuffer()).byteLength, 32);
  const invalid = await handler(
    new Request('http://localhost/api/stream?id=' + session.id, {
      headers: { cookie: 'vault=' + token, range: 'bytes=999999999999999-' },
    }),
  );
  assert.equal(invalid.status, 416);
  await playback.stop(session.id, u.id);
  assert.throws(() => playback.playback(session.id, u.id));
});

void test('FFmpeg fallback isolates sessions, enforces capacity and cleans temporary files', async () => {
  const { promisify } = await import('node:util');
  const { execFile } = await import('node:child_process');
  const exec = promisify(execFile);
  const playback = await import('../services/playback.ts');
  const folder = path.join(root, 'Conversion', 'movies', 'Fixture');
  await fs.mkdir(folder, { recursive: true });
  await exec('ffmpeg', [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'testsrc=size=160x120:rate=10',
    '-t',
    '1',
    '-c:v',
    'mpeg4',
    path.join(folder, 'Fixture.mkv'),
  ]);
  await catalog.synchronize('test', 'Conversion');
  const m = catalog.movies().find((m) => m.root === 'test' && m.category === 'Conversion')!;
  const token = accounts.login('admin', 'very-secret-password');
  const u = accounts.user(token);
  process.env.MAX_CONVERSIONS = '0';
  await assert.rejects(playback.start(m.id, u.id, token), /capacity/);
  process.env.MAX_CONVERSIONS = '2';
  const first = await playback.start(m.id, u.id, token);
  const second = await playback.start(m.id, u.id, token);
  assert.equal(first.ready, false);
  await playback.stop(first.id, u.id);
  const deadline = Date.now() + 15000;
  while (!playback.playback(second.id, u.id).ready) {
    if (Date.now() > deadline) {
      assert.fail('Conversion did not complete');
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  const converted = playback.playback(second.id, u.id);
  assert.ok((await fs.stat(converted.file)).size > 0);
  await playback.stop(second.id, u.id);
  await assert.rejects(fs.stat(converted.file));
  process.env.MAX_TEMP_BYTES = '1';
  const limited = await playback.start(m.id, u.id, token);
  let failed = false;
  for (let attempt = 0; attempt < 100; attempt++) {
    await new Promise((r) => setTimeout(r, 50));
    try {
      playback.playback(limited.id, u.id);
    } catch (e) {
      assert.match((e as Error).message, /storage limit/);
      failed = true;
      break;
    }
  }
  assert.ok(failed, 'Storage limit should fail conversion');
  process.env.MAX_TEMP_BYTES = '10737418240';
  const third = await playback.start(m.id, u.id, token);
  accounts.logout(token);
  assert.throws(() => playback.playback(third.id, u.id));
  await playback.stop(third.id, u.id);
});

void test('failed database replacement rolls back and category scans preserve other scopes', async () => {
  const before = catalog.movies();
  const folder = path.join(root, 'Horror', 'movies', 'Example');
  await fs.writeFile(path.join(folder, 'Example_info.json'), JSON.stringify({ writer: ['A'] }));
  db.exec(
    "CREATE TRIGGER reject_catalog BEFORE INSERT ON catalog BEGIN SELECT RAISE(ABORT,'simulated storage failure'); END;",
  );
  try {
    await assert.rejects(catalog.synchronize('test', 'Horror'), /simulated storage failure/);
    assert.deepEqual(catalog.movies(), before);
  } finally {
    db.exec('DROP TRIGGER reject_catalog');
  }
  await catalog.synchronize('test', 'Horror');
  const unrelated = catalog.movies().filter((m) => m.root !== 'test' || m.category !== 'Horror');
  await fs.unlink(path.join(folder, 'Example.mp4'));
  const result = await catalog.synchronize('test', 'Horror');
  assert.equal(result.removed, 1);
  assert.equal(result.skipped, 1);
  assert.deepEqual(catalog.movies(), unrelated);
});

void test('forced password changes, session reset invalidation, malformed inputs and subtitles are enforced via HTTP', async () => {
  accounts.manage({
    action: 'create',
    username: 'fresh',
    email: 'fresh@example.com',
    password: 'initial-password',
    role: 'viewer',
  });
  const token = accounts.login('fresh', 'initial-password');
  const headers = {
    cookie: 'vault=' + token,
    origin: 'http://localhost',
    'Content-Type': 'application/json',
  };
  for (const route of ['library', 'art', 'subtitles', 'playback']) {
    assert.equal(
      (await handler(new Request('http://localhost/api/' + route, { headers }))).status,
      403,
    );
  }
  assert.equal((await handler(new Request('http://localhost/api/me', { headers }))).status, 200);
  assert.equal(
    (await handler(new Request('http://localhost/api/me', { method: 'POST', headers, body: '{' })))
      .status,
    400,
  );
  const id = accounts.user(token).id;
  accounts.manage({ action: 'reset', id, password: 'replacement-password' });
  assert.equal((await handler(new Request('http://localhost/api/me', { headers }))).status, 401);
});

void test('concurrent setup and last administrator mutations are serialized across processes; data persists', async () => {
  const { promisify } = await import('node:util');
  const { execFile } = await import('node:child_process');
  const exec = promisify(execFile);
  const isolated = path.join(dir, 'concurrent-db');
  const moduleUrl = new URL('../services/accounts.ts', import.meta.url).href;
  const run = (code: string) =>
    exec(
      process.execPath,
      ['--input-type=module', '-e', `const a=await import(${JSON.stringify(moduleUrl)});${code}`],
      { env: { ...process.env, DATA_DIR: isolated } },
    );
  const setupCode = `try{a.setup({username:'admin',email:'admin@example.com',password:'initial-password'});console.log('created')}catch(e){console.log(e.message)}`;
  const results = await Promise.all([run(setupCode), run(setupCode)]);
  assert.equal(
    results.filter((r) => r.stdout.includes('created')).length,
    1,
    JSON.stringify(results),
  );
  assert.ok(results.some((r) => r.stdout.includes('Setup already completed')));
  await run(
    `a.manage({action:'create',username:'second',email:'second@example.com',password:'initial-password',role:'admin'})`,
  );
  const deletion = await Promise.all(
    [1, 2].map((id) =>
      run(
        `try{a.manage({action:'delete',id:${id}});console.log('deleted')}catch(e){console.log(e.message)}`,
      ),
    ),
  );
  assert.equal(deletion.filter((r) => r.stdout.includes('deleted\n')).length, 1);
  assert.ok(deletion.some((r) => r.stdout.includes('final administrator')));
  const persisted = await run(`console.log(JSON.stringify(a.accounts()))`);
  assert.equal(JSON.parse(persisted.stdout).length, 1);
  assert.equal(JSON.parse(persisted.stdout)[0].role, 'admin');
});

void test('AVI scanning and JPEG, JPG, PNG artwork serving use deterministic precedence', async () => {
  const category = 'Artwork';
  const folder = path.join(root, category, 'movies', 'Avi');
  await fs.mkdir(folder, { recursive: true });
  await fs.writeFile(path.join(folder, 'Avi.AVI'), 'video');
  const result = await catalog.synchronize('test', category);
  assert.equal(result.added, 1);
  const movie = catalog.movies().find((item) => item.category === category)!;
  assert.equal(movie.video, 'Avi.AVI');
  const categoryId = catalog.categories().find((item) => item.name === category)!.id;
  const token = accounts.login('admin', 'very-secret-password');
  const request = (id: string, isCategory = false) =>
    handler(
      new Request(
        `http://localhost/api/art?id=${encodeURIComponent(id)}${isCategory ? '&category=1' : ''}`,
        { headers: { cookie: 'vault=' + token } },
      ),
    );
  assert.equal((await request(movie.id)).status, 404);
  for (const extension of ['png', 'jpg', 'jpeg']) {
    for (const [stem, id, isCategory] of [
      [path.join(folder, 'Avi_cover'), movie.id, false],
      [path.join(root, category, `${category}_image`), String(categoryId), true],
    ] as const) {
      await fs.writeFile(`${stem}.${extension}`, extension);
      const response = await request(id, isCategory);
      assert.equal(response.status, 200);
      assert.equal(
        response.headers.get('Content-Type'),
        extension === 'png' ? 'image/png' : 'image/jpeg',
      );
      assert.equal(await response.text(), extension);
    }
  }
  await fs.writeFile(path.join(folder, 'Avi.mp4'), 'duplicate');
  const duplicate = await catalog.synchronize('test', category);
  assert.equal(duplicate.skipped, 1);
  assert.equal(duplicate.removed, 1);
});
