#!/usr/bin/env node
/**
 * errpack - CLI entry point
 * Bundle failing command logs, git diff, and project context into a
 * secret-redacted, paste-ready LLM debugging prompt in one command.
 */

import { parseArgs, printHelp, printVersion } from '../src/cli.js';
import { runErrpack } from '../src/index.js';

// Parse command line arguments
let options;
try {
  options = parseArgs(process.argv.slice(2));
} catch (error) {
  console.error(`Error: ${error.message}`);
  console.error('Run "errpack --help" for usage information.');
  process.exit(1);
}

// Handle help and version flags early
if (options.help) {
  printHelp(0);
}

if (options.version) {
  printVersion();
}

// Run main logic
runErrpack(options)
  .then(({ exitCode }) => {
    process.exit(exitCode);
  })
  .catch((error) => {
    console.error(`Fatal error: ${error.message}`);
    process.exit(1);
  });