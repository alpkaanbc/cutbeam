import { clipboard } from 'electron';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import type { ShareHost, ShareResult } from '../types';

const execFileAsync = promisify(execFile);

function getMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.mp4') return 'video/mp4';
  if (ext === '.mp3') return 'audio/mpeg';
  if (ext === '.gif') return 'image/gif';
  return 'application/octet-stream';
}

async function fileToBlob(filePath: string): Promise<Blob> {
  const type = getMimeType(filePath);
  if (typeof fs.openAsBlob === 'function') {
    return fs.openAsBlob(filePath, { type });
  }
  const buffer = await fs.promises.readFile(filePath);
  return new Blob([buffer], { type });
}

/**
 * Videy.co — Clean, dedicated video watch page (https://videy.co/v/?id=...)
 * Zero auth, zero download redirect; visitors watch the clip directly in the browser player.
 */
async function uploadToVidey(filePath: string): Promise<string> {
  const ext = path.extname(filePath).toLowerCase();
  if (ext !== '.mp4') {
    throw new Error('Videy supports MP4 videos.');
  }

  const blob = await fileToBlob(filePath);
  const fileName = path.basename(filePath);

  const form = new FormData();
  form.append('file', blob, fileName);

  const res = await fetch('https://videy.co/api/upload', {
    method: 'POST',
    body: form,
  });

  const json = (await res.json()) as { id?: string; link?: string };
  if (!res.ok || (!json.link && !json.id)) {
    throw new Error(`Videy upload failed (${res.status})`);
  }

  return json.link || `https://videy.co/v/?id=${json.id}`;
}

/**
 * Gofile.io — Watchable web media player page (https://gofile.io/d/...)
 * Supports MP4, MP3, GIF with inline browser playback.
 */
async function uploadToGofile(filePath: string): Promise<string> {
  const srvRes = await fetch('https://api.gofile.io/servers');
  const srvJson = (await srvRes.json()) as {
    status?: string;
    data?: { servers?: Array<{ name?: string }> };
  };
  const server = srvJson.data?.servers?.[0]?.name;
  if (!server) {
    throw new Error('No Gofile server available.');
  }

  const blob = await fileToBlob(filePath);
  const fileName = path.basename(filePath);

  const form = new FormData();
  form.append('file', blob, fileName);

  const res = await fetch(`https://${server}.gofile.io/contents/uploadfile`, {
    method: 'POST',
    body: form,
  });

  const json = (await res.json()) as {
    status?: string;
    data?: { downloadPage?: string };
  };
  if (!res.ok || json.status !== 'ok' || !json.data?.downloadPage) {
    throw new Error(`Gofile upload failed (${res.status})`);
  }

  return json.data.downloadPage;
}

async function uploadToLitterbox(filePath: string, expiry: '24h' | '72h'): Promise<string> {
  const blob = await fileToBlob(filePath);
  const fileName = path.basename(filePath);

  const form = new FormData();
  form.append('reqtype', 'fileupload');
  form.append('time', expiry);
  form.append('fileToUpload', blob, fileName);

  const res = await fetch('https://litterbox.catbox.moe/resources/internals/api.php', {
    method: 'POST',
    body: form,
  });

  const text = (await res.text()).trim();
  if (!res.ok || !text.startsWith('http')) {
    throw new Error(`Litterbox upload failed: ${text || res.statusText}`);
  }
  return text;
}

async function uploadToCatbox(filePath: string): Promise<string> {
  const stat = await fs.promises.stat(filePath);
  if (stat.size > 195 * 1024 * 1024) {
    throw new Error('File exceeds Catbox 200MB limit.');
  }

  const blob = await fileToBlob(filePath);
  const fileName = path.basename(filePath);

  const form = new FormData();
  form.append('reqtype', 'fileupload');
  form.append('fileToUpload', blob, fileName);

  const res = await fetch('https://catbox.moe/user/api.php', {
    method: 'POST',
    body: form,
  });

  const text = (await res.text()).trim();
  if (!res.ok || !text.startsWith('http')) {
    throw new Error(`Catbox upload failed: ${text || res.statusText}`);
  }
  return text;
}

