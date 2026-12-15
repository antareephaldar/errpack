/**
 * Multi-layer secret and PII redaction engine for errpack.
 * Scans all collected text and replaces sensitive values with [REDACTED:<TYPE>].
 * Layer 1: .env file awareness
 * Layer 2: Regex pattern matching for common secret formats
 */

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Redaction result
 * @typedef {Object} RedactionResult
 * @property {string} text - Redacted text
 * @property {number} count - Number of redactions performed
 */

/**
 * Parse .env style files and extract key-value pairs
 * @param {string} cwd - Current working directory
 * @returns {Map<string, string>} Map of secret values to their key names
 */
export function parseEnvFiles(cwd) {
  const secrets = new Map();
  const envFiles = [
    '.env',
    '.env.local',
    '.env.development',
    '.env.production',
    '.env.test',
    '.env.staging'
  ];

  for (const envFile of envFiles) {
    const filePath = join(cwd, envFile);
    if (!existsSync(filePath)) continue;

    try {
      const content = readFileSync(filePath, 'utf-8');
      const lines = content.split('\n');

      for (const line of lines) {
        const trimmed = line.trim();
        // Skip comments and empty lines
        if (!trimmed || trimmed.startsWith('#')) continue;

        // Parse KEY=VALUE
        const eqIndex = trimmed.indexOf('=');
        if (eqIndex === -1) continue;

        const key = trimmed.slice(0, eqIndex).trim();
        let value = trimmed.slice(eqIndex + 1).trim();

        // Remove surrounding quotes if present
        if ((value.startsWith('"') && value.endsWith('"')) ||
            (value.startsWith("'") && value.endsWith("'"))) {
          value = value.slice(1, -1);
        }

        // Skip empty values and obvious booleans
        if (!value) continue;
        if (value === 'true' || value === 'false') continue;
        if (value === '1' || value === '0') continue;
        if (value === 'yes' || value === 'no') continue;
        if (value === 'on' || value === 'off') continue;

        // Store the value with its key for labeling
        secrets.set(value, key);
      }
    } catch {
      // Ignore parse errors
    }
  }

  return secrets;
}

/**
 * Redact exact string matches from text (Layer 1: .env values)
 * @param {string} text - Input text
 * @param {Map<string, string>} secrets - Map of secret value -> key name
 * @returns {RedactionResult}
 */
function redactExactMatches(text, secrets) {
  let result = text;
  let count = 0;

  // Sort secrets by length descending to handle longer secrets first
  const sortedSecrets = Array.from(secrets.entries()).sort((a, b) => b[0].length - a[0].length);

  for (const [value, key] of sortedSecrets) {
    if (!value || value.length < 3) continue; // Skip very short values

    // Escape special regex characters
    const escapedValue = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escapedValue, 'g');

    const matches = result.match(regex);
    if (matches) {
      count += matches.length;
      result = result.replace(regex, `[REDACTED:ENV:${key.toUpperCase()}]`);
    }
  }

  return { text: result, count };
}

/**
 * Layer 2 regex patterns for common secret formats
 * @type {Array<{name: string, pattern: RegExp, replacement: string}>}
 */
