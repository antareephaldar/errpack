/**
 * Git context collector for errpack.
 * Safely executes git commands using child_process.execFileSync / spawnSync.
 * Handles cases where git is not installed or current folder is not a git repo.
 */

import { execFileSync, spawnSync } from 'node:child_process';
import { platform } from 'node:os';

/**
 * Check if git is available in PATH
 * @returns {boolean}
 */
function isGitAvailable() {
  try {
    const result = spawnSync('git', ['--version'], { encoding: 'utf-8' });
    return result.status === 0;
  } catch {
    return false;
  }
}

/**
 * Check if current directory is a git repository
 * @param {string} cwd - Current working directory
 * @returns {boolean}
 */
function isGitRepo(cwd) {
  try {
    const result = spawnSync('git', ['rev-parse', '--git-dir'], { cwd, encoding: 'utf-8' });
    return result.status === 0;
  } catch {
    return false;
  }
}

/**
 * Safely execute a git command and return stdout
 * @param {string[]} args - Git command arguments
 * @param {string} cwd - Working directory
 * @returns {string|null} Command stdout or null on failure
 */
function safeGitExec(args, cwd) {
  try {
    const result = execFileSync('git', args, {
      cwd,
      encoding: 'utf-8',
      maxBuffer: 10 * 1024 * 1024, // 10MB buffer
      windowsHide: true
    });
    return result.trim();
  } catch (error) {
    return null;
  }
}

/**
 * Get current branch name
 * @param {string} cwd - Working directory
 * @returns {string|null}
 */
function getCurrentBranch(cwd) {
  // Try symbolic-ref first (works for regular branches)
  let branch = safeGitExec(['symbolic-ref', '--short', 'HEAD'], cwd);
  if (branch) return branch;

  // Fallback: try rev-parse for detached HEAD
  branch = safeGitExec(['rev-parse', '--short', 'HEAD'], cwd);
  if (branch) return `detached@${branch}`;

  return null;
}

/**
 * Get latest commit hash and message
 * @param {string} cwd - Working directory
 * @returns {{hash: string, message: string}|null}
 */
function getLatestCommit(cwd) {
  const output = safeGitExec(['log', '-1', '--oneline'], cwd);
  if (!output) return null;

  const spaceIndex = output.indexOf(' ');
  if (spaceIndex === -1) {
    return { hash: output, message: '' };
  }

  return {
    hash: output.slice(0, spaceIndex),
    message: output.slice(spaceIndex + 1)
  };
}

/**
 * Get git status --short
 * @param {string} cwd - Working directory
 * @returns {string|null}
 */
function getStatus(cwd) {
  return safeGitExec(['status', '--short'], cwd);
}

/**
 * Get git diff (unstaged changes)
 * @param {string} cwd - Working directory
 * @returns {string|null}
 */
function getDiff(cwd) {
  return safeGitExec(['diff'], cwd);
}

/**
 * Get git diff --cached (staged changes)
 * @param {string} cwd - Working directory
 * @returns {string|null}
 */
function getStagedDiff(cwd) {
  return safeGitExec(['diff', '--cached'], cwd);
}

/**
 * Get diff against a specific base ref
 * @param {string} cwd - Working directory
 * @param {string} baseRef - Base ref (branch, commit, tag)
 * @returns {string|null}
 */
function getDiffBase(cwd, baseRef) {
  return safeGitExec(['diff', baseRef], cwd);
}

/**
 * Check if working tree is clean (no staged or unstaged changes)
 * @param {string} cwd - Working directory
 * @returns {boolean}
 */
function isWorkingTreeClean(cwd) {
  const status = getStatus(cwd);
  return status === '' || status === null;
}

/**
 * Filter out lockfiles and binary files from diff
 * @param {string} diff - Raw diff output
 * @returns {string} Filtered diff
 */
function filterDiff(diff) {
  if (!diff) return '';

  const lines = diff.split('\n');
  const filtered = [];
  let inLockfile = false;
  let inBinary = false;
  let currentFile = '';

  const lockfilePatterns = [
    'package-lock.json',
    'yarn.lock',
    'pnpm-lock.yaml',
    'Cargo.lock',
    'poetry.lock',
    'uv.lock'
  ];

  for (const line of lines) {
    // Track which file we're in
    if (line.startsWith('diff --git ')) {
      // Extract file path from "diff --git a/path b/path"
      const match = line.match(/diff --git a\/(.+) b\/(.+)/);
      if (match) {
        currentFile = match[1];
      }
      inLockfile = lockfilePatterns.some(pattern => currentFile.endsWith(pattern) || currentFile === pattern);
      inBinary = false;
    }

    // Detect binary files
    if (line.startsWith('Binary files ') && line.endsWith(' differ')) {
      inBinary = true;
    }

    // Skip lockfile diffs entirely
    if (inLockfile) continue;

    // Skip binary file diffs entirely
    if (inBinary) continue;

    filtered.push(line);
  }

  return filtered.join('\n');
}

/**
 * Collect all git context
 * @param {string} cwd - Working directory
 * @param {string|null} diffBase - Optional base ref for diff
 * @returns {Object} Git context object
 */
export function collectGitContext(cwd, diffBase = null) {
  const context = {
    isGitRepo: false,
    branch: null,
    latestCommit: null,
    status: null,
    diff: null,
    stagedDiff: null,
    diffBase: null,
    error: null
  };

  if (!isGitAvailable()) {
    context.error = 'Git is not installed or not in PATH';
    return context;
  }

  if (!isGitRepo(cwd)) {
    context.error = 'Current directory is not a git repository';
    return context;
  }

  context.isGitRepo = true;
  context.branch = getCurrentBranch(cwd);
  context.latestCommit = getLatestCommit(cwd);
  context.status = getStatus(cwd);

  if (diffBase) {
    context.diffBase = filterDiff(getDiffBase(cwd, diffBase));
  } else {
    context.diff = filterDiff(getDiff(cwd));
    context.stagedDiff = filterDiff(getStagedDiff(cwd));
  }

  return context;
}