import Imap from 'imap';
import { simpleParser } from 'mailparser';
import { EmailConfig } from '../types';
import { LogService } from './logService';

const MAGIC_LINK_REGEX =
  /https:\/\/(?:claude\.ai|anthropic\.com)\/[^\s"<>]+(?:magic[_-]?link|token|auth|verify)[^\s"<>]*/gi;

export interface MagicLinkResult {
  url: string;
  foundAt: Date;
}

export class EmailService {
  async fetchMagicLink(
    config: EmailConfig,
    lookbackMinutes = 10,
    log?: LogService,
    accountId?: string,
    accountName?: string
  ): Promise<MagicLinkResult | null> {
    const ctx = { accountId, accountName };
    return new Promise((resolve, reject) => {
      log?.info('email', `Connecting to IMAP ${config.imapHost}:${config.imapPort}...`, ctx);

      const imap = new Imap({
        user: config.imapUser,
        password: config.imapPassword,
        host: config.imapHost,
        port: config.imapPort,
        tls: config.imapTls,
        tlsOptions: { rejectUnauthorized: false },
        authTimeout: 10000,
      });

      imap.once('ready', () => {
        log?.success('email', `IMAP connected as ${config.imapUser}`, ctx);
        log?.info('email', `Opening INBOX...`, ctx);

        imap.openBox('INBOX', true, (err, box) => {
          if (err) {
            imap.end();
            log?.error('email', `Failed to open INBOX: ${err.message}`, ctx);
            return reject(new Error(`Failed to open INBOX: ${err.message}`));
          }
          log?.info('email', `INBOX opened — ${box.messages.total} total messages`, ctx);

          const since = new Date(Date.now() - lookbackMinutes * 60 * 1000);
          const sinceStr = since.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
          log?.info('email', `Searching for unseen messages since ${sinceStr}...`, ctx);

          imap.search(['UNSEEN', ['SINCE', sinceStr]], (searchErr, uids) => {
            if (searchErr) {
              imap.end();
              log?.error('email', `IMAP search error: ${searchErr.message}`, ctx);
              return reject(new Error(`IMAP search error: ${searchErr.message}`));
            }

            const count = uids?.length ?? 0;
            log?.info('email', `Found ${count} unseen message(s) since ${sinceStr}`, ctx);

            if (!uids || uids.length === 0) {
              imap.end();
              return resolve(null);
            }

            const recentUids = uids.slice(-20);
            log?.debug('email', `Fetching ${recentUids.length} recent message(s) (UIDs: ${recentUids.join(', ')})`, ctx);

            const fetch = imap.fetch(recentUids, { bodies: '' });
            const promises: Promise<MagicLinkResult | null>[] = [];
            let msgIndex = 0;

            fetch.on('message', (msg) => {
              const idx = ++msgIndex;
              const p = new Promise<MagicLinkResult | null>((res) => {
                const chunks: Buffer[] = [];
                msg.on('body', (stream) => {
                  stream.on('data', (chunk: Buffer) => chunks.push(chunk));
                  stream.on('end', async () => {
                    try {
                      const raw = Buffer.concat(chunks);
                      const parsed = await simpleParser(raw);
                      const fromAddr = parsed.from?.value?.[0]?.address?.toLowerCase() ?? '';
                      const fromName = parsed.from?.value?.[0]?.name ?? fromAddr;
                      const subject = parsed.subject ?? '(no subject)';

                      log?.debug('email', `[msg ${idx}] From: ${fromName} <${fromAddr}> | Subject: "${subject}"`, ctx);

                      const isAnthropic = ['anthropic.com', 'claude.ai'].some(d => fromAddr.includes(d));
                      if (!isAnthropic) {
                        log?.debug('email', `[msg ${idx}] Skipping — not from Anthropic`, ctx);
                        return res(null);
                      }

                      log?.info('email', `[msg ${idx}] Anthropic email found! Scanning for magic link...`, ctx);
                      const searchText = (parsed.html || '') + (parsed.text || '');
                      const matches = searchText.match(MAGIC_LINK_REGEX);

                      if (matches && matches.length > 0) {
                        const claudeLink = matches.find(m => m.includes('claude.ai'));
                        const url = claudeLink || matches[0];
                        log?.success('email', `[msg ${idx}] Magic link extracted from email body`, ctx);
                        res({ url, foundAt: parsed.date ?? new Date() });
                      } else {
                        // Broader fallback
                        const broad = searchText.match(/https:\/\/claude\.ai\/[a-zA-Z0-9?=&_\-/.%]+/g);
                        if (broad) {
                          log?.success('email', `[msg ${idx}] Claude.ai link found via broad match`, ctx);
                          res({ url: broad[0], foundAt: new Date() });
                        } else {
                          log?.warn('email', `[msg ${idx}] Anthropic email found but no magic link URL detected`, ctx);
                          res(null);
                        }
                      }
                    } catch (e) {
                      log?.warn('email', `[msg ${idx}] Failed to parse message: ${e instanceof Error ? e.message : String(e)}`, ctx);
                      res(null);
                    }
                  });
                });
              });
              promises.push(p);
            });

            fetch.once('error', (fetchErr) => {
              imap.end();
              log?.error('email', `Fetch error: ${fetchErr.message}`, ctx);
              reject(new Error(`Fetch error: ${fetchErr.message}`));
            });

            fetch.once('end', async () => {
              imap.end();
              const results = await Promise.all(promises);
              const found = results.find(r => r !== null) ?? null;
              if (!found) log?.warn('email', 'No magic link found in any scanned message', ctx);
              resolve(found);
            });
          });
        });
      });

      imap.once('error', (err: Error) => {
        log?.error('email', `IMAP connection error: ${err.message}`, ctx);
        reject(new Error(`IMAP connection error: ${err.message}`));
      });

      imap.connect();
    });
  }

  async pollForMagicLink(
    config: EmailConfig,
    maxAttempts = 12,
    intervalMs = 5000,
    log?: LogService,
    accountId?: string,
    accountName?: string
  ): Promise<MagicLinkResult | null> {
    const ctx = { accountId, accountName };
    for (let i = 0; i < maxAttempts; i++) {
      log?.info('email', `Poll attempt ${i + 1}/${maxAttempts}...`, ctx);
      const result = await this.fetchMagicLink(config, 15, log, accountId, accountName);
      if (result) return result;
      if (i < maxAttempts - 1) {
        log?.debug('email', `No link found yet — waiting ${intervalMs / 1000}s before next attempt...`, ctx);
        await new Promise(r => setTimeout(r, intervalMs));
      }
    }
    return null;
  }

  async testConnection(config: EmailConfig, log?: LogService, accountId?: string, accountName?: string): Promise<boolean> {
    const ctx = { accountId, accountName };
    log?.info('email', `Testing IMAP connection to ${config.imapHost}:${config.imapPort}...`, ctx);
    return new Promise((resolve) => {
      const imap = new Imap({
        user: config.imapUser,
        password: config.imapPassword,
        host: config.imapHost,
        port: config.imapPort,
        tls: config.imapTls,
        tlsOptions: { rejectUnauthorized: false },
        authTimeout: 8000,
      });
      imap.once('ready', () => {
        imap.end();
        log?.success('email', `IMAP test connection successful`, ctx);
        resolve(true);
      });
      imap.once('error', (err: Error) => {
        log?.error('email', `IMAP test failed: ${err.message}`, ctx);
        resolve(false);
      });
      imap.connect();
    });
  }
}
