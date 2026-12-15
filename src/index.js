/**
 * Main orchestrator for errpack.
 * Coordinates git inspection, dependency detection, command execution,
 * secret redaction, Markdown formatting, and clipboard/stdout output.
 */

function getCwd() {
  return process.cwd();
}
import { collectGitContext } from './git.js';
import { collectEnvContext } from './env-detect.js';
import { runCommand } from './runner.js';
import { redactAllSections } from './redact.js';
import { buildMarkdown, readExtraFiles } from './formatter.js';
import { copyWithFallback } from './clipboard.js';

/**
 * Main entry point for errpack CLI
 * @param {Object} options - Parsed CLI options
 * @returns {Promise<{exitCode: number, markdown: string}>}
 */
export async function runErrpack(options) {
  const cwd = getCwd();
  let commandResult = null;

  // 1. Run command if --cmd provided
  if (options.cmd) {
    commandResult = runCommand(options.cmd, cwd);
  }

  // 2. Collect git context
  let gitContext = collectGitContext(cwd, options.diffBase);

  // 3. Collect environment context
  let envContext = collectEnvContext(cwd);

  // 4. Prepare sections for redaction
  const sections = {};

  if (commandResult) {
    sections.commandOutput = commandResult.combinedOutput;
    sections.commandString = commandResult.command;
  }

  if (gitContext.isGitRepo) {
    if (gitContext.status) sections.gitStatus = gitContext.status;
    if (gitContext.diff) sections.gitDiff = gitContext.diff;
    if (gitContext.stagedDiff) sections.gitStagedDiff = gitContext.stagedDiff;
    if (gitContext.diffBase) sections.gitDiffBase = gitContext.diffBase;
  }

  // Add manifest files
  if (envContext.manifests) {
    if (envContext.manifests.packageJson) {
      sections.packageJson = JSON.stringify(envContext.manifests.packageJson, null, 2);
    }
    if (envContext.manifests.requirementsTxt) sections.requirementsTxt = envContext.manifests.requirementsTxt;
    if (envContext.manifests.pyprojectToml) sections.pyprojectToml = envContext.manifests.pyprojectToml;
    if (envContext.manifests.cargoToml) sections.cargoToml = envContext.manifests.cargoToml;
    if (envContext.manifests.goMod) sections.goMod = envContext.manifests.goMod;
    if (envContext.manifests.composerJson) {
      sections.composerJson = JSON.stringify(envContext.manifests.composerJson, null, 2);
    }
  }

  // Include extra files in redaction scope
  let extraFiles = null;
  if (options.include && options.include.length > 0) {
    extraFiles = readExtraFiles(options.include, cwd);
    for (const [path, content] of Object.entries(extraFiles)) {
      sections[`include:${path}`] = content;
    }
  }

  // 5. Apply redaction if enabled
  let redactedCount = 0;
  let redactedSections = sections;

  if (options.redact) {
    const result = redactAllSections(sections, cwd);
    redactedSections = result.sections;
    redactedCount = result.totalCount;

    // Write redacted text back into the objects buildMarkdown reads from
    if (commandResult && redactedSections.commandOutput !== undefined) {
      commandResult = { ...commandResult, combinedOutput: redactedSections.commandOutput };
    }
    if (commandResult && redactedSections.commandString !== undefined) {
      commandResult = { ...commandResult, command: redactedSections.commandString };
    }
    gitContext = { ...gitContext };
    if (redactedSections.gitStatus !== undefined) gitContext.status = redactedSections.gitStatus;
    if (redactedSections.gitDiff !== undefined) gitContext.diff = redactedSections.gitDiff;
    if (redactedSections.gitStagedDiff !== undefined) gitContext.stagedDiff = redactedSections.gitStagedDiff;
    if (redactedSections.gitDiffBase !== undefined) gitContext.diffBase = redactedSections.gitDiffBase;

    envContext = { ...envContext, manifests: { ...envContext.manifests } };
    const tryParse = (s) => { try { return JSON.parse(s); } catch { return s; } };
    if (redactedSections.packageJson !== undefined) envContext.manifests.packageJson = tryParse(redactedSections.packageJson);
    if (redactedSections.composerJson !== undefined) envContext.manifests.composerJson = tryParse(redactedSections.composerJson);
    if (redactedSections.requirementsTxt !== undefined) envContext.manifests.requirementsTxt = redactedSections.requirementsTxt;
    if (redactedSections.pyprojectToml !== undefined) envContext.manifests.pyprojectToml = redactedSections.pyprojectToml;
    if (redactedSections.cargoToml !== undefined) envContext.manifests.cargoToml = redactedSections.cargoToml;
    if (redactedSections.goMod !== undefined) envContext.manifests.goMod = redactedSections.goMod;

    if (extraFiles) {
      const redactedExtra = {};
      for (const path of Object.keys(extraFiles)) {
        redactedExtra[path] = redactedSections[`include:${path}`] ?? extraFiles[path];
      }
      extraFiles = redactedExtra;
    }
  }

  // 6. Build Markdown
  const markdown = buildMarkdown({
    commandResult,
    gitContext,
    envContext,
    redactedCount,
    redactEnabled: options.redact,
    maxLines: options.maxLines,
    includePatterns: options.include,
    cwd,
    extraFiles
  });

  // 7. Handle output
  let exitCode = 0;

  if (options.stdout) {
    console.log(markdown);
  }

  if (options.out) {
    try {
      const { writeFileSync } = await import('node:fs');
      const { resolve } = await import('node:path');
      writeFileSync(resolve(cwd, options.out), markdown, 'utf-8');
      if (!options.stdout) {
        console.log(`Output written to ${options.out}`);
      }
    } catch (error) {
      console.error(`Failed to write output file: ${error.message}`);
      exitCode = 1;
    }
  }

  // 8. Copy to clipboard if not printing to stdout or writing to file exclusively
  // Default behavior: copy to clipboard if no --stdout and no --out
  const shouldCopyToClipboard = !options.stdout && !options.out;
  if (shouldCopyToClipboard) {
    const clipboardResult = copyWithFallback(markdown, cwd);
    if (clipboardResult.success) {
      console.log(clipboardResult.message);
      if (redactedCount > 0) {
        console.log(`🔒 Redacted ${redactedCount} potential secret(s)`);
      }
    } else {
      console.warn(clipboardResult.message);
      if (clipboardResult.fallbackPath) {
        console.log(`Fallback: ${clipboardResult.fallbackPath}`);
      }
      exitCode = 1;
    }
  } else if (options.redact && redactedCount > 0) {
    // Still show redaction count even when using --stdout or --out
    console.log(`🔒 Redacted ${redactedCount} potential secret(s)`);
  }

  // If command was run and failed, propagate its exit code (unless we already have an error)
  if (commandResult && commandResult.exitCode !== 0 && exitCode === 0) {
    exitCode = commandResult.exitCode;
  }

  return { exitCode, markdown };
}