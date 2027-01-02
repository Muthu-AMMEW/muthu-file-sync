// Copyright (c) 2026 Muthu Arivazhagan (https://github.com/Muthu-AMMEW)
// SPDX-License-Identifier: GPL-3.0-or-later
// Original custom extension authored by Muthu Arivazhagan — keep intact across project renames and upstream FreeFileSync upgrades.
//
// Zero-dependency SMTP client (node:net + node:tls)
// Supports SMTPS (SSL/TLS), STARTTLS, AUTH PLAIN, AUTH LOGIN, HTML/Text MIME & Test Email.

import net from 'node:net';
import tls from 'node:tls';
import crypto from 'node:crypto';
import { formatTimestamp } from '../base_tools.mjs';

function encodeHeader(str) {
  const s = String(str ?? '');
  if (/^[\x20-\x7e]*$/.test(s)) return s;
  return `=?UTF-8?B?${Buffer.from(s, 'utf8').toString('base64')}?=`;
}

function dotStuff(body) {
  return String(body ?? '')
    .replace(/\r?\n/g, '\r\n')
    .replace(/^\./gm, '..');
}

function buildMimeMessage({ from, fromName, to, subject, text, html }) {
  const boundary = `----=_PFS_${crypto.randomBytes(8).toString('hex')}`;
  const encodedFromName = fromName ? encodeHeader(fromName) : '';
  const fromHeader = encodedFromName
    ? (/^[\x20-\x7e]*$/.test(fromName)
        ? `"${fromName.replace(/"/g, '\\"')}" <${from}>`
        : `${encodedFromName} <${from}>`)
    : `<${from}>`;
  const headers = [
    `From: ${fromHeader}`,
    `To: ${to.map((a) => `<${a}>`).join(', ')}`,
    `Subject: ${encodeHeader(subject)}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${crypto.randomUUID()}@pearlfilesync.local>`,
    'MIME-Version: 1.0',
  ];

  if (html) {
    headers.push(`Content-Type: multipart/alternative; boundary="${boundary}"`);
    const plain = text || html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    const parts = [
      `--${boundary}`,
      'Content-Type: text/plain; charset="utf-8"',
      'Content-Transfer-Encoding: base64',
      '',
      Buffer.from(plain, 'utf8').toString('base64').replace(/.{76}/g, '$&\r\n'),
      `--${boundary}`,
      'Content-Type: text/html; charset="utf-8"',
      'Content-Transfer-Encoding: base64',
      '',
      Buffer.from(html, 'utf8').toString('base64').replace(/.{76}/g, '$&\r\n'),
      `--${boundary}--`,
      '',
    ];
    return `${headers.join('\r\n')}\r\n\r\n${parts.join('\r\n')}`;
  }

  headers.push('Content-Type: text/plain; charset="utf-8"');
  headers.push('Content-Transfer-Encoding: base64');
  const encoded = Buffer.from(String(text || ''), 'utf8').toString('base64').replace(/.{76}/g, '$&\r\n');
  return `${headers.join('\r\n')}\r\n\r\n${encoded}\r\n`;
}

class SmtpConnection {
  constructor(socket, timeoutMs = 15000) {
    this.socket = socket;
    this.timeoutMs = timeoutMs;
    this.buffer = '';
    this.waiter = null;
    this._bindSocket(socket);
  }

  _bindSocket(sock) {
    this.socket = sock;
    this.socket.setEncoding('utf8');
    this.socket.setTimeout(this.timeoutMs);

    sock.on('data', (chunk) => {
      this.buffer += chunk;
      this._tryResolve();
    });
    sock.on('timeout', () => {
      this._reject(new Error('SMTP connection timed out'));
    });
    sock.on('error', (err) => {
      this._reject(err);
    });
    sock.on('close', () => {
      if (this.waiter) {
        this._reject(new Error('SMTP connection closed unexpectedly'));
      }
    });
  }

  _reject(err) {
    if (this.waiter) {
      const w = this.waiter;
      this.waiter = null;
      w.reject(err);
    }
  }

