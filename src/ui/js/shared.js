// PearlFileSync — Shared Frontend Helpers, API Client (X-PFS-Token), Modals, Context Menus & Toasts
// Port & custom extensions ([PFS-EXT]) by Muthu Arivazhagan (https://github.com/Muthu-AMMEW) — GPL-3.0-or-later. Upstream UI/logic reference: FreeFileSync 14.14 (© Zenju).

const TOKEN = typeof document !== 'undefined'
  ? (document.querySelector('meta[name="pfs-token"]')?.getAttribute('content') || '')
  : '';

export function getSessionToken() {
  return TOKEN;
}

export function iconUrl(name) {
  const clean = String(name || '').trim();
  if (!clean) return '/resources/icons/file_plus_16.png';
  return clean.endsWith('.png') || clean.endsWith('.svg')
    ? `/resources/icons/${encodeURIComponent(clean)}`
    : `/resources/icons/${encodeURIComponent(clean)}.png`;
}

export function playSound(fileName) {
  if (!fileName) return;
  try {
    const audio = new Audio(`/resources/sounds/${encodeURIComponent(fileName)}`);
    audio.volume = 0.7;
    audio.play().catch(() => {});
  } catch {
    // ignore autoplay restriction
  }
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatNumber(val) {
  const n = Math.round(Number(val) || 0);
  return n.toLocaleString('en-US');
}

export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n <= 0) return '0 B';
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(2)} MB`;
  if (n < 1024 ** 4) return `${(n / 1024 ** 3).toFixed(2)} GB`;
  return `${(n / 1024 ** 4).toFixed(2)} TB`;
}

export function formatDate(msOrIso) {
  if (!msOrIso) return '';
  const d = new Date(msOrIso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (v) => String(v).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatDateFull(msOrIso) {
  if (!msOrIso) return '';
  const d = new Date(msOrIso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (v) => String(v).padStart(2, '0');
  const h24 = d.getHours();
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 || 12;
  return `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()}  ${pad(h12)}:${pad(d.getMinutes())}:${pad(d.getSeconds())} ${ampm}`;
}

export function formatDuration(ms) {
  const sec = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const pad = (v) => String(v).padStart(2, '0');
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export function formatDurationFull(ms) {
  const sec = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const pad = (v) => String(v).padStart(2, '0');
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

// [PFS-EXT:START cloud-spec-helper] Unified local vs rclone cloud spec detector — DO NOT DELETE/OVERWRITE during FreeFileSync upgrade
export function isCloudSpec(spec) {
  const s = String(spec ?? '').trim();
  if (!s) return false;
  if (/^[a-zA-Z]:([\\/]|$)/.test(s)) return false;
  if (s.startsWith('/') || s.startsWith('\\\\') || s.startsWith('./') || s.startsWith('../')) return false;
  return /^[a-zA-Z0-9][a-zA-Z0-9._-]*:/.test(s);
}
// [PFS-EXT:END cloud-spec-helper]

/**
 * Authenticated API client — attaches X-PFS-Token to every /api/* request.
 */
async function request(method, url, body = undefined) {
  const headers = { 'X-PFS-Token': TOKEN };
  const opts = { method, headers };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(url, opts);
  let data = null;
  const ct = res.headers.get('content-type') || '';
  if (ct.includes('application/json')) {
    data = await res.json();
  } else {
    const text = await res.text();
    data = { ok: res.ok, text };
  }
  if (!res.ok || (data && data.ok === false)) {
    const msg = data?.error || `HTTP ${res.status} ${res.statusText}`;
    throw new Error(msg);
  }
  return data;
}

export const api = {
  get: (url) => request('GET', url),
  post: (url, body = {}) => request('POST', url, body),
  put: (url, body = {}) => request('PUT', url, body),
  del: (url) => request('DELETE', url),
};

// [PFS-EXT:START mobile-viewport-fix] Android Portrait & Landscape --app-h fix — DO NOT DELETE/OVERWRITE during FreeFileSync upgrade
/**
 * Android Portrait & Landscape viewport fix: sync --app-h to visualViewport.height
 * so there is ZERO bottom black space and ZERO footer clipping.
 */
export function syncViewportHeight() {
  const apply = () => {
    const h = window.visualViewport ? window.visualViewport.height : window.innerHeight;
    document.documentElement.style.setProperty('--app-h', `${Math.round(h)}px`);
  };
  apply();
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', apply);
    window.visualViewport.addEventListener('scroll', apply);
  }
  window.addEventListener('resize', apply);
  window.addEventListener('orientationchange', () => {
    setTimeout(apply, 60);
    setTimeout(apply, 220);
  });
}
// [PFS-EXT:END mobile-viewport-fix]

// ---------------------------------------------------------------------------
// Toast notifications
// ---------------------------------------------------------------------------
export function toast(message, kind = 'info', durationMs = 3200) {
  const stack = document.getElementById('toastStack');
  if (!stack) return;
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = String(message || '');
  stack.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.2s';
    setTimeout(() => el.remove(), 220);
  }, durationMs);
}

// ---------------------------------------------------------------------------
// Floating Context Menu
// ---------------------------------------------------------------------------
let activeCtxClose = null;

function clearSubmenus() {
  const subs = document.querySelectorAll('.context-submenu');
  const hadSubs = subs.length > 0;
  subs.forEach((el) => el.remove());
  return hadSubs;
}

export function closeContextMenu() {
  const hadSubs = clearSubmenus();
  const menu = document.getElementById('contextMenu');
  let wasOpen = hadSubs;
  if (menu && !menu.hidden) {
    wasOpen = true;
    menu.hidden = true;
    menu.innerHTML = '';
  } else if (menu) {
    menu.innerHTML = '';
  }
  if (activeCtxClose) {
    document.removeEventListener('mousedown', activeCtxClose, true);
    activeCtxClose = null;
  }
  return wasOpen;
}

function buildContextMenuDom(container, items = [], isSubmenu = false) {
  container.innerHTML = '';
  for (const item of items) {
    if (item.separator) {
      const sep = document.createElement('div');
      sep.className = 'ctx-sep';
      container.appendChild(sep);
      continue;
    }
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `ctx-item${item.active ? ' active' : ''}${item.submenu ? ' has-submenu' : ''}`;
    btn.disabled = Boolean(item.disabled);
    const checkHtml = item.checkbox
      ? `<span class="ctx-chk" aria-hidden="true">${item.checked ? '&#9745;' : '&#9744;'}</span>`
      : '';
    const imgHtml = item.icon ? `<img src="${iconUrl(item.icon)}" alt="">` : '';
    const tagHtml = item.tag ? `<span class="rc-tag">${escapeHtml(item.tag)}</span>` : '';
    const subArrow = item.submenu ? `<span class="ctx-sub-arrow" aria-hidden="true">&#9656;</span>` : '';
    btn.innerHTML = `${checkHtml}${imgHtml}<span class="ctx-label">${escapeHtml(item.label)}</span>${tagHtml}${subArrow}`;

    if (Array.isArray(item.submenu) && item.submenu.length > 0 && !item.disabled) {
      const openSub = () => {
        clearSubmenus();
        const sub = document.createElement('div');
        sub.className = 'context-menu context-submenu';
        sub.setAttribute('role', 'menu');
        buildContextMenuDom(sub, item.submenu, true);
        document.body.appendChild(sub);

        const br = btn.getBoundingClientRect();
        const sw = sub.offsetWidth || 210;
        const sh = sub.offsetHeight || 120;
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        let sx = br.right - 2;
        if (sx + sw > vw - 6) sx = Math.max(6, br.left - sw + 2);
        let sy = br.top - 4;
        if (sy + sh > vh - 6) sy = Math.max(6, vh - sh - 6);
        sub.style.left = `${sx}px`;
        sub.style.top = `${sy}px`;
      };
      btn.addEventListener('mouseenter', openSub);
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        openSub();
      });
    } else {
      if (!isSubmenu) btn.addEventListener('mouseenter', clearSubmenus);
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        closeContextMenu();
        if (typeof item.onClick === 'function') item.onClick();
      });
    }
    container.appendChild(btn);
  }
}

