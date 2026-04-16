import Imap from 'imap';
import { simpleParser } from 'mailparser';
import { EmailConfig } from '../types';

const MAGIC_LINK_SENDERS = [
  'no-reply@mail.anthropic.com',
  'noreply@anthropic.com',
  'no-reply@anthropic.com',
  'login@anthropic.com',
];

const MAGIC_LINK_REGEX =
  /https:\/\/(?:claude\.ai|anthropic\.com)\/[^\s"<>]+(?:magic[_-]?link|token|auth)[^\s"<>]*/gi;

export interface MagicLinkResult {
  url: string;
  foundAt: Date;
}

export class EmailService {
  /**
   * Connect via IMAP and search for a recent Anthropic magic link email.
   * Looks in the last `lookbackMinutes` minutes (default 10).
   */
  async fetchMagicLink(
    config: EmailConfig,
    lookbackMinutes = 10
  ): Promise<MagicLinkResult | null> {
    return new Promise((resolve, reject) => {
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
        imap.openBox('INBOX', true, (err, _box) => {
          if (err) {
            imap.end();
            return reject(new Error(`Failed to open INBOX: ${err.message}`));
          }

          const since = new Date(Date.now() - lookbackMinutes * 60 * 1000);
          const sinceStr = since.toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          });

          imap.search(['UNSEEN', ['SINCE', sinceStr]], (searchErr, uids) => {
            if (searchErr) {
              imap.end();
              return reject(new Error(`IMAP search error: ${searchErr.message}`));
            }

            if (!uids || uids.length === 0) {
              imap.end();
              return resolve(null);
            }

            // Fetch most recent messages first
            const recentUids = uids.slice(-20);
            const fetch = imap.fetch(recentUids, { bodies: '' });
            const promises: Promise<MagicLinkResult | null>[] = [];

            fetch.on('message', (msg) => {
              const p = new Promise<MagicLinkResult | null>((res) => {
                const chunks: Buffer[] = [];
                msg.on('body', (stream) => {
                  stream.on('data', (chunk: Buffer) => chunks.push(chunk));
                  stream.on('end', async () => {
                    try {
                      const raw = Buffer.concat(chunks);
                      const parsed = await simpleParser(raw);

                      // Check sender
                      const fromAddr =
                        parsed.from?.value?.[0]?.address?.toLowerCase() ?? '';
                      const isFromAnthropic = MAGIC_LINK_SENDERS.some((s) =>
                        fromAddr.includes(s.split('@')[1])
                      );

                      if (!isFromAnthropic) {
                        return res(null);
                      }

                      // Search for magic link in HTML and text
                      const searchText =
                        (parsed.html || '') + (parsed.text || '');
                      const matches = searchText.match(MAGIC_LINK_REGEX);

                      if (matches && matches.length > 0) {
                        // Prefer claude.ai links
                        const claudeLink = matches.find((m) =>
                          m.includes('claude.ai')
                        );
                        const url = claudeLink || matches[0];
                        res({ url, foundAt: parsed.date ?? new Date() });
                      } else {
                        // Try broader search for any magic link URL
                        const broadMatch = searchText.match(
                          /https:\/\/claude\.ai\/[a-zA-Z0-9?=&_\-/.%]+/g
                        );
                        if (broadMatch) {
                          res({ url: broadMatch[0], foundAt: new Date() });
                        } else {
                          res(null);
                        }
                      }
                    } catch {
                      res(null);
                    }
                  });
                });
              });
              promises.push(p);
            });

            fetch.once('error', (fetchErr) => {
              imap.end();
              reject(new Error(`Fetch error: ${fetchErr.message}`));
            });

            fetch.once('end', async () => {
              imap.end();
              const results = await Promise.all(promises);
              const found = results.find((r) => r !== null) ?? null;
              resolve(found);
            });
          });
        });
      });

      imap.once('error', (err: Error) => {
        reject(new Error(`IMAP connection error: ${err.message}`));
      });

      imap.once('end', () => {
        // connection ended
      });

      imap.connect();
    });
  }

  /**
   * Poll for magic link with retries.
   */
  async pollForMagicLink(
    config: EmailConfig,
    maxAttempts = 12,
    intervalMs = 5000
  ): Promise<MagicLinkResult | null> {
    for (let i = 0; i < maxAttempts; i++) {
      const result = await this.fetchMagicLink(config, 15);
      if (result) return result;
      if (i < maxAttempts - 1) {
        await new Promise((r) => setTimeout(r, intervalMs));
      }
    }
    return null;
  }

  /**
   * Test IMAP connection.
   */
  async testConnection(config: EmailConfig): Promise<boolean> {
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
        resolve(true);
      });

      imap.once('error', () => {
        resolve(false);
      });

      imap.connect();
    });
  }
}
