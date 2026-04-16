import fetch from 'node-fetch';
import { CookieJar } from 'tough-cookie';
import { Account } from '../types';
import { EmailService } from './emailService';

// Minimal fetch wrapper that handles cookies manually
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

  /**
   * Build Cookie header string from stored cookies.
   */
  buildCookieHeader(cookiesJson: string): string {
    try {
      const cookies: CookieEntry[] = JSON.parse(cookiesJson);
      return cookies
        .filter((c) => {
          if (c.expires && c.expires < Date.now() / 1000) return false;
          return true;
        })
        .map((c) => `${c.name}=${c.value}`)
        .join('; ');
    } catch {
      return '';
    }
  }

  /**
   * Parse Set-Cookie headers into our cookie format.
   */
  parseCookies(setCookieHeaders: string[], domain: string): CookieEntry[] {
    const cookies: CookieEntry[] = [];
    for (const header of setCookieHeaders) {
      const parts = header.split(';').map((p) => p.trim());
      const [nameValue] = parts;
      const eqIdx = nameValue.indexOf('=');
      if (eqIdx === -1) continue;

      const name = nameValue.substring(0, eqIdx).trim();
      const value = nameValue.substring(eqIdx + 1).trim();

      let expires: number | undefined;
      let path = '/';
      let httpOnly = false;
      let secure = false;

      for (let i = 1; i < parts.length; i++) {
        const part = parts[i].toLowerCase();
        if (part.startsWith('expires=')) {
          const d = new Date(parts[i].substring(8));
          expires = Math.floor(d.getTime() / 1000);
        } else if (part.startsWith('max-age=')) {
          const age = parseInt(part.substring(8), 10);
          expires = Math.floor(Date.now() / 1000) + age;
        } else if (part.startsWith('path=')) {
          path = parts[i].substring(5);
        } else if (part === 'httponly') {
          httpOnly = true;
        } else if (part === 'secure') {
          secure = true;
        }
      }

      cookies.push({ name, value, domain, path, expires, httpOnly, secure });
    }
    return cookies;
  }

  /**
   * Merge new cookies into existing ones (replace by name+domain).
   */
  mergeCookies(existing: CookieEntry[], incoming: CookieEntry[]): CookieEntry[] {
    const map = new Map<string, CookieEntry>();
    for (const c of existing) map.set(`${c.name}@${c.domain}`, c);
    for (const c of incoming) map.set(`${c.name}@${c.domain}`, c);
    return Array.from(map.values());
  }

  /**
   * Step 1: Send magic link request to claude.ai.
   */
  async requestMagicLink(email: string): Promise<boolean> {
    const endpoints = [
      'https://claude.ai/api/auth/send_magic_link',
      'https://claude.ai/api/auth/magic_link',
    ];

    for (const url of endpoints) {
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
            Referer: 'https://claude.ai/login',
            Origin: 'https://claude.ai',
          },
          body: JSON.stringify({ email, redirect_url: 'https://claude.ai/' }),
        });

        if (res.ok || res.status === 200 || res.status === 204) {
          return true;
        }
      } catch {
        // try next endpoint
      }
    }
    return false;
  }

  /**
   * Step 2: Follow magic link and extract session cookies.
   */
  async followMagicLink(
    magicLinkUrl: string
  ): Promise<CookieEntry[] | null> {
    try {
      const allCookies: CookieEntry[] = [];
      let currentUrl = magicLinkUrl;

      // Follow up to 10 redirects manually to capture cookies
      for (let i = 0; i < 10; i++) {
        const res = await fetch(currentUrl, {
          method: 'GET',
          redirect: 'manual',
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
            Accept:
              'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          },
        });

        const setCookies = res.headers.raw()['set-cookie'] ?? [];
        const domain = new URL(currentUrl).hostname;
        const newCookies = this.parseCookies(setCookies, domain);
        allCookies.push(...newCookies);

        if (res.status >= 300 && res.status < 400) {
          const location = res.headers.get('location');
          if (!location) break;
          currentUrl = location.startsWith('http')
            ? location
            : new URL(location, currentUrl).toString();
        } else {
          break;
        }
      }

      if (allCookies.length > 0) {
        return allCookies;
      }
      return null;
    } catch (err) {
      console.error('[ClaudeAuthService] followMagicLink error:', err);
      return null;
    }
  }

  /**
   * Full authentication flow: send magic link → wait for email → follow link.
   * Returns serialized cookies on success, null on failure.
   */
  async authenticate(
    account: Account,
    onStatus?: (status: string) => void
  ): Promise<string | null> {
    if (!account.emailConfig) {
      throw new Error('No email config provided for account');
    }

    onStatus?.('Sending magic link request...');
    const sent = await this.requestMagicLink(account.email);
    if (!sent) {
      // Don't fail hard — the endpoint might not be publicly exposed
      // but the link may still be sent via the web UI
      onStatus?.('Magic link request sent (or will be retried)');
    } else {
      onStatus?.('Magic link email sent — checking inbox...');
    }

    onStatus?.('Polling inbox for magic link email...');
    const result = await this.emailService.pollForMagicLink(
      account.emailConfig,
      12,
      5000
    );

    if (!result) {
      throw new Error(
        'No magic link found in inbox after 1 minute. Please check your email config or trigger login manually.'
      );
    }

    onStatus?.('Magic link found — authenticating...');
    const cookies = await this.followMagicLink(result.url);

    if (!cookies || cookies.length === 0) {
      throw new Error('Failed to extract session cookies from magic link.');
    }

    onStatus?.('Authentication successful!');
    return JSON.stringify(cookies);
  }

  /**
   * Check if current cookies are still valid by hitting /api/account.
   */
  async isSessionValid(cookiesJson: string): Promise<boolean> {
    if (!cookiesJson) return false;
    try {
      const cookieHeader = this.buildCookieHeader(cookiesJson);
      const res = await fetch('https://claude.ai/api/account', {
        headers: {
          Cookie: cookieHeader,
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
        },
      });
      return res.status === 200;
    } catch {
      return false;
    }
  }
}