const SECRET_PATTERNS = [
  // AWS Access Key ID (AKIA..., A3T..., AGPA..., etc.)
  {
    name: 'AWS_ACCESS_KEY',
    pattern: /\b(A[KS]IA[0-9A-Z]{16})\b/g,
    replacement: '[REDACTED:AWS_ACCESS_KEY]'
  },
  // AWS Secret Access Key (40 chars base64)
  {
    name: 'AWS_SECRET_KEY',
    pattern: /\b([A-Za-z0-9/+=]{40})\b/g,
    replacement: '[REDACTED:AWS_SECRET_KEY]'
  },
  // GitHub Personal Access Tokens (classic)
  {
    name: 'GITHUB_TOKEN_CLASSIC',
    pattern: /\b(ghp_[A-Za-z0-9]{8,40})\b/g,
    replacement: '[REDACTED:GITHUB_TOKEN]'
  },
  // GitHub OAuth tokens
  {
    name: 'GITHUB_TOKEN_OAUTH',
    pattern: /\b(gho_[A-Za-z0-9]{8,40})\b/g,
    replacement: '[REDACTED:GITHUB_TOKEN]'
  },
  // GitHub User tokens
  {
    name: 'GITHUB_TOKEN_USER',
    pattern: /\b(ghu_[A-Za-z0-9]{8,40})\b/g,
    replacement: '[REDACTED:GITHUB_TOKEN]'
  },
  // GitHub Server tokens
  {
    name: 'GITHUB_TOKEN_SERVER',
    pattern: /\b(ghs_[A-Za-z0-9]{8,40})\b/g,
    replacement: '[REDACTED:GITHUB_TOKEN]'
  },
  // GitHub Fine-grained PAT
  {
    name: 'GITHUB_TOKEN_FINE_GRAINED',
    pattern: /\b(github_pat_[A-Za-z0-9_]{8,100})\b/g,
    replacement: '[REDACTED:GITHUB_TOKEN]'
  },
  // OpenAI API keys
  {
    name: 'OPENAI_API_KEY',
    pattern: /\b(sk-[A-Za-z0-9]{8,60})\b/g,
    replacement: '[REDACTED:OPENAI_API_KEY]'
  },
  // OpenAI new format keys
  {
    name: 'OPENAI_API_KEY_NEW',
    pattern: /\b(sk-proj-[A-Za-z0-9_-]{8,})\b/g,
    replacement: '[REDACTED:OPENAI_API_KEY]'
  },
  // Anthropic API keys
  {
    name: 'ANTHROPIC_API_KEY',
    pattern: /\b(sk-ant-[a-zA-Z0-9_-]{8,})\b/g,
    replacement: '[REDACTED:ANTHROPIC_API_KEY]'
  },
  // OpenRouter API keys
  {
    name: 'OPENROUTER_API_KEY',
    pattern: /\b(sk-or-v1-[A-Za-z0-9_-]{8,})\b/g,
    replacement: '[REDACTED:OPENROUTER_API_KEY]'
  },
  // Stripe Secret Keys
  {
    name: 'STRIPE_SECRET_KEY',
    pattern: /\b(sk_live_[A-Za-z0-9]{8,})\b/g,
    replacement: '[REDACTED:STRIPE_SECRET_KEY]'
  },
  // Stripe Restricted Keys
  {
    name: 'STRIPE_RESTRICTED_KEY',
    pattern: /\b(rk_live_[A-Za-z0-9]{8,})\b/g,
    replacement: '[REDACTED:STRIPE_RESTRICTED_KEY]'
  },
  // Slack Bot User OAuth Tokens
  {
    name: 'SLACK_BOT_TOKEN',
    pattern: /\b(xoxb-[A-Za-z0-9]{8,})\b/g,
    replacement: '[REDACTED:SLACK_BOT_TOKEN]'
  },
  // Slack User OAuth Tokens
  {
    name: 'SLACK_USER_TOKEN',
    pattern: /\b(xoxp-[A-Za-z0-9]{8,})\b/g,
    replacement: '[REDACTED:SLACK_USER_TOKEN]'
  },
  // Slack App-level tokens
  {
    name: 'SLACK_APP_TOKEN',
    pattern: /\b(xapp-[A-Za-z0-9]{8,})\b/g,
    replacement: '[REDACTED:SLACK_APP_TOKEN]'
  },
  // Google API Keys
  {
    name: 'GOOGLE_API_KEY',
    pattern: /\b(AIza[0-9A-Za-z_-]{8,})\b/g,
    replacement: '[REDACTED:GOOGLE_API_KEY]'
  },
  // JWT Tokens (three base64url parts separated by dots)
  {
    name: 'JWT_TOKEN',
    pattern: /\b(eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)\b/g,
    replacement: '[REDACTED:JWT_TOKEN]'
  },
  // Bearer tokens in Authorization headers
  {
    name: 'BEARER_TOKEN',
    pattern: /\b([Bb]earer\s+[A-Za-z0-9._-]{20,})\b/g,
    replacement: '[REDACTED:BEARER_TOKEN]'
  },
  // Database connection strings with passwords - PostgreSQL
  {
    name: 'POSTGRES_URI',
    pattern: /\b(postgres(?:ql)?:\/\/[^:\s]+:[^@\s]+@[^\s]+)/gi,
    replacement: '[REDACTED:POSTGRES_URI]'
  },
  // Database connection strings with passwords - MongoDB
  {
    name: 'MONGODB_URI',
    pattern: /\b(mongodb(?:\+srv)?:\/\/[^:\s]+:[^@\s]+@[^\s]+)/gi,
    replacement: '[REDACTED:MONGODB_URI]'
  },
  // Database connection strings with passwords - Redis
  {
    name: 'REDIS_URI',
    pattern: /\b(redis:\/\/[^:\s]+:[^@\s]+@[^\s]+)/gi,
    replacement: '[REDACTED:REDIS_URI]'
  },
  // Generic database URI with password
  {
    name: 'DATABASE_URI',
    pattern: /\b([a-z]+:\/\/[^:\s]+:[^@\s]+@[^\s]+)/gi,
    replacement: '[REDACTED:DATABASE_URI]'
  },
  // Private key blocks (RSA, EC, etc.)
  {
    name: 'PRIVATE_KEY',
    pattern: /(-----BEGIN [A-Z ]+PRIVATE KEY-----[\s\S]*?-----END [A-Z ]+PRIVATE KEY-----)/g,
    replacement: '[REDACTED:PRIVATE_KEY]'
  },
  // AWS Session Tokens
  {
    name: 'AWS_SESSION_TOKEN',
    pattern: /\b([A-Za-z0-9/+=]{100,})\b/g,
    replacement: '[REDACTED:AWS_SESSION_TOKEN]'
  },
  // Generic API key patterns (key=value or "key": "value")
  {
    name: 'GENERIC_API_KEY',
    pattern: /\b(?:api[_-]?key|apikey|secret[_-]?key|access[_-]?token|auth[_-]?token)\s*[:=]\s*["']?([A-Za-z0-9._-]{20,})["']?/gi,
    replacement: '[REDACTED:GENERIC_API_KEY]'
  }
];

/**
 * Apply regex-based redaction patterns (Layer 2)
 * @param {string} text - Input text
 * @returns {RedactionResult}
 */
function redactPatterns(text) {
  let result = text;
  let count = 0;

  for (const { pattern, replacement } of SECRET_PATTERNS) {
    const matches = result.match(pattern);
    if (matches) {
      count += matches.length;
      result = result.replace(pattern, replacement);
    }
  }

  return { text: result, count };
}

/**
 * Main redaction function combining both layers
 * @param {string} text - Input text to redact
 * @param {string} cwd - Current working directory (for .env files)
 * @returns {RedactionResult}
 */
export function redactSecrets(text, cwd) {
  if (!text) return { text: '', count: 0 };

  // Layer 1: .env file values
  const envSecrets = parseEnvFiles(cwd);
  const layer1Result = redactExactMatches(text, envSecrets);

  // Layer 2: Regex patterns
  const layer2Result = redactPatterns(layer1Result.text);

  return {
    text: layer2Result.text,
    count: layer1Result.count + layer2Result.count
  };
}

/**
 * Redact multiple text sections and return combined count
 * @param {Object<string, string>} sections - Named text sections
 * @param {string} cwd - Current working directory
 * @returns {{sections: Object<string, string>, totalCount: number}}
 */
export function redactAllSections(sections, cwd) {
  const redacted = {};
  let totalCount = 0;

  for (const [name, text] of Object.entries(sections)) {
    const result = redactSecrets(text, cwd);
    redacted[name] = result.text;
    totalCount += result.count;
  }

  return { sections: redacted, totalCount };
}