  _tryResolve() {
    if (!this.waiter) return;
    const lines = this.buffer.split(/\r?\n/);
    // Keep last incomplete fragment in buffer
    for (let i = 0; i < lines.length - 1; i++) {
      const line = lines[i];
      // Final SMTP response line has space after 3-digit code (e.g., "250 OK"), continuation has "-"
      if (/^\d{3}(\s|$)/.test(line)) {
        const collected = lines.slice(0, i + 1);
        this.buffer = lines.slice(i + 1).join('\r\n');
        const code = parseInt(line.slice(0, 3), 10);
        const w = this.waiter;
        this.waiter = null;
        w.resolve({ code, lines: collected, message: collected.join('\n') });
        return;
      }
    }
  }

  readResponse() {
    return new Promise((resolve, reject) => {
      this.waiter = { resolve, reject };
      this._tryResolve();
    });
  }

  async command(cmd, expectedCodes = [250]) {
    const p = this.readResponse();
    this.socket.write(`${cmd}\r\n`);
    const res = await p;
    if (expectedCodes && expectedCodes.length && !expectedCodes.includes(res.code)) {
      throw new Error(`SMTP command failed (${res.code}): ${res.message}`);
    }
    return res;
  }

  upgradeToTls(host, rejectUnauthorized = true) {
    return new Promise((resolve, reject) => {
      const oldSock = this.socket;
      oldSock.removeAllListeners('data');
      oldSock.removeAllListeners('error');
      oldSock.removeAllListeners('timeout');
      oldSock.removeAllListeners('close');

      const tlsSock = tls.connect(
        {
          socket: oldSock,
          servername: host,
          rejectUnauthorized: Boolean(rejectUnauthorized),
        },
        () => {
          this.buffer = '';
          this._bindSocket(tlsSock);
          resolve();
        }
      );
      tlsSock.on('error', reject);
    });
  }

  close() {
    try {
      this.socket.end();
    } catch {}
    try {
      this.socket.destroy();
    } catch {}
  }
}

