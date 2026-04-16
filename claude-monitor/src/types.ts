export type AccountStatus = 'active' | 'error' | 'pending' | 'unauthenticated';

export interface UsagePeriod {
  used: number;
  limit: number; // -1 means unlimited
  resetAt: string; // ISO date string
  percentUsed: number; // 0–100
}

export interface UsageData {
  daily: UsagePeriod;
  weekly: UsagePeriod;
  plan: string;
  lastUpdated: string;
}

export interface EmailConfig {
  imapHost: string;
  imapPort: number;
  imapUser: string;
  imapPassword: string;
  imapTls: boolean;
}

export interface Account {
  id: string;
  name: string;
  email: string;
  sessionCookies?: string; // serialized JSON cookie array
  sessionExpiry?: string;
  emailConfig?: EmailConfig;
  usage?: UsageData;
  plan?: string;
  status: AccountStatus;
  lastError?: string;
  lastRefreshed?: string;
  autoRefresh: boolean;
}

export interface GlobalSettings {
  refreshIntervalMinutes: number;
  showStatusBar: boolean;
  notifyOnHighUsage: boolean;
  highUsageThreshold: number; // percentage 0–100
}

export interface Database {
  accounts: Account[];
  lastUpdated: string;
  settings: GlobalSettings;
}

// Messages sent from WebView → Extension
export type WebviewToExtension =
  | { type: 'refresh'; accountId: string }
  | { type: 'refreshAll' }
  | { type: 'addAccount'; account: Omit<Account, 'id' | 'status' | 'usage' | 'lastRefreshed'> }
  | { type: 'updateAccount'; account: Account }
  | { type: 'deleteAccount'; accountId: string }
  | { type: 'authenticate'; accountId: string }
  | { type: 'saveSettings'; settings: GlobalSettings }
  | { type: 'clearLogs' }
  | { type: 'ready' };

// Messages sent from WebView → Extension (additions)
// (clearLogs is added here; base type union extended below)
export type WebviewToExtensionExtra =
  | { type: 'clearLogs' };

// Messages sent from Extension → WebView
export type ExtensionToWebview =
  | { type: 'init'; data: Database }
  | { type: 'accountUpdated'; account: Account }
  | { type: 'allUpdated'; data: Database }
  | { type: 'error'; accountId: string; message: string }
  | { type: 'authStatus'; accountId: string; status: 'waiting_email' | 'got_link' | 'authenticated' | 'failed'; message?: string }
  | { type: 'log'; entry: import('./services/logService').LogEntry }
  | { type: 'logsInit'; entries: import('./services/logService').LogEntry[] };
