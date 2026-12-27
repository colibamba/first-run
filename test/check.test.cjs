const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { findCommands } = require('../src/check.cjs');

const cli = path.resolve(__dirname, '../src/check.cjs');
const tick = String.fromCharCode(96);
const fence = tick.repeat(3);
function project(t, readme, manifest) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'first-run-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'README.md'), readme);
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify(manifest));
  return dir;
}
function check(dir, annotations = false) {
  return spawnSync(process.execPath, [cli], {
    cwd: dir,
    env: { ...process.env, GITHUB_ACTIONS: String(annotations), GITHUB_WORKSPACE: dir },
    encoding: 'utf8',
  });
}

test('reads shell examples and separate inline commands with original line numbers', () => {
  const doc = ['# Setup', '~~~bash', '$ npm run dev -- --port 3000', '~~~',
    'Try ' + tick + 'npm run-script build:web' + tick + ' then ' + tick + 'npm run lint' + tick + '.'];
  assert.deepEqual(findCommands(doc.join('\r\n')), [
    { name: 'dev', line: 3 }, { name: 'build:web', line: 5 }, { name: 'lint', line: 5 },
  ]);
});

test('skips hidden comments, prose, non-shell fences and optional scripts', () => {
  const doc = [fence + 'js', 'npm run example', fence, 'Plain text: npm run example',
    '<!--', tick + 'npm run hidden' + tick, '-->', fence, 'npm run lint --if-present', fence];
  assert.deepEqual(findCommands(doc.join('\n')), []);
});

test('a shorter fence cannot close a longer block', () => {
  const doc = [fence + tick + 'md', fence + 'sh', 'npm run demo', fence, fence + tick];
  assert.deepEqual(findCommands(doc.join('\n')), []);
});

test('a script rename fails at the README line and a documentation fix restores green', t => {
  const dir = project(t, '# Setup\n\n~~~sh\nnpm run dev\n~~~\n', { scripts: { dev: 'node app' } });
  assert.equal(check(dir).status, 0);
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ scripts: { start: 'node app' } }));
  const stale = check(dir);
  assert.equal(stale.status, 1);
  assert.match(stale.stderr, /README\.md:4: Missing npm script "dev".*?"start"/);
  const annotated = check(dir, true);
  assert.equal(annotated.status, 1);
  assert.match(annotated.stdout, /::error file=README\.md,line=4,title=First Run::/);
  fs.writeFileSync(path.join(dir, 'README.md'), '~~~sh\nnpm run start\n~~~\n');
  assert.equal(check(dir).status, 0);
});

test('checks a declared script after npm ci in a shell example', t => {
  const dir = project(t, '~~~sh\n$ npm ci && npm run dev\n~~~', { scripts: { dev: 'node app' } });
  const result = check(dir);
  assert.equal(result.status, 0);
  assert.match(result.stdout, /checked 1 npm script reference/);
});

test('reports the original line for a missing inline script after npm ci', t => {
  const dir = project(t, '# Setup\n\nTry ' + tick + 'npm ci && npm run dev' + tick + '.', {});
  const result = check(dir);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /README\.md:3: Missing npm script "dev"/);
});

test('keeps npm ci chains in the same package and respects optional scripts', () => {
  const doc = ['~~~sh', 'npm ci && npm run dev --if-present', 'npm ci && npm run dev -w web',
    'cd web && npm run dev', 'npm ci&&npm run-script build:web -- --workspace web', '~~~'];
  assert.deepEqual(findCommands(doc.join('\n')), [{ name: 'build:web', line: 5 }]);
});

test('zero recognised commands is visible in the summary', t => {
  const dir = project(t, '# An empty example', {});
  const result = check(dir);
  assert.equal(result.status, 0);
  assert.match(result.stdout, /checked 0 npm script reference/);
});

test('handles npm built-ins and checks a missing start script', t => {
  const dir = project(t, '~~~sh\nnpm run env\nnpm run start\n~~~', {});
  assert.equal(check(dir).status, 1);
  fs.writeFileSync(path.join(dir, 'server.js'), '');
  assert.equal(check(dir).status, 0);
});

test('a missing README or an invalid manifest gives a distinct input error', t => {
  const dir = project(t, '# Setup', { scripts: [] });
  assert.equal(check(dir).status, 2);
  fs.writeFileSync(path.join(dir, 'package.json'), '{');
  assert.equal(check(dir).status, 2);
  fs.writeFileSync(path.join(dir, 'package.json'), '{}');
  fs.unlinkSync(path.join(dir, 'README.md'));
  assert.equal(check(dir).status, 2);
});

test('skips commands selecting another package but keeps flags passed to a script', () => {
  const doc = ['~~~sh', 'npm run dev -w web', 'npm run dev --prefix=web',
    'npm run dev --workspace web', 'npm run build -- --workspace web', '~~~'];
  assert.deepEqual(findCommands(doc.join('\n')), [{ name: 'build', line: 5 }]);
});
