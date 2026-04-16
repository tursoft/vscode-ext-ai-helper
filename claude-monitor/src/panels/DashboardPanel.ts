import * as vscode from 'vscode';
import { Database, Account, WebviewToExtension, ExtensionToWebview } from '../types';

export class DashboardPanel {
  public static currentPanel: DashboardPanel | undefined;
  private readonly _panel: vscode.WebviewPanel;
  private _disposables: vscode.Disposable[] = [];
  private _onMessage: (msg: WebviewToExtension) => void;

  private constructor(panel: vscode.WebviewPanel, onMessage: (msg: WebviewToExtension) => void) {
    this._panel = panel;
    this._onMessage = onMessage;
    this._panel.webview.onDidReceiveMessage((m: WebviewToExtension) => this._onMessage(m), null, this._disposables);
    this._panel.onDidDispose(() => this.dispose(), null, this._disposables);
    this._panel.webview.html = this._getHtml();
  }

  public static createOrShow(extensionUri: vscode.Uri, onMessage: (msg: WebviewToExtension) => void): DashboardPanel {
    const col = vscode.window.activeTextEditor?.viewColumn;
    if (DashboardPanel.currentPanel) {
      DashboardPanel.currentPanel._panel.reveal(col);
      return DashboardPanel.currentPanel;
    }
    const panel = vscode.window.createWebviewPanel('claudeMonitor', 'Claude Monitor', col || vscode.ViewColumn.One, {
      enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [extensionUri],
    });
    DashboardPanel.currentPanel = new DashboardPanel(panel, onMessage);
    return DashboardPanel.currentPanel;
  }

  public sendMessage(message: ExtensionToWebview): void {
    this._panel.webview.postMessage(message);
  }

  public dispose(): void {
    DashboardPanel.currentPanel = undefined;
    this._panel.dispose();
    while (this._disposables.length) this._disposables.pop()?.dispose();
  }

  private _getHtml(): string { return HTML; }
}

