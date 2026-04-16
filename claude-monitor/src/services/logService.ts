export type LogLevel = 'debug' | 'info' | 'success' | 'warning' | 'error';
export type LogCategory = 'auth' | 'email' | 'usage' | 'system' | 'browser';

export interface BrowserNav {
  method: string;
  url: string;
  status?: number;
  statusText?: string;
  redirectTo?: string;
  cookiesSet?: string[];    // cookie names only (no values for security)
  cookiesSent?: number;     // count of cookies sent
  durationMs?: number;
  responseSize?: number;
}

export interface LogEntry {
  id: string;
  timestamp: string;           // ISO
  level: LogLevel;
  category: LogCategory;
  accountId?: string;
  accountName?: string;
  message: string;
  detail?: string;             // extra text (e.g. error stack, raw response snippet)
  nav?: BrowserNav;            // set for 'browser' category entries
}

type LogListener = (entry: LogEntry) => void;

const MAX_ENTRIES = 2000;
let _counter = 0;

export class LogService {
  private entries: LogEntry[] = [];
  private listeners: LogListener[] = [];

  private emit(entry: LogEntry): void {
    this.entries.push(entry);
    if (this.entries.length > MAX_ENTRIES) {
      this.entries.splice(0, this.entries.length - MAX_ENTRIES);
    }
    for (const fn of this.listeners) {
      try { fn(entry); } catch { /* ignore */ }
    }
  }

  onEntry(fn: LogListener): () => void {
    this.listeners.push(fn);
    return () => {
      this.listeners = this.listeners.filter(l => l !== fn);
    };
  }

  getAll(): LogEntry[] {
    return [...this.entries];
  }

  clear(): void {
    this.entries = [];
  }

  private make(
    level: LogLevel,
    category: LogCategory,
    message: string,
    opts?: { accountId?: string; accountName?: string; detail?: string; nav?: BrowserNav }
  ): LogEntry {
    return {
      id: `log-${++_counter}`,
      timestamp: new Date().toISOString(),
      level,
      category,
      message,
      ...opts,
    };
  }

  debug(category: LogCategory, message: string, opts?: { accountId?: string; accountName?: string; detail?: string }) {
    this.emit(this.make('debug', category, message, opts));
  }
  info(category: LogCategory, message: string, opts?: { accountId?: string; accountName?: string; detail?: string }) {
    this.emit(this.make('info', category, message, opts));
  }
  success(category: LogCategory, message: string, opts?: { accountId?: string; accountName?: string; detail?: string }) {
    this.emit(this.make('success', category, message, opts));
  }
  warn(category: LogCategory, message: string, opts?: { accountId?: string; accountName?: string; detail?: string }) {
    this.emit(this.make('warning', category, message, opts));
  }
  error(category: LogCategory, message: string, opts?: { accountId?: string; accountName?: string; detail?: string }) {
    this.emit(this.make('error', category, message, opts));
  }

  /** Log an HTTP navigation step (shown in browser panel). */
  nav(
    url: string,
    navInfo: Partial<BrowserNav> & { method: string },
    opts?: { accountId?: string; accountName?: string }
  ): void {
    const nav: BrowserNav = { url, ...navInfo };
    const statusStr = nav.status ? ` → ${nav.status}` : '';
    const redirectStr = nav.redirectTo ? ` → ${nav.redirectTo}` : '';
    const msg = `${nav.method} ${url}${statusStr}${redirectStr}`;
    this.emit(this.make('info', 'browser', msg, { ...opts, nav }));
  }
}
