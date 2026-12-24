import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import http from 'node:http';
import https from 'node:https';

interface StreamEntry {
  kind: 'http' | 'hls';
  url: string;
  audioUrl?: string | null;
  headers: Record<string, string>;
  mimeType: string;
  ffmpegPath?: string;
  createdAt: number;
}

class LocalStreamProxy {
  private server: http.Server | null = null;
  private port = 0;
  private entries = new Map<string, StreamEntry>();

  async start(): Promise<number> {
    if (this.server && this.port > 0) return this.port;

    return new Promise((resolve, reject) => {
      const server = http.createServer((req, res) => {
        this.handleRequest(req, res);
      });

      server.on('error', reject);
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          this.port = addr.port;
          this.server = server;
          resolve(this.port);
        } else {
          reject(new Error('Failed to bind local stream proxy'));
        }
      });
    });
  }

  private activeFfmpeg = new Set<ChildProcess>();

  register(url: string, headers: Record<string, string> = {}, mimeType = 'video/mp4'): string {
    // Keep only the latest 16 registered preview streams (video + paired audio) to keep memory lean
    if (this.entries.size > 16) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey) this.entries.delete(oldestKey);
    }

    const token = crypto.randomBytes(12).toString('hex');
    this.entries.set(token, {
      kind: 'http',
      url,
      headers,
      mimeType,
      createdAt: Date.now(),
    });

    return `http://127.0.0.1:${this.port}/preview/${token}`;
  }

  registerHls(
    url: string,
    headers: Record<string, string> = {},
    ffmpegPath: string,
    audioUrl?: string | null,
  ): string {
    if (this.entries.size > 16) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey) this.entries.delete(oldestKey);
    }

    const token = crypto.randomBytes(12).toString('hex');
    this.entries.set(token, {
      kind: 'hls',
      url,
      audioUrl: audioUrl || null,
      headers,
      mimeType: 'video/mp4',
      ffmpegPath,
      createdAt: Date.now(),
    });

    return `http://127.0.0.1:${this.port}/preview/${token}?hls=1`;
  }

  stop(): void {
    for (const child of this.activeFfmpeg) {
      try {
        child.kill('SIGKILL');
      } catch {
        // ignore
      }
    }
    this.activeFfmpeg.clear();
    if (this.server) {
      this.server.close();
      this.server = null;
      this.port = 0;
    }
    this.entries.clear();
  }

  private handleRequest(req: http.IncomingMessage, res: http.ServerResponse): void {
    const rawUrl = req.url || '';
    const parsedReq = new URL(rawUrl, 'http://127.0.0.1');
    const match = parsedReq.pathname.match(/^\/preview\/([a-f0-9]+)$/);
    if (!match) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }

    const entry = this.entries.get(match[1]);
    if (!entry) {
      res.writeHead(404);
      res.end('Stream expired');
      return;
    }

    if (entry.kind === 'hls' && entry.ffmpegPath) {
      const startSec = Math.max(0, Number.parseFloat(parsedReq.searchParams.get('start') || '0') || 0);
      this.proxyHlsWithFfmpeg(entry, startSec, req, res);
      return;
    }

    this.proxyUpstream(entry.url, entry.headers, entry.mimeType, req, res, 0);
  }

  private proxyHlsWithFfmpeg(
    entry: StreamEntry,
    startSec: number,
    clientReq: http.IncomingMessage,
    clientRes: http.ServerResponse,
  ): void {
    if (clientReq.method === 'HEAD') {
      clientRes.writeHead(200, {
        'Content-Type': 'video/mp4',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'no-store',
      });
      clientRes.end();
      return;
    }

    const ua =
      entry.headers['User-Agent'] ||
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

    const extraHeaders: string[] = [];
    for (const key of ['Referer', 'Origin', 'Cookie', 'Accept-Language'] as const) {
      const val = entry.headers[key] || entry.headers[key.toLowerCase()];
      if (val && !/[\r\n]/.test(val)) {
        extraHeaders.push(`${key}: ${val}`);
      }
    }
    const inputHeaderArgs: string[] = ['-user_agent', ua];
    if (extraHeaders.length > 0) {
      inputHeaderArgs.push('-headers', `${extraHeaders.join('\r\n')}\r\n`);
    }

    const ssArgs = startSec > 0.25 ? ['-ss', startSec.toFixed(2)] : [];
    const ffArgs: string[] = [
      '-hide_banner',
      '-loglevel',
      'error',
      ...inputHeaderArgs,
      ...ssArgs,
      '-i',
      entry.url,
    ];
    if (entry.audioUrl) {
      ffArgs.push(...inputHeaderArgs, ...ssArgs, '-i', entry.audioUrl, '-map', '0:v:0', '-map', '1:a:0');
    }
    ffArgs.push(
      '-c',
      'copy',
      '-bsf:a',
      'aac_adtstoasc',
      '-movflags',
      'frag_keyframe+empty_moov+default_base_moof',
      '-f',
      'mp4',
      'pipe:1',
    );

    const child = spawn(entry.ffmpegPath!, ffArgs, { windowsHide: true });
    this.activeFfmpeg.add(child);

    let headerSent = false;
    child.stdout.on('data', (chunk: Buffer) => {
      if (!headerSent && !clientRes.headersSent) {
        headerSent = true;
        clientRes.writeHead(200, {
          'Content-Type': 'video/mp4',
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'no-store',
        });
      }
      if (!clientRes.writableEnded) {
        clientRes.write(chunk);
      }
    });

    const cleanup = () => {
      this.activeFfmpeg.delete(child);
      try {
        if (!child.killed) child.kill('SIGKILL');
      } catch {
        // ignore
      }
    };

    child.on('error', () => {
      cleanup();
      if (!clientRes.headersSent) {
        clientRes.writeHead(502);
        clientRes.end('HLS remux error');
      } else if (!clientRes.writableEnded) {
        clientRes.end();
      }
    });

    child.on('close', () => {
      this.activeFfmpeg.delete(child);
      if (!clientRes.headersSent) {
        clientRes.writeHead(502);
        clientRes.end('Empty HLS stream');
      } else if (!clientRes.writableEnded) {
        clientRes.end();
      }
    });

    clientRes.on('close', () => {
      if (!clientRes.writableEnded) cleanup();
    });
  }

  private proxyUpstream(
    targetUrl: string,
    baseHeaders: Record<string, string>,
    mimeType: string,
    clientReq: http.IncomingMessage,
    clientRes: http.ServerResponse,
    redirectDepth: number,
  ): void {
    if (redirectDepth > 5) {
      clientRes.writeHead(502);
      clientRes.end('Too many redirects');
      return;
    }

    let parsed: URL;
    try {
      parsed = new URL(targetUrl);
    } catch {
      clientRes.writeHead(400);
      clientRes.end('Invalid upstream URL');
      return;
    }

    const headers: Record<string, string> = {
      'User-Agent':
        baseHeaders['User-Agent'] ||
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      Accept: baseHeaders['Accept'] || '*/*',
      'Accept-Encoding': 'identity',
    };

    // Forward upstream headers required by TikTok, Instagram, X, Vimeo & Bilibili CDNs
    for (const key of ['Referer', 'Origin', 'Cookie', 'Accept-Language'] as const) {
      const val = baseHeaders[key] || baseHeaders[key.toLowerCase()];
      if (val) {
        headers[key] = val;
      }
    }

    if (clientReq.headers.range) {
      headers.Range = clientReq.headers.range;
    }

    // Match IPv4/IPv6 family to YouTube's signed &ip= parameter to prevent 403 on dual-stack mobile hotspots
    const ipParam = parsed.searchParams.get('ip');
    const family: 4 | 6 | undefined = ipParam
      ? ipParam.includes(':')
        ? 6
        : /^\d+\.\d+\.\d+\.\d+$/.test(ipParam)
          ? 4
          : undefined
      : undefined;

    const transport = parsed.protocol === 'https:' ? https : http;
    const upstreamReq = transport.request(
      parsed,
      {
        method: clientReq.method === 'HEAD' ? 'HEAD' : 'GET',
        headers,
        ...(family ? { family } : {}),
      },
      (upstreamRes) => {
        const status = upstreamRes.statusCode || 200;

        if ([301, 302, 303, 307, 308].includes(status) && upstreamRes.headers.location) {
          upstreamRes.resume();
          const nextUrl = new URL(upstreamRes.headers.location, parsed).toString();
          this.proxyUpstream(nextUrl, baseHeaders, mimeType, clientReq, clientRes, redirectDepth + 1);
          return;
        }

        const responseHeaders: Record<string, string | string[]> = {
          'Content-Type': upstreamRes.headers['content-type'] || mimeType,
          'Accept-Ranges': upstreamRes.headers['accept-ranges'] || 'bytes',
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'no-store',
        };

        if (upstreamRes.headers['content-length']) {
          responseHeaders['Content-Length'] = upstreamRes.headers['content-length'];
        }
        if (upstreamRes.headers['content-range']) {
          responseHeaders['Content-Range'] = upstreamRes.headers['content-range'];
        }

        if (!clientRes.headersSent) {
          clientRes.writeHead(status, responseHeaders);
        }

        upstreamRes.on('error', () => {
          if (!clientRes.writableEnded) clientRes.end();
        });

        upstreamRes.pipe(clientRes);
      },
    );

    upstreamReq.on('error', () => {
      if (!clientRes.headersSent) {
        clientRes.writeHead(502);
        clientRes.end('Upstream error');
      } else if (!clientRes.writableEnded) {
        clientRes.end();
      }
    });

    clientRes.on('close', () => {
      if (!clientRes.writableEnded) {
        upstreamReq.destroy();
      }
    });

    upstreamReq.end();
  }
}

export const streamProxy = new LocalStreamProxy();
