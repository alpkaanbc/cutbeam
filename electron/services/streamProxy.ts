import crypto from 'node:crypto';
import http from 'node:http';
import https from 'node:https';

interface StreamEntry {
  url: string;
  headers: Record<string, string>;
  mimeType: string;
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

  register(url: string, headers: Record<string, string> = {}, mimeType = 'video/mp4'): string {
    // Keep only the latest 16 registered preview streams (video + paired audio) to keep memory lean
    if (this.entries.size > 16) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey) this.entries.delete(oldestKey);
    }

    const token = crypto.randomBytes(12).toString('hex');
    this.entries.set(token, {
      url,
      headers,
      mimeType,
      createdAt: Date.now(),
    });

    return `http://127.0.0.1:${this.port}/preview/${token}`;
  }

  stop(): void {
    if (this.server) {
      this.server.close();
      this.server = null;
      this.port = 0;
    }
    this.entries.clear();
  }

  private handleRequest(req: http.IncomingMessage, res: http.ServerResponse): void {
    const reqPath = req.url || '';
    const match = reqPath.match(/^\/preview\/([a-f0-9]+)$/);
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

    this.proxyUpstream(entry.url, entry.headers, entry.mimeType, req, res, 0);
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

    const transport = parsed.protocol === 'https:' ? https : http;
    const upstreamReq = transport.request(
      parsed,
      {
        method: clientReq.method === 'HEAD' ? 'HEAD' : 'GET',
        headers,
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

        upstreamRes.pipe(clientRes);
      },
    );

    upstreamReq.on('error', () => {
      if (!clientRes.headersSent) {
        clientRes.writeHead(502);
        clientRes.end('Upstream error');
      } else {
        clientRes.end();
      }
    });

    clientReq.on('close', () => {
      upstreamReq.destroy();
    });

    upstreamReq.end();
  }
}

export const streamProxy = new LocalStreamProxy();
