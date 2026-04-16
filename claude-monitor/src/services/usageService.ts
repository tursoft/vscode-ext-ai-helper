import fetch from 'node-fetch';
import * as cheerio from 'cheerio';
import { Account, UsageData, UsagePeriod } from '../types';
import { ClaudeAuthService } from './claudeAuthService';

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
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
      Accept: 'application/json, text/html, */*',
      'Accept-Language': 'en-US,en;q=0.9',
      Referer: 'https://claude.ai/',
    };
  }

  private buildUsagePeriod(
    used: number,
    limit: number,
    resetAt: string
  ): UsagePeriod {
    const percentUsed = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
    return { used, limit, resetAt, percentUsed };
  }

  private defaultResetAt(days: number): string {
    const d = new Date();
    d.setDate(d.getDate() + days);
    d.setHours(0, 0, 0, 0);
    return d.toISOString();
  }

  /**
   * Attempt to fetch usage via known internal API endpoints.
   */
  private async fetchViaApi(cookiesJson: string): Promise<UsageData | null> {
    const headers = this.makeHeaders(cookiesJson);

    // Try multiple possible endpoints
    const endpoints = [
      'https://claude.ai/api/account',
      'https://claude.ai/api/usage_limits',
      'https://claude.ai/api/rate_limits',
      'https://claude.ai/api/organizations/me/limits',
    ];

    for (const url of endpoints) {
      try {
        const res = await fetch(url, { headers });
        if (res.status === 401 || res.status === 403) return null; // session invalid
        if (!res.ok) continue;

        const data = (await res.json()) as RawApiUsage;
        const usage = this.normalizeApiResponse(data);
        if (usage) return usage;
      } catch {
        // try next
      }
    }

    return null;
  }

  private normalizeApiResponse(data: RawApiUsage): UsageData | null {
    // Try flat structure
    if (
      typeof data.daily_message_count === 'number' ||
      typeof data.weekly_message_count === 'number'
    ) {
      const daily = this.buildUsagePeriod(
        data.daily_message_count ?? 0,
        data.daily_message_limit ?? -1,
        data.daily_reset_at ?? this.defaultResetAt(1)
      );
      const weekly = this.buildUsagePeriod(
        data.weekly_message_count ?? 0,
        data.weekly_message_limit ?? -1,
        data.weekly_reset_at ?? this.defaultResetAt(7)
      );
      const plan = data.plan ?? data.subscription?.plan ?? 'Unknown';
      return { daily, weekly, plan, lastUpdated: new Date().toISOString() };
    }

    // Try nested limits structure
    if (data.limits) {
      const d = data.limits.daily ?? {};
      const w = data.limits.weekly ?? {};
      const daily = this.buildUsagePeriod(
        d.used ?? 0,
        d.limit ?? -1,
        d.reset_at ?? this.defaultResetAt(1)
      );
      const weekly = this.buildUsagePeriod(
        w.used ?? 0,
        w.limit ?? -1,
        w.reset_at ?? this.defaultResetAt(7)
      );
      const plan = data.plan ?? 'Unknown';
      return { daily, weekly, plan, lastUpdated: new Date().toISOString() };
    }

    return null;
  }

  /**
   * Scrape usage from the claude.ai settings page.
   */
  private async fetchViaHtmlScrape(cookiesJson: string): Promise<UsageData | null> {
    const headers = this.makeHeaders(cookiesJson);
    headers['Accept'] = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';

    const urls = [
      'https://claude.ai/settings',
      'https://claude.ai/settings/usage',
      'https://claude.ai/settings/billing',
    ];

    for (const url of urls) {
      try {
        const res = await fetch(url, { headers });
        if (res.status === 401 || res.status === 403) return null;
        if (!res.ok) continue;

        const html = await res.text();
        const usage = this.parseHtmlUsage(html);
        if (usage) return usage;
      } catch {
        // try next
      }
    }
    return null;
  }

  private parseHtmlUsage(html: string): UsageData | null {
    const $ = cheerio.load(html);

    // Try to find Next.js embedded JSON data
    const scriptData = this.extractNextJsData(html);
    if (scriptData) return scriptData;

    // Try to parse usage text from common patterns
    let dailyUsed = 0, dailyLimit = -1;
    let weeklyUsed = 0, weeklyLimit = -1;
    let plan = 'Unknown';

    // Look for "X of Y messages" patterns
    $('*').each((_: number, el: unknown) => {
      const text = $(el as Parameters<typeof $>[0]).text().trim();

      // Plan detection
      if (/pro plan/i.test(text)) plan = 'Pro';
      else if (/free plan/i.test(text)) plan = 'Free';
      else if (/team plan/i.test(text)) plan = 'Team';
      else if (/claude pro/i.test(text)) plan = 'Pro';

      // Usage patterns like "45 / 100 messages" or "45 of 100"
      const match = text.match(/(\d+)\s*(?:\/|of)\s*(\d+)\s*messages?/i);
      if (match) {
        const used = parseInt(match[1], 10);
        const limit = parseInt(match[2], 10);
        if (!isNaN(used) && !isNaN(limit)) {
          if (text.toLowerCase().includes('daily') || text.toLowerCase().includes('today')) {
            dailyUsed = used;
            dailyLimit = limit;
          } else if (text.toLowerCase().includes('week')) {
            weeklyUsed = used;
            weeklyLimit = limit;
          } else {
            // Assume daily if no label
            dailyUsed = used;
            dailyLimit = limit;
          }
        }
      }
    });

    if (dailyUsed > 0 || dailyLimit > 0 || weeklyUsed > 0 || weeklyLimit > 0) {
      return {
        daily: this.buildUsagePeriod(dailyUsed, dailyLimit, this.defaultResetAt(1)),
        weekly: this.buildUsagePeriod(weeklyUsed, weeklyLimit, this.defaultResetAt(7)),
        plan,
        lastUpdated: new Date().toISOString(),
      };
    }

    return null;
  }

  private extractNextJsData(html: string): UsageData | null {
    try {
      // Next.js embeds page props in __NEXT_DATA__ script tag
      const match = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
      if (!match) return null;

      const json = JSON.parse(match[1]);
      const props = json?.props?.pageProps;
      if (!props) return null;

      // Walk the props looking for usage data
      const str = JSON.stringify(props);
      const data = JSON.parse(str) as RawApiUsage;
      return this.normalizeApiResponse(data);
    } catch {
      return null;
    }
  }

  /**
   * Main entry: fetch usage for an account.
   */
  async fetchUsage(account: Account): Promise<UsageData> {
    if (!account.sessionCookies) {
      throw new Error('No session cookies — please authenticate first.');
    }

    // Validate session first
    const valid = await this.authService.isSessionValid(account.sessionCookies);
    if (!valid) {
      throw new Error('Session expired — please re-authenticate.');
    }

    // Try API approach first
    const apiUsage = await this.fetchViaApi(account.sessionCookies);
    if (apiUsage) return apiUsage;

    // Fall back to HTML scraping
    const htmlUsage = await this.fetchViaHtmlScrape(account.sessionCookies);
    if (htmlUsage) return htmlUsage;

    // Return a placeholder indicating we couldn't get data
    throw new Error(
      'Could not retrieve usage data. The claude.ai API structure may have changed.'
    );
  }

  /**
   * Fetch account plan info.
   */
  async fetchAccountInfo(cookiesJson: string): Promise<{ plan?: string; email?: string }> {
    const headers = this.makeHeaders(cookiesJson);
    try {
      const res = await fetch('https://claude.ai/api/account', { headers });
      if (!res.ok) return {};
      const data = (await res.json()) as { plan?: string; email?: string; subscription?: { plan?: string } };
      return {
        plan: data.plan ?? data.subscription?.plan,
        email: data.email,
      };
    } catch {
      return {};
    }
  }
}
