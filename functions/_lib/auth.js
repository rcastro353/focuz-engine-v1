// Utilidades compartidas de autenticación, planes, respuestas JSON y R2

export const PLAN_LIMITS = {
  1: {
    nombre: 'Básico',
    maxProductos: 15,
    maxCategorias: 5,
    maxFotos: 50,
    maxBytes: 300 * 1024 * 1024, // 300 MB
    stock: false,
    finanzas: false
  },
  2: {
    nombre: 'Medio',
    maxProductos: 50,
    maxCategorias: 8,
    maxFotos: 200,
    maxBytes: 1024 * 1024 * 1024, // 1 GB
    stock: true,
    finanzas: true
  },
  3: {
    nombre: 'Pro',
    maxProductos: 0, // ilimitado
    maxCategorias: 10,
    maxFotos: 1500,
    maxBytes: 2 * 1024 * 1024 * 1024, // 2 GB
    stock: true,
    finanzas: true
  }
};

export function sanitizeDiscount(precio, precioDescuento) {
  const p = Number(precio || 0);
  const d = Number(precioDescuento || 0);
  return (p > 0 && d > 0 && d < p) ? d : 0;
}

export function calcularEtiquetaDescuento(precio, precioDescuento) {
  const p = Number(precio || 0);
  const d = sanitizeDiscount(p, precioDescuento);
  if (d > 0) {
    const pct = Math.round(((p - d) / p) * 100);
    if (pct > 0) return `${pct}% MENOS`;
  }
  return '';
}

export function getPlanLimits(plan) {
  return PLAN_LIMITS[Number(plan)] || PLAN_LIMITS[1];
}

export function normalizePhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 8) return '505' + digits;
  return digits;
}

export function json(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders
    }
  });
}

function toHex(buf) {
  return Array.from(new Uint8Array(buf))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

function fromHex(hex) {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    key,
    256
  );
  return `pbkdf2$100000$${toHex(salt)}$${toHex(bits)}`;
}

export async function verifyPassword(password, stored) {
  if (!stored || !stored.startsWith('pbkdf2$')) return false;
  const parts = stored.split('$');
  if (parts.length !== 4) return false;
  const iterations = parseInt(parts[1], 10);
  const salt = fromHex(parts[2]);
  const expected = parts[3];

  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    key,
    256
  );
  const actual = toHex(bits);
  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) {
    diff |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return diff === 0;
}

function b64urlEncode(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecode(str) {
  const pad = '='.repeat((4 - (str.length % 4)) % 4);
  const bin = atob(str.replace(/-/g, '+').replace(/_/g, '/') + pad);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

function getAuthSecret(env) {
  const secret = String(env?.AUTH_SECRET || '').trim();
  if (!secret) throw new Error('Configuración de seguridad incompleta (AUTH_SECRET).');
  return secret;
}

async function hmacSign(data, secret) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(data));
  return toHex(sig);
}

export async function createSessionToken(payload, env) {
  const secret = getAuthSecret(env);
  const body = b64urlEncode(JSON.stringify({
    ...payload,
    exp: Math.floor(Date.now() / 1000) + 180 * 24 * 3600
  }));
  const sig = await hmacSign(body, secret);
  return `${body}.${sig}`;
}

export function sessionCookieHeader(token, maxAge = 180 * 24 * 3600) {
  return `tn_session=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${maxAge}`;
}

export function parseCookies(request) {
  const header = request.headers.get('Cookie') || '';
  const out = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx > -1) {
      out[part.slice(0, idx).trim()] = part.slice(idx + 1).trim();
    }
  }
  return out;
}

export async function getAuthUser(request, env) {
  const cookies = parseCookies(request);
  const token = cookies.tn_session;
  if (!token || !token.includes('.')) return null;

  const [body, sig] = token.split('.');
  let secret;
  try {
    secret = getAuthSecret(env);
  } catch {
    return null;
  }
  const expectedSig = await hmacSign(body, secret);
  if (sig !== expectedSig) return null;

  let payload;
  try {
    payload = JSON.parse(b64urlDecode(body));
  } catch {
    return null;
  }
  if (!payload || !payload.uid || payload.exp < Math.floor(Date.now() / 1000)) {
    return null;
  }

  const user = await env.DB.prepare(
    `SELECT id, whatsapp, rol, tienda_id, nombre, activo, session_version
     FROM usuarios WHERE id = ? LIMIT 1`
  ).bind(payload.uid).first();

  if (!user || Number(user.activo) !== 1) return null;
  if (Number(user.session_version || 1) !== Number(payload.sv || 1)) return null;

  return { ...user, sid: payload.sid || null };
}

export function r2KeyFromUrl(url, env) {
  const base = (env.R2_PUBLIC_URL || 'https://pub-6fe186f163a846ecb4162acbc7dc67a0.r2.dev').replace(/\/+$/, '');
  if (!url || !url.startsWith(base + '/')) return null;
  return decodeURIComponent(url.slice(base.length + 1));
}

export async function deleteR2Urls(urls, tiendaId, env) {
  const unique = [...new Set((urls || []).map(u => String(u || '').trim()).filter(Boolean))];
  let freed = 0;
  for (const u of unique) {
    const key = r2KeyFromUrl(u, env);
    if (!key) continue;
    try {
      const head = await env.FOTOS.head(key);
      if (head && head.size) freed += head.size;
      await env.FOTOS.delete(key);
    } catch {
      // ignore missing
    }
  }
  if (freed > 0 && tiendaId) {
    await env.DB.prepare(
      `UPDATE tiendas SET r2_bytes_usados = MAX(0, r2_bytes_usados - ?) WHERE id = ?`
    ).bind(freed, tiendaId).run();
  }
}

export async function deleteUnusedR2Urls(candidateUrls, tiendaId, env) {
  const unique = [...new Set((candidateUrls || []).map(u => String(u || '').trim()).filter(Boolean))];
  if (!unique.length || !tiendaId) return;

  const [prodRows, tiendaRow] = await Promise.all([
    env.DB.prepare('SELECT imagen_1, imagen_2, imagen_3 FROM productos WHERE tienda_id = ?').bind(tiendaId).all(),
    env.DB.prepare('SELECT portada_url, favicon_url, splash_url FROM tiendas WHERE id = ? LIMIT 1').bind(tiendaId).first()
  ]);

  const inUse = new Set();
  for (const r of (prodRows.results || [])) {
    if (r.imagen_1) inUse.add(String(r.imagen_1).trim());
    if (r.imagen_2) inUse.add(String(r.imagen_2).trim());
    if (r.imagen_3) inUse.add(String(r.imagen_3).trim());
  }
  if (tiendaRow) {
    [tiendaRow.portada_url, tiendaRow.favicon_url, tiendaRow.splash_url].forEach(u => {
      if (u) inUse.add(String(u).trim());
    });
  }

  const toDelete = unique.filter(u => !inUse.has(u));
  if (toDelete.length) {
    await deleteR2Urls(toDelete, tiendaId, env);
  }
}