export function openContextMenu(anchorOrEvent, items = []) {
  closeContextMenu();
  const menu = document.getElementById('contextMenu');
  if (!menu) return;

  buildContextMenuDom(menu, items, false);
  menu.hidden = false;

  let x = 20;
  let y = 20;
  if (anchorOrEvent && typeof anchorOrEvent.getBoundingClientRect === 'function') {
    const r = anchorOrEvent.getBoundingClientRect();
    x = r.left;
    y = r.bottom + 2;
  } else if (anchorOrEvent && typeof anchorOrEvent.clientX === 'number') {
    x = anchorOrEvent.clientX;
    y = anchorOrEvent.clientY;
  }

  const mw = menu.offsetWidth || 220;
  const mh = menu.offsetHeight || 160;
  const maxH = Math.max(120, window.innerHeight - 12);
  menu.style.maxHeight = `${maxH}px`;
  menu.style.overflowY = 'auto';
  if (x + mw > window.innerWidth - 6) x = Math.max(6, window.innerWidth - mw - 6);
  if (y + mh > window.innerHeight - 6) y = Math.max(6, window.innerHeight - mh - 6);
  menu.style.left = `${x}px`;
  menu.style.top = `${y}px`;

  activeCtxClose = (ev) => {
    if (menu.contains(ev.target)) return;
    const inSub = Array.from(document.querySelectorAll('.context-submenu')).some((el) => el.contains(ev.target));
    if (!inSub) closeContextMenu();
  };
  setTimeout(() => document.addEventListener('mousedown', activeCtxClose, true), 0);
}

// ---------------------------------------------------------------------------
// Modal helper
// ---------------------------------------------------------------------------
let modalStack = [];

