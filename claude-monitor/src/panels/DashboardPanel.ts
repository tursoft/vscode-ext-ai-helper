import * as vscode from 'vscode';
import { Database, Account, WebviewToExtension, ExtensionToWebview, GlobalSettings } from '../types';

export class DashboardPanel {
  public static currentPanel: DashboardPanel | undefined;
  private readonly _panel: vscode.WebviewPanel;
  private _disposables: vscode.Disposable[] = [];
  private _onMessage: (msg: WebviewToExtension) => void;

  private constructor(
    panel: vscode.WebviewPanel,
    onMessage: (msg: WebviewToExtension) => void
  ) {
    this._panel = panel;
    this._onMessage = onMessage;

    this._panel.webview.onDidReceiveMessage(
      (message: WebviewToExtension) => this._onMessage(message),
      null,
      this._disposables
    );

    this._panel.onDidDispose(() => this.dispose(), null, this._disposables);
    this._panel.webview.html = this._getHtmlContent();
  }

  public static createOrShow(
    extensionUri: vscode.Uri,
    onMessage: (msg: WebviewToExtension) => void
  ): DashboardPanel {
    const column = vscode.window.activeTextEditor
      ? vscode.window.activeTextEditor.viewColumn
      : undefined;

    if (DashboardPanel.currentPanel) {
      DashboardPanel.currentPanel._panel.reveal(column);
      return DashboardPanel.currentPanel;
    }

    const panel = vscode.window.createWebviewPanel(
      'claudeMonitor',
      'Claude Monitor',
      column || vscode.ViewColumn.One,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [extensionUri],
      }
    );

