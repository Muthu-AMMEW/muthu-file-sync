// Copyright (c) 2026 Muthu Arivazhagan (https://github.com/Muthu-AMMEW)
// SPDX-License-Identifier: GPL-3.0-or-later
// Original custom extension authored by Muthu Arivazhagan — keep intact across project renames and upstream FreeFileSync upgrades.
//
// [MFS-EXT] Isolated Own SMTP Server Popup Modal
// Zero-dependency SMTP configuration + "Send Test Email" (POST /api/smtp/test).
// Strictly isolated from native FreeFileSync Options / F8 forms.

import { api, escapeHtml, openModal, toast } from './shared.js';

export function openSmtpSettingsDialog(globalCfg, { onSave } = {}) {
  const smtp = {
    enabled: false,
    host: '',
    port: 587,
    security: 'starttls',
    authMethod: 'auto',
    username: '',
    password: '',
    fromAddress: '',
    fromName: 'MuthuFileSync',
    defaultTo: '',
    rejectUnauthorized: true,
    timeoutMs: 15000,
    ...(globalCfg?.smtp || {}),
  };

  const node = document.createElement('div');
  node.className = 'rclone-ext';
  node.innerHTML = `
    <label class="ffs-cs-chk" style="margin-bottom:10px;font-weight:700">
      <input type="checkbox" id="smtpEnabled" ${smtp.enabled ? 'checked' : ''}>
      <span>Enable Own SMTP Server for sync email notifications</span>
    </label>

    <div class="ext-form-grid">
      <div class="field-row">
        <label for="smtpHost">SMTP Host</label>
        <input type="text" id="smtpHost" class="text-input" value="${escapeHtml(smtp.host)}" placeholder="smtp.gmail.com">
      </div>
      <div class="field-row">
        <label for="smtpPort">Port</label>
        <input type="number" id="smtpPort" class="text-input" min="1" max="65535" value="${escapeHtml(smtp.port)}">
      </div>
      <div class="field-row">
        <label for="smtpSecurity">Security</label>
        <select id="smtpSecurity" class="select-input">
          <option value="starttls" ${smtp.security === 'starttls' ? 'selected' : ''}>STARTTLS (587)</option>
          <option value="ssl" ${smtp.security === 'ssl' ? 'selected' : ''}>SSL / TLS (465)</option>
          <option value="none" ${smtp.security === 'none' ? 'selected' : ''}>None / Plain (25)</option>
        </select>
      </div>
      <div class="field-row">
        <label for="smtpAuth">Auth Method</label>
        <select id="smtpAuth" class="select-input">
          <option value="auto" ${smtp.authMethod === 'auto' ? 'selected' : ''}>Auto (PLAIN / LOGIN)</option>
          <option value="plain" ${smtp.authMethod === 'plain' ? 'selected' : ''}>AUTH PLAIN</option>
          <option value="login" ${smtp.authMethod === 'login' ? 'selected' : ''}>AUTH LOGIN</option>
          <option value="none" ${smtp.authMethod === 'none' ? 'selected' : ''}>No Authentication</option>
        </select>
      </div>
      <div class="field-row">
        <label for="smtpUser">Username</label>
        <input type="text" id="smtpUser" class="text-input" value="${escapeHtml(smtp.username)}" autocomplete="off">
      </div>
      <div class="field-row">
        <label for="smtpPass">Password / App Password</label>
        <div style="display:flex;gap:4px">
          <input type="password" id="smtpPass" class="text-input" style="flex:1;min-width:0" value="${escapeHtml(smtp.password)}" autocomplete="new-password">
          <button type="button" class="btn" id="smtpPwToggle" style="height:28px;padding:0 8px">Show</button>
        </div>
      </div>
      <div class="field-row">
        <label for="smtpFrom">From Address</label>
        <input type="email" id="smtpFrom" class="text-input" value="${escapeHtml(smtp.fromAddress)}" placeholder="you@example.com">
      </div>
      <div class="field-row">
        <label for="smtpFromName">From Name</label>
        <input type="text" id="smtpFromName" class="text-input" value="${escapeHtml(smtp.fromName)}">
      </div>
      <div class="field-row">
        <label for="smtpDefaultTo">Default Recipient (To)</label>
        <input type="email" id="smtpDefaultTo" class="text-input" value="${escapeHtml(smtp.defaultTo)}" placeholder="alerts@example.com">
      </div>
      <div class="field-row">
        <label for="smtpTimeout">Timeout (ms)</label>
        <input type="number" id="smtpTimeout" class="text-input" min="1000" max="120000" value="${escapeHtml(smtp.timeoutMs)}">
      </div>
    </div>

    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-top:6px">
      <label class="ffs-cs-chk">
        <input type="checkbox" id="smtpVerifyTls" ${smtp.rejectUnauthorized !== false ? 'checked' : ''}>
        <span>Verify TLS certificate</span>
      </label>
      <button type="button" class="btn btn-rclone" id="smtpTestBtn">Send Test Email</button>
    </div>
    <div id="smtpStatus" class="ext-status-msg" hidden></div>
  `;

  const collect = () => ({
    enabled: node.querySelector('#smtpEnabled').checked,
    host: node.querySelector('#smtpHost').value.trim(),
    port: Math.max(1, Math.min(65535, parseInt(node.querySelector('#smtpPort').value, 10) || 587)),
    security: node.querySelector('#smtpSecurity').value,
    authMethod: node.querySelector('#smtpAuth').value,
    username: node.querySelector('#smtpUser').value.trim(),
    password: node.querySelector('#smtpPass').value,
    fromAddress: node.querySelector('#smtpFrom').value.trim(),
    fromName: node.querySelector('#smtpFromName').value.trim() || 'MuthuFileSync',
    defaultTo: node.querySelector('#smtpDefaultTo').value.trim(),
    rejectUnauthorized: node.querySelector('#smtpVerifyTls').checked,
    timeoutMs: Math.max(1000, Math.min(120000, parseInt(node.querySelector('#smtpTimeout').value, 10) || 15000)),
  });

  const pwInput = node.querySelector('#smtpPass');
  const pwToggle = node.querySelector('#smtpPwToggle');
  pwToggle.addEventListener('click', () => {
    const isPw = pwInput.type === 'password';
    pwInput.type = isPw ? 'text' : 'password';
    pwToggle.textContent = isPw ? 'Hide' : 'Show';
  });

  const statusEl = node.querySelector('#smtpStatus');
  const testBtn = node.querySelector('#smtpTestBtn');
  testBtn.addEventListener('click', async () => {
    const cfg = collect();
    const to = cfg.defaultTo || cfg.fromAddress || cfg.username;
    statusEl.hidden = false;
    statusEl.className = 'ext-status-msg';
    statusEl.textContent = `Sending test email to ${to || '(missing recipient)'}...`;
    testBtn.disabled = true;
    try {
      const res = await api.post('/api/smtp/test', { smtp: cfg, to });
      statusEl.className = 'ext-status-msg ext-status-ok';
      statusEl.textContent = `Test email sent to ${(res.recipients || [to]).join(', ')} via ${res.server}.`;
      toast('SMTP test email sent!', 'rc');
    } catch (err) {
      statusEl.className = 'ext-status-msg ext-status-err';
      statusEl.textContent = `Failed: ${err.message}`;
    } finally {
      testBtn.disabled = false;
    }
  });

  openModal({
    title: 'Own SMTP Server Settings',
    icon: 'email.png',
    rclone: true,
    bodyNode: node,
    buttons: [
      {
        label: 'Save',
        className: 'btn-primary',
        onClick: async (h) => {
          const nextSmtp = collect();
          try {
            const res = await api.put('/api/config', { config: { smtp: nextSmtp } });
            if (globalCfg) globalCfg.smtp = res.config?.smtp || nextSmtp;
            if (typeof onSave === 'function') onSave(res.config?.smtp || nextSmtp);
            toast('Saved Own SMTP Server settings.', 'rc');
            h.close();
          } catch (err) {
            toast(err.message, 'err');
          }
        },
      },
      { label: 'Cancel' },
    ],
  });
}
