# errpack

> Bundle your failing command logs, git diff, and project context into a secret-redacted, paste-ready LLM debugging prompt in one command.

[![Node Version](https://img.shields.io/badge/node-%3E%3D18.0.0-brightgreen)](https://nodejs.org)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-zero-brightgreen)](https://github.com/antareephaldar/errpack/blob/main/package.json)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![CI Status](https://github.com/antareephaldar/errpack/actions/workflows/ci.yml/badge.svg)](https://github.com/antareephaldar/errpack/actions)

---

## The Problem

Debugging with LLMs is powerful but tedious:

| Manual Process | Pain Points |
|----------------|-------------|
| Copy terminal error output | Misses context, ANSI codes pollute prompt |
| Copy `git diff` / `git status` | Lockfiles and binary files waste tokens |
| Copy `package.json` / config files | Risk of leaking `.env` secrets, API keys, tokens |
| Paste everything into Chat/Claude | Time-consuming, error-prone, insecure |

---

## The Cure

**errpack** automates the entire workflow in one command:

```bash
# Capture a failing build, redact secrets, copy to clipboard
npx errpack --cmd "npm run build"

# Also print to stdout and save to file
npx errpack --cmd "npm test" --stdout --out errpack.md
```

**What you get:** A clean, structured Markdown bundle with:
- 🖥️ **System metadata** (OS, Node, shell, git branch, commit)
- 📋 **Command output** (stdout+stderr, exit code, duration, ANSI-stripped)
- 🌿 **Git status & diff** (staged + unstaged, lockfiles filtered out)
- 📦 **Project manifests** (package.json, requirements.txt, Cargo.toml, etc.)
- 🔒 **Automatic secret redaction** (2-layer: .env values + regex patterns)
- 📋 **Ready for clipboard** — paste directly into any LLM

---

## Quick Start

### One-off (no install)
```bash
npx errpack --cmd "npm run build"
```

### Global install
```bash
npm i -g errpack
errpack --cmd "npm test"
```

### Capture current git state (no command)
```bash
errpack --stdout
```

---

## CLI Options

| Flag | Alias | Description |
|------|-------|-------------|
| `--cmd <command>` | `-c` | Execute a failing command and capture combined stdout/stderr, exit code, and duration |
| `--stdout` | `-s` | Print Markdown bundle to stdout (in addition to clipboard) |
| `--out <filepath>` | `-o` | Save Markdown bundle to file (e.g., `errpack.md`) |
| `--diff-base <ref>` | | Compare git diff against a branch/commit (default: staged+unstaged; fallback: HEAD~1) |
| `--max-lines <n>` | | Truncate massive logs/diffs (default: 500 lines; keeps first 30% + last 70%) |
| `--no-redact` | | Disable secret redaction (shows warning in output) |
| `--include <globs>` | | Comma-separated extra files to include (e.g., `tsconfig.json,vite.config.ts`) |
| `--help` | `-h` | Show help menu |
| `--version` | `-v` | Print version |

---

## Examples

### Basic failing command
```bash
errpack --cmd "npm run build"
# → Copies to clipboard with 🔒 Redacted N potential secret(s)
```

### Debug test failures with full output
```bash
errpack --cmd "npm test" --stdout --out test-failure.md
```

### Compare against main branch
```bash
errpack --diff-base main --stdout
```

### Include extra config files
```bash
errpack --include "tsconfig.json,vite.config.ts,.eslintrc.json" --stdout
```

### Disable redaction (⚠️ not recommended for shared output)
```bash
errpack --cmd "npm run build" --no-redact --stdout
```

### Just git context (no command)
```bash
errpack --stdout
```

---

## Security & Secret Redaction

errpack uses a **two-layer redaction engine** to prevent accidental secret leaks:

### Layer 1: .env Awareness
Reads `.env`, `.env.local`, `.env.development`, `.env.production`, `.env.test`, `.env.staging` from your project root. Every `KEY=VALUE` pair found is redacted **anywhere it appears** in the output (command logs, diffs, config files).

```bash
# .env
API_KEY=sk-live-abc123
DB_PASSWORD=supersecret

# Command output: "Connecting with sk-live-abc123..."
# → Becomes: "Connecting with [REDACTED:ENV:API_KEY]..."
```

### Layer 2: Regex Pattern Matching
Detects and redacts common secret formats **even if not in .env**:

| Pattern | Example | Redacted As |
|---------|---------|-------------|
| AWS Access Key | `AKIA…` (20 chars) | `[REDACTED:AWS_ACCESS_KEY]` |
| AWS Secret Key | `wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY` | `[REDACTED:AWS_SECRET_KEY]` |
| GitHub PAT (classic) | `ghp_…` (36 chars) | `[REDACTED:GITHUB_TOKEN]` |
| GitHub Fine-grained | `github_pat_...` | `[REDACTED:GITHUB_TOKEN]` |
| OpenAI Key | `sk-abcdefghijklmnopqrstuvwxyz1234567890abcd` | `[REDACTED:OPENAI_API_KEY]` |
| Anthropic Key | `sk-ant-...` | `[REDACTED:ANTHROPIC_API_KEY]` |
| OpenRouter Key | `sk-or-v1-...` | `[REDACTED:OPENROUTER_API_KEY]` |
| Stripe Secret | `sk_live_...` | `[REDACTED:STRIPE_SECRET_KEY]` |
| Slack Bot Token | `xoxb-...` | `[REDACTED:SLACK_BOT_TOKEN]` |
| Google API Key | `AIza...` | `[REDACTED:GOOGLE_API_KEY]` |
| JWT Token | `eyJhbGciOiJIUzI1NiIs...` | `[REDACTED:JWT_TOKEN]` |
| Bearer Token | `Bearer abcdefghijklmnopqrstuvwxyz` | `[REDACTED:BEARER_TOKEN]` |
| Postgres URI | `postgres://user:pass@host/db` | `[REDACTED:POSTGRES_URI]` |
| MongoDB URI | `mongodb+srv://user:pass@host/db` | `[REDACTED:MONGODB_URI]` |
| Redis URI | `redis://user:pass@host` | `[REDACTED:REDIS_URI]` |
| Private Keys | `-----BEGIN RSA PRIVATE KEY-----...` | `[REDACTED:PRIVATE_KEY]` |

**Redaction count** is displayed in output: `🔒 Redacted 3 potential secret(s)`

---

## Sample Output

```markdown
# errpack Debugging Bundle

Generated: 2026-01-15T10:30:45.123Z
Working Directory: /home/user/my-project

## System Metadata

| Property | Value |
|----------|-------|
| OS Platform | linux |
| OS Arch | x64 |
| Node.js | v20.10.0 |
| Shell | bash |
| Git Branch | feature/auth |
| Latest Commit | a1b2c3d - Add OAuth flow |
| Command | npm run build |
| Exit Code | 1 |
| Duration | 2341 ms |
| Secrets Redacted | 🔒 2 potential secret(s) |

## Command Output

```bash
> my-project@1.0.0 build
> tsc && vite build

src/auth.ts:45:12 - error TS2322: Type 'string' is not assignable to type 'User'.
  const user = getUser(token);
             ~~~~~~~~~~~~~

[... truncated 47 lines ...]

Error: Build failed with 1 error
    at ChildProcess.<anonymous> (node:internal/child_process:1024)
```

## Git Status (--short)

```text
M src/auth.ts
M package.json
?? dist/
```

## Git Diff (--cached / staged)

```diff
diff --git a/package.json b/package.json
index 1234567..abcdefg 100644
--- a/package.json
+++ b/package.json
@@ -1,5 +1,6 @@
 {
   "name": "my-project",
+  "version": "2.0.0",
   "scripts": {
```

## package.json

```json
{
  "name": "my-project",
  "version": "2.0.0",
  "scripts": {
    "build": "tsc && vite build",
    "test": "vitest"
  },
  "dependencies": {
    "react": "^18.2.0"
  }
}
```

---

## Instructions for AI Assistant

Please analyze the above debugging bundle and:
1. **Identify the root cause** of the error/failure based on the command output, git diff, and project context.
2. **Provide the exact fix** - show the specific code changes needed (file paths, line numbers, corrected code).
3. **Explain the reasoning** briefly so the fix is understandable and maintainable.

Focus on actionable, precise solutions. If multiple issues exist, prioritize the blocker.
```

---

## How It Works

```
┌─────────────────────────────────────────────────────────────┐
│                      errpack CLI                            │
├─────────────────────────────────────────────────────────────┤
│  1. Parse CLI args (--cmd, --stdout, --out, etc.)          │
│  2. Run command (if --cmd) via spawnSync                   │
│  3. Collect git context (branch, commit, status, diff)     │
│  4. Detect environment (OS, Node, shell, manifests)        │
│  5. Read .env files + scan all text for secret patterns    │
│  6. Redact secrets (Layer 1 + Layer 2)                     │
│  7. Build structured Markdown with smart truncation        │
│  8. Copy to clipboard / write to file / print to stdout    │
└─────────────────────────────────────────────────────────────┘
```

---

## Requirements

- **Node.js ≥ 18.0.0**
- **Git** (optional — works without it, just skips git sections)
- **Clipboard utilities** (optional):
  - Windows: `clip.exe` (built-in) or PowerShell
  - macOS: `pbcopy` (built-in)
  - Linux: `wl-copy` (Wayland), `xclip`, or `xsel`
  - *Falls back to writing `errpack-output.md` if none available*

---

## Zero Dependencies

errpack uses **only Node.js built-in modules**:
- `node:child_process` — command execution, git commands
- `node:fs` / `node:path` — file I/O
- `node:os` — platform detection
- `node:process` — argv, env, version
- `node:url` — ES module path resolution
- `node:assert` / `node:test` — testing (dev only)

No `npm install` needed for the tool itself. Just `npx errpack` and go.

---

## Project Structure

```
errpack/
├── bin/
│   └── errpack.js          # CLI entry point (#!/usr/bin/env node)
├── src/
│   ├── index.js            # Main orchestrator
│   ├── cli.js              # Argument parser & help
│   ├── git.js              # Git context collector
│   ├── env-detect.js       # OS/Node/project manifest detector
│   ├── runner.js           # Command executor (spawnSync)
│   ├── redact.js           # 2-layer secret redaction engine
│   ├── formatter.js        # Markdown builder + truncation
│   └── clipboard.js        # Cross-platform clipboard
├── test/
│   ├── redact.test.js      # Redaction engine tests
│   ├── cli.test.js         # CLI parser tests
│   ├── formatter.test.js   # Formatter/truncation tests
│   └── integration.test.js # End-to-end CLI tests
├── .github/workflows/ci.yml
├── package.json
├── README.md
├── LICENSE
└── .gitignore
```

---

## Development

```bash
# Clone & test
git clone https://github.com/antareephaldar/errpack.git
cd errpack
npm test

# Run locally
node ./bin/errpack.js --help
node ./bin/errpack.js --cmd "npm run build" --stdout
```

### Test Suite

```bash
npm test              # Run all tests
npm run test:watch    # Watch mode
npm run lint          # Syntax check all JS files
```

---

## License

MIT © 2026 [Antareep Haldar](https://github.com/antareephaldar)

---

## Repository

- **GitHub:** https://github.com/antareephaldar/errpack
- **Issues:** https://github.com/antareephaldar/errpack/issues
- **Homepage:** https://github.com/antareephaldar/errpack#readme
- **X/Twitter:**
https://x.com/AntareepHaldar