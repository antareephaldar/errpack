/**
 * Zero-dependency CLI argument parser for errpack.
 * Supports all required flags with proper validation and help output.
 */

import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

/**
 * Parse package.json to get version
 * @returns {string} Version string
 */
function getVersion() {
  try {
    const pkgPath = resolve(__dirname, '../package.json');
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf-8'));
    return pkg.version || '1.0.0';
  } catch {
    return '1.0.0';
  }
}

/**
 * Print help message and exit
 * @param {number} exitCode - Exit code (default: 0)
 */
export function printHelp(exitCode = 0) {
  const version = getVersion();
  const help = `
errpack v${version} - Bundle failing command logs, git diff, and project context into a secret-redacted, paste-ready LLM debugging prompt.

USAGE:
  errpack [OPTIONS]

OPTIONS:
  -c, --cmd <command>       Execute a failing command and capture its combined stdout/stderr,
                            exit code, and execution duration.
  -s, --stdout              Print the generated Markdown bundle directly to stdout instead
                            of (or in addition to) copying to clipboard.
  -o, --out <filepath>      Save the generated Markdown bundle to a specific file
                            (e.g., errpack.md).
  --diff-base <ref>         Compare git diff against a specific branch or commit
                            (default: staged + unstaged working tree changes; fallback to HEAD~1
                            if working tree is clean).
  --max-lines <number>      Truncate massive command logs or diffs intelligently (keeping the
                            first 30% and last 70% with a clear [... truncated N lines ...] marker
                            so stack traces at the bottom are preserved; default: 500 lines per section).
  --no-redact               Disable automatic secret redaction (with a visible warning in output).
  --include <glob/files>    Comma-separated list of extra files to explicitly include in full
                            (e.g., --include tsconfig.json,vite.config.ts).
  -h, --help                Print this help menu.
  -v, --version             Print the version.

EXAMPLES:
  # Capture a failing build command and copy result to clipboard
  errpack --cmd "npm run build"

  # Same but also print to stdout and save to file
  errpack --cmd "npm test" --stdout --out errpack.md

  # Capture current git state without running a command
  errpack --stdout

  # Compare against a specific branch
  errpack --diff-base main --stdout

  # Include extra config files
  errpack --include "tsconfig.json,vite.config.ts,.eslintrc.json" --stdout

  # Disable redaction (not recommended for shared output)
  errpack --cmd "npm run build" --no-redact --stdout

ENVIRONMENT:
  Works on Windows (win32), macOS (darwin), and Linux (linux).
  Requires Node.js >= 18.0.0.
  Zero external dependencies - uses only Node.js built-in modules.

REPOSITORY:
  https://github.com/antareephaldar/errpack
`;
  console.log(help.trim());
  process.exit(exitCode);
}

/**
 * Parse command line arguments
 * @param {string[]} args - Command line arguments (process.argv.slice(2))
 * @returns {Object} Parsed options object
 */
export function parseArgs(args) {
  const options = {
    cmd: null,
    stdout: false,
    out: null,
    diffBase: null,
    maxLines: 500,
    redact: true,
    include: [],
    help: false,
    version: false
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];

    switch (arg) {
      case '-h':
      case '--help':
        options.help = true;
        break;

      case '-v':
      case '--version':
        options.version = true;
        break;

      case '-c':
      case '--cmd':
        if (i + 1 >= args.length) throw new Error('--cmd requires a command argument');
        options.cmd = args[++i];
        break;

      case '-s':
      case '--stdout':
        options.stdout = true;
        break;

      case '-o':
      case '--out':
        if (i + 1 >= args.length) throw new Error('--out requires a file path argument');
        options.out = args[++i];
        break;

      case '--diff-base':
        if (i + 1 >= args.length) throw new Error('--diff-base requires a git ref argument');
        options.diffBase = args[++i];
        break;

      case '--max-lines':
        if (i + 1 >= args.length) throw new Error('--max-lines requires a number argument');
        const maxLines = parseInt(args[++i], 10);
        if (isNaN(maxLines) || maxLines < 1) throw new Error('--max-lines must be a positive integer');
        options.maxLines = maxLines;
        break;

      case '--no-redact':
        options.redact = false;
        break;

      case '--include':
        if (i + 1 >= args.length) throw new Error('--include requires a comma-separated list argument');
        options.include = args[++i].split(',').map(s => s.trim()).filter(Boolean);
        break;

      default:
        if (arg.startsWith('-')) throw new Error(`Unknown option: ${arg}`);
        throw new Error(`Unexpected positional argument: ${arg}`);
    }
  }

  return options;
}

/**
 * Print version and exit
 */
export function printVersion() {
  console.log(getVersion());
  process.exit(0);
}