// ─────────────────────────────────────────────────────────────────────────────
// Full WebView HTML
// ─────────────────────────────────────────────────────────────────────────────
const HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Claude Monitor</title>
<style>
:root {
  --bg: var(--vscode-editor-background, #1e1e2e);
  --bg2: var(--vscode-sideBar-background, #181825);
  --bg3: var(--vscode-editorWidget-background, #242436);
  --bg-hover: var(--vscode-list-hoverBackground, #2a2a3d);
  --fg: var(--vscode-foreground, #cdd6f4);
  --fg-dim: var(--vscode-descriptionForeground, #6c7086);
  --fg-bright: var(--vscode-editor-foreground, #cdd6f4);
  --accent: #cc785c;
  --accent2: #e8a88a;
  --border: var(--vscode-widget-border, #313244);
  --inp: var(--vscode-input-background, #1e1e2e);
  --inp-border: var(--vscode-input-border, #45475a);
  --green: #a6e3a1;
  --yellow: #f9e2af;
  --red: #f38ba8;
  --blue: #89dceb;
  --purple: #cba6f7;
  --r: 8px; --rs: 5px;
}
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:var(--vscode-font-family,'Segoe UI',system-ui,sans-serif);font-size:13px;background:var(--bg);color:var(--fg);height:100vh;overflow:hidden;display:flex;flex-direction:column}

/* Layout */
.app{display:flex;flex-direction:column;height:100vh;overflow:hidden}
.header{display:flex;align-items:center;justify-content:space-between;padding:10px 18px;background:var(--bg2);border-bottom:1px solid var(--border);flex-shrink:0}
.hdr-l{display:flex;align-items:center;gap:10px}
.logo{width:26px;height:26px;background:var(--accent);border-radius:6px;display:flex;align-items:center;justify-content:center;font-size:15px;flex-shrink:0}
.header h1{font-size:14px;font-weight:600;color:var(--fg-bright)}
.hdr-r{display:flex;align-items:center;gap:6px}

/* Tabs */
.tabs{display:flex;gap:2px;padding:6px 18px 0;background:var(--bg2);border-bottom:1px solid var(--border);flex-shrink:0}
.tab{padding:6px 12px;border:none;background:transparent;color:var(--fg-dim);cursor:pointer;font-size:12px;border-radius:4px 4px 0 0;border-bottom:2px solid transparent;transition:all .15s}
.tab:hover{color:var(--fg);background:var(--bg-hover)}
.tab.active{color:var(--accent);border-bottom-color:var(--accent);font-weight:600}

/* Split */
.split{display:flex;flex-direction:column;flex:1;overflow:hidden}
.main-area{flex:1;overflow-y:auto;padding:18px}
.tab-pane{display:none}.tab-pane.active{display:block}

/* Bottom panel */
.bottom-panel{flex-shrink:0;border-top:1px solid var(--border);background:var(--bg2);display:flex;flex-direction:column;min-height:34px;max-height:70vh;transition:height .1s}
.bottom-panel.collapsed{height:34px!important}
.bp-header{display:flex;align-items:center;padding:0 12px;height:34px;border-bottom:1px solid var(--border);flex-shrink:0;cursor:row-resize;user-select:none}
.bp-tabs{display:flex;gap:1px;flex:1}
.bp-tab{padding:0 10px;height:34px;line-height:34px;border:none;background:transparent;color:var(--fg-dim);cursor:pointer;font-size:11px;border-bottom:2px solid transparent;transition:all .15s}
.bp-tab:hover{color:var(--fg)}.bp-tab.active{color:var(--accent);border-bottom-color:var(--accent);font-weight:600}
.bp-actions{display:flex;align-items:center;gap:6px;margin-left:auto;flex-shrink:0}
.bp-content{flex:1;overflow:hidden;display:flex;flex-direction:column}
.bp-pane{display:none;flex:1;overflow:hidden}.bp-pane.active{display:flex;flex-direction:column}

/* Log pane */
.log-list{flex:1;overflow-y:auto;padding:6px 0;font-family:var(--vscode-editor-font-family,'Cascadia Code',monospace);font-size:11.5px;line-height:1.5}
.log-entry{display:flex;gap:8px;padding:2px 12px;transition:background .1s}
.log-entry:hover{background:var(--bg-hover)}
.log-time{color:var(--fg-dim);flex-shrink:0;font-size:10.5px;padding-top:1px;min-width:70px}
.log-badge{display:inline-flex;align-items:center;justify-content:center;width:52px;height:16px;border-radius:3px;font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:.4px;flex-shrink:0;margin-top:1px}
.log-cat{min-width:44px;font-size:10px;color:var(--fg-dim);flex-shrink:0;padding-top:1px}
.log-acct{font-size:10px;color:var(--purple);flex-shrink:0;max-width:100px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding-top:1px}
.log-msg{flex:1;word-break:break-all;color:var(--fg)}
.log-detail{display:none;font-size:10.5px;color:var(--fg-dim);margin-top:2px;background:var(--bg);padding:4px 8px;border-radius:3px;border-left:2px solid var(--border);white-space:pre-wrap;word-break:break-all}
.log-entry.expanded .log-detail{display:block}
.lb-debug{background:rgba(108,112,134,.25);color:#7c7f93}
.lb-info{background:rgba(137,220,235,.15);color:var(--blue)}
.lb-success{background:rgba(166,227,161,.15);color:var(--green)}
.lb-warning{background:rgba(249,226,175,.15);color:var(--yellow)}
.lb-error{background:rgba(243,139,168,.18);color:var(--red)}
.log-entry.lv-error .log-msg{color:var(--red)}
.log-entry.lv-success .log-msg{color:var(--green)}
.log-entry.lv-warning .log-msg{color:var(--yellow)}

/* Nav pane */
.nav-list{flex:1;overflow-y:auto;padding:6px 0;font-family:var(--vscode-editor-font-family,'Cascadia Code',monospace);font-size:11.5px}
.nav-entry{display:flex;align-items:flex-start;gap:8px;padding:3px 12px;border-bottom:1px solid rgba(255,255,255,.04);cursor:pointer}
.nav-entry:hover{background:var(--bg-hover)}
.nav-time{color:var(--fg-dim);font-size:10.5px;min-width:62px;flex-shrink:0;padding-top:2px}
.nav-method{display:inline-flex;align-items:center;justify-content:center;width:38px;height:16px;border-radius:3px;font-size:9px;font-weight:700;flex-shrink:0;margin-top:2px}
.nm-GET{background:rgba(137,220,235,.15);color:var(--blue)}.nm-POST{background:rgba(166,227,161,.15);color:var(--green)}.nm-other{background:rgba(249,226,175,.15);color:var(--yellow)}
.nav-status{min-width:34px;font-size:11px;font-weight:600;flex-shrink:0;text-align:center;padding-top:2px}
.ns-2xx{color:var(--green)}.ns-3xx{color:var(--blue)}.ns-4xx,.ns-5xx{color:var(--red)}.ns-none{color:var(--fg-dim)}
.nav-url{flex:1;word-break:break-all;color:var(--fg);font-size:11.5px;padding-top:2px}
.nav-url .host{color:var(--accent2)}.nav-url .path{color:var(--fg-dim)}
.nav-chips{display:flex;gap:4px;flex-wrap:wrap;margin-top:3px}
.chip{display:inline-flex;align-items:center;gap:3px;padding:1px 6px;border-radius:10px;font-size:9.5px;background:var(--bg);border:1px solid var(--border)}
.chip-cookie{border-color:rgba(203,166,247,.3);color:var(--purple)}
.chip-dur{border-color:rgba(249,226,175,.3);color:var(--yellow)}
.chip-size{border-color:rgba(137,220,235,.3);color:var(--blue)}
.chip-redir{border-color:rgba(166,227,161,.3);color:var(--green)}
.nav-detail{display:none;margin-top:4px;padding:4px 8px;background:var(--bg);border-radius:3px;border-left:2px solid var(--border);font-size:10.5px;color:var(--fg-dim);white-space:pre-wrap;word-break:break-all}
.nav-entry.expanded .nav-detail{display:block}
.nav-acct{font-size:10px;color:var(--purple);min-width:80px;max-width:80px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex-shrink:0;padding-top:2px}

/* Resize handle */
.resize-handle{height:4px;background:transparent;cursor:row-resize;flex-shrink:0;transition:background .15s}
.resize-handle:hover{background:var(--accent)}

/* Buttons */
.btn{display:inline-flex;align-items:center;gap:5px;padding:5px 10px;border:1px solid transparent;border-radius:var(--rs);cursor:pointer;font-size:12px;font-weight:500;transition:all .15s;white-space:nowrap}
.btn-primary{background:var(--accent);color:#fff;border-color:var(--accent)}
.btn-primary:hover{background:var(--accent2);border-color:var(--accent2)}
.btn-secondary{background:transparent;color:var(--fg);border-color:var(--border)}
.btn-secondary:hover{background:var(--bg-hover)}
.btn-ghost{background:transparent;color:var(--fg-dim);border-color:transparent;padding:4px 7px}
.btn-ghost:hover{color:var(--fg);background:var(--bg-hover)}
.btn-danger{background:transparent;color:var(--red);border-color:var(--red)}
.btn-danger:hover{background:rgba(243,139,168,.12)}
.btn-cc{background:rgba(203,166,247,.12);color:var(--purple);border-color:rgba(203,166,247,.3)}
.btn-cc:hover{background:rgba(203,166,247,.22);border-color:var(--purple)}
.btn-cc.active-cc{background:rgba(166,227,161,.1);color:var(--green);border-color:rgba(166,227,161,.3);cursor:default}
.btn:disabled{opacity:.5;cursor:not-allowed}
.btn-icon{padding:4px 6px;font-size:14px}

/* Cards */
.card{background:var(--bg3);border:1px solid var(--border);border-radius:var(--r);padding:16px;box-shadow:0 2px 8px rgba(0,0,0,.25)}

/* Dashboard grid */
.accounts-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:14px}
.account-card{background:var(--bg3);border:1px solid var(--border);border-radius:var(--r);padding:14px;transition:border-color .15s;box-shadow:0 2px 8px rgba(0,0,0,.2);position:relative}
.account-card:hover{border-color:var(--accent)}
.account-card.is-cc-account{border-color:rgba(203,166,247,.45);box-shadow:0 2px 12px rgba(203,166,247,.12)}
.account-card.is-cc-account:hover{border-color:var(--purple)}

/* CC badge ribbon */
.cc-ribbon{position:absolute;top:-1px;right:12px;background:var(--purple);color:#1e1e2e;font-size:9px;font-weight:700;padding:2px 8px;border-radius:0 0 6px 6px;letter-spacing:.4px;text-transform:uppercase;display:flex;align-items:center;gap:3px}

/* Account card header */
.ac-header{display:flex;align-items:flex-start;justify-content:space-between;margin-bottom:10px;margin-top:4px}
.ac-info{flex:1;min-width:0}
.ac-name{font-size:13px;font-weight:600;color:var(--fg-bright);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ac-email{font-size:10.5px;color:var(--fg-dim);margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ac-meta{display:flex;align-items:center;gap:5px;flex-shrink:0;margin-left:6px}
.sdot{width:7px;height:7px;border-radius:50%}
.sdot.active{background:var(--green);box-shadow:0 0 5px var(--green)}
.sdot.error{background:var(--red);box-shadow:0 0 5px var(--red)}
.sdot.pending{background:var(--yellow);animation:blink 1.4s infinite}
.sdot.unauthenticated{background:var(--fg-dim)}
@keyframes blink{0%,100%{opacity:1}50%{opacity:.25}}
.badge{display:inline-flex;align-items:center;padding:1px 7px;border-radius:20px;font-size:9.5px;font-weight:700;text-transform:uppercase;letter-spacing:.4px}
.badge-pro{background:rgba(204,120,92,.18);color:var(--accent2);border:1px solid rgba(204,120,92,.35)}
.badge-free{background:rgba(137,220,235,.12);color:var(--blue);border:1px solid rgba(137,220,235,.28)}
.badge-team{background:rgba(166,227,161,.12);color:var(--green);border:1px solid rgba(166,227,161,.28)}
.badge-max{background:rgba(203,166,247,.15);color:var(--purple);border:1px solid rgba(203,166,247,.35)}
.badge-enterprise{background:rgba(249,226,175,.12);color:var(--yellow);border:1px solid rgba(249,226,175,.28)}
.badge-unknown{background:rgba(108,112,134,.18);color:var(--fg-dim);border:1px solid var(--border)}

/* Plan section */
.plan-section{margin-top:10px;padding:9px 10px;background:rgba(255,255,255,.03);border-radius:6px;border:1px solid var(--border)}
.plan-row{display:flex;align-items:center;justify-content:space-between;gap:6px}
.plan-name{font-size:12px;font-weight:600;color:var(--fg-bright)}
.plan-renewal{font-size:10.5px;color:var(--fg-dim);margin-top:4px;display:flex;align-items:center;gap:6px}
.renewal-days{display:inline-flex;align-items:center;padding:1px 7px;border-radius:10px;font-size:10px;font-weight:600}
.days-ok{background:rgba(166,227,161,.12);color:var(--green);border:1px solid rgba(166,227,161,.28)}
.days-warn{background:rgba(249,226,175,.12);color:var(--yellow);border:1px solid rgba(249,226,175,.28)}
.days-urgent{background:rgba(243,139,168,.12);color:var(--red);border:1px solid rgba(243,139,168,.28)}

/* Usage bars */
.usage-row{margin-bottom:9px}
.usage-lbl{display:flex;justify-content:space-between;margin-bottom:4px;font-size:11px}
.usage-lbl-name{color:var(--fg-dim)}
.usage-lbl-val{color:var(--fg);font-weight:600}
.pbar{height:5px;background:var(--bg-hover);border-radius:3px;overflow:hidden}
.pfill{height:100%;border-radius:3px;transition:width .5s ease}
.pfill.low{background:var(--green)}.pfill.med{background:var(--yellow)}.pfill.hi{background:var(--red)}
.usage-reset{font-size:9.5px;color:var(--fg-dim);margin-top:2px}

/* Card footer */
.ac-footer{display:flex;align-items:center;justify-content:space-between;margin-top:10px;padding-top:8px;border-top:1px solid var(--border);gap:6px}
.ac-updated{font-size:10px;color:var(--fg-dim);flex-shrink:0}
.ac-actions{display:flex;gap:3px;flex-wrap:wrap;justify-content:flex-end}
.err-box{font-size:11px;color:var(--red);margin-top:8px;padding:5px 8px;background:rgba(243,139,168,.08);border-radius:4px;border-left:3px solid var(--red)}
.unauth-box{margin-top:8px;padding:9px;background:rgba(249,226,175,.06);border-radius:4px;border:1px dashed rgba(249,226,175,.25);text-align:center;color:var(--yellow);font-size:11px}

/* Empty state */
.empty{display:flex;flex-direction:column;align-items:center;justify-content:center;padding:50px 20px;text-align:center;color:var(--fg-dim)}
.empty-ico{font-size:44px;margin-bottom:14px;opacity:.6}
.empty h2{font-size:15px;color:var(--fg);margin-bottom:7px}
.empty p{font-size:12px;max-width:300px;line-height:1.6;margin-bottom:18px}

/* Accounts list tab */
.acct-item{display:flex;align-items:center;gap:10px;padding:10px 14px;background:var(--bg3);border:1px solid var(--border);border-radius:var(--r);transition:border-color .15s}
.acct-item:hover{border-color:var(--accent)}
.acct-item-list{display:flex;flex-direction:column;gap:10px}

/* Settings */
.srow{display:flex;align-items:center;justify-content:space-between;padding:11px 0;border-bottom:1px solid var(--border)}
.srow-info h3{font-size:12.5px;font-weight:500;color:var(--fg)}
.srow-info p{font-size:10.5px;color:var(--fg-dim);margin-top:2px}
.toggle{width:34px;height:18px;background:var(--border);border-radius:9px;position:relative;cursor:pointer;transition:background .2s;flex-shrink:0;border:none;outline:none}
.toggle.on{background:var(--accent)}
.toggle::after{content:'';position:absolute;width:12px;height:12px;border-radius:50%;background:#fff;top:3px;left:3px;transition:left .2s}
.toggle.on::after{left:19px}

/* Modal */
.overlay{display:none;position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:100;align-items:center;justify-content:center;padding:16px}
.overlay.open{display:flex}
.modal{background:var(--bg3);border:1px solid var(--border);border-radius:var(--r);padding:22px;width:100%;max-width:500px;max-height:88vh;overflow-y:auto;box-shadow:0 10px 40px rgba(0,0,0,.5)}
.modal-hdr{display:flex;align-items:center;justify-content:space-between;margin-bottom:18px}
.modal-title{font-size:14px;font-weight:600;color:var(--fg-bright)}

/* Forms */
.fg{margin-bottom:12px}
.fl{display:block;font-size:10.5px;font-weight:600;text-transform:uppercase;letter-spacing:.4px;color:var(--fg-dim);margin-bottom:4px}
.fi,.fs{width:100%;padding:6px 9px;background:var(--inp);border:1px solid var(--inp-border);border-radius:var(--rs);color:var(--fg);font-size:12px;outline:none;transition:border-color .15s}
.fi:focus,.fs:focus{border-color:var(--accent)}
.frow{display:grid;grid-template-columns:1fr 1fr;gap:9px}
.fhint{font-size:10px;color:var(--fg-dim);margin-top:3px}
.fdiv{border:none;border-top:1px solid var(--border);margin:14px 0}
.ftitle{font-size:10.5px;font-weight:600;text-transform:uppercase;letter-spacing:.4px;color:var(--fg-dim);margin-bottom:10px}
.ffoot{display:flex;gap:7px;justify-content:flex-end;margin-top:18px;padding-top:14px;border-top:1px solid var(--border)}

/* Auth modal */
.auth-steps{list-style:none;margin-top:14px}
.astep{display:flex;align-items:flex-start;gap:9px;padding:7px 0;color:var(--fg-dim);font-size:12px;border-bottom:1px solid var(--border)}
.astep:last-child{border-bottom:none}
.astep.done{color:var(--green)}.astep.error{color:var(--red)}.astep.act{color:var(--fg);font-weight:500}
.astep-ico{font-size:13px;width:18px;text-align:center;flex-shrink:0}

/* Spinner */
.spin{display:inline-block;width:14px;height:14px;border:2px solid var(--border);border-top-color:var(--accent);border-radius:50%;animation:spin .7s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}

/* Toast */
.toasts{position:fixed;bottom:14px;right:14px;z-index:200;display:flex;flex-direction:column;gap:7px}
.toast{padding:9px 12px;border-radius:var(--rs);font-size:11.5px;font-weight:500;animation:sli .2s ease;max-width:280px}
.toast-success{background:rgba(166,227,161,.2);color:var(--green);border:1px solid rgba(166,227,161,.35)}
.toast-error{background:rgba(243,139,168,.2);color:var(--red);border:1px solid rgba(243,139,168,.35)}
.toast-info{background:rgba(137,220,235,.2);color:var(--blue);border:1px solid rgba(137,220,235,.35)}
.toast-warn{background:rgba(249,226,175,.2);color:var(--yellow);border:1px solid rgba(249,226,175,.35)}
@keyframes sli{from{transform:translateX(110%);opacity:0}to{transform:translateX(0);opacity:1}}

/* Misc */
.dimtxt{color:var(--fg-dim)}.mt4{margin-top:16px}
.flex-row{display:flex;align-items:center;gap:8px}
.db-path{font-size:10px;color:var(--fg-dim);margin-top:4px;word-break:break-all}
.log-empty,.nav-empty{display:flex;align-items:center;justify-content:center;height:80px;color:var(--fg-dim);font-size:12px}
.log-filter{display:flex;gap:5px;padding:5px 12px;border-bottom:1px solid var(--border);flex-wrap:wrap;flex-shrink:0;background:var(--bg2)}
.fchip{padding:2px 8px;border-radius:10px;border:1px solid var(--border);font-size:10.5px;cursor:pointer;background:transparent;color:var(--fg-dim);transition:all .15s}
.fchip:hover{color:var(--fg)}.fchip.on{border-color:var(--accent);color:var(--accent);background:rgba(204,120,92,.12)}

/* Switch result banner */
.switch-banner{padding:10px 12px;border-radius:6px;font-size:12px;margin-bottom:14px;display:none}
.switch-banner.ok{background:rgba(166,227,161,.1);border:1px solid rgba(166,227,161,.3);color:var(--green)}
.switch-banner.fail{background:rgba(243,139,168,.1);border:1px solid rgba(243,139,168,.3);color:var(--red)}
</style>
</head>
<body>
<div class="app">

<!-- Header -->
<div class="header">
  <div class="hdr-l">
    <div class="logo">🤖</div>
    <h1>Claude Monitor</h1>
  </div>
  <div class="hdr-r">
    <button class="btn btn-ghost" id="btnRefresh"><span id="refIco" style="display:inline-block">↺</span> Refresh</button>
    <button class="btn btn-primary" onclick="openAddModal()">+ Add Account</button>
  </div>
</div>

<!-- Tabs -->
<div class="tabs">
  <button class="tab active" data-tab="dashboard">Dashboard</button>
  <button class="tab" data-tab="accounts">Accounts</button>
  <button class="tab" data-tab="settings">Settings</button>
</div>

<div class="split">

  <!-- Main area -->
  <div class="main-area">

    <!-- Dashboard -->
    <div class="tab-pane active" id="tab-dashboard">
      <div id="switchBanner" class="switch-banner"></div>
      <div id="dashContent"></div>
    </div>

    <!-- Accounts -->
    <div class="tab-pane" id="tab-accounts">
      <div class="flex-row mt4" style="margin-bottom:14px">
        <h2 style="font-size:13px;font-weight:600;flex:1">Configured Accounts</h2>
        <button class="btn btn-primary" onclick="openAddModal()">+ Add Account</button>
      </div>
      <div id="acctList"></div>
    </div>

    <!-- Settings -->
    <div class="tab-pane" id="tab-settings">
      <div style="max-width:480px" class="mt4">
        <h2 style="font-size:13px;font-weight:600;margin-bottom:14px">Global Settings</h2>
        <div class="srow"><div class="srow-info"><h3>Auto-refresh interval (minutes)</h3><p>How often to silently refresh usage data</p></div><input class="fi" id="setInterval" type="number" min="5" max="1440" style="width:72px;text-align:center" /></div>
        <div class="srow"><div class="srow-info"><h3>Show Status Bar item</h3><p>Summary in the VS Code status bar</p></div><button class="toggle" id="togBar"></button></div>
        <div class="srow"><div class="srow-info"><h3>High Usage Notifications</h3><p>Alert when usage exceeds threshold</p></div><button class="toggle" id="togNotify"></button></div>
        <div class="srow"><div class="srow-info"><h3>High Usage Threshold (%)</h3><p>Percentage that triggers notification</p></div><input class="fi" id="setThresh" type="number" min="50" max="100" style="width:72px;text-align:center" /></div>
        <div class="mt4"><button class="btn btn-primary" onclick="saveSettings()">Save Settings</button></div>
        <div class="mt4 card" style="padding:12px">
          <div class="ftitle">Database path</div>
          <p class="db-path" id="dbPath">—</p>
        </div>
      </div>
    </div>

  </div><!-- .main-area -->

  <!-- Resize handle -->
  <div class="resize-handle" id="resizeHandle"></div>

  <!-- Bottom panel -->
  <div class="bottom-panel" id="bottomPanel" style="height:220px">
    <div class="bp-header" id="bpHeader">
      <div class="bp-tabs">
        <button class="bp-tab active" data-bptab="logs">📋 Logs <span id="logBadge" style="font-size:9px;color:var(--fg-dim)"></span></button>
        <button class="bp-tab" data-bptab="browser">🌐 Browser Activity <span id="navBadge" style="font-size:9px;color:var(--fg-dim)"></span></button>
      </div>
      <div class="bp-actions">
        <button class="btn btn-ghost" id="btnClearLogs" style="font-size:10px;padding:2px 7px">Clear</button>
        <button class="btn btn-ghost" id="btnAutoScroll" style="font-size:10px;padding:2px 7px;color:var(--accent)">⬇ Auto</button>
        <button class="btn btn-ghost" id="btnCollapse" style="font-size:11px;padding:2px 6px">▼</button>
      </div>
    </div>
    <div class="bp-content">
      <!-- Logs -->
      <div class="bp-pane active" id="bpLogs">
        <div class="log-filter">
          <button class="fchip on" data-filter="all">All</button>
          <button class="fchip" data-filter="auth" style="color:var(--accent2)">auth</button>
          <button class="fchip" data-filter="email" style="color:var(--blue)">email</button>
          <button class="fchip" data-filter="usage" style="color:var(--green)">usage</button>
          <button class="fchip" data-filter="system" style="color:var(--fg-dim)">system</button>
          <button class="fchip" data-filter="browser" style="color:var(--purple)">browser</button>
          <span style="margin-left:auto;font-size:10px;color:var(--fg-dim);align-self:center">click row to expand</span>
        </div>
        <div class="log-list" id="logList"><div class="log-empty">No log entries yet</div></div>
      </div>
      <!-- Browser -->
      <div class="bp-pane" id="bpBrowser">
        <div class="nav-list" id="navList"><div class="nav-empty">No HTTP activity yet</div></div>
      </div>
    </div>
  </div>

</div><!-- .split -->
</div><!-- .app -->

<!-- Add/Edit Account Modal -->
<div class="overlay" id="acctModal">
  <div class="modal">
    <div class="modal-hdr">
      <span class="modal-title" id="modalTitle">Add Account</span>
      <button class="btn btn-ghost btn-icon" onclick="closeModal()">✕</button>
    </div>
    <input type="hidden" id="editId" />
    <div class="ftitle">Account Details</div>
    <div class="fg"><label class="fl">Display Name</label><input class="fi" id="fName" type="text" placeholder="e.g. Work Account" /></div>
    <div class="fg"><label class="fl">Claude.ai Email</label><input class="fi" id="fEmail" type="email" placeholder="you@example.com" /></div>
    <div class="fg"><label class="fl">Auto Refresh</label><select class="fs" id="fAuto"><option value="true">Yes</option><option value="false">No</option></select></div>
    <hr class="fdiv" />
    <div class="ftitle">IMAP Config (for magic link auto-login)</div>
    <p class="fhint" style="margin-bottom:10px">Required for automatic authentication via magic link email.</p>
    <div class="frow">
      <div class="fg"><label class="fl">IMAP Host</label><input class="fi" id="fHost" type="text" placeholder="imap.gmail.com" /></div>
      <div class="fg"><label class="fl">Port</label><input class="fi" id="fPort" type="number" value="993" /></div>
    </div>
    <div class="fg"><label class="fl">IMAP Username</label><input class="fi" id="fImapUser" type="text" placeholder="you@gmail.com" /></div>
    <div class="fg"><label class="fl">IMAP Password / App Password</label><input class="fi" id="fImapPass" type="password" placeholder="App password" /><p class="fhint">Gmail: use an App Password, not your login password</p></div>
    <div class="fg"><label class="fl">TLS</label><select class="fs" id="fTls"><option value="true">Yes (recommended)</option><option value="false">No</option></select></div>
    <div class="ffoot">
      <button class="btn btn-ghost" onclick="closeModal()">Cancel</button>
      <button class="btn btn-secondary" onclick="testImap()">Test IMAP</button>
      <button class="btn btn-primary" onclick="saveAccount()">Save</button>
    </div>
  </div>
</div>

<!-- Auth Status Modal -->
<div class="overlay" id="authModal">
  <div class="modal" style="max-width:400px">
    <div class="modal-hdr">
      <span class="modal-title">Authenticating Account</span>
      <button class="btn btn-ghost btn-icon" onclick="closeAuthModal()">✕</button>
    </div>
    <div style="text-align:center;padding:8px 0">
      <div class="spin" id="authSpin"></div>
      <p id="authTxt" style="margin-top:10px;font-size:12px;color:var(--fg)">Initiating...</p>
    </div>
    <ul class="auth-steps" id="authSteps"></ul>
  </div>
</div>

<div class="toasts" id="toasts"></div>

<script>
const vscode = acquireVsCodeApi();

let db = null;
let settings = {};
let autoScroll = true;
let activeFilter = 'all';
let totalLogs = 0, totalNavs = 0;
let bottomCollapsed = false;
let isResizing = false, bottomStartH = 220, startY = 0;

// ── Messages ─────────────────────────────────────────────────────────────────
window.addEventListener('message', ({ data: msg }) => {
  switch (msg.type) {
    case 'init':
      db = msg.data; settings = msg.data.settings || {};
      renderAll(); break;
    case 'allUpdated':
      db = msg.data; settings = msg.data.settings || {};
      renderAll(); stopSpin(); break;
    case 'accountUpdated': {
      if (!db) break;
      const i = db.accounts.findIndex(a => a.id === msg.account.id);
      if (i !== -1) db.accounts[i] = msg.account; else db.accounts.push(msg.account);
      renderDash(); renderAcctList(); stopSpin(); break;
    }
    case 'error':
      showToast(msg.message, msg.message.startsWith('✓') ? 'success' : 'error'); stopSpin(); break;
    case 'authStatus': handleAuthStatus(msg); break;
    case 'switchResult': handleSwitchResult(msg); break;
    case 'log': appendLog(msg.entry); break;
    case 'logsInit': initLogs(msg.entries); break;
  }
});
vscode.postMessage({ type: 'ready' });

// ── Tabs ──────────────────────────────────────────────────────────────────────
document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => {
  document.querySelectorAll('.tab').forEach(x => x.classList.remove('active'));
  document.querySelectorAll('.tab-pane').forEach(x => x.classList.remove('active'));
  t.classList.add('active');
  document.getElementById('tab-' + t.dataset.tab).classList.add('active');
}));
document.querySelectorAll('.bp-tab').forEach(t => t.addEventListener('click', () => {
  document.querySelectorAll('.bp-tab').forEach(x => x.classList.remove('active'));
  document.querySelectorAll('.bp-pane').forEach(x => x.classList.remove('active'));
  t.classList.add('active');
  document.getElementById(t.dataset.bptab === 'logs' ? 'bpLogs' : 'bpBrowser').classList.add('active');
}));

// ── Refresh ───────────────────────────────────────────────────────────────────
document.getElementById('btnRefresh').addEventListener('click', () => { startSpin(); vscode.postMessage({ type: 'refreshAll' }); });
function startSpin() { document.getElementById('refIco').style.animation = 'spin .7s linear infinite'; }
function stopSpin() { document.getElementById('refIco').style.animation = ''; }

// ── Render ────────────────────────────────────────────────────────────────────
function renderAll() { renderDash(); renderAcctList(); renderSettings(); }

function renderDash() {
  const el = document.getElementById('dashContent');
  if (!db || db.accounts.length === 0) {
    el.innerHTML = \`<div class="empty"><div class="empty-ico">🤖</div><h2>No accounts yet</h2><p>Add your Claude accounts to start monitoring daily and weekly usage limits.</p><button class="btn btn-primary" onclick="openAddModal()">+ Add Your First Account</button></div>\`;
    return;
  }
  el.innerHTML = '<div class="accounts-grid">' + db.accounts.map(accountCard).join('') + '</div>';
}

function accountCard(a) {
  const isCc = !!(a.isClaudeCodeAccount || a.claudeCodeDetected);
  const statusCls = a.status || 'unauthenticated';
  const planKey = (a.planInfo?.plan || a.plan || '').toLowerCase();
  const badgeCls = planKey.includes('max') ? 'badge-max' : planKey.includes('team') ? 'badge-team' : planKey.includes('enterprise') ? 'badge-enterprise' : planKey.includes('pro') ? 'badge-pro' : planKey.includes('free') ? 'badge-free' : 'badge-unknown';
  const planLabel = a.planInfo?.displayName || a.plan || 'Unknown';

  let body = '';
  if (!a.sessionCookies || a.status === 'unauthenticated') {
    body = \`<div class="unauth-box">⚠ Not authenticated — <a href="#" onclick="startAuth('\${a.id}');return false" style="color:var(--accent)">Authenticate now</a></div>\`;
  } else if (a.status === 'error') {
    body = \`<div class="err-box">✕ \${esc(a.lastError || 'Unknown error')}</div>\`;
  } else if (a.status === 'pending') {
    body = \`<div style="text-align:center;padding:14px;color:var(--fg-dim)"><div class="spin" style="margin:0 auto 7px"></div>Fetching data…</div>\`;
  } else {
    body = (a.planInfo ? planSection(a.planInfo) : '') + (a.usage ? usageBars(a.usage) : '<div class="unauth-box">No usage data yet — <a href="#" onclick="doRefresh(\\'' + a.id + '\\');return false" style="color:var(--accent)">Refresh</a></div>');
  }

  const ts = a.lastRefreshed ? 'Updated ' + ago(a.lastRefreshed) : 'Never refreshed';
  const switchBtn = isCc
    ? '<button class="btn btn-cc active-cc" disabled>⚡ Claude Code</button>'
    : '<button class="btn btn-cc" onclick="doSwitch(\\'' + a.id + '\\')" title="Set this account as the active Claude Code session">⚡ Switch to</button>';

  return \`<div class="account-card\${isCc ? ' is-cc-account' : ''}">
    \${isCc ? '<div class="cc-ribbon">⚡ Claude Code</div>' : ''}
    <div class="ac-header">
      <div class="ac-info"><div class="ac-name">\${esc(a.name)}</div><div class="ac-email">\${esc(a.email)}</div></div>
      <div class="ac-meta"><span class="badge \${badgeCls}">\${esc(planLabel)}</span><span class="sdot \${statusCls}" title="\${statusCls}"></span></div>
    </div>
    \${body}
    <div class="ac-footer">
      <span class="ac-updated">\${ts}</span>
      <div class="ac-actions">
        \${switchBtn}
        <button class="btn btn-ghost btn-icon" title="Refresh" onclick="doRefresh('\${a.id}')">↺</button>
        <button class="btn btn-ghost btn-icon" title="Authenticate" onclick="startAuth('\${a.id}')">🔑</button>
        <button class="btn btn-ghost btn-icon" title="Edit" onclick="openEditModal('\${a.id}')">✎</button>
      </div>
    </div>
  </div>\`;
}

function planSection(p) {
  const days = p.daysUntilRenewal;
  let daysBadge = '';
  if (days !== undefined) {
    const cls = days <= 3 ? 'days-urgent' : days <= 7 ? 'days-warn' : 'days-ok';
    const label = days === 0 ? 'renews today' : days === 1 ? '1 day left' : days + ' days left';
    daysBadge = '<span class="renewal-days ' + cls + '">' + label + '</span>';
  }
  const renewalStr = p.renewalDate
    ? 'Renews ' + fmtDate(p.renewalDate) + (p.billingPeriod ? ' (' + p.billingPeriod + ')' : '')
    : '';

  return \`<div class="plan-section">
    <div class="plan-row">
      <span class="plan-name">\${esc(p.displayName)}\${p.price ? ' <span style="font-size:10px;font-weight:400;color:var(--fg-dim)">· ' + esc(p.price) + '</span>' : ''}</span>
      \${daysBadge}
    </div>
    \${renewalStr ? '<div class="plan-renewal">🗓 ' + esc(renewalStr) + '</div>' : ''}
  </div>\`;
}

function usageBars(u) {
  function bar(label, p) {
    const pct = p.limit <= 0 ? 0 : p.percentUsed;
    const cls = pct >= 90 ? 'hi' : pct >= 70 ? 'med' : 'low';
    const lim = p.limit <= 0 ? '∞' : p.limit;
    const rst = p.resetAt ? 'Resets ' + ago(p.resetAt, true) : '';
    return \`<div class="usage-row">
      <div class="usage-lbl"><span class="usage-lbl-name">\${label}</span><span class="usage-lbl-val">\${p.used} / \${lim} <span style="color:var(--fg-dim);font-weight:400">(\${pct}%)</span></span></div>
      <div class="pbar"><div class="pfill \${cls}" style="width:\${Math.max(pct,2)}%"></div></div>
      <div class="usage-reset">\${rst}</div>
    </div>\`;
  }
  return '<div style="margin-top:10px">' + bar('Daily', u.daily) + bar('Weekly', u.weekly) + '</div>';
}

function renderAcctList() {
  const el = document.getElementById('acctList');
  if (!db || db.accounts.length === 0) { el.innerHTML = '<p class="dimtxt" style="text-align:center;padding:28px">No accounts configured yet.</p>'; return; }
  el.innerHTML = '<div class="acct-item-list">' + db.accounts.map(a => {
    const isCc = !!(a.isClaudeCodeAccount || a.claudeCodeDetected);
    return \`<div class="acct-item\${isCc ? ' is-cc-account' : ''}">
      <span class="sdot \${a.status||'unauthenticated'}"></span>
      <div style="flex:1;min-width:0">
        <div style="font-weight:600;font-size:12.5px">\${esc(a.name)}\${isCc ? ' <span style="font-size:10px;color:var(--purple)">⚡ Claude Code</span>' : ''}</div>
        <div style="font-size:10.5px;color:var(--fg-dim)">\${esc(a.email)}</div>
      </div>
      <div style="display:flex;gap:5px;flex-wrap:wrap;justify-content:flex-end">
        \${isCc ? '' : '<button class="btn btn-cc" onclick="doSwitch(\\'' + a.id + '\\')">⚡ Switch to</button>'}
        <button class="btn btn-ghost" onclick="startAuth('\${a.id}')">🔑 Auth</button>
        <button class="btn btn-secondary" onclick="openEditModal('\${a.id}')">Edit</button>
        <button class="btn btn-danger" onclick="delAcct('\${a.id}')">Delete</button>
      </div>
    </div>\`;
  }).join('') + '</div>';
}

function renderSettings() {
  if (!settings) return;
  const iv = document.getElementById('setInterval'); if (iv) iv.value = settings.refreshIntervalMinutes || 30;
  const th = document.getElementById('setThresh'); if (th) th.value = settings.highUsageThreshold || 80;
  setToggle('togBar', settings.showStatusBar !== false);
  setToggle('togNotify', settings.notifyOnHighUsage !== false);
  const dp = document.getElementById('dbPath'); if (dp && db) dp.textContent = db.dbPath || '—';
}
function setToggle(id, on) {
  const el = document.getElementById(id); if (!el) return;
  el.classList.toggle('on', !!on); el.dataset.v = on ? '1' : '0';
  el.onclick = () => { const c = el.dataset.v === '1'; el.dataset.v = c ? '0' : '1'; el.classList.toggle('on', !c); };
}
function saveSettings() {
  vscode.postMessage({ type: 'saveSettings', settings: {
    refreshIntervalMinutes: parseInt(document.getElementById('setInterval').value)||30,
    showStatusBar: document.getElementById('togBar').dataset.v === '1',
    notifyOnHighUsage: document.getElementById('togNotify').dataset.v === '1',
    highUsageThreshold: parseInt(document.getElementById('setThresh').value)||80,
  }});
  showToast('Settings saved', 'success');
}

// ── Switch Claude Code account ────────────────────────────────────────────────
function doSwitch(id) {
  const a = db?.accounts.find(x => x.id === id);
  if (!a) return;
  if (!a.sessionCookies) { showToast('Authenticate the account first before switching', 'warn'); return; }
  if (!confirm('Switch Claude Code to use "' + a.name + '" (' + a.email + ')?\n\nThis will update ~/.claude/credentials.json and may require a VS Code window reload.')) return;
  vscode.postMessage({ type: 'switchClaudeCode', accountId: id });
  showToast('Switching Claude Code account…', 'info');
}
function handleSwitchResult(msg) {
  const banner = document.getElementById('switchBanner');
  banner.className = 'switch-banner ' + (msg.success ? 'ok' : 'fail');
  banner.textContent = (msg.success ? '✓ ' : '✗ ') + msg.message;
  banner.style.display = 'block';
  showToast(msg.message, msg.success ? 'success' : 'error');
  setTimeout(() => { banner.style.display = 'none'; }, 8000);
}

// ── Account modal ─────────────────────────────────────────────────────────────
function openAddModal() {
  document.getElementById('modalTitle').textContent = 'Add Account';
  document.getElementById('editId').value = '';
  ['fName','fEmail','fHost','fImapUser','fImapPass'].forEach(id => document.getElementById(id).value = '');
  document.getElementById('fPort').value = '993';
  document.getElementById('fAuto').value = 'true';
  document.getElementById('fTls').value = 'true';
  document.getElementById('acctModal').classList.add('open');
}
function openEditModal(id) {
  const a = db?.accounts.find(x => x.id === id); if (!a) return;
  document.getElementById('modalTitle').textContent = 'Edit Account';
  document.getElementById('editId').value = a.id;
  document.getElementById('fName').value = a.name || '';
  document.getElementById('fEmail').value = a.email || '';
  document.getElementById('fAuto').value = a.autoRefresh ? 'true' : 'false';
  const ec = a.emailConfig || {};
  document.getElementById('fHost').value = ec.imapHost || '';
  document.getElementById('fPort').value = ec.imapPort || 993;
  document.getElementById('fImapUser').value = ec.imapUser || '';
  document.getElementById('fImapPass').value = ec.imapPassword || '';
  document.getElementById('fTls').value = ec.imapTls !== false ? 'true' : 'false';
  document.getElementById('acctModal').classList.add('open');
}
function closeModal() { document.getElementById('acctModal').classList.remove('open'); }
function saveAccount() {
  const editId = document.getElementById('editId').value;
  const name = document.getElementById('fName').value.trim();
  const email = document.getElementById('fEmail').value.trim();
  if (!name || !email) { showToast('Name and email are required', 'error'); return; }
  const ec = {
    imapHost: document.getElementById('fHost').value.trim(),
    imapPort: parseInt(document.getElementById('fPort').value)||993,
    imapUser: document.getElementById('fImapUser').value.trim(),
    imapPassword: document.getElementById('fImapPass').value,
    imapTls: document.getElementById('fTls').value === 'true',
  };
  const hasImap = ec.imapHost && ec.imapUser && ec.imapPassword;
  if (editId) {
    const ex = db?.accounts.find(a => a.id === editId); if (!ex) return;
    vscode.postMessage({ type: 'updateAccount', account: { ...ex, name, email, autoRefresh: document.getElementById('fAuto').value === 'true', emailConfig: hasImap ? ec : undefined }});
  } else {
    vscode.postMessage({ type: 'addAccount', account: { name, email, autoRefresh: document.getElementById('fAuto').value === 'true', emailConfig: hasImap ? ec : undefined }});
  }
  closeModal();
  showToast(editId ? 'Account updated' : 'Account added', 'success');
}
function delAcct(id) {
  const a = db?.accounts.find(x => x.id === id); if (!a) return;
  if (!confirm('Delete "' + a.name + '"?')) return;
  vscode.postMessage({ type: 'deleteAccount', accountId: id });
  if (db) db.accounts = db.accounts.filter(x => x.id !== id);
  renderAll(); showToast('Account deleted', 'info');
}
function testImap() {
  showToast('Testing IMAP…', 'info');
  vscode.postMessage({ type: 'addAccount', account: {
    name: '__imap_test__', email: document.getElementById('fEmail').value, autoRefresh: false,
    emailConfig: {
      imapHost: document.getElementById('fHost').value.trim(),
      imapPort: parseInt(document.getElementById('fPort').value)||993,
      imapUser: document.getElementById('fImapUser').value.trim(),
      imapPassword: document.getElementById('fImapPass').value,
      imapTls: document.getElementById('fTls').value === 'true',
    }
  }});
}
function doRefresh(id) {
  vscode.postMessage({ type: 'refresh', accountId: id });
  if (db) { const a = db.accounts.find(x => x.id === id); if (a) { a.status = 'pending'; renderAll(); }}
}

// ── Auth modal ────────────────────────────────────────────────────────────────
function startAuth(id) {
  document.getElementById('authSteps').innerHTML = '';
  document.getElementById('authTxt').textContent = 'Initiating…';
  document.getElementById('authSpin').style.display = 'inline-block';
  document.getElementById('authModal').classList.add('open');
  vscode.postMessage({ type: 'authenticate', accountId: id });
}
function closeAuthModal() { document.getElementById('authModal').classList.remove('open'); }
function handleAuthStatus(msg) {
  const steps = { waiting_email:{ico:'📧',txt:'Waiting for magic link email…'}, got_link:{ico:'🔗',txt:'Magic link found'}, authenticated:{ico:'✅',txt:'Authenticated!'}, failed:{ico:'❌',txt:msg.message||'Failed'} };
  const s = steps[msg.status] || {ico:'⏳',txt:msg.message||msg.status};
  const li = document.createElement('li');
  li.className = 'astep ' + (msg.status==='authenticated'?'done':msg.status==='failed'?'error':'act');
  li.innerHTML = '<span class="astep-ico">' + s.ico + '</span><span>' + esc(s.txt) + '</span>';
  document.getElementById('authSteps').appendChild(li);
  document.getElementById('authTxt').textContent = s.txt;
  if (msg.status === 'authenticated') { document.getElementById('authSpin').style.display = 'none'; showToast('Authenticated!', 'success'); setTimeout(closeAuthModal, 1800); }
  else if (msg.status === 'failed') { document.getElementById('authSpin').style.display = 'none'; showToast(msg.message||'Authentication failed', 'error'); }
}

// ── Logs ──────────────────────────────────────────────────────────────────────
function initLogs(entries) {
  const list = document.getElementById('logList'); list.innerHTML = '';
  const navList = document.getElementById('navList'); navList.innerHTML = '';
  totalLogs = 0; totalNavs = 0;
  entries.forEach(e => appendLog(e, false));
  updateBadges();
  if (autoScroll) { scrollBottom('logList'); scrollBottom('navList'); }
}
function appendLog(entry, scroll = true) {
  totalLogs++;
  const isBrowser = entry.category === 'browser' && entry.nav;
  if (isBrowser) totalNavs++;
  updateBadges();
  if (activeFilter === 'all' || activeFilter === entry.category) addLogRow(entry);
  if (isBrowser) addNavRow(entry);
  if (scroll && autoScroll) { scrollBottom('logList'); if (isBrowser) scrollBottom('navList'); }
}
function addLogRow(entry) {
  const list = document.getElementById('logList');
  const empty = list.querySelector('.log-empty'); if (empty) empty.remove();
  const row = document.createElement('div');
  row.className = 'log-entry lv-' + entry.level; row.dataset.cat = entry.category; row.dataset.id = entry.id;
  const detail = entry.detail || (entry.nav ? JSON.stringify(entry.nav, null, 2) : '');
  row.innerHTML = \`<span class="log-time">\${fmtTime(entry.timestamp)}</span>
    <span class="log-badge lb-\${entry.level}">\${entry.level}</span>
    <span class="log-cat" style="\${catColor(entry.category)}">\${entry.category}</span>
    <span class="log-acct" title="\${esc(entry.accountName||'')}">\${esc(entry.accountName||'')}</span>
    <span class="log-msg">\${esc(entry.message)}</span>
    \${detail ? '<div class="log-detail">' + esc(detail) + '</div>' : ''}\`;
  if (detail) { row.style.cursor = 'pointer'; row.addEventListener('click', () => row.classList.toggle('expanded')); }
  list.appendChild(row);
}
function addNavRow(entry) {
  const list = document.getElementById('navList');
  const empty = list.querySelector('.nav-empty'); if (empty) empty.remove();
  const nav = entry.nav; const row = document.createElement('div'); row.className = 'nav-entry';
  const method = nav.method || 'GET';
  const methodCls = method === 'GET' ? 'nm-GET' : method === 'POST' ? 'nm-POST' : 'nm-other';
  const status = nav.status;
  const statusCls = !status ? 'ns-none' : status < 300 ? 'ns-2xx' : status < 400 ? 'ns-3xx' : 'ns-4xx';
  let urlHtml = esc(nav.url);
  try { const u = new URL(nav.url); urlHtml = '<span class="host">' + esc(u.host) + '</span><span class="path">' + esc(u.pathname + u.search) + '</span>'; } catch {}
  const chips = [];
  if (nav.durationMs) chips.push('<span class="chip chip-dur">⏱ ' + nav.durationMs + 'ms</span>');
  if (nav.cookiesSet?.length) chips.push('<span class="chip chip-cookie">🍪 +' + nav.cookiesSet.length + ' (' + nav.cookiesSet.slice(0,3).join(', ') + ')</span>');
  if (nav.cookiesSent) chips.push('<span class="chip chip-cookie">🍪 sent:' + nav.cookiesSent + '</span>');
  if (nav.redirectTo) chips.push('<span class="chip chip-redir">→ redirect</span>');
  if (nav.responseSize) chips.push('<span class="chip chip-size">📦 ' + fmtBytes(nav.responseSize) + '</span>');
  const detail = (nav.redirectTo ? 'Redirect → ' + nav.redirectTo + '\\n' : '') + (nav.cookiesSet?.length ? 'Cookies set: ' + nav.cookiesSet.join(', ') : '');
  row.innerHTML = \`<span class="nav-time">\${fmtTime(entry.timestamp)}</span>
    <span class="nav-method \${methodCls}">\${method}</span>
    <span class="nav-status \${statusCls}">\${status||'—'}</span>
    <span class="nav-acct" title="\${esc(entry.accountName||'')}">\${esc(entry.accountName||'')}</span>
    <div style="flex:1;min-width:0"><div class="nav-url">\${urlHtml}</div>
    \${chips.length ? '<div class="nav-chips">' + chips.join('') + '</div>' : ''}
    \${detail ? '<div class="nav-detail">' + esc(detail) + '</div>' : ''}</div>\`;
  if (detail) { row.style.cursor = 'pointer'; row.addEventListener('click', () => row.classList.toggle('expanded')); }
  list.appendChild(row);
}
function updateBadges() {
  const lb = document.getElementById('logBadge'); if (lb) lb.textContent = totalLogs ? '(' + totalLogs + ')' : '';
  const nb = document.getElementById('navBadge'); if (nb) nb.textContent = totalNavs ? '(' + totalNavs + ')' : '';
}
document.querySelectorAll('.fchip').forEach(chip => {
  chip.addEventListener('click', () => {
    document.querySelectorAll('.fchip').forEach(c => c.classList.remove('on'));
    chip.classList.add('on'); activeFilter = chip.dataset.filter;
    document.querySelectorAll('#logList .log-entry').forEach(row => {
      row.style.display = (activeFilter === 'all' || activeFilter === row.dataset.cat) ? '' : 'none';
    });
  });
});
document.getElementById('btnClearLogs').addEventListener('click', () => {
  vscode.postMessage({ type: 'clearLogs' });
  document.getElementById('logList').innerHTML = '<div class="log-empty">No log entries yet</div>';
  document.getElementById('navList').innerHTML = '<div class="nav-empty">No HTTP activity yet</div>';
  totalLogs = 0; totalNavs = 0; updateBadges();
});
document.getElementById('btnAutoScroll').addEventListener('click', () => {
  autoScroll = !autoScroll;
  const btn = document.getElementById('btnAutoScroll');
  btn.style.color = autoScroll ? 'var(--accent)' : 'var(--fg-dim)';
  btn.textContent = (autoScroll ? '⬇' : '◻') + ' Auto';
});

// ── Resize / collapse bottom panel ───────────────────────────────────────────
document.getElementById('btnCollapse').addEventListener('click', () => {
  bottomCollapsed = !bottomCollapsed;
  const bp = document.getElementById('bottomPanel');
  bp.classList.toggle('collapsed', bottomCollapsed);
  document.getElementById('btnCollapse').textContent = bottomCollapsed ? '▲' : '▼';
  if (!bottomCollapsed) bp.style.height = bottomStartH + 'px';
});
const handle = document.getElementById('resizeHandle');
const bp = document.getElementById('bottomPanel');
handle.addEventListener('mousedown', e => {
  isResizing = true; startY = e.clientY; bottomStartH = bp.offsetHeight;
  document.body.style.cursor = 'row-resize'; document.body.style.userSelect = 'none'; e.preventDefault();
});
window.addEventListener('mousemove', e => {
  if (!isResizing) return;
  const newH = Math.max(34, Math.min(window.innerHeight * .75, bottomStartH + (startY - e.clientY)));
  bp.style.height = newH + 'px';
  if (newH > 34) { bottomCollapsed = false; bp.classList.remove('collapsed'); document.getElementById('btnCollapse').textContent = '▼'; }
});
window.addEventListener('mouseup', () => {
  if (isResizing) { bottomStartH = bp.offsetHeight; isResizing = false; document.body.style.cursor = ''; document.body.style.userSelect = ''; }
});

// ── Helpers ───────────────────────────────────────────────────────────────────
function catColor(c) { return {auth:'color:var(--accent2)',email:'color:var(--blue)',usage:'color:var(--green)',system:'color:var(--fg-dim)',browser:'color:var(--purple)'}[c]||''; }
function fmtTime(iso) { const d = new Date(iso); return d.toLocaleTimeString('en-US',{hour12:false,hour:'2-digit',minute:'2-digit',second:'2-digit'}); }
function fmtDate(iso) { try { return new Date(iso).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}); } catch { return iso.substring(0,10); } }
function fmtBytes(b) { return b < 1024 ? b + 'B' : Math.round(b/1024) + 'KB'; }
function ago(iso, future=false) {
  const diff = future ? new Date(iso) - new Date() : new Date() - new Date(iso);
  const abs = Math.abs(diff), m = Math.floor(abs/60000), h = Math.floor(m/60), d = Math.floor(h/24);
  if (abs < 60000) return future ? 'soon' : 'just now';
  if (m < 60) return future ? 'in ' + m + 'm' : m + 'm ago';
  if (h < 24) return future ? 'in ' + h + 'h' : h + 'h ago';
  return future ? 'in ' + d + 'd' : d + 'd ago';
}
function esc(s) { return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
function scrollBottom(id) { const el = document.getElementById(id); if (el) requestAnimationFrame(() => { el.scrollTop = el.scrollHeight; }); }
function showToast(msg, type='info') {
  const c = document.getElementById('toasts'); const t = document.createElement('div');
  t.className = 'toast toast-' + type; t.textContent = msg; c.appendChild(t);
  setTimeout(() => t.remove(), 3500);
}
</script>
</body>
</html>`;
