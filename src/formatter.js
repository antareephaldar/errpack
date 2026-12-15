/**
 * Markdown formatter for errpack.
 * Builds a crisp, LLM-optimized Markdown debugging prompt with clear structure.
 */

import { readFileSync, existsSync } from 'node:fs';
import { join, resolve, basename } from 'node:path';

/**
 * Truncate text to max lines, preserving first 30% and last 70%
 * @param {string} text - Input text
 * @param {number} maxLines - Maximum lines to keep
 * @returns {string} Truncated text with marker
 */
export function truncateLines(text, maxLines) {
  if (!text || !maxLines || maxLines < 1) return text || '';

  const lines = text.split('\n');
  if (lines.length <= maxLines) return text;

  const firstPortion = Math.floor(maxLines * 0.3);
  const lastPortion = maxLines - firstPortion;
  const truncatedCount = lines.length - maxLines;

  const firstLines = lines.slice(0, firstPortion);
  const lastLines = lines.slice(-lastPortion);

  // Build result as a single string with exactly maxLines + 1 lines (including marker)
  const markerLine = `[... truncated ${truncatedCount} lines ...]`;
  const resultLines = [...firstLines, markerLine, ...lastLines];
  return resultLines.join('\n');
}

/**
 * Estimate token count (rough approximation: 1 token ≈ 4 characters)
 * @param {string} text - Input text
 * @returns {number} Estimated token count
 */
export function estimateTokens(text) {
  if (!text) return 0;
  return Math.ceil(text.length / 4);
}

/**
 * Format a metadata table row
 * @param {string} key - Key
 * @param {string} value - Value
 * @returns {string} Markdown table row
 */
function formatTableRow(key, value) {
  if (!value && value !== 0 && value !== false) return '';
  return `| ${key} | ${String(value).replace(/\|/g, '\\|')} |`;
}

/**
 * Format a section with heading and fenced code block
 * @param {string} heading - Section heading
 * @param {string} content - Section content
 * @param {string} language - Code fence language
 * @returns {string} Formatted section
 */
function formatSection(heading, content, language = '') {
  if (!content || !content.trim()) return '';
  return `## ${heading}\n\n\`\`\`${language}\n${content.trim()}\n\`\`\`\n`;
}

/**
 * Read extra files specified in --include
 * @param {string[]} includePatterns - Array of file paths/globs
 * @param {string} cwd - Current working directory
 * @returns {Object<string, string>} Map of file path -> content
 */
export function readExtraFiles(includePatterns, cwd) {
  const files = {};

  for (const pattern of includePatterns) {
    // Simple glob support: just check if file exists
    const filePath = resolve(cwd, pattern);
    if (existsSync(filePath)) {
      try {
        const content = readFileSync(filePath, 'utf-8');
        files[pattern] = content;
      } catch {
        // Ignore read errors
      }
    } else {
      // Try to find with simple glob matching (just * and **)
      // For simplicity, we only support exact paths in this version
    }
  }

  return files;
}

/**
 * Build the complete Markdown debugging prompt
 * @param {Object} params - Formatting parameters
 * @returns {string} Complete Markdown output
 */
