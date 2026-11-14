import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'vault-http-'));
const origin = 'http://127.0.0.1:3107';
const abandoned = path.join(dir, 'conversion', 'vault-00000000-0000-0000-0000-000000000000.mp4');
await fs.mkdir(path.dirname(abandoned), { recursive: true });
await fs.writeFile(abandoned, 'stale');
const child = spawn(
  process.execPath,
  ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', '3107'],
  {
    env: {
      ...process.env,
      DATA_DIR: dir,
      CONVERSION_DIR: path.join(dir, 'conversion'),
      MEDIA_ROOTS: JSON.stringify([
        { id: 'videos', label: 'Videos', path: path.join(os.homedir(), 'Videos') },
      ]),
      NEXT_TELEMETRY_DISABLED: '1',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  },
);
let logs = '';
child.stdout?.on('data', (c) => (logs += c));
child.stderr?.on('data', (c) => (logs += c));
let cookie = '';

async function request(route: string, body?: unknown) {
  const response = await fetch(origin + '/api/' + route, {
    method: body ? 'POST' : 'GET',
    headers: { origin, 'Content-Type': 'application/json', cookie },
    body: body ? JSON.stringify(body) : undefined,
  });
  return response;
}

try {
  let available = false;
  for (let i = 0; i < 80; i++) {
    if (child.exitCode !== null) {
      throw new Error('Server failed: ' + logs);
    }
    try {
      const r = await fetch(origin);
      if (r.ok) {
        available = true;
        assert.match(await r.text(), /Video Vault 3000/);
        break;
      }
    } catch {
      // The server may still be starting; retry until the readiness deadline.
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  assert.ok(available, 'Server did not become ready: ' + logs);
  const html = await (await fetch(origin)).text();
  const head = html.split('</head>')[0];
  const body = html.slice(html.indexOf('<body'));
  assert.match(head, /<style data-emotion="mui-global /);
  assert.match(head, /<style data-emotion="mui /);
  assert.doesNotMatch(body, /<style data-emotion=/);
  await assert.rejects(fs.stat(abandoned));
  assert.equal((await request('library')).status, 401);
  let r = await request('setup', {
    username: 'smoke-admin',
    email: 'smoke@example.com',
    password: 'test-password-12345',
  });
  assert.equal(r.status, 200, await r.text());
  r = await request('login', { username: 'smoke-admin', password: 'test-password-12345' });
  assert.equal(r.status, 200);
  cookie = r.headers.get('set-cookie')!.split(';')[0];
  r = await request('admin/sync', { root: 'videos' });
  assert.equal(r.status, 200, await r.clone().text());
  const scan = await r.json();
  assert.equal(scan.success, true);
  const library = await (await request('library')).json();
  assert.ok(library.movies.length);
  console.log('Sample:', library.movies[0].metadata.title);
  const playback = await (await request('play', { movie: library.movies[0].id })).json();
  assert.ok(playback.id);
  assert.equal(playback.ready, true);
  r = await fetch(origin + '/api/stream?id=' + playback.id, {
    headers: { cookie, range: 'bytes=0-63' },
  });
  assert.equal(r.status, 206);
  assert.equal((await r.arrayBuffer()).byteLength, 64);
  assert.equal((await request('stop', { id: playback.id })).status, 200);
  assert.equal((await request('logout', {})).status, 200);
  assert.equal((await request('library')).status, 401);
  console.log(
    'HTTP smoke passed: home, setup, login, sample synchronization, authenticated range playback, stop, logout.',
  );
} finally {
  if (child.exitCode === null) {
    child.kill('SIGTERM');
    await new Promise((resolve) => child.once('exit', resolve));
  }
  await fs.rm(dir, { recursive: true, force: true });
}
