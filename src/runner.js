/**
 * Command runner for errpack.
 * Executes user commands with spawnSync, capturing stdout/stderr, exit code, and duration.
 * Strips ANSI escape codes from captured output.
 */

import { spawnSync } from 'node:child_process';

/**
 * Strip ANSI escape codes from a string
 * @param {string} str - Input string
 * @returns {string} String without ANSI codes
 */
function stripAnsiCodes(str) {
  // Regex to match ANSI escape sequences
  // Covers CSI (Control Sequence Introducer) sequences like \x1b[...m
  // And OSC (Operating System Command) sequences like \x1b]...;...ST
  const ansiRegex = [
    /\x1b\[[0-9;]*[a-zA-Z]/g,           // CSI sequences (e.g., colors, cursor movement)
    /\x1b\][^\x07\x1b]*[\x07\x1b]/g,    // OSC sequences
    /\x1b[PX^_][^\x1b]*\x1b\\/g,        // DCS, SOS, PM, APC sequences
    /\x1b[#)(><]/g,                      // Single char sequences
    /\x1b[@A-Z[\\\]^_`{|}~]/g           // Other single-byte sequences
  ];

  let result = str;
  for (const regex of ansiRegex) {
    result = result.replace(regex, '');
  }
  return result;
}

/**
 * Execute a command and capture output
 * @param {string} command - Command to execute
 * @param {string} cwd - Working directory
 * @returns {Object} Execution result
 */
export function runCommand(command, cwd) {
  const startTime = process.hrtime.bigint();

  // Use shell: true so Node picks the platform shell (cmd.exe on Windows,
  // /bin/sh on Unix) and handles quoting correctly. Manually invoking
  // cmd.exe /c mangles nested quotes on Windows.
  const result = spawnSync(command, [], {
    cwd,
    encoding: 'utf-8',
    maxBuffer: 50 * 1024 * 1024, // 50MB buffer for large outputs
    windowsHide: true,
    shell: true
  });

  const endTime = process.hrtime.bigint();
  const durationMs = Number(endTime - startTime) / 1_000_000; // Convert to milliseconds

  // Combine stdout and stderr chronologically
  // spawnSync returns them separately, but we want chronological order
  // Since we can't easily interleave them with spawnSync, we'll combine with a separator
  // For true chronological capture, we'd need spawn with pipes, but spawnSync is simpler
  // We'll note this limitation and combine stdout then stderr
  let combinedOutput = '';
  if (result.stdout) combinedOutput += result.stdout;
  if (result.stderr) {
    if (combinedOutput && !combinedOutput.endsWith('\n')) combinedOutput += '\n';
    combinedOutput += result.stderr;
  }

  // Strip ANSI codes for clean Markdown
  const cleanOutput = stripAnsiCodes(combinedOutput);

  return {
    command,
    exitCode: result.status ?? 0,
    signal: result.signal,
    durationMs: Math.round(durationMs),
    stdout: stripAnsiCodes(result.stdout || ''),
    stderr: stripAnsiCodes(result.stderr || ''),
    combinedOutput: cleanOutput
  };
}