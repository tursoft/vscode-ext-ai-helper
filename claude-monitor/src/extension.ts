import * as vscode from 'vscode';
import { v4 as uuidv4 } from 'uuid';
import { StorageService } from './services/storageService';
import { ClaudeAuthService } from './services/claudeAuthService';
import { UsageService } from './services/usageService';
import { EmailService } from './services/emailService';
import { DashboardPanel } from './panels/DashboardPanel';
import { Account, WebviewToExtension, Database } from './types';

let storageService: StorageService;
let authService: ClaudeAuthService;
let usageService: UsageService;
let emailService: EmailService;
let statusBarItem: vscode.StatusBarItem;
let refreshTimer: NodeJS.Timeout | undefined;

export function activate(context: vscode.ExtensionContext) {
  // Initialize services
  storageService = new StorageService(context.globalStoragePath);
  authService = new ClaudeAuthService();
  usageService = new UsageService();
  emailService = new EmailService();

  // Status bar
  statusBarItem = vscode.window.createStatusBarItem(
    vscode.StatusBarAlignment.Right,
    100
  );
  statusBarItem.command = 'claude-monitor.openDashboard';
  context.subscriptions.push(statusBarItem);
  updateStatusBar();

  // Register commands
  context.subscriptions.push(
    vscode.commands.registerCommand('claude-monitor.openDashboard', () => {
      const panel = DashboardPanel.createOrShow(context.extensionUri, handleWebviewMessage);
      // Send current data immediately
      const db = storageService.getDatabase();
      panel.sendMessage({
        type: 'init',
        data: { ...db, dbPath: storageService.getDbPath() } as Database & { dbPath: string },
      });
    }),

    vscode.commands.registerCommand('claude-monitor.addAccount', () => {
      vscode.commands.executeCommand('claude-monitor.openDashboard');
    }),

    vscode.commands.registerCommand('claude-monitor.refreshAll', () => {
      refreshAllAccounts();
    })
  );

  // Auto-refresh on startup
  autoRefreshAccounts();

  // Schedule periodic refresh
  scheduleRefresh();
}

// ── Webview message handler ─────────────────────────────────────────────────
async function handleWebviewMessage(msg: WebviewToExtension) {
  switch (msg.type) {
    case 'ready': {
      if (DashboardPanel.currentPanel) {
        const db = storageService.getDatabase();
        DashboardPanel.currentPanel.sendMessage({
          type: 'init',
          data: { ...db, dbPath: storageService.getDbPath() } as Database & { dbPath: string },
        });
      }
      break;
    }

    case 'addAccount': {
      const account: Account = {
        id: uuidv4(),
        name: msg.account.name,
        email: msg.account.email,
        autoRefresh: msg.account.autoRefresh ?? true,
        emailConfig: msg.account.emailConfig,
        status: 'unauthenticated',
      };

      // Handle IMAP test (special name convention)
      if (account.name === '__imap_test__') {
        if (!account.emailConfig) {
          DashboardPanel.currentPanel?.sendMessage({
            type: 'error',
            accountId: account.id,
            message: 'No IMAP config to test.',
          });
          return;
        }
        const ok = await emailService.testConnection(account.emailConfig);
        DashboardPanel.currentPanel?.sendMessage({
          type: 'error',
          accountId: account.id,
          message: ok ? '✓ IMAP connection successful!' : '✗ IMAP connection failed. Check host/port/credentials.',
        });
        return;
      }

      storageService.addAccount(account);
      sendFullUpdate();
      updateStatusBar();
      break;
    }

    case 'updateAccount': {
      const updated = msg.account;
      storageService.updateAccount(updated);
      sendFullUpdate();
      updateStatusBar();
      break;
    }

    case 'deleteAccount': {
      storageService.deleteAccount(msg.accountId);
      sendFullUpdate();
      updateStatusBar();
      break;
    }

    case 'refresh': {
      await refreshAccount(msg.accountId);
      break;
    }

    case 'refreshAll': {
      await refreshAllAccounts();
      break;
    }

    case 'authenticate': {
      await authenticateAccount(msg.accountId);
      break;
    }

    case 'saveSettings': {
      storageService.updateSettings(msg.settings);
      scheduleRefresh(); // re-schedule with new interval
      sendFullUpdate();
      break;
    }
  }
}

// ── Account refresh ─────────────────────────────────────────────────────────
async function refreshAccount(accountId: string): Promise<void> {
  const account = storageService.getAccount(accountId);
  if (!account) return;

  // Mark as pending
  account.status = 'pending';
  storageService.updateAccount(account);
  DashboardPanel.currentPanel?.sendMessage({ type: 'accountUpdated', account });

  try {
    const usage = await usageService.fetchUsage(account);
    account.usage = usage;
    account.plan = usage.plan;
    account.status = 'active';
    account.lastRefreshed = new Date().toISOString();
    account.lastError = undefined;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    account.status = 'error';
    account.lastError = msg;
    account.lastRefreshed = new Date().toISOString();
  }

  storageService.updateAccount(account);
  DashboardPanel.currentPanel?.sendMessage({ type: 'accountUpdated', account });
  updateStatusBar();
}

