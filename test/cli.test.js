/**
 * Unit tests for the CLI argument parser (src/cli.js)
 */

import { test, describe, mock } from 'node:test';
import { strictEqual, deepStrictEqual, throws } from 'node:assert';
import { parseArgs, printHelp, printVersion } from '../src/cli.js';

describe('cli.js - parseArgs', () => {
  test('parses --cmd / -c flag', () => {
    const options = parseArgs(['--cmd', 'npm test']);
    strictEqual(options.cmd, 'npm test');

    const options2 = parseArgs(['-c', 'npm run build']);
    strictEqual(options2.cmd, 'npm run build');
  });

  test('parses --stdout / -s flag', () => {
    const options = parseArgs(['--stdout']);
    strictEqual(options.stdout, true);

    const options2 = parseArgs(['-s']);
    strictEqual(options2.stdout, true);
  });

  test('parses --out / -o flag', () => {
    const options = parseArgs(['--out', 'errpack.md']);
    strictEqual(options.out, 'errpack.md');

    const options2 = parseArgs(['-o', 'output.md']);
    strictEqual(options2.out, 'output.md');
  });

  test('parses --diff-base flag', () => {
    const options = parseArgs(['--diff-base', 'main']);
    strictEqual(options.diffBase, 'main');

    const options2 = parseArgs(['--diff-base', 'HEAD~3']);
    strictEqual(options2.diffBase, 'HEAD~3');
  });

  test('parses --max-lines flag with valid number', () => {
    const options = parseArgs(['--max-lines', '1000']);
    strictEqual(options.maxLines, 1000);

    const options2 = parseArgs(['--max-lines', '100']);
    strictEqual(options2.maxLines, 100);
  });

  test('defaults maxLines to 500', () => {
    const options = parseArgs([]);
    strictEqual(options.maxLines, 500);
  });

  test('rejects invalid --max-lines values', () => {
    throws(
      () => parseArgs(['--max-lines', 'abc']),
      /must be a positive integer/
    );

    throws(
      () => parseArgs(['--max-lines', '0']),
      /must be a positive integer/
    );

    throws(
      () => parseArgs(['--max-lines', '-1']),
      /must be a positive integer/
    );
  });

  test('parses --no-redact flag', () => {
    const options = parseArgs(['--no-redact']);
    strictEqual(options.redact, false);
  });

  test('defaults redact to true', () => {
    const options = parseArgs([]);
    strictEqual(options.redact, true);
  });

  test('parses --include flag with comma-separated values', () => {
    const options = parseArgs(['--include', 'tsconfig.json,vite.config.ts']);
    deepStrictEqual(options.include, ['tsconfig.json', 'vite.config.ts']);

    const options2 = parseArgs(['--include', 'a,b,c']);
    deepStrictEqual(options2.include, ['a', 'b', 'c']);
  });

  test('trims whitespace in --include values', () => {
    const options = parseArgs(['--include', ' tsconfig.json , vite.config.ts ']);
    deepStrictEqual(options.include, ['tsconfig.json', 'vite.config.ts']);
  });

  test('filters empty values in --include', () => {
    const options = parseArgs(['--include', 'a,,b,']);
    deepStrictEqual(options.include, ['a', 'b']);
  });

  test('parses --help / -h flag', () => {
    const options = parseArgs(['--help']);
    strictEqual(options.help, true);

    const options2 = parseArgs(['-h']);
    strictEqual(options2.help, true);
  });

  test('parses --version / -v flag', () => {
    const options = parseArgs(['--version']);
    strictEqual(options.version, true);

    const options2 = parseArgs(['-v']);
    strictEqual(options2.version, true);
  });

  test('rejects unknown flags', () => {
    throws(
      () => parseArgs(['--unknown']),
      /Unknown option/
    );

    throws(
      () => parseArgs(['-x']),
      /Unknown option/
    );
  });

  test('rejects positional arguments', () => {
    throws(
      () => parseArgs(['some-command']),
      /Unexpected positional argument/
    );
  });

  test('requires argument for --cmd', () => {
    throws(
      () => parseArgs(['--cmd']),
      /requires a command argument/
    );
  });

  test('requires argument for --out', () => {
    throws(
      () => parseArgs(['--out']),
      /requires a file path argument/
    );
  });

  test('requires argument for --diff-base', () => {
    throws(
      () => parseArgs(['--diff-base']),
      /requires a git ref argument/
    );
  });

  test('requires argument for --max-lines', () => {
    throws(
      () => parseArgs(['--max-lines']),
      /requires a number argument/
    );
  });

  test('requires argument for --include', () => {
    throws(
      () => parseArgs(['--include']),
      /requires a comma-separated list argument/
    );
  });

  test('combines multiple flags correctly', () => {
    const options = parseArgs([
      '--cmd', 'npm test',
      '--stdout',
      '--out', 'result.md',
      '--diff-base', 'main',
      '--max-lines', '200',
      '--no-redact',
      '--include', 'tsconfig.json,eslint.config.js'
    ]);

    strictEqual(options.cmd, 'npm test');
    strictEqual(options.stdout, true);
    strictEqual(options.out, 'result.md');
    strictEqual(options.diffBase, 'main');
    strictEqual(options.maxLines, 200);
    strictEqual(options.redact, false);
    deepStrictEqual(options.include, ['tsconfig.json', 'eslint.config.js']);
  });
});

describe('cli.js - printHelp', () => {
  test('does not throw', () => {
    mock.method(console, 'log', () => {});
    const exitMock = mock.method(process, 'exit', () => {});
    try {
      printHelp(0);
      strictEqual(exitMock.mock.calls.length, 1);
    } finally {
      exitMock.mock.restore();
      console.log.mock.restore();
    }
  });
});

describe('cli.js - printVersion', () => {
  test('does not throw', () => {
    const exitMock = mock.method(process, 'exit', () => {});
    try {
      printVersion();
      strictEqual(exitMock.mock.calls.length, 1);
    } finally {
      exitMock.mock.restore();
    }
  });
});