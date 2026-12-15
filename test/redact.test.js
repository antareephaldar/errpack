/**
 * Unit tests for the redaction engine (src/redact.js)
 */

import { test, describe, before, after, mock } from 'node:test';
import { strictEqual, deepStrictEqual, ok, notStrictEqual } from 'node:assert';
import { join } from 'node:path';
import { writeFileSync, rmSync, mkdirSync, existsSync } from 'node:fs';
import { redactSecrets, redactAllSections, parseEnvFiles } from '../src/redact.js';


// Fake tokens assembled at runtime (never literal in source, so secret scanners don't flag tests)
const FAKE_AWS_KEY = 'AKIA' + 'IOSFODNN7EXAMPLE';
const FAKE_GITHUB_TOKEN = 'ghp_' + 'abcdefghijklmnopqrstuvwxyz123456';
const FAKE_GITHUB_PAT = 'github_pat_' + 'abcdefghijklmnopqrstuvwxyz1234567890abcdefghijklmnopqrstuvwxyz12345678';
const FAKE_OPENAI_KEY = 'sk-' + 'abcdefghijklmnopqrstuvwxyz1234567890abcdef';
const FAKE_ANTHROPIC_KEY = 'sk-ant-' + 'abcdefghijklmnopqrstuvwxyz1234567890abcdefghijklmnopqrstuvwxyz1234567890abcd';
const FAKE_OPENROUTER_KEY = 'sk-or-v1-' + 'abcdefghijklmnopqrstuvwxyz1234567890abcdefghijklmnopqrstuvwxyz1234';
const FAKE_STRIPE_KEY = 'sk_live_' + 'abcdefghijklmnopqrst';
const FAKE_SLACK_TOKEN = 'xoxb-' + '123456789012-123456789012-abcdefghijklmnopqrstuv';
const FAKE_GOOGLE_KEY = 'AIza' + 'SyAbcdefghijklmnopqrstuvwxyz1234567890';

// Test directory for .env files
const TEST_DIR = join(process.cwd(), 'test-tmp-redact');

function setupTestEnv() {
  if (existsSync(TEST_DIR)) {
    rmSync(TEST_DIR, { recursive: true });
  }
  mkdirSync(TEST_DIR, { recursive: true });
}

function teardownTestEnv() {
  if (existsSync(TEST_DIR)) {
    rmSync(TEST_DIR, { recursive: true });
  }
}

function writeEnvFile(filename, content) {
  writeFileSync(join(TEST_DIR, filename), content, 'utf-8');
}

describe('redact.js - parseEnvFiles', () => {
  before(setupTestEnv);
  after(teardownTestEnv);

  test('parses basic KEY=VALUE pairs', () => {
    writeEnvFile('.env', 'API_KEY=sk-1234567890abcdef\nDB_PASSWORD=secret123\n');
    const secrets = parseEnvFiles(TEST_DIR);
    strictEqual(secrets.get('sk-1234567890abcdef'), 'API_KEY');
    strictEqual(secrets.get('secret123'), 'DB_PASSWORD');
  });

  test('ignores comments and empty lines', () => {
    writeEnvFile('.env', '# This is a comment\nAPI_KEY=value\n\nANOTHER=test\n');
    const secrets = parseEnvFiles(TEST_DIR);
    strictEqual(secrets.size, 2);
    ok(secrets.has('value'));
    ok(secrets.has('test'));
  });

  test('strips surrounding quotes', () => {
    writeEnvFile('.env', 'KEY1="quoted value"\nKEY2=\'single quoted\'\n');
    const secrets = parseEnvFiles(TEST_DIR);
    strictEqual(secrets.get('quoted value'), 'KEY1');
    strictEqual(secrets.get('single quoted'), 'KEY2');
  });

  test('skips empty values and booleans', () => {
    writeEnvFile('.env', 'EMPTY=\nBOOL_TRUE=true\nBOOL_FALSE=false\nNUM_1=1\nNUM_0=0\nYES=yes\nNO=no\nON=on\nOFF=off\nKEEP=realvalue\n');
    const secrets = parseEnvFiles(TEST_DIR);
    strictEqual(secrets.size, 1);
    strictEqual(secrets.get('realvalue'), 'KEEP');
  });

  test('reads multiple .env files', () => {
    writeEnvFile('.env', 'COMMON=shared\n');
    writeEnvFile('.env.local', 'LOCAL=localvalue\n');
    writeEnvFile('.env.production', 'PROD=prodvalue\n');
    const secrets = parseEnvFiles(TEST_DIR);
    strictEqual(secrets.size, 3);
    ok(secrets.has('shared'));
    ok(secrets.has('localvalue'));
    ok(secrets.has('prodvalue'));
  });
});