    DashboardPanel.currentPanel = new DashboardPanel(panel, onMessage);
    return DashboardPanel.currentPanel;
  }

  public sendMessage(message: ExtensionToWebview): void {
    this._panel.webview.postMessage(message);
  }

  public dispose(): void {
    DashboardPanel.currentPanel = undefined;
    this._panel.dispose();
    while (this._disposables.length) {
      const d = this._disposables.pop();
      if (d) d.dispose();
    }
  }

  private _getHtmlContent(): string {
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Claude Monitor</title>
<style>
  :root {
    --bg: var(--vscode-editor-background);
    --bg-secondary: var(--vscode-sideBar-background, #1e1e2e);
    --bg-card: var(--vscode-editorWidget-background, #252537);
    --bg-hover: var(--vscode-list-hoverBackground, #2a2a3d);
    --fg: var(--vscode-foreground, #cdd6f4);
    --fg-dim: var(--vscode-descriptionForeground, #7f849c);
    --fg-bright: var(--vscode-editor-foreground, #cdd6f4);
    --accent: #cc785c;
    --accent-light: #e8a88a;
    --border: var(--vscode-widget-border, #313244);
    --input-bg: var(--vscode-input-background, #1e1e2e);
    --input-border: var(--vscode-input-border, #45475a);
    --btn-bg: var(--vscode-button-background, #cc785c);
    --btn-fg: var(--vscode-button-foreground, #ffffff);
    --success: #a6e3a1;
    --warning: #f9e2af;
    --error: #f38ba8;
    --info: #89dceb;
    --radius: 8px;
    --radius-sm: 5px;
    --shadow: 0 2px 12px rgba(0,0,0,0.3);
  }

  * { box-sizing: border-box; margin: 0; padding: 0; }

  body {
    font-family: var(--vscode-font-family, 'Segoe UI', system-ui, sans-serif);
    font-size: 13px;
    background: var(--bg);
    color: var(--fg);
    min-height: 100vh;
    overflow-x: hidden;
  }

  /* ── Layout ─────────────────────────── */
  .app { display: flex; flex-direction: column; height: 100vh; }

  .header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 12px 20px;
    background: var(--bg-secondary);
    border-bottom: 1px solid var(--border);
    flex-shrink: 0;
  }

  .header-left {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .logo {
    width: 28px; height: 28px;
    background: var(--accent);
    border-radius: 6px;
    display: flex; align-items: center; justify-content: center;
    font-size: 16px;
    flex-shrink: 0;
  }

  .header h1 {
    font-size: 15px;
    font-weight: 600;
    color: var(--fg-bright);
  }

  .header-right { display: flex; align-items: center; gap: 8px; }

  /* ── Tabs ─────────────────────────────── */
  .tabs {
    display: flex;
    gap: 2px;
    padding: 8px 20px 0;
    background: var(--bg-secondary);
    border-bottom: 1px solid var(--border);
    flex-shrink: 0;
  }

  .tab {
    padding: 7px 14px;
    border: none;
    background: transparent;
    color: var(--fg-dim);
    cursor: pointer;
    font-size: 13px;
    border-radius: var(--radius-sm) var(--radius-sm) 0 0;
    border-bottom: 2px solid transparent;
    transition: all 0.15s;
  }

  .tab:hover { color: var(--fg); background: var(--bg-hover); }

  .tab.active {
    color: var(--accent);
    border-bottom-color: var(--accent);
    font-weight: 600;
  }

  /* ── Content ──────────────────────────── */
  .content {
    flex: 1;
    overflow-y: auto;
    padding: 20px;
  }

  .tab-pane { display: none; }
  .tab-pane.active { display: block; }

  /* ── Buttons ──────────────────────────── */
  .btn {
    display: inline-flex; align-items: center; gap: 6px;
    padding: 6px 12px;
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    cursor: pointer;
    font-size: 12px;
    font-weight: 500;
    transition: all 0.15s;
    white-space: nowrap;
  }

  .btn-primary {
    background: var(--accent);
    color: #fff;
    border-color: var(--accent);
  }
  .btn-primary:hover { background: var(--accent-light); border-color: var(--accent-light); }

  .btn-secondary {
    background: transparent;
    color: var(--fg);
    border-color: var(--border);
  }
  .btn-secondary:hover { background: var(--bg-hover); }

  .btn-ghost {
    background: transparent;
    color: var(--fg-dim);
    border-color: transparent;
    padding: 4px 8px;
  }
  .btn-ghost:hover { color: var(--fg); background: var(--bg-hover); }

  .btn-danger {
    background: transparent;
    color: var(--error);
    border-color: var(--error);
  }
  .btn-danger:hover { background: rgba(243,139,168,0.15); }

  .btn:disabled { opacity: 0.5; cursor: not-allowed; }

  /* ── Cards ───────────────────────────── */
  .card {
    background: var(--bg-card);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 16px;
    box-shadow: var(--shadow);
  }

  /* ── Dashboard grid ───────────────────── */
  .accounts-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
    gap: 16px;
  }

  .account-card {
    background: var(--bg-card);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 16px;
    box-shadow: var(--shadow);
    transition: border-color 0.15s;
  }

  .account-card:hover { border-color: var(--accent); }

  .account-card-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    margin-bottom: 12px;
  }

  .account-info { flex: 1; min-width: 0; }

  .account-name {
    font-size: 14px;
    font-weight: 600;
    color: var(--fg-bright);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .account-email {
    font-size: 11px;
    color: var(--fg-dim);
    margin-top: 2px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .account-meta {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
    margin-left: 8px;
  }

  /* Status dot */
  .status-dot {
    width: 8px; height: 8px;
    border-radius: 50%;
    flex-shrink: 0;
  }
  .status-dot.active { background: var(--success); box-shadow: 0 0 6px var(--success); }
  .status-dot.error { background: var(--error); box-shadow: 0 0 6px var(--error); }
  .status-dot.pending { background: var(--warning); animation: pulse 1.5s infinite; }
  .status-dot.unauthenticated { background: var(--fg-dim); }

  @keyframes pulse {
    0%, 100% { opacity: 1; }
    50% { opacity: 0.3; }
  }

  /* Plan badge */
  .badge {
    display: inline-flex;
    align-items: center;
    padding: 2px 8px;
    border-radius: 20px;
    font-size: 10px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.5px;
  }

  .badge-pro { background: rgba(204,120,92,0.2); color: var(--accent-light); border: 1px solid rgba(204,120,92,0.4); }
  .badge-free { background: rgba(137,220,235,0.15); color: var(--info); border: 1px solid rgba(137,220,235,0.3); }
  .badge-team { background: rgba(166,227,161,0.15); color: var(--success); border: 1px solid rgba(166,227,161,0.3); }
  .badge-unknown { background: rgba(127,132,156,0.15); color: var(--fg-dim); border: 1px solid var(--border); }

  /* Usage bars */
  .usage-section { margin-top: 12px; }

  .usage-row {
    margin-bottom: 10px;
  }

  .usage-label {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 5px;
    font-size: 11px;
  }

  .usage-label-name { color: var(--fg-dim); font-weight: 500; }

  .usage-label-count { color: var(--fg); font-weight: 600; }

  .progress-bar {
    height: 6px;
    background: var(--bg-hover);
    border-radius: 3px;
    overflow: hidden;
  }

  .progress-fill {
    height: 100%;
    border-radius: 3px;
    transition: width 0.5s ease, background 0.3s;
  }

  .progress-fill.low { background: var(--success); }
  .progress-fill.medium { background: var(--warning); }
  .progress-fill.high { background: var(--error); }

  .usage-reset {
    font-size: 10px;
    color: var(--fg-dim);
    margin-top: 3px;
  }

  .account-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-top: 12px;
    padding-top: 10px;
    border-top: 1px solid var(--border);
  }

  .last-updated {
    font-size: 10px;
    color: var(--fg-dim);
  }

  .account-actions { display: flex; gap: 4px; }

  .error-msg {
    font-size: 11px;
    color: var(--error);
    margin-top: 8px;
    padding: 6px 8px;
    background: rgba(243,139,168,0.1);
    border-radius: var(--radius-sm);
    border-left: 3px solid var(--error);
  }

  .unauth-prompt {
    margin-top: 10px;
    padding: 10px;
    background: rgba(249,226,175,0.08);
    border-radius: var(--radius-sm);
    border: 1px dashed rgba(249,226,175,0.3);
    text-align: center;
    color: var(--warning);
    font-size: 11px;
  }

  /* ── Empty state ──────────────────────── */
  .empty-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 60px 20px;
    text-align: center;
    color: var(--fg-dim);
  }

  .empty-state-icon {
    font-size: 48px;
    margin-bottom: 16px;
    opacity: 0.6;
  }

  .empty-state h2 { font-size: 16px; color: var(--fg); margin-bottom: 8px; }
  .empty-state p { font-size: 13px; max-width: 320px; line-height: 1.6; margin-bottom: 20px; }

  /* ── Accounts management tab ──────────── */
  .accounts-list { display: flex; flex-direction: column; gap: 12px; }

  .account-list-item {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 16px;
    background: var(--bg-card);
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }

  .account-list-item:hover { border-color: var(--accent); }

  .account-list-info { flex: 1; min-width: 0; }

  .account-list-actions { display: flex; gap: 6px; flex-shrink: 0; }

  /* ── Modal ────────────────────────────── */
  .modal-overlay {
    display: none;
    position: fixed; inset: 0;
    background: rgba(0,0,0,0.6);
    z-index: 100;
    align-items: center;
    justify-content: center;
    padding: 20px;
  }

  .modal-overlay.open { display: flex; }

  .modal {
    background: var(--bg-card);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 24px;
    width: 100%;
    max-width: 520px;
    max-height: 90vh;
    overflow-y: auto;
    box-shadow: 0 8px 32px rgba(0,0,0,0.5);
  }

  .modal-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 20px;
  }

  .modal-title { font-size: 15px; font-weight: 600; color: var(--fg-bright); }

  /* ── Forms ────────────────────────────── */
  .form-group { margin-bottom: 14px; }

  .form-label {
    display: block;
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    color: var(--fg-dim);
    margin-bottom: 5px;
  }

  .form-input, .form-select {
    width: 100%;
    padding: 7px 10px;
    background: var(--input-bg);
    border: 1px solid var(--input-border);
    border-radius: var(--radius-sm);
    color: var(--fg);
    font-size: 13px;
    outline: none;
    transition: border-color 0.15s;
  }

  .form-input:focus, .form-select:focus {
    border-color: var(--accent);
  }

  .form-row {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }

  .form-hint {
    font-size: 10px;
    color: var(--fg-dim);
    margin-top: 4px;
  }

  .section-divider {
    border: none;
    border-top: 1px solid var(--border);
    margin: 16px 0;
  }

  .section-title {
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    color: var(--fg-dim);
    margin-bottom: 12px;
  }

  .form-footer {
    display: flex;
    gap: 8px;
    justify-content: flex-end;
    margin-top: 20px;
    padding-top: 16px;
    border-top: 1px solid var(--border);
  }

  /* ── Settings tab ─────────────────────── */
  .settings-grid { max-width: 500px; }

  .setting-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 12px 0;
    border-bottom: 1px solid var(--border);
  }

  .setting-info h3 { font-size: 13px; font-weight: 500; color: var(--fg); }
  .setting-info p { font-size: 11px; color: var(--fg-dim); margin-top: 2px; }

  .toggle {
    width: 36px; height: 20px;
    background: var(--border);
    border-radius: 10px;
    position: relative;
    cursor: pointer;
    transition: background 0.2s;
    flex-shrink: 0;
    border: none;
    outline: none;
  }

  .toggle.on { background: var(--accent); }

  .toggle::after {
    content: '';
    position: absolute;
    width: 14px; height: 14px;
    border-radius: 50%;
    background: white;
    top: 3px; left: 3px;
    transition: left 0.2s;
  }

  .toggle.on::after { left: 19px; }

  /* ── Auth status modal ─────────────────── */
  .auth-status {
    text-align: center;
    padding: 10px 0;
  }

  .auth-steps { list-style: none; text-align: left; margin-top: 16px; }

  .auth-step {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 0;
    color: var(--fg-dim);
    font-size: 12px;
    border-bottom: 1px solid var(--border);
  }

  .auth-step:last-child { border-bottom: none; }

  .auth-step.done { color: var(--success); }
  .auth-step.active { color: var(--fg); font-weight: 500; }
  .auth-step.error { color: var(--error); }

  .step-icon { font-size: 14px; width: 20px; text-align: center; }

  /* ── Spinner ───────────────────────────── */
  .spinner {
    display: inline-block;
    width: 16px; height: 16px;
    border: 2px solid var(--border);
    border-top-color: var(--accent);
    border-radius: 50%;
    animation: spin 0.7s linear infinite;
  }

  @keyframes spin { to { transform: rotate(360deg); } }

  /* ── Toast ─────────────────────────────── */
  .toast-container {
    position: fixed;
    bottom: 16px; right: 16px;
    z-index: 200;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .toast {
    padding: 10px 14px;
    border-radius: var(--radius-sm);
    font-size: 12px;
    font-weight: 500;
    animation: slideIn 0.2s ease;
    max-width: 280px;
  }

  .toast-success { background: rgba(166,227,161,0.2); color: var(--success); border: 1px solid rgba(166,227,161,0.4); }
  .toast-error { background: rgba(243,139,168,0.2); color: var(--error); border: 1px solid rgba(243,139,168,0.4); }
  .toast-info { background: rgba(137,220,235,0.2); color: var(--info); border: 1px solid rgba(137,220,235,0.4); }

  @keyframes slideIn {
    from { transform: translateX(100%); opacity: 0; }
    to { transform: translateX(0); opacity: 1; }
  }

  /* ── Misc ──────────────────────────────── */
  .text-dim { color: var(--fg-dim); }
  .mt-4 { margin-top: 16px; }
  .flex-gap { display: flex; gap: 8px; align-items: center; }
  .db-path { font-size: 10px; color: var(--fg-dim); margin-top: 4px; word-break: break-all; }
</style>
</head>
<body>
<div class="app">

  <!-- Header -->
  <div class="header">
    <div class="header-left">
      <div class="logo">🤖</div>
      <h1>Claude Monitor</h1>
    </div>
    <div class="header-right">
      <button class="btn btn-ghost" id="btnRefreshAll" title="Refresh all accounts">
        <span id="refreshIcon">↺</span> Refresh
      </button>
      <button class="btn btn-primary" id="btnAddAccount">+ Add Account</button>
    </div>
  </div>

  <!-- Tabs -->
  <div class="tabs">
    <button class="tab active" data-tab="dashboard">Dashboard</button>
    <button class="tab" data-tab="accounts">Accounts</button>
    <button class="tab" data-tab="settings">Settings</button>
  </div>

  <!-- Content -->
  <div class="content">

    <!-- Dashboard Tab -->
    <div class="tab-pane active" id="tab-dashboard">
      <div id="dashboardContent"></div>
    </div>

    <!-- Accounts Tab -->
    <div class="tab-pane" id="tab-accounts">
      <div class="flex-gap mt-4" style="margin-bottom:16px;">
        <h2 style="font-size:14px;font-weight:600;flex:1">Configured Accounts</h2>
        <button class="btn btn-primary" onclick="openAddModal()">+ Add Account</button>
      </div>
      <div id="accountsList"></div>
    </div>

    <!-- Settings Tab -->
    <div class="tab-pane" id="tab-settings">
      <div class="settings-grid mt-4">
        <h2 style="font-size:14px;font-weight:600;margin-bottom:16px;">Global Settings</h2>

        <div class="setting-row">
          <div class="setting-info">
            <h3>Auto-refresh interval</h3>
            <p>Minutes between automatic usage checks</p>
          </div>
          <input class="form-input" id="settingInterval" type="number" min="5" max="1440"
            style="width:80px;text-align:center;" />
        </div>

        <div class="setting-row">
          <div class="setting-info">
            <h3>Show Status Bar</h3>
            <p>Display account summary in the VS Code status bar</p>
          </div>
          <button class="toggle" id="toggleStatusBar"></button>
        </div>

        <div class="setting-row">
          <div class="setting-info">
            <h3>High Usage Notifications</h3>
            <p>Notify when usage exceeds threshold</p>
          </div>
          <button class="toggle" id="toggleNotify"></button>
        </div>

        <div class="setting-row">
          <div class="setting-info">
            <h3>High Usage Threshold</h3>
            <p>Percentage that triggers notification</p>
          </div>
          <input class="form-input" id="settingThreshold" type="number" min="50" max="100"
            style="width:80px;text-align:center;" />
        </div>

        <div class="mt-4">
          <button class="btn btn-primary" onclick="saveSettings()">Save Settings</button>
        </div>

        <div class="mt-4 card" style="padding:12px;">
          <div class="section-title">Database</div>
          <p class="text-dim" style="font-size:12px;">Local JSON storage location:</p>
          <p class="db-path" id="dbPath">—</p>
        </div>
      </div>
    </div>
  </div>
</div>

<!-- Add/Edit Account Modal -->
<div class="modal-overlay" id="accountModal">
  <div class="modal">
    <div class="modal-header">
      <span class="modal-title" id="modalTitle">Add Account</span>
      <button class="btn btn-ghost" onclick="closeModal()">✕</button>
    </div>

    <input type="hidden" id="editAccountId" />

    <div class="section-title">Account Details</div>

    <div class="form-group">
      <label class="form-label">Display Name</label>
      <input class="form-input" id="fieldName" type="text" placeholder="e.g. Work Account" />
    </div>

    <div class="form-group">
      <label class="form-label">Claude.ai Email</label>
      <input class="form-input" id="fieldEmail" type="email" placeholder="you@example.com" />
    </div>

    <div class="form-group">
      <label class="form-label">Auto Refresh</label>
      <select class="form-select" id="fieldAutoRefresh">
        <option value="true">Yes — auto-refresh on startup</option>
        <option value="false">No — manual refresh only</option>
      </select>
    </div>

    <hr class="section-divider" />
    <div class="section-title">Email / IMAP Config (for magic link login)</div>
    <p class="form-hint" style="margin-bottom:12px;">
      Used to automatically fetch magic link emails from Anthropic. Required for auto-authentication.
    </p>

    <div class="form-row">
      <div class="form-group">
        <label class="form-label">IMAP Host</label>
        <input class="form-input" id="fieldImapHost" type="text" placeholder="imap.gmail.com" />
      </div>
      <div class="form-group">
        <label class="form-label">IMAP Port</label>
        <input class="form-input" id="fieldImapPort" type="number" value="993" />
      </div>
    </div>

    <div class="form-group">
      <label class="form-label">IMAP Username (email)</label>
      <input class="form-input" id="fieldImapUser" type="text" placeholder="you@gmail.com" />
      <p class="form-hint">Usually same as your email address</p>
    </div>

    <div class="form-group">
      <label class="form-label">IMAP Password / App Password</label>
      <input class="form-input" id="fieldImapPassword" type="password" placeholder="App password or token" />
      <p class="form-hint">For Gmail: use an App Password (not your main password)</p>
    </div>

    <div class="form-group">
      <label class="form-label">Use TLS</label>
      <select class="form-select" id="fieldImapTls">
        <option value="true">Yes (recommended)</option>
        <option value="false">No</option>
      </select>
    </div>

    <div class="form-footer">
      <button class="btn btn-ghost" onclick="closeModal()">Cancel</button>
      <button class="btn btn-secondary" onclick="testImapConnection()">Test IMAP</button>
      <button class="btn btn-primary" onclick="saveAccount()">Save Account</button>
    </div>
  </div>
</div>

<!-- Auth Status Modal -->
<div class="modal-overlay" id="authModal">
  <div class="modal" style="max-width:420px;">
    <div class="modal-header">
      <span class="modal-title">Authenticating Account</span>
      <button class="btn btn-ghost" onclick="closeAuthModal()">✕</button>
    </div>
    <div class="auth-status">
      <div class="spinner" id="authSpinner"></div>
      <p id="authStatusText" style="margin-top:12px;font-size:13px;color:var(--fg);">Initiating...</p>
    </div>
    <ul class="auth-steps" id="authSteps"></ul>
  </div>
</div>

<!-- Toast container -->
<div class="toast-container" id="toastContainer"></div>

<script>
  const vscode = acquireVsCodeApi();

  let db = null;
  let settings = {};
  let authAccountId = null;

  // ── Message handler ────────────────────────────────────────────
  window.addEventListener('message', (event) => {
    const msg = event.data;
    switch (msg.type) {
      case 'init':
        db = msg.data;
        settings = msg.data.settings || {};
        renderAll();
        break;
      case 'allUpdated':
        db = msg.data;
        settings = msg.data.settings || {};
        renderAll();
        stopRefreshSpin();
        break;
      case 'accountUpdated': {
        if (!db) break;
        const idx = db.accounts.findIndex(a => a.id === msg.account.id);
        if (idx !== -1) db.accounts[idx] = msg.account;
        else db.accounts.push(msg.account);
        renderAll();
        stopRefreshSpin();
        break;
      }
      case 'error':
        showToast(msg.message, 'error');
        stopRefreshSpin();
        break;
      case 'authStatus':
        handleAuthStatus(msg);
        break;
    }
  });

  // Tell extension we're ready
  vscode.postMessage({ type: 'ready' });

  // ── Tabs ───────────────────────────────────────────────────────
  document.querySelectorAll('.tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
      document.querySelectorAll('.tab-pane').forEach(p => p.classList.remove('active'));
      tab.classList.add('active');
      document.getElementById('tab-' + tab.dataset.tab).classList.add('active');
    });
  });

  // ── Refresh all ────────────────────────────────────────────────
  document.getElementById('btnRefreshAll').addEventListener('click', () => {
    startRefreshSpin();
    vscode.postMessage({ type: 'refreshAll' });
  });

  document.getElementById('btnAddAccount').addEventListener('click', openAddModal);

  function startRefreshSpin() {
    const icon = document.getElementById('refreshIcon');
    icon.style.display = 'inline-block';
    icon.style.animation = 'spin 0.7s linear infinite';
  }

  function stopRefreshSpin() {
    const icon = document.getElementById('refreshIcon');
    icon.style.animation = '';
  }

  // ── Render ─────────────────────────────────────────────────────
  function renderAll() {
    renderDashboard();
    renderAccountsList();
    renderSettings();
  }

  function renderDashboard() {
    const el = document.getElementById('dashboardContent');
    if (!db || db.accounts.length === 0) {
      el.innerHTML = \`
        <div class="empty-state">
          <div class="empty-state-icon">🤖</div>
          <h2>No accounts yet</h2>
          <p>Add your Claude accounts to start monitoring your daily and weekly usage limits.</p>
          <button class="btn btn-primary" onclick="openAddModal()">+ Add Your First Account</button>
        </div>\`;
      return;
    }

    el.innerHTML = '<div class="accounts-grid">' +
      db.accounts.map(renderAccountCard).join('') +
      '</div>';
  }

  function renderAccountCard(account) {
    const statusClass = account.status || 'unauthenticated';
    const planLabel = (account.plan || account.usage?.plan || 'Unknown').toLowerCase();
    const badgeClass = planLabel.includes('pro') ? 'badge-pro'
      : planLabel.includes('team') ? 'badge-team'
      : planLabel.includes('free') ? 'badge-free'
      : 'badge-unknown';
    const planText = account.plan || account.usage?.plan || 'Unknown';

    let bodyHtml = '';

    if (account.status === 'unauthenticated' || !account.sessionCookies) {
      bodyHtml = \`
        <div class="unauth-prompt">
          ⚠ Not authenticated — <a href="#" onclick="startAuth('\${account.id}');return false;" style="color:var(--accent)">Authenticate now</a>
        </div>\`;
    } else if (account.status === 'error') {
      bodyHtml = \`<div class="error-msg">✕ \${escHtml(account.lastError || 'Unknown error')}</div>\`;
    } else if (account.status === 'pending') {
      bodyHtml = \`<div style="text-align:center;padding:16px;color:var(--fg-dim)"><div class="spinner" style="margin:0 auto 8px"></div>Fetching usage...</div>\`;
    } else if (account.usage) {
      bodyHtml = renderUsageBars(account.usage);
    } else {
      bodyHtml = \`<div class="unauth-prompt">No usage data — <a href="#" onclick="refreshAccount('\${account.id}');return false;" style="color:var(--accent)">Refresh</a></div>\`;
    }

    const lastUpdated = account.lastRefreshed
      ? 'Updated ' + timeAgo(account.lastRefreshed)
      : 'Never refreshed';

    return \`
      <div class="account-card">
        <div class="account-card-header">
          <div class="account-info">
            <div class="account-name">\${escHtml(account.name)}</div>
            <div class="account-email">\${escHtml(account.email)}</div>
          </div>
          <div class="account-meta">
            <span class="badge \${badgeClass}">\${escHtml(planText)}</span>
            <span class="status-dot \${statusClass}" title="\${statusClass}"></span>
          </div>
        </div>
        \${bodyHtml}
        <div class="account-footer">
          <span class="last-updated">\${lastUpdated}</span>
          <div class="account-actions">
            <button class="btn btn-ghost" title="Refresh" onclick="refreshAccount('\${account.id}')">↺</button>
            <button class="btn btn-ghost" title="Authenticate" onclick="startAuth('\${account.id}')">🔑</button>
            <button class="btn btn-ghost" title="Edit" onclick="openEditModal('\${account.id}')">✎</button>
          </div>
        </div>
      </div>\`;
  }

  function renderUsageBars(usage) {
    const daily = usage.daily;
    const weekly = usage.weekly;

    function barHtml(label, period) {
      const pct = period.limit <= 0 ? 0 : period.percentUsed;
      const colorClass = pct >= 90 ? 'high' : pct >= 70 ? 'medium' : 'low';
      const limitStr = period.limit <= 0 ? '∞' : period.limit.toString();
      const resetStr = period.resetAt ? 'Resets ' + timeAgo(period.resetAt, true) : '';
      return \`
        <div class="usage-row">
          <div class="usage-label">
            <span class="usage-label-name">\${label}</span>
            <span class="usage-label-count">\${period.used} / \${limitStr} <span style="color:var(--fg-dim);font-weight:400">(\${pct}%)</span></span>
          </div>
          <div class="progress-bar">
            <div class="progress-fill \${colorClass}" style="width:\${Math.max(pct,2)}%"></div>
          </div>
          <div class="usage-reset">\${resetStr}</div>
        </div>\`;
    }

    return \`<div class="usage-section">
      \${barHtml('Daily', daily)}
      \${barHtml('Weekly', weekly)}
    </div>\`;
  }

  function renderAccountsList() {
    const el = document.getElementById('accountsList');
    if (!db || db.accounts.length === 0) {
      el.innerHTML = '<p class="text-dim" style="text-align:center;padding:32px;">No accounts configured yet.</p>';
      return;
    }
    el.innerHTML = '<div class="accounts-list">' + db.accounts.map(a => \`
      <div class="account-list-item">
        <span class="status-dot \${a.status || 'unauthenticated'}"></span>
        <div class="account-list-info">
          <div style="font-weight:600;font-size:13px;">\${escHtml(a.name)}</div>
          <div style="font-size:11px;color:var(--fg-dim);">\${escHtml(a.email)}</div>
        </div>
        <div class="account-list-actions">
          <button class="btn btn-ghost" onclick="startAuth('\${a.id}')">🔑 Auth</button>
          <button class="btn btn-secondary" onclick="openEditModal('\${a.id}')">Edit</button>
          <button class="btn btn-danger" onclick="deleteAccount('\${a.id}')">Delete</button>
        </div>
      </div>
    \`).join('') + '</div>';
  }

  function renderSettings() {
    if (!settings) return;
    const s = settings;
    const intervalEl = document.getElementById('settingInterval');
    const threshEl = document.getElementById('settingThreshold');
    if (intervalEl) intervalEl.value = s.refreshIntervalMinutes || 30;
    if (threshEl) threshEl.value = s.highUsageThreshold || 80;

    setToggle('toggleStatusBar', s.showStatusBar !== false);
    setToggle('toggleNotify', s.notifyOnHighUsage !== false);

    const dbPathEl = document.getElementById('dbPath');
    if (dbPathEl && db) dbPathEl.textContent = db.dbPath || '—';
  }

  function setToggle(id, on) {
    const el = document.getElementById(id);
    if (el) {
      el.classList.toggle('on', !!on);
      el.dataset.value = on ? 'true' : 'false';
      el.onclick = () => {
        const cur = el.dataset.value === 'true';
        el.dataset.value = cur ? 'false' : 'true';
        el.classList.toggle('on', !cur);
      };
    }
  }

  function saveSettings() {
    const newSettings = {
      refreshIntervalMinutes: parseInt(document.getElementById('settingInterval').value) || 30,
      showStatusBar: document.getElementById('toggleStatusBar').dataset.value === 'true',
      notifyOnHighUsage: document.getElementById('toggleNotify').dataset.value === 'true',
      highUsageThreshold: parseInt(document.getElementById('settingThreshold').value) || 80,
    };
    vscode.postMessage({ type: 'saveSettings', settings: newSettings });
    showToast('Settings saved', 'success');
  }

  // ── Account modal ────────────────────────────────────────────
  function openAddModal() {
    document.getElementById('modalTitle').textContent = 'Add Account';
    document.getElementById('editAccountId').value = '';
    document.getElementById('fieldName').value = '';
    document.getElementById('fieldEmail').value = '';
    document.getElementById('fieldAutoRefresh').value = 'true';
    document.getElementById('fieldImapHost').value = '';
    document.getElementById('fieldImapPort').value = '993';
    document.getElementById('fieldImapUser').value = '';
    document.getElementById('fieldImapPassword').value = '';
    document.getElementById('fieldImapTls').value = 'true';
    document.getElementById('accountModal').classList.add('open');
  }

  function openEditModal(accountId) {
    const account = db?.accounts.find(a => a.id === accountId);
    if (!account) return;
    document.getElementById('modalTitle').textContent = 'Edit Account';
    document.getElementById('editAccountId').value = account.id;
    document.getElementById('fieldName').value = account.name || '';
    document.getElementById('fieldEmail').value = account.email || '';
    document.getElementById('fieldAutoRefresh').value = account.autoRefresh ? 'true' : 'false';
    const ec = account.emailConfig || {};
    document.getElementById('fieldImapHost').value = ec.imapHost || '';
    document.getElementById('fieldImapPort').value = ec.imapPort || 993;
    document.getElementById('fieldImapUser').value = ec.imapUser || '';
    document.getElementById('fieldImapPassword').value = ec.imapPassword || '';
    document.getElementById('fieldImapTls').value = ec.imapTls !== false ? 'true' : 'false';
    document.getElementById('accountModal').classList.add('open');
  }

  function closeModal() {
    document.getElementById('accountModal').classList.remove('open');
  }

  function saveAccount() {
    const editId = document.getElementById('editAccountId').value;
    const name = document.getElementById('fieldName').value.trim();
    const email = document.getElementById('fieldEmail').value.trim();

    if (!name || !email) {
      showToast('Name and email are required', 'error');
      return;
    }

    const emailConfig = {
      imapHost: document.getElementById('fieldImapHost').value.trim(),
      imapPort: parseInt(document.getElementById('fieldImapPort').value) || 993,
      imapUser: document.getElementById('fieldImapUser').value.trim(),
      imapPassword: document.getElementById('fieldImapPassword').value,
      imapTls: document.getElementById('fieldImapTls').value === 'true',
    };

    const hasImap = emailConfig.imapHost && emailConfig.imapUser && emailConfig.imapPassword;

    if (editId) {
      const existing = db?.accounts.find(a => a.id === editId);
      if (!existing) return;
      vscode.postMessage({
        type: 'updateAccount',
        account: {
          ...existing,
          name, email,
          autoRefresh: document.getElementById('fieldAutoRefresh').value === 'true',
          emailConfig: hasImap ? emailConfig : undefined,
        }
      });
    } else {
      vscode.postMessage({
        type: 'addAccount',
        account: {
          name, email,
          autoRefresh: document.getElementById('fieldAutoRefresh').value === 'true',
          emailConfig: hasImap ? emailConfig : undefined,
        }
      });
    }
    closeModal();
    showToast(editId ? 'Account updated' : 'Account added', 'success');
  }

  function deleteAccount(accountId) {
    const account = db?.accounts.find(a => a.id === accountId);
    if (!account) return;
    if (!confirm(\`Delete "\${account.name}"? This cannot be undone.\`)) return;
    vscode.postMessage({ type: 'deleteAccount', accountId });
    if (db) db.accounts = db.accounts.filter(a => a.id !== accountId);
    renderAll();
    showToast('Account deleted', 'info');
  }

  function testImapConnection() {
    showToast('Testing IMAP connection...', 'info');
    // Build a temp account-like object and send a special test message
    vscode.postMessage({
      type: 'addAccount',
      account: {
        name: '__imap_test__',
        email: document.getElementById('fieldEmail').value,
        autoRefresh: false,
        emailConfig: {
          imapHost: document.getElementById('fieldImapHost').value.trim(),
          imapPort: parseInt(document.getElementById('fieldImapPort').value) || 993,
          imapUser: document.getElementById('fieldImapUser').value.trim(),
          imapPassword: document.getElementById('fieldImapPassword').value,
          imapTls: document.getElementById('fieldImapTls').value === 'true',
        }
      }
    });
  }

  // ── Auth ─────────────────────────────────────────────────────
  function refreshAccount(accountId) {
    vscode.postMessage({ type: 'refresh', accountId });
    if (db) {
      const acc = db.accounts.find(a => a.id === accountId);
      if (acc) { acc.status = 'pending'; renderAll(); }
    }
  }

  function startAuth(accountId) {
    authAccountId = accountId;
    document.getElementById('authSteps').innerHTML = '';
    document.getElementById('authStatusText').textContent = 'Initiating authentication...';
    document.getElementById('authSpinner').style.display = 'inline-block';
    document.getElementById('authModal').classList.add('open');
    vscode.postMessage({ type: 'authenticate', accountId });
  }

  function closeAuthModal() {
    document.getElementById('authModal').classList.remove('open');
  }

  function handleAuthStatus(msg) {
    const stepsEl = document.getElementById('authSteps');
    const statusEl = document.getElementById('authStatusText');
    const spinnerEl = document.getElementById('authSpinner');

    const stepLabels = {
      waiting_email: { icon: '📧', text: 'Waiting for magic link email...' },
      got_link: { icon: '🔗', text: 'Magic link found' },
      authenticated: { icon: '✅', text: 'Authentication successful!' },
      failed: { icon: '❌', text: msg.message || 'Authentication failed' },
    };

    const step = stepLabels[msg.status] || { icon: '⏳', text: msg.message || msg.status };

    const li = document.createElement('li');
    li.className = 'auth-step ' + (msg.status === 'authenticated' ? 'done' : msg.status === 'failed' ? 'error' : 'active');
    li.innerHTML = \`<span class="step-icon">\${step.icon}</span><span>\${step.text}</span>\`;
    stepsEl.appendChild(li);
    statusEl.textContent = step.text;

    if (msg.status === 'authenticated') {
      spinnerEl.style.display = 'none';
      showToast('Authentication successful!', 'success');
      setTimeout(() => closeAuthModal(), 2000);
    } else if (msg.status === 'failed') {
      spinnerEl.style.display = 'none';
      showToast(msg.message || 'Authentication failed', 'error');
    }
  }

  // ── Utilities ─────────────────────────────────────────────────
  function timeAgo(isoStr, future = false) {
    const d = new Date(isoStr);
    const now = new Date();
    const diff = future ? d - now : now - d;
    const absMs = Math.abs(diff);
    const mins = Math.floor(absMs / 60000);
    const hrs = Math.floor(mins / 60);
    const days = Math.floor(hrs / 24);

    if (absMs < 60000) return future ? 'soon' : 'just now';
    if (mins < 60) return future ? \`in \${mins}m\` : \`\${mins}m ago\`;
    if (hrs < 24) return future ? \`in \${hrs}h\` : \`\${hrs}h ago\`;
    return future ? \`in \${days}d\` : \`\${days}d ago\`;
  }

  function escHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function showToast(message, type = 'info') {
    const container = document.getElementById('toastContainer');
    const toast = document.createElement('div');
    toast.className = \`toast toast-\${type}\`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => toast.remove(), 3500);
  }
</script>
</body>
</html>`;
  }
}
