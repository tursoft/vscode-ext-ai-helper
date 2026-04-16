import fetch from 'node-fetch';
import * as cheerio from 'cheerio';
import { Account, UsageData, UsagePeriod, PlanInfo } from '../types';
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

  // ── Plan / subscription info ──────────────────────────────────────────────

  async fetchPlanInfo(account: Account, log: LogService): Promise<PlanInfo | null> {
    if (!account.sessionCookies) return null;
    const ctx = { accountId: account.id, accountName: account.name };
    log.info('usage', `Fetching subscription / plan info for ${account.email}...`, ctx);

    const endpoints = [
      'https://claude.ai/api/subscription',
      'https://claude.ai/api/billing',
      'https://claude.ai/api/account',
      'https://claude.ai/api/organizations/me',
    ];

    for (const url of endpoints) {
      const t0 = Date.now();
      log.nav(url, { method: 'GET' }, ctx);
      try {
        const res = await fetch(url, { headers: this.makeHeaders(account.sessionCookies) });
        log.nav(url, { method: 'GET', status: res.status, durationMs: Date.now() - t0 }, ctx);
        if (!res.ok) continue;
        const text = await res.text();
        const info = this.parsePlanFromJson(text, log, ctx);
        if (info) return info;
      } catch (e) {
        log.warn('usage', `Plan endpoint ${url} failed: ${e instanceof Error ? e.message : String(e)}`, ctx);
      }
    }

    // Fallback: scrape settings page
    log.info('usage', 'Falling back to HTML scrape for plan info...', ctx);
    return this.scrapePlanInfo(account.sessionCookies, log, ctx);
  }

  private parsePlanFromJson(text: string, log: LogService, ctx: { accountId?: string; accountName?: string }): PlanInfo | null {
    let data: Record<string, unknown>;
    try { data = JSON.parse(text) as Record<string, unknown>; } catch { return null; }

    // Flatten nested subscription/plan fields
    type AnyObj = Record<string, unknown>;
    const sub = (data.subscription ?? data.billing ?? data.plan_info ?? data) as AnyObj;

    const planRaw = (
      sub.plan_type ?? sub.planType ?? sub.plan ?? data.plan ?? data.subscription_type
    ) as string | undefined;

    if (!planRaw) return null;

    const plan = this.normalisePlanName(String(planRaw));
    const renewalDate = this.findDate(sub, ['current_period_end', 'renewal_date', 'next_billing_date', 'expires_at', 'renews_at']);
    const billingPeriod = (sub.billing_period ?? sub.interval ?? sub.period) as string | undefined;
    const price = (sub.price ?? sub.amount) as string | number | undefined;
    const daysUntilRenewal = renewalDate ? this.calcDaysUntil(renewalDate) : undefined;

    log.success('usage', `Plan detected: ${plan.displayName}${renewalDate ? `, renews ${renewalDate.substring(0,10)}` : ''}`, ctx);

    return {
      plan: plan.key,
      displayName: plan.displayName,
      renewalDate,
      daysUntilRenewal,
      billingPeriod: billingPeriod ? String(billingPeriod) : undefined,
      price: price !== undefined ? String(price) : undefined,
    };
  }

  private async scrapePlanInfo(
    cookiesJson: string,
    log: LogService,
    ctx: { accountId?: string; accountName?: string }
  ): Promise<PlanInfo | null> {
    const headers = { ...this.makeHeaders(cookiesJson), Accept: 'text/html,*/*' };
    const urls = ['https://claude.ai/settings', 'https://claude.ai/settings/billing'];

    for (const url of urls) {
      const t0 = Date.now();
      log.nav(url, { method: 'GET' }, ctx);
      try {
        const res = await fetch(url, { headers });
        log.nav(url, { method: 'GET', status: res.status, durationMs: Date.now() - t0 }, ctx);
        if (!res.ok) continue;

        const html = await res.text();
        const info = this.parsePlanFromHtml(html, log, ctx);
        if (info) return info;
      } catch (e) {
        log.warn('usage', `Plan scrape of ${url} failed: ${e instanceof Error ? e.message : String(e)}`, ctx);
      }
    }
    return null;
  }

  private parsePlanFromHtml(html: string, log: LogService, ctx: { accountId?: string; accountName?: string }): PlanInfo | null {
    // Try __NEXT_DATA__ first
    const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
    if (m) {
      try {
        const json = JSON.parse(m[1]) as Record<string, unknown>;
        const info = this.parsePlanFromJson(JSON.stringify(json?.props ?? json), log, ctx);
        if (info) return info;
      } catch { /* continue */ }
    }

    const $ = cheerio.load(html);
    let plan = 'Unknown';
    let renewalDate: string | undefined;

    $('*').each((_: number, el: unknown) => {
      const text = $(el as Parameters<typeof $>[0]).text().trim();

      // Plan name patterns
      if (/claude\s+max/i.test(text)) plan = 'Max';
      else if (/claude\s+pro/i.test(text)) plan = 'Pro';
      else if (/claude\s+team/i.test(text)) plan = 'Team';
      else if (/claude\s+free/i.test(text)) plan = 'Free';
      else if (/claude\s+enterprise/i.test(text)) plan = 'Enterprise';

      // Renewal date patterns like "renews Jan 15, 2025" or "next billing: 2025-01-15"
      const dateMatch = text.match(/(?:renew[s]?|next billing|expires?|billing date)[:\s]+([A-Za-z]+ \d{1,2},? \d{4}|\d{4}-\d{2}-\d{2})/i);
      if (dateMatch && !renewalDate) {
        try {
          const d = new Date(dateMatch[1]);
          if (!isNaN(d.getTime())) renewalDate = d.toISOString();
        } catch { /* skip */ }
      }
    });

    if (plan !== 'Unknown') {
      const normalized = this.normalisePlanName(plan);
      const daysUntilRenewal = renewalDate ? this.calcDaysUntil(renewalDate) : undefined;
      log.success('usage', `Plan from HTML: ${normalized.displayName}${renewalDate ? `, renewal ${renewalDate.substring(0,10)}` : ''}`, ctx);
      return { plan: normalized.key, displayName: normalized.displayName, renewalDate, daysUntilRenewal };
    }
    return null;
  }

  private normalisePlanName(raw: string): { key: string; displayName: string } {
    const r = raw.toLowerCase().replace(/[_-]/g, ' ').trim();
    if (r.includes('max')) return { key: 'max', displayName: 'Claude Max' };
    if (r.includes('team')) return { key: 'team', displayName: 'Claude Team' };
    if (r.includes('enterprise')) return { key: 'enterprise', displayName: 'Claude Enterprise' };
    if (r.includes('pro')) return { key: 'pro', displayName: 'Claude Pro' };
    if (r.includes('free')) return { key: 'free', displayName: 'Claude Free' };
    return { key: r, displayName: raw.charAt(0).toUpperCase() + raw.slice(1) };
  }

  private findDate(obj: Record<string, unknown>, keys: string[]): string | undefined {
    for (const key of keys) {
      const val = obj[key];
      if (!val) continue;
      const d = new Date(String(val));
      if (!isNaN(d.getTime())) return d.toISOString();
    }
    return undefined;
  }

  private calcDaysUntil(isoDate: string): number {
    const d = new Date(isoDate);
    const now = new Date();
    return Math.max(0, Math.ceil((d.getTime() - now.getTime()) / 86400000));
  }
}