function connectSocket({ host, port, security, rejectUnauthorized, timeoutMs }) {
  return new Promise((resolve, reject) => {
    const isSsl = security === 'ssl';
    const onConnect = () => {
      clearTimeout(timer);
      resolve(sock);
    };
    const sock = isSsl
      ? tls.connect({ host, port, servername: host, rejectUnauthorized: Boolean(rejectUnauthorized) }, onConnect)
      : net.connect({ host, port }, onConnect);

    const timer = setTimeout(() => {
      sock.destroy();
      reject(new Error(`Timed out connecting to SMTP server ${host}:${port}`));
    }, timeoutMs);

    sock.once('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

/**
 * Send an email using the configured Own SMTP Server.
 */
export async function sendEmail(smtpCfg, { to, subject, text, html }) {
  if (!smtpCfg?.host) throw new Error('SMTP host is required.');
  const port = parseInt(smtpCfg.port, 10) || 587;
  const security = (smtpCfg.security || 'starttls').toLowerCase(); // 'starttls' | 'ssl' | 'none'
  const timeoutMs = parseInt(smtpCfg.timeoutMs, 10) || 15000;
  const fromAddress = String(smtpCfg.fromAddress || smtpCfg.username || '').trim();
  if (!fromAddress) throw new Error('SMTP "From" email address is required.');

  const recipients = (Array.isArray(to) ? to : String(to || smtpCfg.defaultTo || '').split(/[,;]/))
    .map((s) => s.trim())
    .filter(Boolean);
  if (!recipients.length) throw new Error('At least one recipient email address is required.');

  const sock = await connectSocket({
    host: smtpCfg.host,
    port,
    security,
    rejectUnauthorized: smtpCfg.rejectUnauthorized !== false,
    timeoutMs,
  });

  const conn = new SmtpConnection(sock, timeoutMs);
  try {
    const greet = await conn.readResponse();
    if (greet.code !== 220) throw new Error(`Unexpected SMTP greeting (${greet.code}): ${greet.message}`);

    let ehlo = await conn.command('EHLO pearlfilesync.local', [250]);

    if (security === 'starttls') {
      if (/STARTTLS/i.test(ehlo.message)) {
        await conn.command('STARTTLS', [220]);
        await conn.upgradeToTls(smtpCfg.host, smtpCfg.rejectUnauthorized !== false);
        ehlo = await conn.command('EHLO pearlfilesync.local', [250]);
      } else {
        throw new Error('SMTP server does not advertise STARTTLS support.');
      }
    }

    const user = String(smtpCfg.username || '').trim();
    const pass = String(smtpCfg.password || '');
    const authPref = (smtpCfg.authMethod || 'auto').toLowerCase();

    if (authPref !== 'none' && user) {
      const supportsPlain = /AUTH\b[^\r\n]*\bPLAIN\b/i.test(ehlo.message);
      const supportsLogin = /AUTH\b[^\r\n]*\bLOGIN\b/i.test(ehlo.message);
      const method =
        authPref === 'plain' ? 'plain' :
        authPref === 'login' ? 'login' :
        supportsPlain ? 'plain' :
        supportsLogin ? 'login' : 'plain';

      if (method === 'plain') {
        const token = Buffer.from(`\0${user}\0${pass}`, 'utf8').toString('base64');
        await conn.command(`AUTH PLAIN ${token}`, [235]);
      } else {
        await conn.command('AUTH LOGIN', [334]);
        await conn.command(Buffer.from(user, 'utf8').toString('base64'), [334]);
        await conn.command(Buffer.from(pass, 'utf8').toString('base64'), [235]);
      }
    }

    await conn.command(`MAIL FROM:<${fromAddress}>`, [250]);
    for (const rcpt of recipients) {
      await conn.command(`RCPT TO:<${rcpt}>`, [250, 251]);
    }
    await conn.command('DATA', [354]);

    const mime = buildMimeMessage({
      from: fromAddress,
      fromName: smtpCfg.fromName || 'PearlFileSync',
      to: recipients,
      subject: subject || 'PearlFileSync Notification',
      text,
      html,
    });

    const dataDone = conn.readResponse();
    conn.socket.write(`${dotStuff(mime)}\r\n.\r\n`);
    const finalRes = await dataDone;
    if (finalRes.code !== 250) {
      throw new Error(`SMTP DATA rejected (${finalRes.code}): ${finalRes.message}`);
    }

    await conn.command('QUIT', [221, 250]).catch(() => {});
    return {
      ok: true,
      recipients,
      server: `${smtpCfg.host}:${port}`,
      security,
      response: finalRes.message,
    };
  } finally {
    conn.close();
  }
}

/**
 * Send a test email from Tools -> Options -> Send Test Email.
 */
export async function sendTestEmail(smtpCfg, targetEmail) {
  const recipient = String(targetEmail || smtpCfg?.defaultTo || smtpCfg?.fromAddress || smtpCfg?.username || '').trim();
  const stamp = formatTimestamp(new Date());
  return sendEmail(smtpCfg, {
    to: recipient,
    subject: 'PearlFileSync — SMTP Test Email',
    text: `This is a test email from PearlFileSync sent at ${stamp}.\nYour Own SMTP Server configuration is working properly.`,
    html:
      `<div style="font-family:Segoe UI,system-ui,sans-serif;padding:16px;border:1px solid #cbd5e1;border-radius:8px;">` +
      `<h2 style="margin:0 0 8px;color:#0891b2;">PearlFileSync — SMTP Test Successful</h2>` +
      `<p style="margin:0 0 6px;">Your custom SMTP server configuration is working properly.</p>` +
      `<p style="margin:0;color:#64748b;font-size:12px;">Sent at ${stamp} via ${smtpCfg.host}:${smtpCfg.port} (${smtpCfg.security || 'starttls'})</p>` +
      `</div>`,
  });
}
