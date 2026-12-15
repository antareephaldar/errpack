/**
 * Unit tests for the Markdown formatter (src/formatter.js)
 */

import { test, describe } from 'node:test';
import { strictEqual, ok, deepStrictEqual } from 'node:assert';
import { truncateLines, estimateTokens, buildMarkdown } from '../src/formatter.js';

describe('formatter.js - truncateLines', () => {
  test('returns original text if lines <= maxLines', () => {
    const text = 'line1\nline2\nline3';
    const result = truncateLines(text, 5);
    strictEqual(result, text);
  });

  test('truncates when lines > maxLines', () => {
    const lines = Array.from({ length: 100 }, (_, i) => `line ${i + 1}`);
    const text = lines.join('\n');
    const result = truncateLines(text, 10);

    // Should have first 3 (30%) + last 7 (70%) = 10 lines plus truncation marker
    const resultLines = result.split('\n');
    strictEqual(resultLines.length, 11); // 10 content + 1 marker line

    // Check first portion
    strictEqual(resultLines[0], 'line 1');
    strictEqual(resultLines[1], 'line 2');
    strictEqual(resultLines[2], 'line 3');

    // Check truncation marker
    ok(resultLines[3].includes('truncated 90 lines'));

    // Check last portion (last 7 lines)
    strictEqual(resultLines[4], 'line 94');
    strictEqual(resultLines[10], 'line 100');
  });

  test('handles 30/70 split correctly for various sizes', () => {
    // 500 lines -> 150 first, 350 last
    const lines500 = Array.from({ length: 500 }, (_, i) => `l${i}`);
    const result500 = truncateLines(lines500.join('\n'), 500);
    // Should not truncate since exactly 500
    strictEqual(result500.split('\n').length, 500);

    const lines501 = Array.from({ length: 501 }, (_, i) => `l${i}`);
    const result501 = truncateLines(lines501.join('\n'), 500);
    // Should truncate 1 line
    ok(result501.includes('truncated 1 lines'));

    // 10 lines -> 3 first, 7 last
    const lines10 = Array.from({ length: 10 }, (_, i) => `l${i}`);
    const result10 = truncateLines(lines10.join('\n'), 10);
    strictEqual(result10.split('\n').length, 10);

    const lines11 = Array.from({ length: 11 }, (_, i) => `l${i}`);
    const result11 = truncateLines(lines11.join('\n'), 10);
    ok(result11.includes('truncated 1 lines'));
    const r11lines = result11.split('\n');
    strictEqual(r11lines.length, 11); // 3 + 1 marker + 7
    strictEqual(r11lines[0], 'l0');
    strictEqual(r11lines[1], 'l1');
    strictEqual(r11lines[2], 'l2');
    strictEqual(r11lines[4], 'l4'); // last portion starts at line 4 (0-indexed: line 4 = 5th line)
  });

  test('handles empty string', () => {
    strictEqual(truncateLines('', 100), '');
  });

  test('handles single line', () => {
    strictEqual(truncateLines('single line', 1), 'single line');
    strictEqual(truncateLines('single line', 0), 'single line'); // edge case
  });
});

describe('formatter.js - estimateTokens', () => {
  test('estimates tokens roughly as chars/4', () => {
    strictEqual(estimateTokens(''), 0);
    strictEqual(estimateTokens('a'), 1);
    strictEqual(estimateTokens('abcd'), 1);
    strictEqual(estimateTokens('abcde'), 2);
    strictEqual(estimateTokens('a'.repeat(100)), 25);
  });
});

