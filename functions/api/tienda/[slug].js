import { calcularEtiquetaDescuento, sanitizeDiscount } from '../../_lib/auth.js';

export async function onRequestGet({ params, request, env, waitUntil }) {
  const rawSlug = Array.isArray(params.slug) ? params.slug.join('/') : (params.slug || '');
  const slug = decodeURIComponent(rawSlug).trim().toLowerCase();
  const url = new URL(request.url);
  const isPing = url.searchParams.get('ping') === '1';

  if (!slug) {
    return jsonResponse({ ok: false, error: 'missing_slug' }, 400);
  }

  try {
    const tienda = await env.DB.prepare(
      `SELECT id, slug, nombre, celular, color_principal, portada_url, favicon_url,
              mensaje_base, moneda, facebook, instagram, tiktok, plan, activa
       FROM tiendas
       WHERE LOWER(slug) = ?
       LIMIT 1`
    ).bind(slug).first();

    if (!tienda) {
      return jsonResponse({ ok: false, error: 'not_found' }, 404, isPing ? 0 : 15);
    }

    const tiendaOut = {
      slug: tienda.slug,
      nombre_tienda: tienda.nombre,
      celular: tienda.celular,
      color_principal: tienda.color_principal,
      portada: tienda.portada_url,
      favicon: tienda.favicon_url,
      mensaje_base: tienda.mensaje_base,
      moneda: tienda.moneda,
      facebook: tienda.facebook,
      instagram: tienda.instagram,
      tiktok: tienda.tiktok,
      plan: Number(tienda.plan || 1)
    };

    if (Number(tienda.activa) !== 1) {
      return jsonResponse(
        isPing
          ? { ok: false, error: 'inactive', nombre: tienda.nombre, tienda: tiendaOut }
          : { ok: false, error: 'inactive', nombre: tienda.nombre },
        403,
        isPing ? 0 : 15
      );
    }

    // En ping de salud / carga de marca en /admin/<slug>, no leer toda la tabla productos
    if (isPing) {
      return jsonResponse({ ok: true, tienda: tiendaOut }, 200, 0);
    }

    // Registrar visita real en segundo plano (sin demorar la respuesta)
    const hoy = new Date().toISOString().slice(0, 10);
    const upd = env.DB.prepare(
      `UPDATE tiendas SET
         visitas_hoy = CASE WHEN visitas_hoy_fecha = ? THEN visitas_hoy + 1 ELSE 1 END,
         visitas_hoy_fecha = ?,
         visitas_totales = visitas_totales + 1
       WHERE id = ?`
    ).bind(hoy, hoy, tienda.id).run().catch(() => {});
    if (typeof waitUntil === 'function') waitUntil(upd);

    const { results: rawProductos } = await env.DB.prepare(
      `SELECT id, nombre, codigo, precio, precio_descuento, categoria, variante,
              descripcion, etiqueta, stock, imagen_1, imagen_2, imagen_3
       FROM productos
       WHERE tienda_id = ? AND visible = 1 AND eliminado_en IS NULL
       ORDER BY orden DESC, creado_en DESC, id DESC`
    ).bind(tienda.id).all();

    const productos = (rawProductos || []).map(p => {
      const desc = sanitizeDiscount(p.precio, p.precio_descuento);
      return {
        ...p,
        precio_descuento: desc,
        etiqueta: calcularEtiquetaDescuento(p.precio, desc)
      };
    });

    return jsonResponse({
      ok: true,
      tienda: tiendaOut,
      productos
    }, 200, 30);
  } catch (err) {
    return jsonResponse({ ok: false, error: 'server_error' }, 500, 0);
  }
}

function jsonResponse(body, status = 200, maxAge = 0) {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': maxAge > 0
      ? `public, max-age=${maxAge}, stale-while-revalidate=${maxAge * 4}`
      : 'no-store'
  };
  return new Response(JSON.stringify(body), { status, headers });
}
