# Claude Account Monitor - VSCode Extension

## Prompt Logging Rule
**IMPORTANT**: Every prompt submitted by the user must be logged to `prompts.md` in this directory. Append each prompt with a timestamp and sequential number. This rule applies on every conversation run.

---

## Project Overview

**Claude Account Monitor** is a VSCode extension that monitors usage limits across multiple Anthropic Claude accounts. It provides a modern dashboard showing daily/weekly usage, automates authentication via magic links fetched from email, and persists all data locally in a JSON file database.

---

## Architecture

### Technology Stack
- **Language**: TypeScript (compiled via esbuild)
- **Runtime**: Node.js (VSCode extension host)
- **UI**: VSCode WebView API (HTML/CSS/JS — no framework, pure modern CSS)
- **Storage**: Local JSON file at `{globalStoragePath}/db.json`
- **Auth**: HTTP-based session cookie management with `node-fetch` + `tough-cookie`
- **Email**: IMAP via `imap` + `mailparser` packages
- **HTML Parsing**: `cheerio` for scraping claude.ai usage pages

### Extension Directory
```
d:\projects\ai-helper\claude-monitor\
```

---

## Project Structure

```
claude-monitor/
├── src/
│   ├── extension.ts              # Entry point, registers commands + status bar
│   ├── types.ts                  # All TypeScript interfaces
│   ├── services/
│   │   ├── storageService.ts     # JSON file read/write (db.json)
│   │   ├── claudeAuthService.ts  # Claude.ai session auth + magic link flow
│   │   ├── emailService.ts       # IMAP magic link email fetcher
│   │   └── usageService.ts       # Fetches usage/limits from claude.ai
│   └── panels/
│       └── DashboardPanel.ts     # WebView panel (full UI HTML/CSS/JS)
├── scripts/
│   ├── build-and-run.sh          # Unix build + launch script
│   └── build-and-run.bat         # Windows build + launch script
├── package.json
├── tsconfig.json
├── esbuild.js
└── .vscodeignore
```

---

## Data Model (db.json)

```typescript
interface Database {
  accounts: Account[];
  lastUpdated: string;
  settings: GlobalSettings;
}

interface Account {
  id: string;                     // UUID
  name: string;                   // Display name
  email: string;                  // Claude.ai login email
  sessionCookies?: string;        // Serialized session cookies (JSON string)
  sessionExpiry?: string;         // ISO date when session expires
  emailConfig?: EmailConfig;      // IMAP config for magic link fetch
  usage?: UsageData;              // Last fetched usage data
  plan?: string;                  // "Pro", "Free", "Team", etc.
  status: AccountStatus;
  lastError?: string;
  lastRefreshed?: string;
  autoRefresh: boolean;
}

interface EmailConfig {
  imapHost: string;
  imapPort: number;
  imapUser: string;
  imapPassword: string;
  imapTls: boolean;
}

interface UsageData {
  daily: UsagePeriod;
  weekly: UsagePeriod;
  plan: string;
  lastUpdated: string;
}

interface UsagePeriod {
  used: number;
  limit: number;                  // -1 = unlimited
  resetAt: string;
  percentUsed: number;            // 0-100
}

interface GlobalSettings {
  refreshIntervalMinutes: number;
  showStatusBar: boolean;
  notifyOnHighUsage: boolean;
  highUsageThreshold: number;
}

type AccountStatus = 'active' | 'error' | 'pending' | 'unauthenticated';
```

---

## Authentication Flow

1. POST `https://claude.ai/api/auth/send_magic_link` with `{ email }`
2. Poll IMAP inbox for email from Anthropic
3. Parse email body to extract magic link URL
4. GET magic link → follow redirects → capture `Set-Cookie` headers
5. Store serialized cookies in account record

---

## Usage Data Fetching

- **Approach 1**: Internal API endpoints (`/api/account`, `/api/usage_limits`)
- **Approach 2**: HTML scraping `https://claude.ai/settings` via cheerio

---

## Build System

- `npm run build` — Production esbuild bundle
- `npm run watch` — Watch mode
- `npm run dev` — Build + launch VSCode dev host
- `npm run package` — Create `.vsix`

---

## Dependencies

Runtime: `imap`, `mailparser`, `node-fetch@2`, `tough-cookie`, `cheerio`, `uuid`
Dev: `esbuild`, `typescript`, `@vscode/vsce`
