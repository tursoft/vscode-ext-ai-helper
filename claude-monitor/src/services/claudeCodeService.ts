import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { Account } from '../types';
import { LogService } from './logService';

/**
 * Claude Code stores its authentication in ~/.claude/
 *
 * Known file candidates (format varies by version):
 *   ~/.claude/.credentials.json   — OAuth / API token store
 *   ~/.claude/credentials.json
 *   ~/.claude/auth.json
 *   ~/.claude/settings.json       — may contain email/accountId
 *
 * The VS Code extension (anthropic.claude-code) also uses VS Code
 * SecretStorage, but that is inaccessible from a separate extension.
 * We therefore target the file-based store only.
 */

const CLAUDE_DIR = path.join(os.homedir(), '.claude');

const CREDENTIAL_FILES = [
  '.credentials.json',
  'credentials.json',
  'auth.json',
  '.auth.json',
];

const SETTINGS_FILES = [
  'settings.json',
  '.settings.json',
];

export interface ClaudeCodeInfo {
  /** Email of the account currently signed in to Claude Code, if detectable */
  email?: string;
  /** Raw account/user id found in credential files */
  accountId?: string;
  /** Which file the info was read from */
  sourceFile?: string;
  /** Whether Claude Code appears to be installed / configured */
  isInstalled: boolean;
}

export interface SwitchResult {
  success: boolean;
  message: string;
  backupPath?: string;
}

export class ClaudeCodeService {

  // ── Detection ──────────────────────────────────────────────────────────────

  detectCurrentAccount(log?: LogService): ClaudeCodeInfo {
    log?.info('system', `Scanning ${CLAUDE_DIR} for Claude Code credentials...`);

    if (!fs.existsSync(CLAUDE_DIR)) {
      log?.debug('system', `~/.claude directory not found — Claude Code may not be installed`);
      return { isInstalled: false };
    }

    log?.success('system', `~/.claude directory found`);

    // 1. Try credential files first
    for (const fname of CREDENTIAL_FILES) {
      const fpath = path.join(CLAUDE_DIR, fname);
      if (!fs.existsSync(fpath)) continue;
      log?.debug('system', `Found credentials file: ${fpath}`);
      const result = this.parseCredentialFile(fpath, log);
      if (result.email || result.accountId) {
        return { ...result, isInstalled: true, sourceFile: fpath };
      }
    }

    // 2. Try settings files (often contain email for display purposes)
    for (const fname of SETTINGS_FILES) {
      const fpath = path.join(CLAUDE_DIR, fname);
      if (!fs.existsSync(fpath)) continue;
      log?.debug('system', `Found settings file: ${fpath}`);
      const result = this.parseSettingsFile(fpath, log);
      if (result.email || result.accountId) {
        return { ...result, isInstalled: true, sourceFile: fpath };
      }
    }

    // 3. Scan any JSON files for email-like fields
    log?.debug('system', `Standard files not found — scanning all JSON files in ~/.claude/`);
    const scanResult = this.scanDirectory(CLAUDE_DIR, log);
    if (scanResult.email || scanResult.accountId) {
      return { ...scanResult, isInstalled: true };
    }

    // Claude Code is installed (dir exists) but no email found
    log?.info('system', `Claude Code directory exists but current account email could not be determined`);
    return { isInstalled: true };
  }

  private parseCredentialFile(fpath: string, log?: LogService): Partial<ClaudeCodeInfo> {
    try {
      const raw = fs.readFileSync(fpath, 'utf-8');
      const data = JSON.parse(raw) as Record<string, unknown>;
      return this.extractFromObject(data);
    } catch (e) {
      log?.warn('system', `Could not parse ${path.basename(fpath)}: ${e instanceof Error ? e.message : String(e)}`);
      return {};
    }
  }

