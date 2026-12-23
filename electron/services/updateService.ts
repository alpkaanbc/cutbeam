import { app } from 'electron';
import pkg from '../../package.json';
import type { UpdateInfo } from '../types';

const REPO_LATEST_RELEASE_API = 'https://api.github.com/repos/alpkaanbc/cutbeam/releases/latest';

export function getCutbeamVersion(): string {
  return pkg.version || app.getVersion() || '1.1.0';
}

function parseSemver(ver: string): [number, number, number] {
  const clean = ver.replace(/^v/i, '').split('-')[0];
  const parts = clean.split('.').map((n) => Number.parseInt(n, 10) || 0);
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
}

function isNewerVersion(latest: string, current: string): boolean {
  const [lMaj, lMin, lPat] = parseSemver(latest);
  const [cMaj, cMin, cPat] = parseSemver(current);
  if (lMaj !== cMaj) return lMaj > cMaj;
  if (lMin !== cMin) return lMin > cMin;
  return lPat > cPat;
}

export async function checkForAppUpdate(): Promise<UpdateInfo> {
  const currentVersion = getCutbeamVersion();
  try {
    const res = await fetch(REPO_LATEST_RELEASE_API, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': `Cutbeam/${currentVersion}`,
      },
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      return {
        currentVersion,
        latestVersion: currentVersion,
        releaseUrl: 'https://github.com/alpkaanbc/cutbeam/releases',
        hasUpdate: false,
      };
    }

    const json = (await res.json()) as { tag_name?: string; html_url?: string };
    const latestTag = (json.tag_name || currentVersion).replace(/^v/i, '');
    const releaseUrl = json.html_url || 'https://github.com/alpkaanbc/cutbeam/releases/latest';

    return {
      currentVersion,
      latestVersion: latestTag,
      releaseUrl,
      hasUpdate: isNewerVersion(latestTag, currentVersion),
    };
  } catch {
    return {
      currentVersion,
      latestVersion: currentVersion,
      releaseUrl: 'https://github.com/alpkaanbc/cutbeam/releases',
      hasUpdate: false,
    };
  }
}
