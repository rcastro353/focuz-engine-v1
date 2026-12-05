import { parseCookies, sessionCookieHeader, json } from '../../_lib/auth.js';

export async function onRequestPost({ request, env }) {
  try {
    const cookies = parseCookies(request);
    const token = cookies.tn_session || '';
    if (token.includes('.')) {
      const bodyB64 = token.split('.')[0];
      const pad = '='.repeat((4 - (bodyB64.length % 4)) % 4);
      const payload = JSON.parse(atob(bodyB64.replace(/-/g, '+').replace(/_/g, '/') + pad));
      if (payload?.sid) {
        await env.DB.prepare('DELETE FROM sesiones_activas WHERE sid = ?').bind(payload.sid).run();
      }
    }
  } catch {
    // ignore invalid cookie on logout
  }

  return json({ ok: true }, 200, {
    'Set-Cookie': sessionCookieHeader('', 0)
  });
}