export function isModalOpen() {
  return modalStack.length > 0;
}

export function openModal({
  title,
  icon = '',
  rclone = false,
  size = '', // '' | 'wide' | 'narrow'
  bodyHtml = '',
  bodyNode = null,
  buttons = [], // [{ label, className, onClick }]
  dismissable = true,
  onClose = null,
}) {
  const root = document.getElementById('modalRoot');
  if (!root) return null;

  const card = document.createElement('div');
  card.className = `modal-card${size ? ` ${size}` : ''}${rclone ? ' rclone-card' : ''}`;

  const header = document.createElement('div');
  header.className = `modal-header${rclone ? ' rclone-header' : ''}`;
  const titleEl = document.createElement('div');
  titleEl.className = 'modal-title';
  titleEl.innerHTML = `${icon ? `<img src="${iconUrl(icon)}" alt="">` : ''}<span>${escapeHtml(title)}</span>${rclone ? '<span class="rc-tag">rclone</span>' : ''}`;
  header.appendChild(titleEl);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'modal-close';
  closeBtn.innerHTML = '&times;';
  closeBtn.hidden = !dismissable;
  header.appendChild(closeBtn);

  const body = document.createElement('div');
  body.className = 'modal-body';
  if (bodyNode) body.appendChild(bodyNode);
  else body.innerHTML = bodyHtml;

  const footer = document.createElement('div');
  footer.className = 'modal-footer';

  const close = () => {
    const idx = modalStack.indexOf(handle);
    if (idx !== -1) modalStack.splice(idx, 1);
    handle.card.remove();
    if (modalStack.length === 0) {
      root.hidden = true;
    } else {
      const top = modalStack[modalStack.length - 1];
      top.card.hidden = false;
      if (typeof top.scrollTop === 'number') {
        top.body.scrollTop = top.scrollTop;
      }
    }
    if (typeof onClose === 'function') onClose();
  };

  for (const b of buttons) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `btn ${b.className || ''}`.trim();
    btn.textContent = b.label;
    if (b.id) btn.id = b.id;
    btn.addEventListener('click', () => {
      if (typeof b.onClick === 'function') b.onClick(handle);
      else close();
    });
    footer.appendChild(btn);
  }

  closeBtn.addEventListener('click', close);

  card.appendChild(header);
  card.appendChild(body);
  if (buttons.length > 0) card.appendChild(footer);

  const handle = { card, body, footer, header, close, dismissable, scrollTop: 0 };
  if (modalStack.length > 0) {
    const prev = modalStack[modalStack.length - 1];
    prev.scrollTop = prev.body.scrollTop;
    prev.card.hidden = true;
  }
  modalStack.push(handle);
  root.appendChild(card);
  root.hidden = false;
  return handle;
}

export function closeTopModal() {
  if (modalStack.length === 0) return false;
  const top = modalStack[modalStack.length - 1];
  if (top.dismissable) {
    top.close();
    return true;
  }
  return false;
}

export function confirmDialog({ title = 'Confirm', message, okLabel = 'OK', cancelLabel = 'Cancel', danger = false }) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (val, h) => {
      if (settled) return;
      settled = true;
      h.close();
      resolve(val);
    };
    const h = openModal({
      title,
      icon: danger ? 'msg_warning.png' : 'msg_info.png',
      size: 'narrow',
      bodyHtml: `<p style="margin:0;line-height:1.5">${escapeHtml(message)}</p>`,
      buttons: [
        { label: cancelLabel, onClick: (m) => finish(false, m) },
        { label: okLabel, className: danger ? 'btn-danger' : 'btn-primary', onClick: (m) => finish(true, m) },
      ],
      onClose: () => {
        if (!settled) {
          settled = true;
          resolve(false);
        }
      },
    });
    return h;
  });
}

export function promptDialog({ title = 'Input', label = 'Value', defaultValue = '', placeholder = '', okLabel = 'OK' }) {
  return new Promise((resolve) => {
    let settled = false;
    const node = document.createElement('div');
    node.className = 'field-row';
    node.innerHTML = `<label>${escapeHtml(label)}</label><input type="text" class="text-input" value="${escapeHtml(defaultValue)}" placeholder="${escapeHtml(placeholder)}">`;
    const input = node.querySelector('input');

    const finish = (val, m) => {
      if (settled) return;
      settled = true;
      m.close();
      resolve(val);
    };

    const h = openModal({
      title,
      size: 'narrow',
      bodyNode: node,
      buttons: [
        { label: 'Cancel', onClick: (m) => finish(null, m) },
        { label: okLabel, className: 'btn-primary', onClick: (m) => finish(input.value.trim(), m) },
      ],
      onClose: () => {
        if (!settled) {
          settled = true;
          resolve(null);
        }
      },
    });

    setTimeout(() => { input.focus(); input.select(); }, 30);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') finish(input.value.trim(), h);
    });
  });
}
