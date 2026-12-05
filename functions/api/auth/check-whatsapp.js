import { normalizePhone, json } from '../../_lib/auth.js';

export async function onRequestPost({ request, env }) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, exists: false }, 400);
  }
  const phone = normalizePhone(body.whatsapp);
  if (phone.length < 8) return json({ ok: true, exists: false });

  const row = await env.DB.prepare(
    `SELECT u.id, t.nombre AS tienda_nombre
     FROM usuarios u
     LEFT JOIN tiendas t ON t.id = u.tienda_id
     WHERE u.whatsapp = ? AND u.activo = 1 LIMIT 1`
  ).bind(phone).first();

  return json({
    ok: true,
    exists: !!row,
    tienda_nombre: row?.tienda_nombre || ''
  });
}