  private parseSettingsFile(fpath: string, log?: LogService): Partial<ClaudeCodeInfo> {
    try {
      const raw = fs.readFileSync(fpath, 'utf-8');
      const data = JSON.parse(raw) as Record<string, unknown>;
      return this.extractFromObject(data);
    } catch (e) {
      log?.warn('system', `Could not parse ${path.basename(fpath)}: ${e instanceof Error ? e.message : String(e)}`);
      return {};
    }
  }

  private scanDirectory(dir: string, log?: LogService): Partial<ClaudeCodeInfo> {
    try {
      const files = fs.readdirSync(dir).filter(f => f.endsWith('.json'));
      for (const fname of files) {
        const fpath = path.join(dir, fname);
        try {
          const data = JSON.parse(fs.readFileSync(fpath, 'utf-8')) as Record<string, unknown>;
          const result = this.extractFromObject(data);
          if (result.email || result.accountId) {
            log?.info('system', `Found account info in ${fname}`);
            return { ...result, sourceFile: fpath };
          }
        } catch { /* skip unparseable */ }
      }
    } catch (e) {
      log?.warn('system', `Directory scan failed: ${e instanceof Error ? e.message : String(e)}`);
    }
    return {};
  }

  /**
   * Walk a parsed JSON object looking for email / accountId fields.
   * Handles flat objects and one level of nesting (e.g. { user: { email } }).
   */
  private extractFromObject(obj: Record<string, unknown>): Partial<ClaudeCodeInfo> {
    const emailKeys = ['email', 'userEmail', 'user_email', 'login', 'username'];
    const accountKeys = ['accountId', 'account_id', 'userId', 'user_id', 'sub', 'id'];

    const findIn = (o: Record<string, unknown>): Partial<ClaudeCodeInfo> => {
      let email: string | undefined;
      let accountId: string | undefined;

      for (const key of emailKeys) {
        if (typeof o[key] === 'string' && (o[key] as string).includes('@')) {
          email = o[key] as string;
          break;
        }
      }
      for (const key of accountKeys) {
        if (typeof o[key] === 'string') {
          accountId = o[key] as string;
          break;
        }
      }
      return { email, accountId };
    };

    // Try flat
    const flat = findIn(obj);
    if (flat.email) return flat;

    // Try one level deep
    for (const val of Object.values(obj)) {
      if (val && typeof val === 'object' && !Array.isArray(val)) {
        const nested = findIn(val as Record<string, unknown>);
        if (nested.email) return nested;
      }
    }

    // Try array of accounts
    for (const val of Object.values(obj)) {
      if (Array.isArray(val)) {
        for (const item of val) {
          if (item && typeof item === 'object') {
            const nested = findIn(item as Record<string, unknown>);
            if (nested.email) return nested;
          }
        }
      }
    }

    return flat;
  }

  // ── Matching ────────────────────────────────────────────────────────────────

  /**
   * Find which of our stored accounts matches the current Claude Code account.
   */
  findMatchingAccount(accounts: Account[], ccInfo: ClaudeCodeInfo): Account | undefined {
    if (!ccInfo.email) return undefined;
    const needle = ccInfo.email.toLowerCase().trim();
    return accounts.find(a => a.email.toLowerCase().trim() === needle);
  }

  // ── Switching ───────────────────────────────────────────────────────────────

  /**
   * Attempt to switch Claude Code's active account by writing session data
   * to the credential files it reads.
   *
   * IMPORTANT: Claude Code uses OAuth tokens; we store claude.ai session cookies.
   * If the credential file stores a session token we can inject, we do so.
   * Otherwise we return partial success and guide the user.
   */
  switchToAccount(account: Account, log?: LogService): SwitchResult {
    const ctx = { accountId: account.id, accountName: account.name };
    log?.info('system', `Attempting to switch Claude Code to "${account.name}" (${account.email})`, ctx);

    if (!account.sessionCookies) {
      return { success: false, message: 'No session cookies stored for this account. Authenticate first.' };
    }

    if (!fs.existsSync(CLAUDE_DIR)) {
      return { success: false, message: '~/.claude directory not found. Is Claude Code installed?' };
    }

    // Try to find the credential file to update
    const credFile = this.findWritableCredFile(log);

    if (!credFile) {
      // No known credential file — write a new one with session info
      return this.writeNewCredFile(account, log);
    }

    return this.updateCredFile(credFile, account, log);
  }

