/**
 * End-to-end integration tests for errpack CLI
 */

import { test, describe, before, after } from 'node:test';
import { strictEqual, ok, notStrictEqual } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const ERRPACK_BIN = join(process.cwd(), 'bin', 'errpack.js');
// Assembled at runtime so no literal token-shaped string is committed
const FAKE_GITHUB_TOKEN = 'ghp_' + 'abcdefghijklmnopqrstuvwxyz123456';

function createTempDir() {
  return mkdtempSync(join(tmpdir(), 'errpack-test-'));
}

function cleanupDir(dir) {
  if (existsSync(dir)) {
    rmSync(dir, { recursive: true, force: true });
  }
}

function runErrpack(args, cwd) {
  return spawnSync(process.execPath, [ERRPACK_BIN, ...args], {
    cwd,
    encoding: 'utf-8',
    maxBuffer: 10 * 1024 * 1024,
    env: { ...process.env, FORCE_COLOR: '0' } // Disable ANSI colors
  });
}

describe('integration tests', () => {
  let testDir;

  before(() => {
    testDir = createTempDir();
    // Initialize git repo for testing
    spawnSync('git', ['init'], { cwd: testDir, encoding: 'utf-8' });
    spawnSync('git', ['config', 'user.email', 'test@test.com'], { cwd: testDir, encoding: 'utf-8' });
    spawnSync('git', ['config', 'user.name', 'Test User'], { cwd: testDir, encoding: 'utf-8' });
  });

  after(() => {
    cleanupDir(testDir);
  });

  test('runs --help and exits with code 0', () => {
    const result = runErrpack(['--help'], testDir);
    strictEqual(result.status, 0);
    ok(result.stdout.includes('errpack'));
    ok(result.stdout.includes('--cmd'));
    ok(result.stdout.includes('--stdout'));
  });

  test('runs --version and exits with code 0', () => {
    const result = runErrpack(['--version'], testDir);
    strictEqual(result.status, 0);
    ok(result.stdout.trim().match(/^\d+\.\d+\.\d+$/));
  });

  test('captures failing command output with --cmd', () => {
    const result = runErrpack([
      '--cmd', 'node -e "console.error(\'TestError: connection failed\'); process.exit(1)"',
      '--stdout'
    ], testDir);

    strictEqual(result.status, 1); // Command exit code propagated
    ok(result.stdout.includes('TestError: connection failed'));
    ok(result.stdout.includes('Exit Code'));
    ok(result.stdout.includes('1'));
  });

  test('captures successful command output', () => {
    const result = runErrpack([
      '--cmd', 'echo "hello world"',
      '--stdout'
    ], testDir);

    strictEqual(result.status, 0);
    ok(result.stdout.includes('hello world'));
    ok(result.stdout.includes('Exit Code'));
    ok(result.stdout.includes('0'));
  });

  test('redacts secrets from command output', () => {
    // Create .env file
    writeFileSync(join(testDir, '.env'), 'API_KEY=sk-testsecret123\n', 'utf-8');

    const result = runErrpack([
      '--cmd', 'echo "Using API key: sk-testsecret123"',
      '--stdout'
    ], testDir);

    strictEqual(result.status, 0);
    ok(result.stdout.includes('[REDACTED:ENV:API_KEY]'));
    ok(!result.stdout.includes('sk-testsecret123'));
    ok(result.stdout.includes('🔒 Redacted'));
  });

  test('redacts GitHub token from output', () => {
    const result = runErrpack([
      '--cmd', `echo "${FAKE_GITHUB_TOKEN}"`,
      '--stdout'
    ], testDir);

    strictEqual(result.status, 0);
    ok(result.stdout.includes('[REDACTED:GITHUB_TOKEN]'));
    ok(!result.stdout.includes(FAKE_GITHUB_TOKEN));
  });

  test('respects --no-redact flag', () => {
    writeFileSync(join(testDir, '.env'), 'SECRET=mysecret\n', 'utf-8');

    const result = runErrpack([
      '--cmd', 'echo "mysecret"',
      '--stdout',
      '--no-redact'
    ], testDir);

    strictEqual(result.status, 0);
    ok(result.stdout.includes('mysecret'));
    ok(result.stdout.includes('⚠️ DISABLED'));
  });

  test('writes output to file with --out', () => {
    const outputFile = join(testDir, 'errpack-output.md');
    const result = runErrpack([
      '--cmd', 'echo "test output"',
      '--out', 'errpack-output.md'
    ], testDir);

    strictEqual(result.status, 0);
    ok(existsSync(outputFile));
    const content = readFileSync(outputFile, 'utf-8');
    ok(content.includes('test output'));
    ok(content.includes('## Command Output'));
  });

  test('prints to stdout AND writes to file with --stdout --out', () => {
    const outputFile = join(testDir, 'errpack-both.md');
    const result = runErrpack([
      '--cmd', 'echo "dual output"',
      '--stdout',
      '--out', 'errpack-both.md'
    ], testDir);

    strictEqual(result.status, 0);
    ok(result.stdout.includes('dual output'));
    ok(existsSync(outputFile));
  });

  test('includes git status and diff', () => {
    // Create a file and commit it
    writeFileSync(join(testDir, 'file.txt'), 'original content\n', 'utf-8');
    spawnSync('git', ['add', 'file.txt'], { cwd: testDir, encoding: 'utf-8' });
    spawnSync('git', ['commit', '-m', 'Initial commit'], { cwd: testDir, encoding: 'utf-8' });

    // Modify the file
    writeFileSync(join(testDir, 'file.txt'), 'modified content\n', 'utf-8');

    const result = runErrpack(['--stdout'], testDir);

    strictEqual(result.status, 0);
    ok(result.stdout.includes('Git Status'));
    ok(result.stdout.includes('M file.txt'));
    ok(result.stdout.includes('Git Diff'));
    ok(result.stdout.includes('modified content'));
    ok(result.stdout.includes('-original content') || result.stdout.includes('+modified content'));
  });

  test('includes package.json in output', () => {
    writeFileSync(join(testDir, 'package.json'), JSON.stringify({
      name: 'test-package',
      version: '1.0.0',
      scripts: { test: 'jest' }
    }, null, 2), 'utf-8');

    const result = runErrpack(['--stdout'], testDir);

    strictEqual(result.status, 0);
    ok(result.stdout.includes('package.json'));
    ok(result.stdout.includes('test-package'));
    ok(result.stdout.includes('jest'));
  });

  test('respects --max-lines truncation', () => {
    // Create a command that outputs many lines
    const script = `
for (let i = 1; i <= 100; i++) {
  console.log('Line ' + i);
}
`;
    const result = runErrpack([
      '--cmd', `node -e "${script.replace(/\n/g, ' ')}"`,
      '--stdout',
      '--max-lines', '20'
    ], testDir);

    strictEqual(result.status, 0);
    ok(result.stdout.includes('truncated'));
    ok(result.stdout.includes('Line 1'));
    ok(result.stdout.includes('Line 6')); // 30% of 20 = 6
    ok(result.stdout.includes('Line 95')); // last 70% = 14 lines from end
  });

  test('includes extra files with --include', () => {
    writeFileSync(join(testDir, 'tsconfig.json'), '{"compilerOptions": {"strict": true}}', 'utf-8');
    writeFileSync(join(testDir, 'vite.config.ts'), 'export default {}', 'utf-8');

    const result = runErrpack([
      '--stdout',
      '--include', 'tsconfig.json,vite.config.ts'
    ], testDir);

    strictEqual(result.status, 0);
    ok(result.stdout.includes('Included: tsconfig.json'));
    ok(result.stdout.includes('strict'));
    ok(result.stdout.includes('Included: vite.config.ts'));
    ok(result.stdout.includes('export default'));
  });

  test('handles --diff-base flag', () => {
    // Create initial commit
    writeFileSync(join(testDir, 'base.txt'), 'base\n', 'utf-8');
    spawnSync('git', ['add', 'base.txt'], { cwd: testDir, encoding: 'utf-8' });
    spawnSync('git', ['commit', '-m', 'Base commit'], { cwd: testDir, encoding: 'utf-8' });

    // Create feature commit
    writeFileSync(join(testDir, 'feature.txt'), 'feature\n', 'utf-8');
    spawnSync('git', ['add', 'feature.txt'], { cwd: testDir, encoding: 'utf-8' });
    spawnSync('git', ['commit', '-m', 'Feature commit'], { cwd: testDir, encoding: 'utf-8' });

    // Now diff against base (HEAD~1)
    const result = runErrpack([
      '--stdout',
      '--diff-base', 'HEAD~1'
    ], testDir);

    strictEqual(result.status, 0);
    ok(result.stdout.includes('Git Diff (vs base)'));
    ok(result.stdout.includes('feature.txt'));
  });

  test('works in non-git directory', () => {
    const nonGitDir = createTempDir();
    writeFileSync(join(nonGitDir, 'package.json'), '{"name": "test"}', 'utf-8');

    const result = runErrpack(['--stdout'], nonGitDir);

    strictEqual(result.status, 0);
    ok(result.stdout.includes('Not a git repository'));

    cleanupDir(nonGitDir);
  });

  test('handles command with ANSI codes (strips them)', () => {
    const result = runErrpack([
      '--cmd', 'node -e "console.log(\'\\x1b[31mRed error\\x1b[0m\')"',
      '--stdout'
    ], testDir);

    strictEqual(result.status, 0);
    ok(result.stdout.includes('Red error'));
    ok(!result.stdout.includes('\x1b[31m'));
    ok(!result.stdout.includes('\x1b[0m'));
  });

  test('measures command duration', () => {
    const result = runErrpack([
      '--cmd', 'node -e "setTimeout(() => {}, 100)"',
      '--stdout'
    ], testDir);

    strictEqual(result.status, 0);
    ok(result.stdout.includes('Duration'));
    ok(result.stdout.includes('ms'));
  });
});