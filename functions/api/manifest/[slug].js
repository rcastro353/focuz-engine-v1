export async function onRequestGet({ params, request, env }) {
  const rawSlug = Array.isArray(params.slug) ? params.slug.join('/') : (params.slug || '');
  const slug = decodeURIComponent(rawSlug).trim().toLowerCase();
  const url = new URL(request.url);
  const isAdmin = url.searchParams.get('mode') === 'admin';

  let nombre = isAdmin ? 'TiendaNic Control' : 'TiendaNic';
  let color = '#25d366';
  let logo = '/admin/icon.svg';

  if (slug && slug !== 'default') {
    const tienda = await env.DB.prepare(
      `SELECT slug, nombre, color_principal, favicon_url, portada_url
       FROM tiendas WHERE LOWER(slug) = ? LIMIT 1`
    ).bind(slug).first();

    if (tienda) {
      nombre = isAdmin ? `${tienda.nombre} · App` : tienda.nombre;
      color = tienda.color_principal || '#25d366';
      logo = tienda.favicon_url || tienda.portada_url || '/admin/icon.svg';
    }
  }

  const startUrl = isAdmin
    ? (slug && slug !== 'default' ? `/admin/${slug}` : '/admin/')
    : (slug && slug !== 'default' ? `/${slug}` : '/');

  const scope = isAdmin ? '/admin/' : '/';

  const icons = logo.endsWith('.svg')
    ? [{ src: logo, sizes: 'any', type: 'image/svg+xml', purpose: 'any' }]
    : [
        { src: logo, sizes: '192x192', type: 'image/webp', purpose: 'any' },
        { src: logo, sizes: '512x512', type: 'image/webp', purpose: 'any maskable' }
      ];

  const manifest = {
    name: nombre,
    short_name: nombre.slice(0, 16),
    description: isAdmin ? `Panel móvil de ${nombre}` : `Catálogo digital de ${nombre}`,
    id: startUrl,
    start_url: startUrl,
    scope,
    display: 'standalone',
    orientation: 'portrait',
    background_color: color,
    theme_color: color,
    icons
  };

  return new Response(JSON.stringify(manifest), {
    status: 200,
    headers: {
      'Content-Type': 'application/manifest+json; charset=utf-8',
      'Cache-Control': 'public, max-age=300'
    }
  });
}