describe('redact.js - redactSecrets (Layer 1: .env values)', () => {
  before(setupTestEnv);
  after(teardownTestEnv);

  test('redacts exact .env values in text', () => {
    writeEnvFile('.env', 'API_KEY=sk-live-abcdef123456\n');
    const text = 'My API key is sk-live-abcdef123456 and it should be hidden';
    const result = redactSecrets(text, TEST_DIR);
    ok(result.text.includes('[REDACTED:ENV:API_KEY]'));
    ok(!result.text.includes('sk-live-abcdef123456'));
    strictEqual(result.count, 1);
  });

  test('redacts multiple occurrences of same secret', () => {
    writeEnvFile('.env', 'TOKEN=' + FAKE_GITHUB_TOKEN + '\n');
    const text = 'Token: ' + FAKE_GITHUB_TOKEN + '\nAnother: ' + FAKE_GITHUB_TOKEN;
    const result = redactSecrets(text, TEST_DIR);
    strictEqual(result.count, 2);
    ok(result.text.split('[REDACTED:ENV:TOKEN]').length === 3);
  });

  test('handles special regex characters in secret values', () => {
    writeEnvFile('.env', 'KEY=value.with+special*chars\n');
    const text = 'The value is value.with+special*chars here';
    const result = redactSecrets(text, TEST_DIR);
    ok(result.text.includes('[REDACTED:ENV:KEY]'));
    ok(!result.text.includes('value.with+special*chars'));
  });

  test('longer secrets redacted first to avoid partial matches', () => {
    writeEnvFile('.env', 'SHORT=abc\nLONG=abcdefghijklmnop\n');
    const text = 'Short: abc, Long: abcdefghijklmnop';
    const result = redactSecrets(text, TEST_DIR);
    // Both should be redacted
    strictEqual(result.count, 2);
  });
});