export function buildMarkdown({
  commandResult,
  gitContext,
  envContext,
  redactedCount,
  redactEnabled,
  maxLines,
  includePatterns,
  cwd,
  extraFiles: providedExtraFiles = null
}) {
  const sections = [];
  const timestamp = new Date().toISOString();

  // ===== HEADER =====
  sections.push('# errpack Debugging Bundle');
  sections.push('');
  sections.push(`Generated: ${timestamp}`);
  sections.push(`Working Directory: ${cwd}`);
  sections.push('');

  // ===== SYSTEM METADATA TABLE =====
  const metaRows = [];

  // OS info
  if (envContext.os) {
    metaRows.push(formatTableRow('OS Platform', envContext.os.platform));
    metaRows.push(formatTableRow('OS Arch', envContext.os.arch));
    metaRows.push(formatTableRow('OS Release', envContext.os.release));
    metaRows.push(formatTableRow('CPU Cores', envContext.os.cpus));
  }

  // Node.js
  if (envContext.node) {
    metaRows.push(formatTableRow('Node.js', envContext.node.version));
  }

  // Shell
  if (envContext.shell) {
    metaRows.push(formatTableRow('Shell', envContext.shell));
  }

  // Git info
  if (gitContext.isGitRepo) {
    if (gitContext.branch) {
      metaRows.push(formatTableRow('Git Branch', gitContext.branch));
    }
    if (gitContext.latestCommit) {
      metaRows.push(formatTableRow('Latest Commit', `${gitContext.latestCommit.hash} - ${gitContext.latestCommit.message}`));
    }
  } else {
    metaRows.push(formatTableRow('Git', 'Not a git repository' + (gitContext.error ? ` (${gitContext.error})` : '')));
  }

  // Command info
  if (commandResult) {
    metaRows.push(formatTableRow('Command', commandResult.command));
    metaRows.push(formatTableRow('Exit Code', commandResult.exitCode));
    if (commandResult.signal) {
      metaRows.push(formatTableRow('Signal', commandResult.signal));
    }
    metaRows.push(formatTableRow('Duration', `${commandResult.durationMs} ms`));
  }

  // Redaction info
  if (redactEnabled) {
    metaRows.push(formatTableRow('Secrets Redacted', redactedCount > 0 ? `🔒 ${redactedCount} potential secret(s)` : 'None detected'));
  } else {
    metaRows.push(formatTableRow('Secrets Redacted', '⚠️ DISABLED (--no-redact)'));
  }

  if (metaRows.length > 0) {
    sections.push('## System Metadata');
    sections.push('');
    sections.push('| Property | Value |');
    sections.push('|----------|-------|');
    sections.push(...metaRows);
    sections.push('');
  }

  // ===== COMMAND OUTPUT =====
  if (commandResult && commandResult.combinedOutput) {
    const truncatedOutput = truncateLines(commandResult.combinedOutput, maxLines);
    sections.push(formatSection('Command Output', truncatedOutput, 'bash'));
  }

  // ===== GIT STATUS =====
  if (gitContext.isGitRepo && gitContext.status) {
    sections.push(formatSection('Git Status (--short)', gitContext.status, 'text'));
  }

  // ===== GIT DIFF =====
  if (gitContext.isGitRepo) {
    if (gitContext.diffBase) {
      const truncatedDiff = truncateLines(gitContext.diffBase, maxLines);
      if (truncatedDiff.trim()) {
        sections.push(formatSection('Git Diff (vs base)', truncatedDiff, 'diff'));
      }
    } else {
      if (gitContext.stagedDiff && gitContext.stagedDiff.trim()) {
        const truncatedStaged = truncateLines(gitContext.stagedDiff, maxLines);
        sections.push(formatSection('Git Diff (--cached / staged)', truncatedStaged, 'diff'));
      }
      if (gitContext.diff && gitContext.diff.trim()) {
        const truncatedUnstaged = truncateLines(gitContext.diff, maxLines);
        sections.push(formatSection('Git Diff (unstaged)', truncatedUnstaged, 'diff'));
      }
    }
  }

  // ===== PROJECT MANIFESTS =====
  if (envContext.manifests) {
    const manifests = envContext.manifests;

    if (manifests.packageJson) {
      const pkgContent = JSON.stringify(manifests.packageJson, null, 2);
      const truncated = truncateLines(pkgContent, maxLines);
      sections.push(formatSection('package.json', truncated, 'json'));
    }

    if (manifests.requirementsTxt) {
      const truncated = truncateLines(manifests.requirementsTxt, maxLines);
      sections.push(formatSection('requirements.txt', truncated, 'text'));
    }

    if (manifests.pyprojectToml) {
      const truncated = truncateLines(manifests.pyprojectToml, maxLines);
      sections.push(formatSection('pyproject.toml', truncated, 'toml'));
    }

    if (manifests.cargoToml) {
      const truncated = truncateLines(manifests.cargoToml, maxLines);
      sections.push(formatSection('Cargo.toml', truncated, 'toml'));
    }

    if (manifests.goMod) {
      const truncated = truncateLines(manifests.goMod, maxLines);
      sections.push(formatSection('go.mod', truncated, 'text'));
    }

    if (manifests.composerJson) {
      const composerContent = JSON.stringify(manifests.composerJson, null, 2);
      const truncated = truncateLines(composerContent, maxLines);
      sections.push(formatSection('composer.json', truncated, 'json'));
    }
  }

  // ===== EXTRA INCLUDED FILES =====
  if (includePatterns && includePatterns.length > 0) {
    const extraFiles = providedExtraFiles ?? readExtraFiles(includePatterns, cwd);
    for (const [path, content] of Object.entries(extraFiles)) {
      const truncated = truncateLines(content, maxLines);
      // Determine language from extension
      const ext = basename(path).split('.').pop()?.toLowerCase() || '';
      const langMap = {
        'json': 'json', 'ts': 'typescript', 'js': 'javascript',
        'tsx': 'typescript', 'jsx': 'javascript', 'toml': 'toml',
        'yaml': 'yaml', 'yml': 'yaml', 'md': 'markdown',
        'css': 'css', 'scss': 'scss', 'html': 'html',
        'sh': 'bash', 'bash': 'bash', 'zsh': 'bash',
        'py': 'python', 'rs': 'rust', 'go': 'go',
        'java': 'java', 'kt': 'kotlin', 'cs': 'csharp',
        'cpp': 'cpp', 'c': 'c', 'h': 'c', 'hpp': 'cpp'
      };
      const language = langMap[ext] || '';
      sections.push(formatSection(`Included: ${path}`, truncated, language));
    }
  }

  // ===== CLOSING INSTRUCTION =====
  sections.push('---');
  sections.push('');
  sections.push('## Instructions for AI Assistant');
  sections.push('');
  sections.push('Please analyze the above debugging bundle and:');
  sections.push('1. **Identify the root cause** of the error/failure based on the command output, git diff, and project context.');
  sections.push('2. **Provide the exact fix** - show the specific code changes needed (file paths, line numbers, corrected code).');
  sections.push('3. **Explain the reasoning** briefly so the fix is understandable and maintainable.');
  sections.push('');
  sections.push('Focus on actionable, precise solutions. If multiple issues exist, prioritize the blocker.');

  return sections.join('\n');
}