describe('formatter.js - buildMarkdown', () => {
  const baseOptions = {
    commandResult: null,
    gitContext: { isGitRepo: false },
    envContext: {
      os: { platform: 'linux', arch: 'x64', release: '5.15.0', cpus: 8 },
      node: { version: 'v20.0.0' },
      shell: 'bash',
      manifests: {}
    },
    redactedCount: 0,
    redactEnabled: true,
    maxLines: 500,
    includePatterns: [],
    cwd: '/test/project'
  };

  test('includes system metadata table', () => {
    const md = buildMarkdown(baseOptions);
    ok(md.includes('## System Metadata'));
    ok(md.includes('| Property | Value |'));
    ok(md.includes('OS Platform'));
    ok(md.includes('linux'));
    ok(md.includes('Node.js'));
    ok(md.includes('v20.0.0'));
  });

  test('includes command output section when present', () => {
    const options = {
      ...baseOptions,
      commandResult: {
        command: 'npm test',
        exitCode: 1,
        durationMs: 1500,
        combinedOutput: 'Error: Test failed\n  at test.js:10:5'
      }
    };
    const md = buildMarkdown(options);
    ok(md.includes('## Command Output'));
    ok(md.includes('npm test'));
    ok(md.includes('Error: Test failed'));
    ok(md.includes('bash')); // language tag
  });

  test('includes git status when available', () => {
    const options = {
      ...baseOptions,
      gitContext: {
        isGitRepo: true,
        branch: 'main',
        latestCommit: { hash: 'abc123', message: 'Initial commit' },
        status: 'M src/index.js\n?? new-file.txt'
      }
    };
    const md = buildMarkdown(options);
    ok(md.includes('Git Branch'));
    ok(md.includes('main'));
    ok(md.includes('Git Status'));
    ok(md.includes('M src/index.js'));
  });

  test('includes staged and unstaged diffs separately', () => {
    const options = {
      ...baseOptions,
      gitContext: {
        isGitRepo: true,
        branch: 'main',
        latestCommit: { hash: 'abc123', message: 'Initial commit' },
        status: 'M src/index.js',
        stagedDiff: 'diff --git a/src/index.js b/src/index.js\n+added line',
        diff: 'diff --git a/src/index.js b/src/index.js\n-removed line'
      }
    };
    const md = buildMarkdown(options);
    ok(md.includes('Git Diff (--cached / staged)'));
    ok(md.includes('Git Diff (unstaged)'));
    ok(md.includes('+added line'));
    ok(md.includes('-removed line'));
  });

  test('includes diff base when provided', () => {
    const options = {
      ...baseOptions,
      gitContext: {
        isGitRepo: true,
        branch: 'feature',
        latestCommit: { hash: 'abc123', message: 'Feature' },
        status: '',
        diffBase: 'diff --git a/src/index.js b/src/index.js\n+new feature'
      }
    };
    const md = buildMarkdown(options);
    ok(md.includes('Git Diff (vs base)'));
    ok(md.includes('+new feature'));
  });

  test('includes package.json when present', () => {
    const options = {
      ...baseOptions,
      envContext: {
        ...baseOptions.envContext,
        manifests: {
          packageJson: { name: 'test', version: '1.0.0', scripts: { test: 'jest' } }
        }
      }
    };
    const md = buildMarkdown(options);
    ok(md.includes('## package.json'));
    ok(md.includes('"name": "test"'));
    ok(md.includes('"test": "jest"'));
  });

  test('includes other manifest files', () => {
    const options = {
      ...baseOptions,
      envContext: {
        ...baseOptions.envContext,
        manifests: {
          requirementsTxt: 'requests==2.28.0\nnumpy>=1.21.0',
          pyprojectToml: '[build-system]\nrequires = ["setuptools"]',
          cargoToml: '[package]\nname = "test"',
          goMod: 'module example.com/test\ngo 1.20',
          composerJson: { name: 'vendor/package', require: { php: '^8.0' } }
        }
      }
    };
    const md = buildMarkdown(options);
    ok(md.includes('## requirements.txt'));
    ok(md.includes('requests==2.28.0'));
    ok(md.includes('## pyproject.toml'));
    ok(md.includes('[build-system]'));
    ok(md.includes('## Cargo.toml'));
    ok(md.includes('name = "test"'));
    ok(md.includes('## go.mod'));
    ok(md.includes('module example.com/test'));
    ok(md.includes('## composer.json'));
    ok(md.includes('vendor/package'));
  });

  test('shows redaction warning when disabled', () => {
    const options = { ...baseOptions, redactEnabled: false };
    const md = buildMarkdown(options);
    ok(md.includes('⚠️ DISABLED'));
  });

  test('shows redaction count when secrets found', () => {
    const options = { ...baseOptions, redactedCount: 3 };
    const md = buildMarkdown(options);
    ok(md.includes('🔒 3 potential secret(s)'));
  });

  test('includes closing instructions', () => {
    const md = buildMarkdown(baseOptions);
    ok(md.includes('## Instructions for AI Assistant'));
    ok(md.includes('Identify the root cause'));
    ok(md.includes('Provide the exact fix'));
  });

  test('truncates long sections', () => {
    const longOutput = Array.from({ length: 1000 }, (_, i) => `line ${i}`).join('\n');
    const options = {
      ...baseOptions,
      commandResult: {
        command: 'npm test',
        exitCode: 1,
        durationMs: 100,
        combinedOutput: longOutput
      },
      maxLines: 100
    };
    const md = buildMarkdown(options);
    ok(md.includes('truncated'));
    // Should have first 30 + last 70 = 100 lines plus marker
    const outputSection = md.split('## Command Output')[1];
    ok(outputSection.includes('line 1'));
    ok(outputSection.includes('line 29'));
    ok(outputSection.includes('line 931')); // last portion starts at line 931 (1000 - 70 + 1)
  });
});