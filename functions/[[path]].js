// Middleware de rutas:
// 1. Open Graph enriquecido para bots de WhatsApp/Facebook/Telegram en /<tienda>
// 2. PWA dinámica con logo y pantalla de carga propia en /admin/<tienda> y /<tienda>

const BOT_RE = /WhatsApp|facebookexternalhit|Facebot|TelegramBot|Twitterbot|Discordbot|Slackbot|LinkedInBot/i;

function esc(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export async function onRequestGet({ request, env, next }) {
  const url = new URL(request.url);
  const parts = url.pathname.split('/').filter(Boolean);

  // Ignorar archivos estáticos y API
  if (!parts.length || parts[0] === 'api' || parts[parts.length - 1].includes('.')) {
    return next();
  }

  // Ruta /admin/<slug> -> servir /admin/index.html con manifest, logo y color de esa tienda
  if (parts[0].toLowerCase() === 'admin' && parts.length === 2) {
    const slug = decodeURIComponent(parts[1]).trim().toLowerCase();
    const assetResp = await env.ASSETS.fetch(new URL('/admin/index.html', url.origin));
    const tienda = await env.DB.prepare(
      'SELECT slug, nombre, color_principal, favicon_url, portada_url FROM tiendas WHERE LOWER(slug) = ? LIMIT 1'
    ).bind(slug).first();

    if (!tienda) return assetResp;

    const logo = tienda.favicon_url || tienda.portada_url || '/admin/icon.svg';
    const color = tienda.color_principal || '#25d366';
    const titulo = `${tienda.nombre} · App`;

    return new HTMLRewriter()
      .on('title', { element(el) { el.setInnerContent(titulo); } })
      .on('meta[name="theme-color"]', { element(el) { el.setAttribute('content', color); } })
      .on('meta[name="apple-mobile-web-app-title"]', { element(el) { el.setAttribute('content', tienda.nombre); } })
      .on('#manifestLink', { element(el) { el.setAttribute('href', `/api/manifest/${encodeURIComponent(tienda.slug)}?mode=admin`); } })
      .on('#faviconLink', { element(el) { el.setAttribute('href', logo); } })
      .on('#appleIconLink', { element(el) { el.setAttribute('href', logo); } })
      .transform(assetResp);
  }

  // Ruta /<slug> (catálogo público)
  if (parts.length === 1 && parts[0].toLowerCase() !== 'admin') {
    const slug = decodeURIComponent(parts[0]).trim().toLowerCase();
    const ua = request.headers.get('User-Agent') || '';

    // Bots de redes sociales -> Open Graph liviano
    if (BOT_RE.test(ua)) {
      const tienda = await env.DB.prepare(
        'SELECT slug, nombre, portada_url, favicon_url FROM tiendas WHERE LOWER(slug) = ? LIMIT 1'
      ).bind(slug).first();
      if (!tienda) return next();

      const nombre = esc(tienda.nombre);
      const desc = esc(`Mira el catálogo de ${tienda.nombre} y haz tu pedido por WhatsApp`);
      const imagen = esc(tienda.portada_url || tienda.favicon_url || '');
      const canonical = esc(url.href);

      const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <title>${nombre}</title>
  <meta name="description" content="${desc}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="${nombre}">
  <meta property="og:title" content="${nombre}">
  <meta property="og:description" content="${desc}">
  <meta property="og:url" content="${canonical}">
  ${imagen ? `<meta property="og:image" content="${imagen}">` : ''}
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${nombre}">
  <meta name="twitter:description" content="${desc}">
  ${imagen ? `<meta name="twitter:image" content="${imagen}">` : ''}
</head>
<body><h1>${nombre}</h1><p>${desc}</p></body>
</html>`;
      return new Response(html, {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300' }
      });
    }

    // Visitantes humanos -> inyectar manifest dinámico de la tienda para que /<slug> sea instalable como PWA
    const resp = await next();
    const ct = resp.headers.get('Content-Type') || '';
    if (!ct.includes('text/html')) return resp;

    const tienda = await env.DB.prepare(
      'SELECT slug, nombre, color_principal, favicon_url, portada_url FROM tiendas WHERE LOWER(slug) = ? LIMIT 1'
    ).bind(slug).first();
    if (!tienda) return resp;

    const logo = tienda.favicon_url || tienda.portada_url || '/admin/icon.svg';
    const color = tienda.color_principal || '#25d366';

    return new HTMLRewriter()
      .on('head', {
        element(el) {
          el.append(
            `<link rel="manifest" href="/api/manifest/${encodeURIComponent(tienda.slug)}">` +
            `<link rel="apple-touch-icon" href="${esc(logo)}">` +
            `<meta name="theme-color" content="${esc(color)}">` +
            `<meta name="apple-mobile-web-app-capable" content="yes">` +
            `<meta name="apple-mobile-web-app-title" content="${esc(tienda.nombre)}">`,
            { html: true }
          );
        }
      })
      .transform(resp);
  }

  return next();
}
