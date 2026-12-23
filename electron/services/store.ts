import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { AppSettings, ClipRecord, CookieBrowser, DefaultUploadHost } from '../types';

interface StoreData {
  settings: AppSettings;
  history: ClipRecord[];
}

function getDefaultOutputDir(): string {
  try {
    const videos = app.getPath('videos');
    return path.join(videos, 'Cutbeam');
  } catch {
    return path.join(app.getPath('home'), 'Cutbeam');
  }
}

function getDefaultSettings(): AppSettings {
  const locale = (app.getLocale() || 'tr').toLowerCase();
  return {
    language: locale.startsWith('en') ? 'en' : 'tr',
    outputDir: getDefaultOutputDir(),
    fullVideoOutputDir: '',
    defaultQuality: '1080',
    defaultShareHost: 'videy',
    discordWebhookUrl: '',
    cookieBrowser: 'none',
    autoDetectClipboard: true,
    openFolderAfterDownload: false,
  };
}

const VALID_UPLOAD_HOSTS: DefaultUploadHost[] = [
  'videy',
  'gofile',
  'litterbox-72h',
  'litterbox-24h',
  'catbox',
];

const VALID_BROWSERS: CookieBrowser[] = ['none', 'chrome', 'edge', 'firefox', 'brave', 'opera'];

class AppStore {
  private filePath: string | null = null;
  private data: StoreData | null = null;

  private ensureLoaded(): StoreData {
    if (this.data) return this.data;

    const userData = app.getPath('userData');
    fs.mkdirSync(userData, { recursive: true });
    this.filePath = path.join(userData, 'cutbeam-store.json');

    const defaults: StoreData = {
      settings: getDefaultSettings(),
      history: [],
    };

    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<StoreData>;
        const mergedSettings = { ...defaults.settings, ...(parsed.settings || {}) };
        if (!VALID_UPLOAD_HOSTS.includes(mergedSettings.defaultShareHost)) {
          mergedSettings.defaultShareHost = 'videy';
        }
        if (!VALID_BROWSERS.includes(mergedSettings.cookieBrowser)) {
          mergedSettings.cookieBrowser = 'none';
        }
        this.data = {
          settings: mergedSettings,
          history: Array.isArray(parsed.history) ? parsed.history.slice(0, 40) : [],
        };
      } else {
        this.data = defaults;
        this.save();
      }
    } catch {
      this.data = defaults;
    }

    return this.data;
  }

  private save(): void {
    if (!this.filePath || !this.data) return;
    try {
      fs.writeFileSync(this.filePath, JSON.stringify(this.data, null, 2), 'utf-8');
    } catch (err) {
      console.error('[store] Failed to save store:', err);
    }
  }

  getSettings(): AppSettings {
    return { ...this.ensureLoaded().settings };
  }

  updateSettings(patch: Partial<AppSettings>): AppSettings {
    const store = this.ensureLoaded();
    store.settings = { ...store.settings, ...patch };
    this.save();
    return { ...store.settings };
  }

  getHistory(): ClipRecord[] {
    const store = this.ensureLoaded();
    return [...store.history];
  }

  addHistory(record: ClipRecord): ClipRecord[] {
    const store = this.ensureLoaded();
    store.history = [record, ...store.history.filter((r) => r.id !== record.id)].slice(0, 30);
    this.save();
    return [...store.history];
  }

  updateHistoryRecord(id: string, patch: Partial<ClipRecord>): ClipRecord[] {
    const store = this.ensureLoaded();
    store.history = store.history.map((item) => (item.id === id ? { ...item, ...patch } : item));
    this.save();
    return [...store.history];
  }

  removeHistory(id: string): ClipRecord[] {
    const store = this.ensureLoaded();
    store.history = store.history.filter((item) => item.id !== id);
    this.save();
    return [...store.history];
  }

  clearHistory(): ClipRecord[] {
    const store = this.ensureLoaded();
    store.history = [];
    this.save();
    return [];
  }
}

export const appStore = new AppStore();
