import fetch from 'node-fetch';
import * as cheerio from 'cheerio';
import { Account, UsageData, UsagePeriod } from '../types';
import { ClaudeAuthService } from './claudeAuthService';
import { LogService } from './logService';

interface RawApiUsage {
  daily_message_count?: number;
  daily_message_limit?: number;
  daily_reset_at?: string;
  weekly_message_count?: number;
  weekly_message_limit?: number;
  weekly_reset_at?: string;
  plan?: string;
  subscription?: { plan?: string };
  limits?: {
    daily?: { used?: number; limit?: number; reset_at?: string };
    weekly?: { used?: number; limit?: number; reset_at?: string };
  };
}

export class UsageService {
  private authService: ClaudeAuthService;

  constructor() {
    this.authService = new ClaudeAuthService();
  }

  private makeHeaders(cookiesJson: string): Record<string, string> {
    return {
      Cookie: this.authService.buildCookieHeader(cookiesJson),
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
      Accept: 'application/json, text/html, */*',
      'Accept-Language': 'en-US,en;q=0.9',
      Referer: 'https://claude.ai/',
    };
  }

  private buildUsagePeriod(used: number, limit: number, resetAt: string): UsagePeriod {
    const percentUsed = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
    return { used, limit, resetAt, percentUsed };
  }

  private defaultResetAt(days: number): string {
    const d = new Date();
    d.setDate(d.getDate() + days);
    d.setHours(0, 0, 0, 0);
    return d.toISOString();
  }

  private async fetchViaApi(
    cookiesJson: string,
    log: LogService,
    ctx: { accountId?: string; accountName?: string }
  ): Promise<UsageData | null> {
    const headers = this.makeHeaders(cookiesJson);
    const endpoints = [
      'https://claude.ai/api/account',
      'https://claude.ai/api/usage_limits',
      'https://claude.ai/api/rate_limits',
      'https://claude.ai/api/organizations/me/limits',
    ];

    for (const url of endpoints) {
      const t0 = Date.now();
      log.nav(url, { method: 'GET', cookiesSent: JSON.parse(cookiesJson).length }, ctx);
      try {
        const res = await fetch(url, { headers });
        const dur = Date.now() - t0;
        log.nav(url, {
          method: 'GET',
          status: res.status,
          statusText: res.statusText,
          durationMs: dur,
          responseSize: parseInt(res.headers.get('content-length') ?? '0', 10) || undefined,
        }, ctx);

        if (res.status === 401 || res.status === 403) {
          log.warn('usage', `Session rejected by ${url} (${res.status})`, ctx);
          return null;
        }
        if (!res.ok) {
          log.debug('usage', `${url} returned ${res.status} — trying next`, ctx);
          continue;
        }

        const text = await res.text();
        log.debug('usage', `Response from ${url}: ${text.substring(0, 200)}${text.length > 200 ? '…' : ''}`, ctx);

        let data: RawApiUsage;
        try {
          data = JSON.parse(text) as RawApiUsage;
        } catch {
          log.warn('usage', `Non-JSON response from ${url}`, ctx);
          continue;
        }

        const usage = this.normalizeApiResponse(data);
        if (usage) {
          log.success('usage', `Usage data from API (${url}): daily ${usage.daily.used}/${usage.daily.limit}, weekly ${usage.weekly.used}/${usage.weekly.limit}`, ctx);
          return usage;
        }
        log.debug('usage', `Response from ${url} had no recognisable usage fields`, ctx);
      } catch (err) {
        log.warn('usage', `Request to ${url} failed: ${err instanceof Error ? err.message : String(err)}`, ctx);
      }
    }
    return null;
  }

  private normalizeApiResponse(data: RawApiUsage): UsageData | null {
    if (typeof data.daily_message_count === 'number' || typeof data.weekly_message_count === 'number') {
      return {
        daily: this.buildUsagePeriod(data.daily_message_count ?? 0, data.daily_message_limit ?? -1, data.daily_reset_at ?? this.defaultResetAt(1)),
        weekly: this.buildUsagePeriod(data.weekly_message_count ?? 0, data.weekly_message_limit ?? -1, data.weekly_reset_at ?? this.defaultResetAt(7)),
        plan: data.plan ?? data.subscription?.plan ?? 'Unknown',
        lastUpdated: new Date().toISOString(),
      };
    }
    if (data.limits) {
      const d = data.limits.daily ?? {};
      const w = data.limits.weekly ?? {};
      return {
        daily: this.buildUsagePeriod(d.used ?? 0, d.limit ?? -1, d.reset_at ?? this.defaultResetAt(1)),
        weekly: this.buildUsagePeriod(w.used ?? 0, w.limit ?? -1, w.reset_at ?? this.defaultResetAt(7)),
        plan: data.plan ?? 'Unknown',
        lastUpdated: new Date().toISOString(),
      };
    }
    return null;
  }

