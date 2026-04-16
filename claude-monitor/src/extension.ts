import * as vscode from 'vscode';
import { v4 as uuidv4 } from 'uuid';
import { StorageService } from './services/storageService';
import { ClaudeAuthService } from './services/claudeAuthService';
import { UsageService } from './services/usageService';
import { EmailService } from './services/emailService';
import { LogService } from './services/logService';
import { ClaudeCodeService } from './services/claudeCodeService';
import { DashboardPanel } from './panels/DashboardPanel';
import { Account, WebviewToExtension, Database } from './types';

let storageService: StorageService;
let authService: ClaudeAuthService;
let usageService: UsageService;
let emailService: EmailService;
let logService: LogService;
let claudeCodeService: ClaudeCodeService;
let statusBarItem: vscode.StatusBarItem;
let refreshTimer: NodeJS.Timeout | undefined;

export function activate(context: vscode.ExtensionContext) {
  storageService = new StorageService(context.globalStoragePath);
  authService = new ClaudeAuthService();
  usageService = new UsageService();
  emailService = new EmailService();
  logService = new LogService();
  claudeCodeService = new ClaudeCodeService();

  logService.info('system', 'Claude Monitor extension activated');
  logService.info('system', `Database: ${storageService.getDbPath()}`);
  logService.info('system', `Accounts loaded: ${storageService.getAccounts().length}`);

  // Detect which account is currently active in Claude Code
  detectClaudeCodeAccount();

  // Forward new log entries to the open WebView in real-time
  const unsubLog = logService.onEntry(entry => {
    DashboardPanel.currentPanel?.sendMessage({ type: 'log', entry });
  });
  context.subscriptions.push({ dispose: unsubLog });

  // Status bar
  statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  statusBarItem.command = 'claude-monitor.openDashboard';
  context.subscriptions.push(statusBarItem);
  updateStatusBar();

  context.subscriptions.push(
    vscode.commands.registerCommand('claude-monitor.openDashboard', () => {
      const panel = DashboardPanel.createOrShow(context.extensionUri, handleWebviewMessage);
      panel.sendMessage({ type: 'init', data: enrichDb(storageService.getDatabase()) });
      panel.sendMessage({ type: 'logsInit', entries: logService.getAll() });
    }),

    vscode.commands.registerCommand('claude-monitor.addAccount', () => {
      vscode.commands.executeCommand('claude-monitor.openDashboard');
    }),

    vscode.commands.registerCommand('claude-monitor.refreshAll', () => {
      refreshAllAccounts();
    })
  );

  autoRefreshAccounts();
  scheduleRefresh();
}

// ── Claude Code account detection ────────────────────────────────────────────
function detectClaudeCodeAccount(): void {
  const ccInfo = claudeCodeService.detectCurrentAccount(logService);

  if (!ccInfo.isInstalled) {
    logService.info('system', 'Claude Code not detected (~/.claude not found)');
    return;
  }

  logService.info('system', `Claude Code installed${ccInfo.email ? ` — current account: ${ccInfo.email}` : ' — could not determine current account'}`);

  const accounts = storageService.getAccounts();

  // Clear previous auto-detections, keep manual pins
  let changed = false;
  for (const acc of accounts) {
    if (acc.claudeCodeDetected) {
      acc.claudeCodeDetected = false;
      if (!acc.isClaudeCodeAccount) {
        // Was only auto-detected, not manually pinned — clear it
      }
      changed = true;
    }
  }

  if (ccInfo.email) {
    const match = claudeCodeService.findMatchingAccount(accounts, ccInfo);
    if (match) {
      match.claudeCodeDetected = true;
      if (!accounts.some(a => a.isClaudeCodeAccount)) {
        // No manual pin — auto-set
        match.isClaudeCodeAccount = true;
      }
      logService.success('system', `Matched Claude Code account → "${match.name}" (${match.email})`);
      storageService.updateAccount(match);
      changed = true;
    } else {
      logService.info('system', `Current Claude Code account (${ccInfo.email}) is not in monitored accounts list`);
    }
  }

  if (changed) sendFullUpdate();
}

