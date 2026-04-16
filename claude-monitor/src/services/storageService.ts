import * as fs from 'fs';
import * as path from 'path';
import { Database, Account, GlobalSettings } from '../types';

const DEFAULT_SETTINGS: GlobalSettings = {
  refreshIntervalMinutes: 30,
  showStatusBar: true,
  notifyOnHighUsage: true,
  highUsageThreshold: 80,
};

const DEFAULT_DB: Database = {
  accounts: [],
  lastUpdated: new Date().toISOString(),
  settings: DEFAULT_SETTINGS,
};

export class StorageService {
  private dbPath: string;
  private db: Database;

  constructor(globalStoragePath: string) {
    // Ensure directory exists
    if (!fs.existsSync(globalStoragePath)) {
      fs.mkdirSync(globalStoragePath, { recursive: true });
    }
    this.dbPath = path.join(globalStoragePath, 'db.json');
    this.db = this.load();
  }

  private load(): Database {
    try {
      if (fs.existsSync(this.dbPath)) {
        const raw = fs.readFileSync(this.dbPath, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<Database>;
        return {
          accounts: parsed.accounts ?? [],
          lastUpdated: parsed.lastUpdated ?? new Date().toISOString(),
          settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
        };
      }
    } catch (err) {
      console.error('[StorageService] Failed to load db.json:', err);
    }
    return { ...DEFAULT_DB };
  }

  private save(): void {
    try {
      this.db.lastUpdated = new Date().toISOString();
      fs.writeFileSync(this.dbPath, JSON.stringify(this.db, null, 2), 'utf-8');
    } catch (err) {
      console.error('[StorageService] Failed to save db.json:', err);
    }
  }

  getDatabase(): Database {
    return this.db;
  }

  getAccounts(): Account[] {
    return this.db.accounts;
  }

  getAccount(id: string): Account | undefined {
    return this.db.accounts.find((a) => a.id === id);
  }

  addAccount(account: Account): void {
    this.db.accounts.push(account);
    this.save();
  }

  updateAccount(account: Account): void {
    const idx = this.db.accounts.findIndex((a) => a.id === account.id);
    if (idx !== -1) {
      this.db.accounts[idx] = account;
      this.save();
    }
  }

  deleteAccount(id: string): void {
    this.db.accounts = this.db.accounts.filter((a) => a.id !== id);
    this.save();
  }

  getSettings(): GlobalSettings {
    return this.db.settings;
  }

  updateSettings(settings: GlobalSettings): void {
    this.db.settings = settings;
    this.save();
  }

  getDbPath(): string {
    return this.dbPath;
  }
}