  private findWritableCredFile(log?: LogService): string | null {
    for (const fname of CREDENTIAL_FILES) {
      const fpath = path.join(CLAUDE_DIR, fname);
      if (fs.existsSync(fpath)) {
        log?.debug('system', `Found writable credential file: ${fpath}`);
        return fpath;
      }
    }
    return null;
  }

  private updateCredFile(fpath: string, account: Account, log?: LogService): SwitchResult {
    const ctx = { accountId: account.id, accountName: account.name };
    const backupPath = fpath + '.backup.' + Date.now();

    try {
      // Backup original
      fs.copyFileSync(fpath, backupPath);
      log?.info('system', `Backed up original credentials to ${path.basename(backupPath)}`, ctx);

      const existing = JSON.parse(fs.readFileSync(fpath, 'utf-8')) as Record<string, unknown>;
      const cookies: Array<{ name: string; value: string }> = JSON.parse(account.sessionCookies!);

      // Try to find the session token field and inject
      const sessionCookie = cookies.find(c =>
        ['sessionKey', 'session_key', '__Secure-next-auth.session-token', 'next-auth.session-token', 'claude_session', 'session'].some(n => c.name === n)
      );

      const updated: Record<string, unknown> = {
        ...existing,
        email: account.email,
        userEmail: account.email,
        claudeMonitorSwitchedAt: new Date().toISOString(),
        claudeMonitorAccount: account.name,
      };

      if (sessionCookie) {
        updated.sessionToken = sessionCookie.value;
        updated.session_token = sessionCookie.value;
        log?.info('system', `Injecting session token (cookie: ${sessionCookie.name})`, ctx);
      } else {
        // Store all cookies as a cookie string
        updated.sessionCookies = account.sessionCookies;
        log?.warn('system', `No specific session token cookie found — storing full cookie jar`, ctx);
      }

      fs.writeFileSync(fpath, JSON.stringify(updated, null, 2), 'utf-8');
      log?.success('system', `Credential file updated — restart Claude Code to apply`, ctx);

      return {
        success: true,
        message: `Credentials updated for ${account.email}. Restart Claude Code (reload VS Code window) to apply the switch.`,
        backupPath,
      };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      log?.error('system', `Failed to update credential file: ${msg}`, ctx);
      return { success: false, message: `Failed to write credentials: ${msg}` };
    }
  }

  private writeNewCredFile(account: Account, log?: LogService): SwitchResult {
    const ctx = { accountId: account.id, accountName: account.name };
    const fpath = path.join(CLAUDE_DIR, 'credentials.json');

    try {
      const cookies: Array<{ name: string; value: string }> = JSON.parse(account.sessionCookies!);
      const sessionCookie = cookies.find(c =>
        ['sessionKey', 'session_key', '__Secure-next-auth.session-token', 'next-auth.session-token'].some(n => c.name === n)
      );

      const payload: Record<string, unknown> = {
        email: account.email,
        userEmail: account.email,
        sessionCookies: account.sessionCookies,
        claudeMonitorSwitchedAt: new Date().toISOString(),
      };

      if (sessionCookie) {
        payload.sessionToken = sessionCookie.value;
      }

      fs.writeFileSync(fpath, JSON.stringify(payload, null, 2), 'utf-8');
      log?.success('system', `New credentials.json created for ${account.email}`, ctx);

      return {
        success: true,
        message: `Credentials written for ${account.email}. Reload VS Code window (Ctrl+Shift+P → "Developer: Reload Window") to apply.`,
      };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      log?.error('system', `Failed to write new credential file: ${msg}`, ctx);
      return { success: false, message: `Failed to write credentials: ${msg}` };
    }
  }

  getClaudeDir(): string { return CLAUDE_DIR; }
}
