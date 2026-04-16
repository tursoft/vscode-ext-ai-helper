import fetch from 'node-fetch';
import { Account } from '../types';
import { EmailService } from './emailService';
import { LogService } from './logService';

interface CookieEntry {
  name: string;
  value: string;
  domain: string;
  path: string;
  expires?: number;
  httpOnly: boolean;
  secure: boolean;
}

export class ClaudeAuthService {
  private emailService: EmailService;

  constructor() {
    this.emailService = new EmailService();
  }

  buildCookieHeader(cookiesJson: string): string {
    try {
      const cookies: CookieEntry[] = JSON.parse(cookiesJson);
      return cookies
        .filter(c => !c.expires || c.expires > Date.now() / 1000)
        .map(c => `${c.name}=${c.value}`)
        .join('; ');
    } catch {
      return '';
    }
  }

  parseCookies(setCookieHeaders: string[], domain: string): CookieEntry[] {
    const cookies: CookieEntry[] = [];
    for (const header of setCookieHeaders) {
      const parts = header.split(';').map(p => p.trim());
      const eqIdx = parts[0].indexOf('=');
      if (eqIdx === -1) continue;
      const name = parts[0].substring(0, eqIdx).trim();
      const value = parts[0].substring(eqIdx + 1).trim();
      let expires: number | undefined;
      let path = '/';
      let httpOnly = false;
      let secure = false;
      for (let i = 1; i < parts.length; i++) {
        const lp = parts[i].toLowerCase();
        if (lp.startsWith('expires=')) {
          expires = Math.floor(new Date(parts[i].substring(8)).getTime() / 1000);
        } else if (lp.startsWith('max-age=')) {
          expires = Math.floor(Date.now() / 1000) + parseInt(lp.substring(8), 10);
        } else if (lp.startsWith('path=')) {
          path = parts[i].substring(5);
        } else if (lp === 'httponly') {
          httpOnly = true;
        } else if (lp === 'secure') {
          secure = true;
        }
      }
      cookies.push({ name, value, domain, path, expires, httpOnly, secure });
    }
    return cookies;
  }

  mergeCookies(existing: CookieEntry[], incoming: CookieEntry[]): CookieEntry[] {
    const map = new Map<string, CookieEntry>();
    for (const c of existing) map.set(`${c.name}@${c.domain}`, c);
    for (const c of incoming) map.set(`${c.name}@${c.domain}`, c);
    return Array.from(map.values());
  }

