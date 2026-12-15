/**
 * Cross-platform zero-dependency clipboard utility for errpack.
 * Supports Windows (clip/PowerShell), macOS (pbcopy), Linux (wl-copy/xclip/xsel).
 */

import { spawnSync } from 'node:child_process';
import { platform } from 'node:os';
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

/**
 * Copy text to clipboard using platform-specific method
 * @param {string} text - Text to copy
 * @returns {{success: boolean, message: string, fallbackPath?: string}}
 */
export function copyToClipboard(text) {
  const currentPlatform = platform();

  // Windows: try clip first, then PowerShell Set-Clipboard for better Unicode support
  if (currentPlatform === 'win32') {
    // Try clip.exe (built-in, but can have codepage issues)
    let result = spawnSync('cmd.exe', ['/c', 'clip'], {
      input: text,
      encoding: 'utf-8',
      windowsHide: true
    });

    if (result.status === 0) {
      return { success: true, message: 'Copied to clipboard (via clip.exe)' };
    }

    // Fallback: PowerShell Set-Clipboard (better Unicode/emoji support)
    result = spawnSync('powershell.exe', ['-NoProfile', '-Command', 'Set-Clipboard -Value $input'], {
      input: text,
      encoding: 'utf-8',
      windowsHide: true
    });

    if (result.status === 0) {
      return { success: true, message: 'Copied to clipboard (via PowerShell Set-Clipboard)' };
    }

    return { success: false, message: 'Failed to copy to clipboard on Windows' };
  }

  // macOS: pbcopy
  if (currentPlatform === 'darwin') {
    const result = spawnSync('pbcopy', [], {
      input: text,
      encoding: 'utf-8'
    });

    if (result.status === 0) {
      return { success: true, message: 'Copied to clipboard (via pbcopy)' };
    }

    return { success: false, message: 'Failed to copy to clipboard (pbcopy failed)' };
  }

  // Linux: try wl-copy (Wayland), then xclip, then xsel
  if (currentPlatform === 'linux') {
    // Try wl-copy (Wayland)
    let result = spawnSync('wl-copy', [], {
      input: text,
      encoding: 'utf-8'
    });

    if (result.status === 0) {
      return { success: true, message: 'Copied to clipboard (via wl-copy)' };
    }

    // Try xclip -selection clipboard
    result = spawnSync('xclip', ['-selection', 'clipboard'], {
      input: text,
      encoding: 'utf-8'
    });

    if (result.status === 0) {
      return { success: true, message: 'Copied to clipboard (via xclip)' };
    }

    // Try xsel --clipboard --input
    result = spawnSync('xsel', ['--clipboard', '--input'], {
      input: text,
      encoding: 'utf-8'
    });

    if (result.status === 0) {
      return { success: true, message: 'Copied to clipboard (via xsel)' };
    }

    return { success: false, message: 'No clipboard utility found (tried wl-copy, xclip, xsel)' };
  }

  // Unknown platform
  return { success: false, message: `Unsupported platform: ${currentPlatform}` };
}

/**
 * Copy text to clipboard with automatic fallback to file
 * @param {string} text - Text to copy
 * @param {string} cwd - Working directory for fallback file
 * @returns {{success: boolean, message: string, fallbackPath?: string}}
 */
export function copyWithFallback(text, cwd) {
  const result = copyToClipboard(text);

  if (result.success) {
    return result;
  }

  // Fallback: write to file
  const fallbackPath = resolve(cwd, 'errpack-output.md');
  try {
    writeFileSync(fallbackPath, text, 'utf-8');
    return {
      success: false,
      message: `${result.message}. Output written to ${fallbackPath}`,
      fallbackPath
    };
  } catch (error) {
    return {
      success: false,
      message: `${result.message}. Failed to write fallback file: ${error.message}`
    };
  }
}