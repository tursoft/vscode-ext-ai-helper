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

export interface PlanInfo {
  plan: string;            // "free" | "pro" | "max" | "team" | "enterprise"
  displayName: string;     // "Claude Pro", "Claude Max", etc.
  renewalDate?: string;    // ISO date of next renewal
  daysUntilRenewal?: number;
  billingPeriod?: string;  // "monthly" | "annual"
  price?: string;          // "$20/month" etc.
  features?: string[];     // notable plan features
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
  sessionCookies?: string;
  sessionExpiry?: string;
  emailConfig?: EmailConfig;
  usage?: UsageData;
  plan?: string;
  planInfo?: PlanInfo;
  status: AccountStatus;
  lastError?: string;
  lastRefreshed?: string;
  autoRefresh: boolean;
  // Claude Code integration
  isClaudeCodeAccount?: boolean;  // manually pinned OR auto-detected as current CC account
  claudeCodeDetected?: boolean;   // true when auto-detected (read-only, not user-set)
}

export interface GlobalSettings {
  refreshIntervalMinutes: number;
  showStatusBar: boolean;
  notifyOnHighUsage: boolean;
  highUsageThreshold: number;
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
  | { type: 'switchClaudeCode'; accountId: string }
  | { type: 'saveSettings'; settings: GlobalSettings }
  | { type: 'clearLogs' }
  | { type: 'ready' };

// Messages sent from Extension → WebView
export type ExtensionToWebview =
  | { type: 'init'; data: Database }
  | { type: 'accountUpdated'; account: Account }
  | { type: 'allUpdated'; data: Database }
  | { type: 'error'; accountId: string; message: string }
  | { type: 'authStatus'; accountId: string; status: 'waiting_email' | 'got_link' | 'authenticated' | 'failed'; message?: string }
  | { type: 'switchResult'; accountId: string; success: boolean; message: string }
  | { type: 'log'; entry: import('./services/logService').LogEntry }
  | { type: 'logsInit'; entries: import('./services/logService').LogEntry[] };
