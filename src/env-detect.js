/**
 * Environment & project detector for errpack.
 * Collects OS, Node.js, shell info and reads project manifest files.
 */

import { platform, arch, release, cpus, homedir } from 'node:os';
import { version as nodeVersion } from 'node:process';
import { readFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

/**
 * Get shell info
 * @returns {string} Shell name and version
 */
function getShellInfo() {
  const shell = process.env.SHELL || process.env.ComSpec || 'unknown';
  const shellName = shell.split(/[\\/]/).pop() || shell;
  return shellName;
}

/**
 * Safely read and parse JSON file
 * @param {string} filePath - Path to JSON file
 * @returns {Object|null} Parsed JSON or null
 */
function safeReadJson(filePath) {
  try {
    const content = readFileSync(filePath, 'utf-8');
    return JSON.parse(content);
  } catch {
    return null;
  }
}

/**
 * Safely read text file
 * @param {string} filePath - Path to text file
 * @returns {string|null} File content or null
 */
function safeReadText(filePath) {
  try {
    return readFileSync(filePath, 'utf-8');
  } catch {
    return null;
  }
}

/**
 * Parse package.json, preserving only relevant fields
 * @param {Object} pkg - Full package.json object
 * @returns {Object} Filtered package.json
 */
function filterPackageJson(pkg) {
  if (!pkg) return null;

  const relevantKeys = [
    'name', 'version', 'description', 'main', 'type', 'scripts',
    'dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies',
    'engines', 'browserslist', 'sideEffects', 'exports', 'imports',
    'workspaces', 'private', 'license', 'author', 'repository', 'bugs', 'homepage'
  ];

  const filtered = {};
  for (const key of relevantKeys) {
    if (pkg[key] !== undefined) {
      filtered[key] = pkg[key];
    }
  }
  return filtered;
}

/**
 * Detect and read project manifest files
 * @param {string} cwd - Current working directory
 * @returns {Object} Project manifests object
 */
function detectProjectManifests(cwd) {
  const manifests = {};

  // package.json
  const pkgPath = join(cwd, 'package.json');
  if (existsSync(pkgPath)) {
    const pkg = safeReadJson(pkgPath);
    manifests.packageJson = filterPackageJson(pkg);
  }

  // requirements.txt
  const reqPath = join(cwd, 'requirements.txt');
  if (existsSync(reqPath)) {
    manifests.requirementsTxt = safeReadText(reqPath);
  }

  // pyproject.toml
  const pyprojectPath = join(cwd, 'pyproject.toml');
  if (existsSync(pyprojectPath)) {
    manifests.pyprojectToml = safeReadText(pyprojectPath);
  }

  // Cargo.toml
  const cargoPath = join(cwd, 'Cargo.toml');
  if (existsSync(cargoPath)) {
    manifests.cargoToml = safeReadText(cargoPath);
  }

  // go.mod
  const goModPath = join(cwd, 'go.mod');
  if (existsSync(goModPath)) {
    manifests.goMod = safeReadText(goModPath);
  }

  // composer.json
  const composerPath = join(cwd, 'composer.json');
  if (existsSync(composerPath)) {
    const composer = safeReadJson(composerPath);
    manifests.composerJson = composer;
  }

  return manifests;
}

/**
 * Collect environment and project context
 * @param {string} cwd - Current working directory
 * @returns {Object} Environment context object
 */
export function collectEnvContext(cwd) {
  return {
    os: {
      platform: platform(),
      arch: arch(),
      release: release(),
      cpus: cpus().length,
      homedir: homedir()
    },
    node: {
      version: nodeVersion
    },
    shell: getShellInfo(),
    cwd: resolve(cwd),
    manifests: detectProjectManifests(cwd)
  };
}