async function sendToDiscordWebhook(
  filePath: string,
  webhookUrl: string,
  caption?: string,
): Promise<ShareResult> {
  if (!webhookUrl || !webhookUrl.startsWith('https://discord.com/api/webhooks/')) {
    throw new Error('Invalid Discord Webhook URL.');
  }

  const stat = await fs.promises.stat(filePath);
  const DISCORD_DIRECT_LIMIT = 9.5 * 1024 * 1024;

  if (stat.size <= DISCORD_DIRECT_LIMIT) {
    const blob = await fileToBlob(filePath);
    const fileName = path.basename(filePath);

    const form = new FormData();
    if (caption) {
      form.append('payload_json', JSON.stringify({ content: caption }));
    }
    form.append('files[0]', blob, fileName);

    const res = await fetch(webhookUrl, { method: 'POST', body: form });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Discord upload failed (${res.status}): ${errText.slice(0, 120)}`);
    }

    return {
      success: true,
      host: 'discord',
      message: 'Sent directly to Discord.',
    };
  }

  // Larger than 9.5MB: upload to watchable host first, then post link to Discord
  const ext = path.extname(filePath).toLowerCase();
  const shareUrl =
    ext === '.mp4' ? await uploadToVidey(filePath) : await uploadToGofile(filePath);
  const content = caption ? `${caption}\n${shareUrl}` : shareUrl;
  const res = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content }),
  });

  if (!res.ok) {
    throw new Error(`Discord message failed (${res.status}).`);
  }

  clipboard.writeText(shareUrl);
  return {
    success: true,
    host: 'discord',
    shareUrl,
    copiedToClipboard: true,
  };
}

export async function uploadAndShareClip(
  filePath: string,
  host: ShareHost,
  options?: { discordWebhookUrl?: string; caption?: string },
): Promise<ShareResult> {
  if (!fs.existsSync(filePath)) {
    throw new Error('Clip file not found on disk.');
  }

  if (host === 'discord') {
    return sendToDiscordWebhook(filePath, options?.discordWebhookUrl || '', options?.caption);
  }

  const ext = path.extname(filePath).toLowerCase();
  let shareUrl: string;
  let actualHost: ShareHost = host;

  // Videy only accepts MP4 video; for MP3/GIF route directly to Gofile web player
  if (actualHost === 'videy' && ext !== '.mp4') {
    actualHost = 'gofile';
  }

  try {
    if (actualHost === 'videy') {
      shareUrl = await uploadToVidey(filePath);
    } else if (actualHost === 'gofile') {
      shareUrl = await uploadToGofile(filePath);
    } else if (actualHost === 'litterbox-24h') {
      shareUrl = await uploadToLitterbox(filePath, '24h');
    } else if (actualHost === 'litterbox-72h') {
      shareUrl = await uploadToLitterbox(filePath, '72h');
    } else {
      shareUrl = await uploadToCatbox(filePath);
    }
  } catch (primaryErr) {
    // Graceful automatic fallback to Gofile (watchable player) -> Litterbox
    try {
      if (actualHost !== 'gofile') {
        shareUrl = await uploadToGofile(filePath);
        actualHost = 'gofile';
      } else {
        shareUrl = await uploadToLitterbox(filePath, '72h');
        actualHost = 'litterbox-72h';
      }
    } catch {
      throw primaryErr;
    }
  }

  clipboard.writeText(shareUrl);

  return {
    success: true,
    shareUrl,
    host: actualHost,
    copiedToClipboard: true,
  };
}

/**
 * Copies the actual clip file to the OS clipboard so the user can press Ctrl+V
 * directly inside Discord, WhatsApp Desktop, Telegram, Slack, etc.
 */
export async function copyFileToClipboard(filePath: string): Promise<boolean> {
  if (!fs.existsSync(filePath)) {
    throw new Error('Clip file not found.');
  }

  if (process.platform === 'win32') {
    const escaped = filePath.replace(/'/g, "''");
    const psScript = `Set-Clipboard -LiteralPath '${escaped}'`;
    const encoded = Buffer.from(psScript, 'utf16le').toString('base64');

    await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-InputFormat', 'None', '-Sta', '-EncodedCommand', encoded],
      { timeout: 15000, windowsHide: true },
    );
    return true;
  }

  if (process.platform === 'darwin') {
    const escaped = filePath.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    await execFileAsync('osascript', [
      '-e',
      `set the clipboard to (POSIX file "${escaped}")`,
    ]);
    return true;
  }

  clipboard.writeText(`file://${filePath}`);
  return true;
}
