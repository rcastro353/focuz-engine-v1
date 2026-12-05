import { normalizePhone, verifyPassword, createSessionToken, sessionCookieHeader, json } from '../../_lib/auth.js';

export async function onRequestPost({ request, env }) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: 'Datos inválidos' }, 400);
  }

  const phone = normalizePhone(body.whatsapp);
  const password = String(body.password || '');

  if (phone.length < 8 || !password) {
    return json({ ok: false, error: 'Ingresa tu WhatsApp y contraseña.' }, 400);
  }

  const user = await env.DB.prepare(
    `SELECT id, whatsapp, password_hash, rol, tienda_id, nombre, activo, session_version
     FROM usuarios WHERE whatsapp = ? LIMIT 1`
  ).bind(phone).first();

  if (!user || Number(user.activo) !== 1) {
    return json({ ok: false, error: 'WhatsApp o contraseña incorrectos.' }, 401);
  }

  const valid = await verifyPassword(password, user.password_hash);
  if (!valid) {
    return json({ ok: false, error: 'WhatsApp o contraseña incorrectos.' }, 401);
  }

  const sid = crypto.randomUUID();
  if (user.tienda_id) {
    await env.DB.prepare(
      `INSERT INTO sesiones_activas (sid, usuario_id, tienda_id, expira_en)
       VALUES (?, ?, ?, datetime('now', '+180 days'))`
    ).bind(sid, user.id, user.tienda_id).run().catch(() => {});
  }

  const token = await createSessionToken({
    uid: user.id,
    rol: user.rol,
    tid: user.tienda_id || null,
    sv: Number(user.session_version || 1),
    sid
  }, env);

  return json({
    ok: true,
    user: {
      id: user.id,
      whatsapp: user.whatsapp,
      rol: user.rol,
      tienda_id: user.tienda_id,
      nombre: user.nombre
    }
  }, 200, {
    'Set-Cookie': sessionCookieHeader(token)
  });
}