describe('redact.js - redactSecrets (Layer 2: Regex patterns)', () => {
  test('redacts AWS Access Key ID (AKIA...)', () => {
    const text = FAKE_AWS_KEY;
    const result = redactSecrets(text, '/nonexistent');
    ok(result.text.includes('[REDACTED:AWS_ACCESS_KEY]'));
    strictEqual(result.count, 1);
  });

  test('redacts GitHub classic PAT (ghp_)', () => {
    const text = FAKE_GITHUB_TOKEN;
    const result = redactSecrets(text, '/nonexistent');
    ok(result.text.includes('[REDACTED:GITHUB_TOKEN]'));
    strictEqual(result.count, 1);
  });

  test('redacts GitHub fine-grained PAT (github_pat_)', () => {
    const text = FAKE_GITHUB_PAT;
    const result = redactSecrets(text, '/nonexistent');
    ok(result.text.includes('[REDACTED:GITHUB_TOKEN]'));
  });

  test('redacts OpenAI API key (sk-)', () => {
    const text = FAKE_OPENAI_KEY;
    const result = redactSecrets(text, '/nonexistent');
    ok(result.text.includes('[REDACTED:OPENAI_API_KEY]'));
  });

  test('redacts Anthropic API key (sk-ant-)', () => {
    const text = FAKE_ANTHROPIC_KEY;
    const result = redactSecrets(text, '/nonexistent');
    ok(result.text.includes('[REDACTED:ANTHROPIC_API_KEY]'));
  });

  test('redacts OpenRouter API key (sk-or-v1-)', () => {
    const text = FAKE_OPENROUTER_KEY;
    const result = redactSecrets(text, '/nonexistent');
    ok(result.text.includes('[REDACTED:OPENROUTER_API_KEY]'));
  });

  test('redacts Stripe secret key (sk_live_)', () => {
    const text = FAKE_STRIPE_KEY;
    const result = redactSecrets(text, '/nonexistent');
    ok(result.text.includes('[REDACTED:STRIPE_SECRET_KEY]'));
  });

  test('redacts Slack bot token (xoxb-)', () => {
    const text = FAKE_SLACK_TOKEN;
    const result = redactSecrets(text, '/nonexistent');
    ok(result.text.includes('[REDACTED:SLACK_BOT_TOKEN]'));
  });

  test('redacts Google API key (AIza...)', () => {
    const text = FAKE_GOOGLE_KEY;
    const result = redactSecrets(text, '/nonexistent');
    ok(result.text.includes('[REDACTED:GOOGLE_API_KEY]'));
  });

  test('redacts JWT tokens', () => {
    const text = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';
    const result = redactSecrets(text, '/nonexistent');
    ok(result.text.includes('[REDACTED:JWT_TOKEN]'));
  });

  test('redacts Bearer tokens', () => {
    const text = 'Authorization: Bearer abcdefghijklmnopqrstuvwxyz123456';
    const result = redactSecrets(text, '/nonexistent');
    ok(result.text.includes('[REDACTED:BEARER_TOKEN]'));
  });

  test('redacts PostgreSQL connection strings', () => {
    const text = 'postgres://user:password@localhost:5432/db';
    const result = redactSecrets(text, '/nonexistent');
    ok(result.text.includes('[REDACTED:POSTGRES_URI]'));
  });

  test('redacts MongoDB connection strings', () => {
    const text = 'mongodb+srv://user:password@cluster.mongodb.net/db';
    const result = redactSecrets(text, '/nonexistent');
    ok(result.text.includes('[REDACTED:MONGODB_URI]'));
  });

  test('redacts Redis connection strings', () => {
    const text = 'redis://user:password@localhost:6379';
    const result = redactSecrets(text, '/nonexistent');
    ok(result.text.includes('[REDACTED:REDIS_URI]'));
  });

  test('redacts private key blocks', () => {
    const text = `-----BEGIN RSA PRIVATE KEY-----
MIIEowIBAAKCAQEA...
-----END RSA PRIVATE KEY-----`;
    const result = redactSecrets(text, '/nonexistent');
    ok(result.text.includes('[REDACTED:PRIVATE_KEY]'));
  });

  test('does not falsely redact normal code', () => {
    const code = `
function calculateHash(input) {
  const hash = crypto.createHash('sha256');
  hash.update(input);
  return hash.digest('hex');
}

const apiEndpoint = 'https://api.example.com/v1/users';
const version = '1.0.0';
const config = { timeout: 5000, retries: 3 };
`;
    const result = redactSecrets(code, '/nonexistent');
    // Should not redact anything in normal code
    strictEqual(result.count, 0);
    strictEqual(result.text, code);
  });

  test('does not redact UUIDs', () => {
    const text = '550e8400-e29b-41d4-a716-446655440000';
    const result = redactSecrets(text, '/nonexistent');
    strictEqual(result.count, 0);
  });

  test('does not redact normal base64 strings', () => {
    const text = 'SGVsbG8gV29ybGQ='; // "Hello World" in base64
    const result = redactSecrets(text, '/nonexistent');
    strictEqual(result.count, 0);
  });
});

describe('redact.js - redactAllSections', () => {
  before(setupTestEnv);
  after(teardownTestEnv);

  test('redacts multiple sections and sums counts', () => {
    writeEnvFile('.env', 'SECRET=mysecretvalue\n');
    const sections = {
      section1: 'First: mysecretvalue',
      section2: 'Second: mysecretvalue and ' + FAKE_GITHUB_TOKEN,
      section3: 'Third: clean text'
    };
    const result = redactAllSections(sections, TEST_DIR);
    strictEqual(result.totalCount, 3); // 2 from env + 1 from github pattern
    ok(result.sections.section1.includes('[REDACTED:ENV:SECRET]'));
    ok(result.sections.section2.includes('[REDACTED:ENV:SECRET]'));
    ok(result.sections.section2.includes('[REDACTED:GITHUB_TOKEN]'));
    strictEqual(result.sections.section3, 'Third: clean text');
  });
});