  private async fetchViaHtmlScrape(
    cookiesJson: string,
    log: LogService,
    ctx: { accountId?: string; accountName?: string }
  ): Promise<UsageData | null> {
    const headers = { ...this.makeHeaders(cookiesJson), Accept: 'text/html,application/xhtml+xml,*/*' };
    const urls = [
      'https://claude.ai/settings',
      'https://claude.ai/settings/usage',
      'https://claude.ai/settings/billing',
    ];

    for (const url of urls) {
      const t0 = Date.now();
      log.info('usage', `Falling back to HTML scrape: ${url}`, ctx);
      log.nav(url, { method: 'GET', cookiesSent: JSON.parse(cookiesJson).length }, ctx);
      try {
        const res = await fetch(url, { headers });
        const dur = Date.now() - t0;
        log.nav(url, { method: 'GET', status: res.status, statusText: res.statusText, durationMs: dur }, ctx);

        if (res.status === 401 || res.status === 403) {
          log.warn('usage', `Session rejected by ${url}`, ctx);
          return null;
        }
        if (!res.ok) continue;

        const html = await res.text();
        log.debug('usage', `Received ${html.length} bytes of HTML from ${url}`, ctx);
        const usage = this.parseHtmlUsage(html, log, ctx);
        if (usage) return usage;
      } catch (err) {
        log.warn('usage', `HTML scrape of ${url} failed: ${err instanceof Error ? err.message : String(err)}`, ctx);
      }
    }
    return null;
  }

  private parseHtmlUsage(html: string, log: LogService, ctx: { accountId?: string; accountName?: string }): UsageData | null {
    const $ = cheerio.load(html);

    // Try Next.js embedded JSON
    const scriptUsage = this.extractNextJsData(html, log, ctx);
    if (scriptUsage) return scriptUsage;

    let dailyUsed = 0, dailyLimit = -1;
    let weeklyUsed = 0, weeklyLimit = -1;
    let plan = 'Unknown';

    $('*').each((_: number, el: unknown) => {
      const text = $(el as Parameters<typeof $>[0]).text().trim();
      if (/pro plan/i.test(text)) plan = 'Pro';
      else if (/free plan/i.test(text)) plan = 'Free';
      else if (/team plan/i.test(text)) plan = 'Team';
      else if (/claude pro/i.test(text)) plan = 'Pro';

      const m = text.match(/(\d+)\s*(?:\/|of)\s*(\d+)\s*messages?/i);
      if (m) {
        const used = parseInt(m[1], 10);
        const limit = parseInt(m[2], 10);
        if (!isNaN(used) && !isNaN(limit)) {
          if (/daily|today/i.test(text)) { dailyUsed = used; dailyLimit = limit; }
          else if (/week/i.test(text)) { weeklyUsed = used; weeklyLimit = limit; }
          else { dailyUsed = used; dailyLimit = limit; }
        }
      }
    });

    if (dailyUsed > 0 || dailyLimit > 0 || weeklyUsed > 0 || weeklyLimit > 0) {
      log.success('usage', `Scraped from HTML: daily ${dailyUsed}/${dailyLimit}, weekly ${weeklyUsed}/${weeklyLimit}`, ctx);
      return {
        daily: this.buildUsagePeriod(dailyUsed, dailyLimit, this.defaultResetAt(1)),
        weekly: this.buildUsagePeriod(weeklyUsed, weeklyLimit, this.defaultResetAt(7)),
        plan,
        lastUpdated: new Date().toISOString(),
      };
    }
    return null;
  }

  private extractNextJsData(html: string, log: LogService, ctx: { accountId?: string; accountName?: string }): UsageData | null {
    try {
      const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
      if (!m) return null;
      log.debug('usage', 'Found __NEXT_DATA__ — parsing embedded JSON...', ctx);
      const json = JSON.parse(m[1]);
      const props = json?.props?.pageProps;
      if (!props) return null;
      return this.normalizeApiResponse(JSON.parse(JSON.stringify(props)) as RawApiUsage);
    } catch {
      return null;
    }
  }

  async fetchUsage(account: Account, log: LogService): Promise<UsageData> {
    const ctx = { accountId: account.id, accountName: account.name };

    if (!account.sessionCookies) {
      log.error('usage', 'No session cookies — authentication required', ctx);
      throw new Error('No session cookies — please authenticate first.');
    }

    log.info('usage', `Checking session validity for ${account.email}...`, ctx);
    const valid = await this.authService.isSessionValid(account.sessionCookies, log, ctx);
    if (!valid) {
      log.error('usage', 'Session is expired or invalid', ctx);
      throw new Error('Session expired — please re-authenticate.');
    }
    log.success('usage', 'Session is valid', ctx);

    log.info('usage', 'Fetching usage via API endpoints...', ctx);
    const apiUsage = await this.fetchViaApi(account.sessionCookies, log, ctx);
    if (apiUsage) return apiUsage;

    log.info('usage', 'API endpoints returned no data — falling back to HTML scraping...', ctx);
    const htmlUsage = await this.fetchViaHtmlScrape(account.sessionCookies, log, ctx);
    if (htmlUsage) return htmlUsage;

    log.error('usage', 'All data-fetch strategies failed', ctx);
    throw new Error('Could not retrieve usage data. The claude.ai API structure may have changed.');
  }

  async fetchAccountInfo(cookiesJson: string, log: LogService, ctx: { accountId?: string; accountName?: string }): Promise<{ plan?: string; email?: string }> {
    const url = 'https://claude.ai/api/account';
    const t0 = Date.now();
    log.nav(url, { method: 'GET' }, ctx);
    try {
      const res = await fetch(url, { headers: this.makeHeaders(cookiesJson) });
      log.nav(url, { method: 'GET', status: res.status, durationMs: Date.now() - t0 }, ctx);
      if (!res.ok) return {};
      const data = await res.json() as { plan?: string; email?: string; subscription?: { plan?: string } };
      return { plan: data.plan ?? data.subscription?.plan, email: data.email };
    } catch {
      return {};
    }
  }
}