// ── Webview message handler ──────────────────────────────────────────────────
async function handleWebviewMessage(msg: WebviewToExtension) {
  switch (msg.type) {
    case 'ready': {
      if (DashboardPanel.currentPanel) {
        DashboardPanel.currentPanel.sendMessage({ type: 'init', data: enrichDb(storageService.getDatabase()) });
        DashboardPanel.currentPanel.sendMessage({ type: 'logsInit', entries: logService.getAll() });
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
      // IMAP test sentinel
      if (account.name === '__imap_test__') {
        if (!account.emailConfig) return;
        const ok = await emailService.testConnection(account.emailConfig, logService, account.id, account.name);
        DashboardPanel.currentPanel?.sendMessage({
          type: 'error', accountId: account.id,
          message: ok ? '✓ IMAP connection successful!' : '✗ IMAP connection failed — check host/port/credentials.',
        });
        return;
      }
      logService.info('system', `Account added: ${account.email}`, { accountId: account.id, accountName: account.name });
      storageService.addAccount(account);
      sendFullUpdate();
      updateStatusBar();
      break;
    }

    case 'updateAccount': {
      logService.info('system', `Account updated: ${msg.account.email}`, { accountId: msg.account.id, accountName: msg.account.name });
      storageService.updateAccount(msg.account);
      sendFullUpdate();
      updateStatusBar();
      break;
    }

    case 'deleteAccount': {
      const acc = storageService.getAccount(msg.accountId);
      logService.info('system', `Account deleted: ${acc?.email ?? msg.accountId}`);
      storageService.deleteAccount(msg.accountId);
      sendFullUpdate();
      updateStatusBar();
      break;
    }

    case 'refresh':
      await refreshAccount(msg.accountId);
      break;

    case 'refreshAll':
      await refreshAllAccounts();
      break;

    case 'authenticate':
      await authenticateAccount(msg.accountId);
      break;

    case 'switchClaudeCode':
      await switchClaudeCodeAccount(msg.accountId);
      break;

    case 'saveSettings':
      storageService.updateSettings(msg.settings);
      logService.info('system', `Settings saved (interval: ${msg.settings.refreshIntervalMinutes}m)`);
      scheduleRefresh();
      sendFullUpdate();
      break;

    case 'clearLogs':
      logService.clear();
      logService.info('system', 'Logs cleared');
      break;
  }
}

// ── Switch Claude Code account ───────────────────────────────────────────────
async function switchClaudeCodeAccount(accountId: string): Promise<void> {
  const account = storageService.getAccount(accountId);
  if (!account) return;
  const ctx = { accountId, accountName: account.name };

  logService.info('system', `=== Switching Claude Code to "${account.name}" ===`, ctx);
  const result = claudeCodeService.switchToAccount(account, logService);

  if (result.success) {
    logService.success('system', result.message, ctx);
    if (result.backupPath) {
      logService.info('system', `Original credentials backed up to: ${result.backupPath}`, ctx);
    }

    // Clear previous CC account flags
    const accounts = storageService.getAccounts();
    for (const acc of accounts) {
      if (acc.isClaudeCodeAccount && acc.id !== accountId) {
        acc.isClaudeCodeAccount = false;
        acc.claudeCodeDetected = false;
        storageService.updateAccount(acc);
      }
    }

    // Set this one as active
    account.isClaudeCodeAccount = true;
    account.claudeCodeDetected = false; // now manually set
    storageService.updateAccount(account);

    DashboardPanel.currentPanel?.sendMessage({
      type: 'switchResult', accountId, success: true, message: result.message,
    });
    sendFullUpdate();
    updateStatusBar();

    vscode.window.showInformationMessage(
      result.message,
      'Reload Window'
    ).then(choice => {
      if (choice === 'Reload Window') {
        vscode.commands.executeCommand('workbench.action.reloadWindow');
      }
    });
  } else {
    logService.error('system', `Switch failed: ${result.message}`, ctx);
    DashboardPanel.currentPanel?.sendMessage({
      type: 'switchResult', accountId, success: false, message: result.message,
    });
    vscode.window.showErrorMessage(`Switch failed: ${result.message}`);
  }
}

// ── Refresh ───────────────────────────────────────────────────────────────────
async function refreshAccount(accountId: string): Promise<void> {
  const account = storageService.getAccount(accountId);
  if (!account) return;

  logService.info('usage', `Refreshing "${account.name}"...`, { accountId, accountName: account.name });

  account.status = 'pending';
  storageService.updateAccount(account);
  DashboardPanel.currentPanel?.sendMessage({ type: 'accountUpdated', account });

  try {
    const usage = await usageService.fetchUsage(account, logService);
    account.usage = usage;
    account.plan = usage.plan;
    account.status = 'active';
    account.lastRefreshed = new Date().toISOString();
    account.lastError = undefined;

    // Also fetch plan/subscription info (non-fatal if fails)
    try {
      const planInfo = await usageService.fetchPlanInfo(account, logService);
      if (planInfo) {
        account.planInfo = planInfo;
        account.plan = planInfo.displayName;
        logService.success('usage', `Plan: ${planInfo.displayName}${planInfo.daysUntilRenewal !== undefined ? `, ${planInfo.daysUntilRenewal}d until renewal` : ''}`, { accountId, accountName: account.name });
      }
    } catch { /* non-fatal */ }

    logService.success('usage', `"${account.name}" updated — daily ${usage.daily.used}/${usage.daily.limit} (${usage.daily.percentUsed}%)`, { accountId, accountName: account.name });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    account.status = 'error';
    account.lastError = message;
    account.lastRefreshed = new Date().toISOString();
    logService.error('usage', `"${account.name}" refresh failed: ${message}`, { accountId, accountName: account.name });
  }

  storageService.updateAccount(account);
  DashboardPanel.currentPanel?.sendMessage({ type: 'accountUpdated', account });
  updateStatusBar();
}

async function refreshAllAccounts(): Promise<void> {
  const accounts = storageService.getAccounts();
  logService.info('system', `Refreshing all ${accounts.length} account(s)...`);
  await Promise.all(accounts.map(a => refreshAccount(a.id)));
  sendFullUpdate();
}

async function autoRefreshAccounts(): Promise<void> {
  const accounts = storageService.getAccounts().filter(a => a.autoRefresh && a.sessionCookies);
  if (accounts.length === 0) return;
  logService.info('system', `Auto-refresh: ${accounts.length} account(s) with sessions`);
  for (const account of accounts) await refreshAccount(account.id);
}

// ── Authentication ────────────────────────────────────────────────────────────
async function authenticateAccount(accountId: string): Promise<void> {
  const account = storageService.getAccount(accountId);
  if (!account) return;
  const ctx = { accountId, accountName: account.name };

  logService.info('auth', `=== Starting authentication for "${account.name}" (${account.email}) ===`, ctx);

  const send = (status: 'waiting_email' | 'got_link' | 'authenticated' | 'failed', message?: string) =>
    DashboardPanel.currentPanel?.sendMessage({ type: 'authStatus', accountId, status, message });

  try {
    if (!account.emailConfig) throw new Error('No IMAP config found. Edit the account and add IMAP settings first.');

    const cookiesJson = await authService.authenticate(account, logService, statusMsg => {
      if (/inbox|poll/i.test(statusMsg)) send('waiting_email', statusMsg);
      else if (/found/i.test(statusMsg)) send('got_link', statusMsg);
    });

    if (!cookiesJson) throw new Error('Authentication returned no session data.');

    account.sessionCookies = cookiesJson;
    account.sessionExpiry = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    account.status = 'active';
    account.lastError = undefined;
    storageService.updateAccount(account);

    send('authenticated');
    DashboardPanel.currentPanel?.sendMessage({ type: 'accountUpdated', account });
    logService.success('auth', `=== "${account.name}" authenticated ===`, ctx);

    await refreshAccount(accountId);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    account.status = 'error';
    account.lastError = message;
    storageService.updateAccount(account);
    send('failed', message);
    DashboardPanel.currentPanel?.sendMessage({ type: 'accountUpdated', account });
    logService.error('auth', `=== Authentication failed: ${message} ===`, ctx);
  }
}

// ── Status bar ────────────────────────────────────────────────────────────────
function updateStatusBar(): void {
  const settings = storageService.getSettings();
  if (!settings.showStatusBar) { statusBarItem.hide(); return; }

  const accounts = storageService.getAccounts();
  if (accounts.length === 0) {
    statusBarItem.text = '$(hubot) Claude Monitor';
    statusBarItem.tooltip = 'No accounts configured';
    statusBarItem.show();
    return;
  }

  const active = accounts.filter(a => a.status === 'active');
  const errors = accounts.filter(a => a.status === 'error');
  const ccAccount = accounts.find(a => a.isClaudeCodeAccount || a.claudeCodeDetected);
  const highUsage = active.filter(a => (a.usage?.daily.percentUsed ?? 0) >= (settings.highUsageThreshold || 80));

  let icon = '$(hubot)';
  let text = `Claude: ${active.length}/${accounts.length} OK`;

  if (ccAccount?.usage) {
    const pct = ccAccount.usage.daily.percentUsed;
    text = `Claude Code: ${pct}% daily`;
    icon = pct >= 80 ? '$(warning)' : '$(hubot)';
  }

  if (highUsage.length > 0) { icon = '$(warning)'; text = `Claude: High usage (${highUsage.length})`; }
  else if (errors.length > 0) { icon = '$(warning)'; text += ` · ${errors.length} err`; }

  statusBarItem.text = `${icon} ${text}`;
  statusBarItem.tooltip = accounts.map(a => {
    const d = a.usage?.daily;
    const cc = (a.isClaudeCodeAccount || a.claudeCodeDetected) ? ' ⚡CC' : '';
    return `${a.name}${cc}: ${d ? `${d.used}/${d.limit <= 0 ? '∞' : d.limit} daily (${d.percentUsed}%)` : 'No data'} [${a.status}]`;
  }).join('\n');
  statusBarItem.show();
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function enrichDb(db: Database): Database & { dbPath: string } {
  return { ...db, dbPath: storageService.getDbPath() };
}

function sendFullUpdate(): void {
  DashboardPanel.currentPanel?.sendMessage({ type: 'allUpdated', data: enrichDb(storageService.getDatabase()) });
}

function scheduleRefresh(): void {
  if (refreshTimer) clearInterval(refreshTimer);
  const intervalMs = (storageService.getSettings().refreshIntervalMinutes || 30) * 60 * 1000;
  refreshTimer = setInterval(async () => {
    logService.info('system', 'Scheduled auto-refresh triggered');
    detectClaudeCodeAccount();
    await autoRefreshAccounts();
    sendFullUpdate();
    updateStatusBar();
  }, intervalMs);
}

export function deactivate() {
  if (refreshTimer) clearInterval(refreshTimer);
  statusBarItem?.dispose();
}