async function refreshAllAccounts(): Promise<void> {
  const accounts = storageService.getAccounts();
  if (accounts.length === 0) return;

  await Promise.all(accounts.map((a) => refreshAccount(a.id)));

  // Send a full update after all done
  sendFullUpdate();
}

async function autoRefreshAccounts(): Promise<void> {
  const accounts = storageService.getAccounts().filter((a) => a.autoRefresh);
  if (accounts.length === 0) return;

  for (const account of accounts) {
    if (account.sessionCookies) {
      await refreshAccount(account.id);
    }
  }
}

// ── Authentication ──────────────────────────────────────────────────────────
async function authenticateAccount(accountId: string): Promise<void> {
  const account = storageService.getAccount(accountId);
  if (!account) return;

  const sendAuthStatus = (
    status: 'waiting_email' | 'got_link' | 'authenticated' | 'failed',
    message?: string
  ) => {
    DashboardPanel.currentPanel?.sendMessage({
      type: 'authStatus',
      accountId,
      status,
      message,
    });
  };

  try {
    if (!account.emailConfig) {
      throw new Error(
        'No IMAP config found. Please edit the account and add IMAP settings first.'
      );
    }

    const cookiesJson = await authService.authenticate(account, (statusMsg) => {
      // Map status messages to steps
      if (statusMsg.includes('inbox') || statusMsg.includes('Poll')) {
        sendAuthStatus('waiting_email', statusMsg);
      } else if (statusMsg.includes('found')) {
        sendAuthStatus('got_link', statusMsg);
      }
    });

    if (!cookiesJson) {
      throw new Error('Authentication returned no session data.');
    }

    account.sessionCookies = cookiesJson;
    account.sessionExpiry = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    account.status = 'active';
    account.lastError = undefined;
    storageService.updateAccount(account);

    sendAuthStatus('authenticated');
    DashboardPanel.currentPanel?.sendMessage({ type: 'accountUpdated', account });

    // Auto-fetch usage after auth
    await refreshAccount(accountId);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    account.status = 'error';
    account.lastError = msg;
    storageService.updateAccount(account);
    sendAuthStatus('failed', msg);
    DashboardPanel.currentPanel?.sendMessage({ type: 'accountUpdated', account });
  }
}

// ── Status bar ──────────────────────────────────────────────────────────────
function updateStatusBar(): void {
  const settings = storageService.getSettings();
  if (!settings.showStatusBar) {
    statusBarItem.hide();
    return;
  }

  const accounts = storageService.getAccounts();
  if (accounts.length === 0) {
    statusBarItem.text = '$(hubot) Claude Monitor';
    statusBarItem.tooltip = 'No accounts configured';
    statusBarItem.show();
    return;
  }

  const active = accounts.filter((a) => a.status === 'active');
  const errors = accounts.filter((a) => a.status === 'error');
  const unauth = accounts.filter((a) => a.status === 'unauthenticated');

  let icon = '$(hubot)';
  let text = `Claude: ${active.length}/${accounts.length} OK`;

  if (errors.length > 0) {
    icon = '$(warning)';
    text = `Claude: ${errors.length} error${errors.length > 1 ? 's' : ''}`;
  } else if (unauth.length === accounts.length) {
    icon = '$(lock)';
    text = 'Claude: Auth needed';
  }

  // Check high usage warning
  const highUsage = active.filter((a) => {
    const pct = a.usage?.daily.percentUsed ?? 0;
    return pct >= (settings.highUsageThreshold || 80);
  });

  if (highUsage.length > 0) {
    icon = '$(warning)';
    text = `Claude: High usage (${highUsage.length})`;
  }

  statusBarItem.text = `${icon} ${text}`;
  statusBarItem.tooltip = buildStatusBarTooltip(accounts);
  statusBarItem.show();
}

function buildStatusBarTooltip(accounts: Account[]): string {
  return accounts
    .map((a) => {
      const daily = a.usage?.daily;
      const usage = daily ? `${daily.used}/${daily.limit <= 0 ? '∞' : daily.limit} daily` : 'No data';
      return `${a.name}: ${usage} (${a.status})`;
    })
    .join('\n');
}

// ── Helpers ─────────────────────────────────────────────────────────────────
function sendFullUpdate(): void {
  if (DashboardPanel.currentPanel) {
    const db = storageService.getDatabase();
    DashboardPanel.currentPanel.sendMessage({
      type: 'allUpdated',
      data: { ...db, dbPath: storageService.getDbPath() } as Database & { dbPath: string },
    });
  }
}

function scheduleRefresh(): void {
  if (refreshTimer) {
    clearInterval(refreshTimer);
  }
  const settings = storageService.getSettings();
  const intervalMs = (settings.refreshIntervalMinutes || 30) * 60 * 1000;

  refreshTimer = setInterval(async () => {
    await autoRefreshAccounts();
    sendFullUpdate();
    updateStatusBar();
  }, intervalMs);
}

export function deactivate() {
  if (refreshTimer) clearInterval(refreshTimer);
  statusBarItem?.dispose();
}