  async requestMagicLink(
    email: string,
    log: LogService,
    accountId?: string,
    accountName?: string
  ): Promise<boolean> {
    const endpoints = [
      'https://claude.ai/api/auth/send_magic_link',
      'https://claude.ai/api/auth/magic_link',
    ];

    for (const url of endpoints) {
      log.nav(url, { method: 'POST' }, { accountId, accountName });
      const t0 = Date.now();
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
            Referer: 'https://claude.ai/login',
            Origin: 'https://claude.ai',
          },
          body: JSON.stringify({ email, redirect_url: 'https://claude.ai/' }),
        });
        const dur = Date.now() - t0;
        log.nav(url, {
          method: 'POST',
          status: res.status,
          statusText: res.statusText,
          durationMs: dur,
        }, { accountId, accountName });

        if (res.ok || res.status === 200 || res.status === 204) {
          log.success('auth', `Magic link request accepted (${res.status})`, { accountId, accountName });
          return true;
        }
        log.warn('auth', `Magic link endpoint returned ${res.status} — trying next`, { accountId, accountName });
      } catch (err) {
        log.warn('auth', `Request to ${url} failed: ${err instanceof Error ? err.message : String(err)}`, { accountId, accountName });
      }
    }
    log.warn('auth', 'Magic link request to all endpoints failed — email may still be sent via web session', { accountId, accountName });
    return false;
  }

  async followMagicLink(
    magicLinkUrl: string,
    log: LogService,
    accountId?: string,
    accountName?: string
  ): Promise<CookieEntry[] | null> {
    const allCookies: CookieEntry[] = [];
    let currentUrl = magicLinkUrl;

    log.info('browser', `Following magic link chain...`, { accountId, accountName });

    for (let hop = 0; hop < 10; hop++) {
      const t0 = Date.now();
      log.nav(currentUrl, { method: 'GET', cookiesSent: allCookies.length }, { accountId, accountName });

      try {
        const res = await fetch(currentUrl, {
          method: 'GET',
          redirect: 'manual',
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            Cookie: this.buildCookieHeader(JSON.stringify(allCookies)),
          },
        });
        const dur = Date.now() - t0;

        const setCookieHeaders: string[] = res.headers.raw()['set-cookie'] ?? [];
        const domain = new URL(currentUrl).hostname;
        const newCookies = this.parseCookies(setCookieHeaders, domain);
        const cookieNames = newCookies.map(c => c.name);

        log.nav(currentUrl, {
          method: 'GET',
          status: res.status,
          statusText: res.statusText,
          durationMs: dur,
          cookiesSet: cookieNames,
          cookiesSent: allCookies.length,
          ...(res.status >= 300 && res.status < 400 ? { redirectTo: res.headers.get('location') ?? undefined } : {}),
        }, { accountId, accountName });

        if (newCookies.length > 0) {
          log.debug('browser', `Set ${newCookies.length} cookie(s): ${cookieNames.join(', ')}`, { accountId, accountName });
          allCookies.push(...newCookies);
        }

        if (res.status >= 300 && res.status < 400) {
          const location = res.headers.get('location');
          if (!location) break;
          currentUrl = location.startsWith('http') ? location : new URL(location, currentUrl).toString();
          log.info('browser', `Redirect → ${currentUrl}`, { accountId, accountName });
        } else {
          log.success('browser', `Final destination reached (${res.status}) with ${allCookies.length} cookies`, { accountId, accountName });
          break;
        }
      } catch (err) {
        log.error('browser', `Navigation failed: ${err instanceof Error ? err.message : String(err)}`, { accountId, accountName });
        return null;
      }
    }

    return allCookies.length > 0 ? allCookies : null;
  }

  async authenticate(
    account: Account,
    log: LogService,
    onStatus?: (status: string) => void
  ): Promise<string | null> {
    if (!account.emailConfig) {
      throw new Error('No email config provided for account');
    }

    const ctx = { accountId: account.id, accountName: account.name };

    log.info('auth', `Starting authentication for ${account.email}`, ctx);
    onStatus?.('Sending magic link request...');

    await this.requestMagicLink(account.email, log, account.id, account.name);
    onStatus?.('Magic link request sent — checking inbox...');

    log.info('email', `Connecting to IMAP: ${account.emailConfig.imapHost}:${account.emailConfig.imapPort} (TLS: ${account.emailConfig.imapTls})`, ctx);
    log.info('email', `Polling inbox for Anthropic magic link email...`, ctx);
    onStatus?.('Polling inbox for magic link email...');

    const result = await this.emailService.pollForMagicLink(
      account.emailConfig,
      12,
      5000,
      log,
      account.id,
      account.name
    );

    if (!result) {
      log.error('email', 'No magic link found after polling inbox', ctx);
      throw new Error('No magic link found in inbox after 1 minute. Check your IMAP config.');
    }

    log.success('email', `Magic link found (received ${result.foundAt.toLocaleTimeString()})`, ctx);
    log.debug('email', `Magic link URL: ${result.url}`, ctx);
    onStatus?.('Magic link found — authenticating...');

    const cookies = await this.followMagicLink(result.url, log, account.id, account.name);

    if (!cookies || cookies.length === 0) {
      log.error('auth', 'No session cookies extracted from magic link flow', ctx);
      throw new Error('Failed to extract session cookies from magic link.');
    }

    log.success('auth', `Authentication successful — ${cookies.length} session cookies stored`, ctx);
    onStatus?.('Authentication successful!');
    return JSON.stringify(cookies);
  }

  async isSessionValid(cookiesJson: string, log?: LogService, ctx?: { accountId?: string; accountName?: string }): Promise<boolean> {
    if (!cookiesJson) return false;
    const url = 'https://claude.ai/api/account';
    const t0 = Date.now();
    log?.nav(url, { method: 'GET', cookiesSent: JSON.parse(cookiesJson).length }, ctx);
    try {
      const cookieHeader = this.buildCookieHeader(cookiesJson);
      const res = await fetch(url, {
        headers: {
          Cookie: cookieHeader,
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
        },
      });
      log?.nav(url, { method: 'GET', status: res.status, statusText: res.statusText, durationMs: Date.now() - t0 }, ctx);
      return res.status === 200;
    } catch (err) {
      log?.error('auth', `Session check failed: ${err instanceof Error ? err.message : String(err)}`, ctx);
      return false;
    }
  }
}
