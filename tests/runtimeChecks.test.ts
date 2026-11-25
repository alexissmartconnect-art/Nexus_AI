import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

test('production diagnostic warns (never fails) without a vault secret and never prints a configured secret', () => {
  const run = (secret: string) => spawnSync(process.execPath, ['scripts/check-runtime.mjs'], {
    env: { ...process.env, NODE_ENV: 'production', ACCOUNT_VAULT_SECRET: secret }, encoding: 'utf8', timeout: 20000,
  });
  const absent = run('');
  assert.equal(absent.status, 0, absent.stdout + absent.stderr);
  assert.match(absent.stdout, /ACCOUNT_VAULT_SECRET/);
  const sentinel = 'TEST_ONLY_SECRET_NEVER_PRINT_THIS_1234567890';
  const configured = run(sentinel);
  assert.equal(configured.status, 0, configured.stderr);
  assert.ok(!(configured.stdout + configured.stderr).includes(sentinel));
});

test('release builds install the lockfile and exclude secrets from Docker build context', () => {
  const workflow = readFileSync('.github/workflows/deploy-hostinger.yml', 'utf8');
  assert.match(workflow, /run: npm ci/);
  assert.match(workflow, /package-lock.json/);
  assert.match(workflow, /needs: \[build-and-test, verify-video-runtime\]/);
  assert.match(readFileSync('Dockerfile', 'utf8'), /RUN npm ci/);
  assert.match(readFileSync('.dockerignore', 'utf8'), /\.env\*/);
});

test('strict video verification fails rather than silently passing when its server is unavailable', () => {
  const env: NodeJS.ProcessEnv = { ...process.env, NODE_ENV: 'test', NEXUS_TEST: '1', STRICT_VIDEO_DEPS: '1', TEST_SERVER_URL: 'http://127.0.0.1:1' };
  delete env.NODE_TEST_CONTEXT; // A separate test runner, not a recursively registered suite.
  const result = spawnSync(process.execPath, ['node_modules/tsx/dist/cli.mjs', '--test', '--test-reporter=tap', 'tests/pythonVideoAgent.test.ts'], {
    env,
    encoding: 'utf8', timeout: 30000,
  });
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(result.stdout, /not ok 4 - 4\. Server status endpoint/);
  assert.match(result.stdout, /# skipped 0/);
});
