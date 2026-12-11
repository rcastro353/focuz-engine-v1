import {
  getAuthUser,
  getPlanLimits,
  sanitizeDiscount,
  calcularEtiquetaDescuento,
  normalizePhone,
  normalizeSocialUrl,
  detectImageType,
  hashPassword,
  json,
  r2KeyFromUrl,
  deleteUnusedR2Urls
} from '../../_lib/auth.js';

function parseCatsJson(raw) {
  try {
    const arr = JSON.parse(raw || '[]');
    return Array.isArray(arr) ? arr.map(s => String(s || '').trim()).filter(Boolean) : [];
  } catch {
    return [];
  }
}

export async function onRequest({ request, params, env }) {
  const user = await getAuthUser(request, env);
  if (!user) {
    return json({ ok: false, error: 'No autenticado' }, 401);
  }

  const routeParts = Array.isArray(params.route) ? params.route : (params.route ? [params.route] : []);
  const path = routeParts.join('/');
  const method = request.method.toUpperCase();
  const url = new URL(request.url);

  try {
    const resolveTiendaId = async (explicitId) => {
      if (user.rol === 'superadmin') {
        if (explicitId) return Number(explicitId);
        const first = await env.DB.prepare('SELECT id FROM tiendas ORDER BY id ASC LIMIT 1').first();
        return first ? Number(first.id) : null;
      }
      return Number(user.tienda_id);
    };

    const purgeExpiredTrash = async (tiendaId) => {
      if (!tiendaId) return;
      const expired = await env.DB.prepare(
        `SELECT id, imagen_1, imagen_2, imagen_3 FROM productos
         WHERE tienda_id = ? AND eliminado_en IS NOT NULL AND eliminado_en < datetime('now', '-7 days')`
      ).bind(tiendaId).all();
      const rows = expired.results || [];
      if (!rows.length) return;
      const urls = [];
      for (const r of rows) {
        [r.imagen_1, r.imagen_2, r.imagen_3].forEach(u => { if (u) urls.push(u); });
        await env.DB.prepare('DELETE FROM productos WHERE id = ? AND tienda_id = ?').bind(r.id, tiendaId).run();
      }
      if (urls.length) await deleteUnusedR2Urls(urls, tiendaId, env);
    };

    const getTiendaWithUsage = async (tiendaId) => {
      if (!tiendaId) return null;
      const tienda = await env.DB.prepare('SELECT * FROM tiendas WHERE id = ? LIMIT 1').bind(tiendaId).first();
      if (!tienda) return null;
      const [stats, allImgsRes, prodCatsRes] = await Promise.all([
        env.DB.prepare(
          `SELECT COUNT(*) as total_prods,
                  COUNT(DISTINCT LOWER(TRIM(nombre))) as total_grupos
           FROM productos WHERE tienda_id = ? AND eliminado_en IS NULL`
        ).bind(tiendaId).first(),
        env.DB.prepare(
          `SELECT imagen_1, imagen_2, imagen_3 FROM productos WHERE tienda_id = ?`
        ).bind(tiendaId).all(),
        env.DB.prepare(
          `SELECT DISTINCT TRIM(categoria) as c FROM productos WHERE tienda_id = ? AND eliminado_en IS NULL AND TRIM(categoria) != ''`
        ).bind(tiendaId).all()
      ]);

      // Contar fotos únicas (incluyendo papelera) para que fotos compartidas no cuenten doble ni la papelera burle el límite
      const uniqueFotos = new Set();
      for (const r of (allImgsRes.results || [])) {
        if (r.imagen_1 && String(r.imagen_1).trim()) uniqueFotos.add(String(r.imagen_1).trim());
        if (r.imagen_2 && String(r.imagen_2).trim()) uniqueFotos.add(String(r.imagen_2).trim());
        if (r.imagen_3 && String(r.imagen_3).trim()) uniqueFotos.add(String(r.imagen_3).trim());
      }

      const catSet = new Set([
        ...parseCatsJson(tienda.categorias_json),
        ...(prodCatsRes.results || []).map(r => r.c).filter(Boolean)
      ]);
      const categorias = [...catSet];

      const hoy = new Date().toISOString().slice(0, 10);
      const visitasHoy = tienda.visitas_hoy_fecha === hoy ? Number(tienda.visitas_hoy || 0) : 0;
      const limits = getPlanLimits(tienda.plan);
      return {
        ...tienda,
        moneda: 'C$',
        categorias,
        visitas_hoy: visitasHoy,
        visitas_totales: Number(tienda.visitas_totales || 0),
        limites: limits,
        uso: {
          productos: Number(stats?.total_grupos || stats?.total_prods || 0),
          categorias: categorias.length,
          fotos: uniqueFotos.size,
          bytes: Number(tienda.r2_bytes_usados || 0)
        }
      };
    };

    // ==================== BOOTSTRAP ====================
    if (path === 'bootstrap' && method === 'GET') {
      let reqTid = url.searchParams.get('tienda_id');
      const reqSlug = String(url.searchParams.get('slug') || '').trim().toLowerCase();
      if (user.rol === 'superadmin' && !reqTid && reqSlug) {
        const bySlug = await env.DB.prepare('SELECT id FROM tiendas WHERE LOWER(slug) = ? LIMIT 1').bind(reqSlug).first();
        if (bySlug) reqTid = String(bySlug.id);
      }
      const tiendaId = await resolveTiendaId(reqTid);
      await purgeExpiredTrash(tiendaId);

      // Registrar sesión activa si un dueño tenía cookie previa y limpiar sesiones expiradas
      if (user.rol === 'dueno' && user.tienda_id && user.sid) {
        await env.DB.prepare(
          `INSERT OR IGNORE INTO sesiones_activas (sid, usuario_id, tienda_id, expira_en)
           VALUES (?, ?, ?, datetime('now', '+180 days'))`
        ).bind(user.sid, user.id, user.tienda_id).run().catch(() => {});
      }

      const tienda = await getTiendaWithUsage(tiendaId);

      let productos = [];
      let papelera = [];
      if (tienda) {
        const [res, resTrash] = await Promise.all([
          env.DB.prepare(
            `SELECT * FROM productos WHERE tienda_id = ? AND eliminado_en IS NULL ORDER BY orden DESC, creado_en DESC, id DESC`
          ).bind(tienda.id).all(),
          env.DB.prepare(
            `SELECT * FROM productos WHERE tienda_id = ? AND eliminado_en IS NOT NULL ORDER BY eliminado_en DESC`
          ).bind(tienda.id).all()
        ]);
        productos = (res.results || []).map(p => {
          const desc = sanitizeDiscount(p.precio, p.precio_descuento);
          return {
            ...p,
            precio_descuento: desc,
            etiqueta: calcularEtiquetaDescuento(p.precio, desc)
          };
        });
        papelera = resTrash.results || [];
      }

      let tiendasSuper = [];
      if (user.rol === 'superadmin') {
        await env.DB.prepare("DELETE FROM sesiones_activas WHERE expira_en <= datetime('now')").run().catch(() => {});
        const res = await env.DB.prepare(
          `SELECT t.*,
                  (SELECT whatsapp FROM usuarios u WHERE u.tienda_id = t.id AND u.rol = 'dueno' LIMIT 1) as owner_whatsapp,
                  (SELECT password_visible FROM usuarios u WHERE u.tienda_id = t.id AND u.rol = 'dueno' LIMIT 1) as owner_password,
                  (SELECT COUNT(DISTINCT LOWER(TRIM(nombre))) FROM productos p WHERE p.tienda_id = t.id AND p.eliminado_en IS NULL) as total_prods,
                  (SELECT COUNT(*) FROM sesiones_activas s WHERE s.tienda_id = t.id AND s.expira_en > datetime('now')) as dispositivos_activos
           FROM tiendas t ORDER BY t.id ASC`
        ).all();
        tiendasSuper = (res.results || []).map(t => ({
          ...t,
          limites: getPlanLimits(t.plan)
        }));
      }

      return json({
        ok: true,
        user: {
          id: user.id,
          whatsapp: user.whatsapp,
          rol: user.rol,
          tienda_id: user.tienda_id,
          nombre: user.nombre
        },
        tienda,
        productos,
        papelera,
        tiendasSuper
      });
    }

    // ==================== REPARAR TIENDA ====================
    if (path === 'reparar' && method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const tiendaId = await resolveTiendaId(body.tienda_id);
      const tienda = await env.DB.prepare('SELECT * FROM tiendas WHERE id = ?').bind(tiendaId).first();
      if (!tienda) return json({ ok: false, error: 'Tienda no encontrada' }, 404);

      await purgeExpiredTrash(tienda.id);

      const prefix = `fotos tiendas/${tienda.slug}/`;
      let totalBytes = 0;
      let cursor = undefined;
      for (let i = 0; i < 10; i++) {
        const listed = await env.FOTOS.list({ prefix, cursor, limit: 500 });
        for (const obj of (listed.objects || [])) totalBytes += Number(obj.size || 0);
        if (!listed.truncated) break;
        cursor = listed.cursor;
      }

      await env.DB.prepare('UPDATE tiendas SET r2_bytes_usados = ? WHERE id = ?').bind(totalBytes, tienda.id).run();
      return json({ ok: true, r2_bytes_usados: totalBytes, activa: Number(tienda.activa) === 1 });
    }

    // ==================== GESTIÓN DE CATEGORÍAS ====================
    if (path === 'categorias' && method === 'POST') {
      const body = await request.json();
      const tiendaId = await resolveTiendaId(body.tienda_id);
      const tienda = await getTiendaWithUsage(tiendaId);
      if (!tienda) return json({ ok: false, error: 'Tienda no encontrada' }, 404);

      const accion = String(body.accion || '').toLowerCase();
      let cats = [...tienda.categorias];

      if (accion === 'agregar') {
        const nombre = String(body.nombre || '').trim();
        if (!nombre) return json({ ok: false, error: 'Escribe un nombre de categoría.' }, 400);
        if (cats.some(c => c.toLowerCase() === nombre.toLowerCase())) {
          return json({ ok: false, error: 'Esa categoría ya existe.' }, 409);
        }
        if (user.rol !== 'superadmin' && tienda.limites.maxCategorias > 0 && cats.length >= tienda.limites.maxCategorias) {
          return json({ ok: false, error: `Tu plan ${tienda.limites.nombre} permite máximo ${tienda.limites.maxCategorias} categorías.` }, 403);
        }
        cats.push(nombre);
        await env.DB.prepare('UPDATE tiendas SET categorias_json = ? WHERE id = ?').bind(JSON.stringify(cats), tienda.id).run();
        return json({ ok: true, categorias: cats });
      }

      if (accion === 'renombrar') {
        const anterior = String(body.anterior || '').trim();
        const nueva = String(body.nueva || '').trim();
        if (!anterior || !nueva) return json({ ok: false, error: 'Datos inválidos.' }, 400);
        await env.DB.prepare(
          `UPDATE productos SET categoria = ?, actualizado_en = datetime('now') WHERE tienda_id = ? AND TRIM(categoria) = ?`
        ).bind(nueva, tienda.id, anterior).run();
        cats = [...new Set(cats.map(c => (c === anterior ? nueva : c)))];
        await env.DB.prepare('UPDATE tiendas SET categorias_json = ? WHERE id = ?').bind(JSON.stringify(cats), tienda.id).run();
        return json({ ok: true, categorias: cats });
      }

      if (accion === 'eliminar') {
        const nombre = String(body.nombre || '').trim();
        if (!nombre) return json({ ok: false, error: 'Datos inválidos.' }, 400);
        await env.DB.prepare(
          `UPDATE productos SET categoria = '', actualizado_en = datetime('now') WHERE tienda_id = ? AND TRIM(categoria) = ?`
        ).bind(tienda.id, nombre).run();
        cats = cats.filter(c => c !== nombre);
        await env.DB.prepare('UPDATE tiendas SET categorias_json = ? WHERE id = ?').bind(JSON.stringify(cats), tienda.id).run();
        return json({ ok: true, categorias: cats });
      }

      return json({ ok: false, error: 'Acción inválida' }, 400);
    }

    // ==================== UPLOAD R2 (.webp) ====================
    if (path === 'upload' && method === 'POST') {
      const reqTid = url.searchParams.get('tienda_id');
      const kind = (url.searchParams.get('kind') || 'producto').toLowerCase();
      if ((kind === 'splash' || kind === 'pago') && user.rol !== 'superadmin') {
        return json({ ok: false, error: 'Solo el Super Admin puede subir esta imagen.' }, 403);
      }
      const tiendaId = await resolveTiendaId(reqTid);
      const tienda = await getTiendaWithUsage(tiendaId);
      if (!tienda) return json({ ok: false, error: 'Tienda no encontrada' }, 404);

      const bytes = await request.arrayBuffer();
      const size = bytes.byteLength;
      if (!size) return json({ ok: false, error: 'Archivo vacío' }, 400);
      if (size > 4 * 1024 * 1024) return json({ ok: false, error: 'La imagen supera 4 MB.' }, 400);

      if (user.rol !== 'superadmin') {
        if (tienda.limites.maxBytes > 0 && (tienda.uso.bytes + size) > tienda.limites.maxBytes) {
          return json({ ok: false, error: `Alcanzaste el límite de espacio de tu plan (${Math.round(tienda.limites.maxBytes / 1024 / 1024)} MB).` }, 403);
        }
        if (kind === 'producto' && tienda.limites.maxFotos > 0 && tienda.uso.fotos >= tienda.limites.maxFotos) {
          return json({ ok: false, error: `Alcanzaste el límite de ${tienda.limites.maxFotos} fotos de tu plan.` }, 403);
        }
      }

      const imgInfo = detectImageType(bytes);
      if (!imgInfo) {
        return json({ ok: false, error: 'Solo se permiten imágenes válidas (WebP, PNG o JPG).' }, 400);
      }
      const { ext, contentType } = imgInfo;
      const rand = crypto.randomUUID().slice(0, 10);
      const key = kind === 'pago'
        ? `pagos-sistema/${tienda.slug}/pago-${Date.now()}-${rand}.${ext}`
        : `fotos tiendas/${tienda.slug}/${kind}-${Date.now()}-${rand}.${ext}`;

      await env.FOTOS.put(key, bytes, {
        httpMetadata: {
          contentType,
          cacheControl: 'public, max-age=31536000, immutable'
        }
      });

      if (kind !== 'pago') {
        await env.DB.prepare(
          `UPDATE tiendas SET r2_bytes_usados = r2_bytes_usados + ? WHERE id = ?`
        ).bind(size, tienda.id).run();
      }

      const base = (env.R2_PUBLIC_URL || 'https://pub-6fe186f163a846ecb4162acbc7dc67a0.r2.dev').replace(/\/+$/, '');
      const encodedKey = key.split('/').map(encodeURIComponent).join('/');
      return json({ ok: true, url: `${base}/${encodedKey}`, size });
    }

    // ==================== GUARDAR PRODUCTO / GRUPO DE VARIANTES ====================
    if (path === 'productos/guardar-grupo' && method === 'POST') {
      const body = await request.json();
      const tiendaId = await resolveTiendaId(body.tienda_id);
      const tienda = await getTiendaWithUsage(tiendaId);
      if (!tienda) return json({ ok: false, error: 'Tienda no encontrada' }, 404);

      const nombre = String(body.nombre || '').trim();
      if (!nombre) return json({ ok: false, error: 'El nombre del producto es obligatorio.' }, 400);

      const categoria = String(body.categoria || '').trim();
      const descripcion = String(body.descripcion || '').trim();
      const codigo = String(body.codigo || '').trim();
      const precioBase = Math.max(0, Number(body.precio || 0));
      const precioCompraBase = tienda.limites.stock ? Math.max(0, Number(body.precio_compra || 0)) : 0;
      const precioDescBase = sanitizeDiscount(precioBase, body.precio_descuento);
      const img1 = String(body.imagen_1 || '').trim();
      const img2 = String(body.imagen_2 || '').trim();
      const img3 = String(body.imagen_3 || '').trim();
      const existingIds = Array.isArray(body.existing_ids) ? body.existing_ids.filter(Boolean) : [];
      const isNewGroup = existingIds.length === 0;

      // Evitar colisión accidental con otro producto existente que tenga exactamente el mismo nombre
      const sameNameRows = await env.DB.prepare(
        `SELECT id FROM productos WHERE tienda_id = ? AND eliminado_en IS NULL AND LOWER(TRIM(nombre)) = LOWER(TRIM(?))`
      ).bind(tienda.id, nombre).all();
      const existingSet = new Set(existingIds);
      const hasConflict = (sameNameRows.results || []).some(r => !existingSet.has(r.id));
      if (hasConflict) {
        return json({ ok: false, error: `Ya existe otro producto llamado "${nombre}". Edita el existente o usa un nombre distinto.` }, 409);
      }

      if (user.rol !== 'superadmin') {
        if (isNewGroup && tienda.limites.maxProductos > 0 && tienda.uso.productos >= tienda.limites.maxProductos) {
          return json({ ok: false, error: `Tu plan ${tienda.limites.nombre} permite máximo ${tienda.limites.maxProductos} productos.` }, 403);
        }
        if (categoria && !tienda.categorias.some(c => c.toLowerCase() === categoria.toLowerCase())) {
          if (tienda.limites.maxCategorias > 0 && tienda.uso.categorias >= tienda.limites.maxCategorias) {
            return json({ ok: false, error: `Tu plan ${tienda.limites.nombre} permite máximo ${tienda.limites.maxCategorias} categorías.` }, 403);
          }
          const updatedCats = [...tienda.categorias, categoria];
          await env.DB.prepare('UPDATE tiendas SET categorias_json = ? WHERE id = ?').bind(JSON.stringify(updatedCats), tienda.id).run();
        }
      }

      // Cargar filas previas del grupo para conservar ID padre, visibilidad unificada, fotos viejas y sincronizar Stock inicial
      let oldRows = [];
      if (existingIds.length) {
        const placeholders = existingIds.map(() => '?').join(',');
        const oldRes = await env.DB.prepare(
          `SELECT id, nombre, variante, stock, precio_compra, visible, imagen_1, imagen_2, imagen_3
           FROM productos WHERE tienda_id = ? AND id IN (${placeholders})`
        ).bind(tienda.id, ...existingIds).all();
        oldRows = oldRes.results || [];
      }
      const oldById = new Map(oldRows.map(r => [r.id, r]));
      const groupVisible = oldRows.length ? (oldRows.some(r => Number(r.visible) === 1) ? 1 : 0) : 1;

      const tieneVariantes = !!body.tiene_variantes && Array.isArray(body.variantes) && body.variantes.length > 0;
      const rowsToSave = [];

      if (tieneVariantes) {
        // Si tiene fotos grupales arriba, conservar fila padre visual (siempre stock 0 y precio_compra 0)
        if (img1 || img2 || img3) {
          const oldParent = oldRows.find(r => !String(r.variante || '').trim());
          let parentId = oldParent ? oldParent.id : null;
          if (!parentId && existingIds.length) {
            const existingParent = await env.DB.prepare(
              `SELECT id FROM productos WHERE tienda_id = ? AND LOWER(TRIM(nombre)) = LOWER(?) AND (variante IS NULL OR TRIM(variante) = '') LIMIT 1`
            ).bind(tienda.id, nombre).first();
            if (existingParent) parentId = existingParent.id;
          }
          rowsToSave.push({
            id: parentId || `${tienda.slug}_p_${crypto.randomUUID().slice(0, 8)}`,
            variante: '',
            esPadreVisual: true,
            precio: precioBase,
            precio_compra: 0,
            precio_descuento: precioDescBase,
            etiqueta: calcularEtiquetaDescuento(precioBase, precioDescBase),
            stock: 0,
            descripcion,
            imagen_1: img1,
            imagen_2: img2,
            imagen_3: img3
          });
        }

        const seenVarNames = new Set();
        for (const v of body.variantes) {
          const vNom = String(v.variante || '').trim();
          if (!vNom) continue;
          const vKey = vNom.toLowerCase();
          if (seenVarNames.has(vKey)) {
            return json({ ok: false, error: `Tienes dos variantes con el mismo nombre ("${vNom}"). Usa nombres distintos.` }, 400);
          }
          seenVarNames.add(vKey);
          const vPrecio = Math.max(0, Number(v.precio || precioBase));
          if (vPrecio <= 0) {
            return json({ ok: false, error: `El precio de venta de "${vNom}" debe ser mayor a 0.` }, 400);
          }
          const vCompra = tienda.limites.stock ? Math.max(0, Number(v.precio_compra ?? precioCompraBase ?? 0)) : 0;
          const rawVDesc = v.precio_descuento !== undefined ? v.precio_descuento : precioDescBase;
          const vDesc = sanitizeDiscount(vPrecio, rawVDesc);
          const vStock = tienda.limites.stock ? Math.max(0, parseInt(v.stock ?? 0, 10) || 0) : 1;
          const vDescTxt = String(v.descripcion || '').trim() || descripcion;
          const vImg1 = String(v.imagen_1 || img1 || '').trim();
          const vImg2 = String(v.imagen_2 || '').trim();
          const vImg3 = String(v.imagen_3 || '').trim();
          rowsToSave.push({
            id: v.id ? String(v.id) : `${tienda.slug}_${crypto.randomUUID().slice(0, 8)}`,
            variante: vNom,
            esPadreVisual: false,
            precio: vPrecio,
            precio_compra: vCompra,
            precio_descuento: vDesc,
            etiqueta: calcularEtiquetaDescuento(vPrecio, vDesc),
            stock: vStock,
            descripcion: vDescTxt,
            imagen_1: vImg1,
            imagen_2: vImg2,
            imagen_3: vImg3
          });
        }
        const realVariants = rowsToSave.filter(r => !r.esPadreVisual);
        if (!realVariants.length) {
          return json({ ok: false, error: 'Agrega al menos 1 variante con nombre.' }, 400);
        }
      } else {
        if (precioBase <= 0) {
          return json({ ok: false, error: 'El precio de venta debe ser mayor a 0.' }, 400);
        }
        const singleId = existingIds[0] || `${tienda.slug}_${crypto.randomUUID().slice(0, 8)}`;
        const stock = tienda.limites.stock ? Math.max(0, parseInt(body.stock ?? 0, 10) || 0) : 1;
        rowsToSave.push({
          id: singleId,
          variante: '',
          esPadreVisual: false,
          precio: precioBase,
          precio_compra: precioCompraBase,
          precio_descuento: precioDescBase,
          etiqueta: calcularEtiquetaDescuento(precioBase, precioDescBase),
          stock,
          descripcion,
          imagen_1: img1,
          imagen_2: img2,
          imagen_3: img3
        });
      }

      const keptIds = new Set(rowsToSave.map(r => r.id));

      // Upsert filas activas
      for (const r of rowsToSave) {
        const exists = oldById.has(r.id) || !!(await env.DB.prepare('SELECT id FROM productos WHERE id = ? AND tienda_id = ?').bind(r.id, tienda.id).first());
        if (exists) {
          await env.DB.prepare(
            `UPDATE productos SET
               nombre = ?, codigo = ?, precio_compra = ?, precio = ?, precio_descuento = ?,
               categoria = ?, variante = ?, descripcion = ?, etiqueta = ?, stock = ?, visible = ?,
               imagen_1 = ?, imagen_2 = ?, imagen_3 = ?, eliminado_en = NULL, actualizado_en = datetime('now')
             WHERE id = ? AND tienda_id = ?`
          ).bind(
            nombre, codigo, r.precio_compra, r.precio, r.precio_descuento,
            categoria, r.variante, r.descripcion, r.etiqueta, r.stock, groupVisible,
            r.imagen_1, r.imagen_2, r.imagen_3,
            r.id, tienda.id
          ).run();

          // Sincronizar movimiento "Stock inicial" si existe y el producto aún no tiene otras ventas/compras
          if (tienda.limites.stock && !r.esPadreVisual) {
            const initMov = await env.DB.prepare(
              `SELECT id FROM movimientos WHERE tienda_id = ? AND producto_id = ? AND notas = 'Stock inicial' LIMIT 1`
            ).bind(tienda.id, r.id).first();
            if (initMov) {
              const otherMov = await env.DB.prepare(
                `SELECT id FROM movimientos WHERE tienda_id = ? AND producto_id = ? AND id != ? LIMIT 1`
              ).bind(tienda.id, r.id, initMov.id).first();
              if (!otherMov) {
                if (r.stock > 0 && r.precio_compra > 0) {
                  const nomMov = r.variante ? `${nombre} (${r.variante})` : nombre;
                  const totalGasto = -(r.stock * r.precio_compra);
                  await env.DB.prepare(
                    `UPDATE movimientos SET nombre_producto = ?, unidades = ?, monto_unitario = ?, ganancia_fila = ? WHERE id = ? AND tienda_id = ?`
                  ).bind(nomMov, r.stock, r.precio_compra, totalGasto, initMov.id, tienda.id).run();
                } else {
                  await env.DB.prepare(
                    `DELETE FROM movimientos WHERE id = ? AND tienda_id = ?`
                  ).bind(initMov.id, tienda.id).run();
                }
              }
            }
          }
        } else {
          await env.DB.prepare(
            `INSERT INTO productos (id, tienda_id, nombre, codigo, precio_compra, precio, precio_descuento,
             categoria, variante, descripcion, etiqueta, stock, visible, imagen_1, imagen_2, imagen_3, orden, eliminado_en)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, (SELECT COALESCE(MAX(orden),0)+1 FROM productos WHERE tienda_id = ?), NULL)`
          ).bind(
            r.id, tienda.id, nombre, codigo, r.precio_compra, r.precio, r.precio_descuento,
            categoria, r.variante, r.descripcion, r.etiqueta, r.stock, groupVisible,
            r.imagen_1, r.imagen_2, r.imagen_3, tienda.id
          ).run();

          // Registrar gasto inicial automáticamente en Plan 2 y 3 si el producto/variante nuevo entra con stock y precio de compra
          if (tienda.limites.stock && !r.esPadreVisual && r.stock > 0 && r.precio_compra > 0) {
            const hoy = new Date().toISOString().slice(0, 10);
            const mid = `${tienda.slug}_init_${crypto.randomUUID().slice(0, 8)}`;
            const nomMov = r.variante ? `${nombre} (${r.variante})` : nombre;
            const totalGasto = -(r.stock * r.precio_compra);
            await env.DB.prepare(
              `INSERT INTO movimientos (id, tienda_id, fecha, accion, producto_id, nombre_producto, unidades, monto_unitario, ganancia_fila, notas)
               VALUES (?, ?, ?, 'compra', ?, ?, ?, ?, ?, 'Stock inicial')`
            ).bind(mid, tienda.id, hoy, r.id, nomMov, r.stock, r.precio_compra, totalGasto).run();
          }
        }
      }

      // Eliminar filas que ya no pertenecen al grupo (y limpiar su "Stock inicial" si nunca tuvo otras ventas/compras)
      for (const oldId of existingIds) {
        if (!keptIds.has(oldId)) {
          await env.DB.prepare('DELETE FROM productos WHERE id = ? AND tienda_id = ?').bind(oldId, tienda.id).run();
          if (tienda.limites.stock) {
            const initMov = await env.DB.prepare(
              `SELECT id FROM movimientos WHERE tienda_id = ? AND producto_id = ? AND notas = 'Stock inicial' LIMIT 1`
            ).bind(tienda.id, oldId).first();
            if (initMov) {
              const otherMov = await env.DB.prepare(
                `SELECT id FROM movimientos WHERE tienda_id = ? AND producto_id = ? AND id != ? LIMIT 1`
              ).bind(tienda.id, oldId, initMov.id).first();
              if (!otherMov) {
                await env.DB.prepare('DELETE FROM movimientos WHERE id = ? AND tienda_id = ?').bind(initMov.id, tienda.id).run();
              }
            }
          }
        }
      }

      // Borrar de R2 solo las fotos viejas que ya no usa ninguna fila de la tienda
      const newUrls = new Set();
      for (const r of rowsToSave) {
        [r.imagen_1, r.imagen_2, r.imagen_3].forEach(u => { if (u) newUrls.add(u); });
      }
      const removedUrls = [];
      for (const old of oldRows) {
        [old.imagen_1, old.imagen_2, old.imagen_3].forEach(u => {
          const clean = String(u || '').trim();
          if (clean && !newUrls.has(clean)) removedUrls.push(clean);
        });
      }
      if (removedUrls.length) {
        await deleteUnusedR2Urls(removedUrls, tienda.id, env);
      }

      return json({ ok: true, count: rowsToSave.length });
    }

    // Cambiar visibilidad de 1 o varias filas (grupo) en 1 toque
    if (path === 'productos/grupo-visible' && method === 'PUT') {
      const body = await request.json();
      const ids = Array.isArray(body.ids) ? body.ids.filter(Boolean) : [];
      const tiendaId = await resolveTiendaId(body.tienda_id);
      const visible = body.visible ? 1 : 0;
      for (const id of ids) {
        await env.DB.prepare(
          `UPDATE productos SET visible = ?, actualizado_en = datetime('now') WHERE id = ? AND tienda_id = ?`
        ).bind(visible, id, tiendaId).run();
      }
      return json({ ok: true, visible });
    }

    // Reordenar productos (intercambiar posición de 2 grupos enumerando columna orden en D1)
    if (path === 'productos/reordenar' && method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const tiendaId = await resolveTiendaId(body.tienda_id);
      if (!tiendaId) return json({ ok: false, error: 'Tienda no encontrada' }, 404);

      const idsA = Array.isArray(body.ids_a) ? body.ids_a.map(String).filter(Boolean) : [];
      const idsB = Array.isArray(body.ids_b) ? body.ids_b.map(String).filter(Boolean) : [];
      if (!idsA.length || !idsB.length) {
        return json({ ok: false, error: 'Datos de orden inválidos' }, 400);
      }

      const res = await env.DB.prepare(
        `SELECT id, nombre, orden FROM productos
         WHERE tienda_id = ? AND eliminado_en IS NULL
         ORDER BY orden DESC, creado_en DESC, id DESC`
      ).bind(tiendaId).all();
      const rows = res.results || [];

      const groupMap = new Map();
      for (const r of rows) {
        const key = String(r.nombre || '').trim().toLowerCase();
        if (!groupMap.has(key)) groupMap.set(key, []);
        groupMap.get(key).push(r);
      }
      const grupos = [...groupMap.values()];
      const setA = new Set(idsA);
      const setB = new Set(idsB);
      const idxA = grupos.findIndex(g => g.some(r => setA.has(String(r.id))));
      const idxB = grupos.findIndex(g => g.some(r => setB.has(String(r.id))));

      if (idxA === -1 || idxB === -1 || idxA === idxB) {
        return json({ ok: false, error: 'No se pudieron encontrar los productos a mover.' }, 400);
      }

      [grupos[idxA], grupos[idxB]] = [grupos[idxB], grupos[idxA]];

      const stmts = [];
      const ordenById = {};
      const total = grupos.length;
      for (let i = 0; i < total; i++) {
        const nuevoOrden = total - i;
        for (const r of grupos[i]) {
          ordenById[r.id] = nuevoOrden;
          if (Number(r.orden) !== nuevoOrden) {
            stmts.push(
              env.DB.prepare('UPDATE productos SET orden = ? WHERE id = ? AND tienda_id = ?')
                .bind(nuevoOrden, r.id, tiendaId)
            );
          }
        }
      }
      for (let i = 0; i < stmts.length; i += 100) {
        await env.DB.batch(stmts.slice(i, i + 100));
      }

      return json({ ok: true, orden: ordenById });
    }

    // Enviar selección múltiple (o grupo) a papelera (7 días)
    if (path === 'productos/bulk-delete' && method === 'POST') {
      const body = await request.json();
      const ids = Array.isArray(body.ids) ? body.ids.filter(Boolean) : [];
      if (!ids.length) return json({ ok: false, error: 'Sin productos seleccionados' }, 400);
      const tiendaId = await resolveTiendaId(body.tienda_id);

      for (const id of ids) {
        await env.DB.prepare(
          `UPDATE productos SET eliminado_en = datetime('now') WHERE id = ? AND tienda_id = ?`
        ).bind(id, tiendaId).run();
      }
      return json({ ok: true, moved: ids.length });
    }

    // Acciones específicas de un producto: /productos/:id/(visible|restaurar|permanente)
    if (routeParts[0] === 'productos' && routeParts.length === 3) {
      const prodId = decodeURIComponent(routeParts[1]);
      const action = routeParts[2];

      if (action === 'visible' && method === 'PUT') {
        const body = await request.json();
        const tiendaId = await resolveTiendaId(body.tienda_id);
        const visible = body.visible ? 1 : 0;
        await env.DB.prepare(
          `UPDATE productos SET visible = ?, actualizado_en = datetime('now') WHERE id = ? AND tienda_id = ?`
        ).bind(visible, prodId, tiendaId).run();
        return json({ ok: true, visible });
      }

      if (action === 'restaurar' && method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const tiendaId = await resolveTiendaId(body.tienda_id);
        const tienda = await getTiendaWithUsage(tiendaId);
        if (!tienda) return json({ ok: false, error: 'Tienda no encontrada' }, 404);

        const prod = await env.DB.prepare(
          'SELECT id, nombre FROM productos WHERE id = ? AND tienda_id = ? LIMIT 1'
        ).bind(prodId, tienda.id).first();
        if (!prod) return json({ ok: false, error: 'Producto no encontrado' }, 404);

        if (user.rol !== 'superadmin' && tienda.limites.maxProductos > 0) {
          const sameGroupActive = await env.DB.prepare(
            'SELECT id FROM productos WHERE tienda_id = ? AND eliminado_en IS NULL AND LOWER(TRIM(nombre)) = LOWER(TRIM(?)) LIMIT 1'
          ).bind(tienda.id, prod.nombre).first();
          if (!sameGroupActive && tienda.uso.productos >= tienda.limites.maxProductos) {
            return json({ ok: false, error: `Tu plan ${tienda.limites.nombre} permite máximo ${tienda.limites.maxProductos} productos activos.` }, 403);
          }
        }

        await env.DB.prepare(
          `UPDATE productos SET eliminado_en = NULL, actualizado_en = datetime('now') WHERE id = ? AND tienda_id = ?`
        ).bind(prodId, tienda.id).run();
        return json({ ok: true });
      }

      if (action === 'permanente' && method === 'DELETE') {
        const reqTid = url.searchParams.get('tienda_id');
        const tiendaId = await resolveTiendaId(reqTid);
        const existing = await env.DB.prepare(
          'SELECT imagen_1, imagen_2, imagen_3 FROM productos WHERE id = ? AND tienda_id = ?'
        ).bind(prodId, tiendaId).first();
        if (!existing) return json({ ok: false, error: 'Producto no encontrado' }, 404);

        await env.DB.prepare('DELETE FROM productos WHERE id = ? AND tienda_id = ?').bind(prodId, tiendaId).run();
        const urls = [existing.imagen_1, existing.imagen_2, existing.imagen_3].filter(Boolean);
        if (urls.length) await deleteUnusedR2Urls(urls, tiendaId, env);
        return json({ ok: true });
      }
    }

    // ==================== CONFIG TIENDA ====================
    if (path === 'config' && method === 'PUT') {
      const body = await request.json();
      const tiendaId = await resolveTiendaId(body.tienda_id);
      const existing = await env.DB.prepare('SELECT * FROM tiendas WHERE id = ?').bind(tiendaId).first();
      if (!existing) return json({ ok: false, error: 'Tienda no encontrada' }, 404);

      const newPortada = String(body.portada_url ?? existing.portada_url ?? '').trim();
      const newFavicon = String(body.favicon_url ?? existing.favicon_url ?? '').trim();
      const newSplash = user.rol === 'superadmin'
        ? String(body.splash_url ?? existing.splash_url ?? '').trim()
        : (existing.splash_url || '');

      const oldRemoved = [];
      if (existing.portada_url && existing.portada_url !== newPortada) oldRemoved.push(existing.portada_url);
      if (existing.favicon_url && existing.favicon_url !== newFavicon) oldRemoved.push(existing.favicon_url);
      if (user.rol === 'superadmin' && existing.splash_url && existing.splash_url !== newSplash) oldRemoved.push(existing.splash_url);

      await env.DB.prepare(
        `UPDATE tiendas SET
           nombre = ?, celular = ?, color_principal = ?, mensaje_base = ?, moneda = 'C$',
           facebook = ?, instagram = ?, tiktok = ?, portada_url = ?, favicon_url = ?, splash_url = ?
         WHERE id = ?`
      ).bind(
        String(body.nombre || existing.nombre).trim(),
        normalizePhone(body.celular || existing.celular),
        String(body.color_principal || existing.color_principal || '#7FB5B5').trim(),
        String(body.mensaje_base ?? existing.mensaje_base ?? '').trim(),
        normalizeSocialUrl(body.facebook ?? existing.facebook ?? '', 'facebook'),
        normalizeSocialUrl(body.instagram ?? existing.instagram ?? '', 'instagram'),
        normalizeSocialUrl(body.tiktok ?? existing.tiktok ?? '', 'tiktok'),
        newPortada, newFavicon, newSplash,
        existing.id
      ).run();

      if (oldRemoved.length) await deleteUnusedR2Urls(oldRemoved, existing.id, env);
      const updated = await getTiendaWithUsage(existing.id);
      return json({ ok: true, tienda: updated });
    }

    // ==================== MOVIMIENTOS & FINANZAS (PLAN 2 Y 3) ====================
    if (path === 'movimientos' && method === 'GET') {
      const reqTid = url.searchParams.get('tienda_id');
      const mes = url.searchParams.get('mes') || new Date().toISOString().slice(0, 7);
      const verTodos = url.searchParams.get('todos') === '1';
      const tiendaId = await resolveTiendaId(reqTid);
      const tienda = await getTiendaWithUsage(tiendaId);
      if (!tienda) return json({ ok: false, error: 'Tienda no encontrada' }, 404);
      if (!tienda.limites.finanzas && user.rol !== 'superadmin') {
        return json({ ok: false, error: 'Disponible en Plan Medio y Pro.' }, 403);
      }

      const [listRes, mesRes, totRes] = await Promise.all([
        verTodos
          ? env.DB.prepare(
              `SELECT * FROM movimientos WHERE tienda_id = ? ORDER BY fecha DESC, creado_en DESC LIMIT 200`
            ).bind(tienda.id).all()
          : env.DB.prepare(
              `SELECT * FROM movimientos WHERE tienda_id = ? AND substr(fecha, 1, 7) = ? ORDER BY fecha DESC, creado_en DESC`
            ).bind(tienda.id, mes).all(),
        env.DB.prepare(
          `SELECT
             COALESCE(SUM(CASE WHEN accion = 'venta' THEN unidades * monto_unitario ELSE 0 END), 0) as ventas_mes,
             COALESCE(SUM(CASE WHEN accion = 'compra' THEN unidades * monto_unitario ELSE 0 END), 0) as compras_mes,
             COALESCE(SUM(ganancia_fila), 0) as ganancia_mes
           FROM movimientos WHERE tienda_id = ? AND substr(fecha, 1, 7) = ?`
        ).bind(tienda.id, mes).first(),
        env.DB.prepare(
          `SELECT
             COALESCE(SUM(CASE WHEN accion = 'venta' THEN unidades * monto_unitario ELSE 0 END), 0) as ventas_total,
             COALESCE(SUM(CASE WHEN accion = 'compra' THEN unidades * monto_unitario ELSE 0 END), 0) as compras_total,
             COALESCE(SUM(ganancia_fila), 0) as ganancia_total
           FROM movimientos WHERE tienda_id = ?`
        ).bind(tienda.id).first()
      ]);

      return json({
        ok: true,
        mes,
        todos: verTodos,
        movimientos: listRes.results || [],
        resumen: {
          ventas_mes: Number(mesRes?.ventas_mes || 0),
          compras_mes: Number(mesRes?.compras_mes || 0),
          ganancia_mes: Number(mesRes?.ganancia_mes || 0),
          ventas_total: Number(totRes?.ventas_total || 0),
          compras_total: Number(totRes?.compras_total || 0),
          ganancia_total: Number(totRes?.ganancia_total || 0)
        }
      });
    }

    if (path === 'movimientos' && method === 'POST') {
      const body = await request.json();
      const tiendaId = await resolveTiendaId(body.tienda_id);
      const tienda = await getTiendaWithUsage(tiendaId);
      if (!tienda) return json({ ok: false, error: 'Tienda no encontrada' }, 404);
      if (!tienda.limites.stock && user.rol !== 'superadmin') {
        return json({ ok: false, error: 'Disponible en Plan Medio y Pro.' }, 403);
      }

      const accion = String(body.accion || '').toLowerCase();
      if (accion !== 'compra' && accion !== 'venta') {
        return json({ ok: false, error: 'Acción inválida (compra o venta).' }, 400);
      }
      const unidades = Math.round(Number(body.unidades || 0));
      const montoUnit = Number(body.monto_unitario || 0);
      if (!Number.isFinite(unidades) || unidades < 1) {
        return json({ ok: false, error: 'Las unidades deben ser al menos 1.' }, 400);
      }
      if (!Number.isFinite(montoUnit) || montoUnit < 0) {
        return json({ ok: false, error: 'El precio o costo no puede ser negativo.' }, 400);
      }

      const productoId = String(body.producto_id || '').trim();
      let nombreProd = String(body.nombre_producto || '').trim();
      if (productoId) {
        const prod = await env.DB.prepare(
          'SELECT id, nombre, variante, stock FROM productos WHERE id = ? AND tienda_id = ?'
        ).bind(productoId, tienda.id).first();
        if (prod) {
          if (!String(prod.variante || '').trim()) {
            const hasRealVars = await env.DB.prepare(
              `SELECT id FROM productos WHERE tienda_id = ? AND eliminado_en IS NULL AND LOWER(TRIM(nombre)) = LOWER(TRIM(?)) AND TRIM(COALESCE(variante, '')) != '' LIMIT 1`
            ).bind(tienda.id, prod.nombre).first();
            if (hasRealVars) {
              return json({ ok: false, error: 'Selecciona una variante específica para registrar la venta o compra.' }, 400);
            }
          }
          if (accion === 'venta' && Number(prod.stock || 0) < unidades) {
            return json({ ok: false, error: `Stock insuficiente (disponible: ${Number(prod.stock || 0)}).` }, 400);
          }
          nombreProd = prod.variante ? `${prod.nombre} (${prod.variante})` : prod.nombre;
          const delta = accion === 'compra' ? unidades : -unidades;
          await env.DB.prepare(
            "UPDATE productos SET stock = MAX(0, stock + ?), actualizado_en = datetime('now') WHERE id = ?"
          ).bind(delta, prod.id).run();
        }
      }

      const fecha = String(body.fecha || new Date().toISOString().slice(0, 10)).slice(0, 10);
      const gananciaFila = accion === 'venta' ? unidades * montoUnit : -(unidades * montoUnit);
      const mid = `${tienda.slug}_m_${crypto.randomUUID().slice(0, 8)}`;

      await env.DB.prepare(
        `INSERT INTO movimientos (id, tienda_id, fecha, accion, producto_id, nombre_producto, unidades, monto_unitario, ganancia_fila, notas)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(mid, tienda.id, fecha, accion, productoId, nombreProd || 'Movimiento', unidades, montoUnit, gananciaFila, String(body.notas || '').trim()).run();

      return json({ ok: true, id: mid }, 201);
    }

    if (routeParts[0] === 'movimientos' && routeParts.length === 2 && method === 'PUT') {
      const mid = decodeURIComponent(routeParts[1]);
      const body = await request.json();
      const tiendaId = await resolveTiendaId(body.tienda_id);
      const mov = await env.DB.prepare('SELECT * FROM movimientos WHERE id = ? AND tienda_id = ?').bind(mid, tiendaId).first();
      if (!mov) return json({ ok: false, error: 'Movimiento no encontrado' }, 404);

      const accion = String(body.accion || mov.accion || '').toLowerCase();
      if (accion !== 'compra' && accion !== 'venta') {
        return json({ ok: false, error: 'Acción inválida (compra o venta).' }, 400);
      }
      const unidades = Math.round(Number(body.unidades ?? mov.unidades ?? 0));
      const montoUnit = Number(body.monto_unitario ?? mov.monto_unitario ?? 0);
      if (!Number.isFinite(unidades) || unidades < 1) {
        return json({ ok: false, error: 'Las unidades deben ser al menos 1.' }, 400);
      }
      if (!Number.isFinite(montoUnit) || montoUnit < 0) {
        return json({ ok: false, error: 'El precio o costo no puede ser negativo.' }, 400);
      }

      const fecha = String(body.fecha || mov.fecha).slice(0, 10);
      const notas = String(body.notas ?? mov.notas ?? '').trim();
      const gananciaFila = accion === 'venta' ? unidades * montoUnit : -(unidades * montoUnit);

      if (mov.producto_id) {
        const prod = await env.DB.prepare(
          'SELECT id, stock FROM productos WHERE id = ? AND tienda_id = ?'
        ).bind(mov.producto_id, tiendaId).first();
        if (prod) {
          const oldEffect = mov.accion === 'compra' ? Math.round(Number(mov.unidades || 0)) : -Math.round(Number(mov.unidades || 0));
          const newEffect = accion === 'compra' ? unidades : -unidades;
          const delta = newEffect - oldEffect;
          if (delta < 0 && (Number(prod.stock || 0) + delta) < 0) {
            return json({ ok: false, error: `No hay stock suficiente para ese ajuste (disponible: ${Number(prod.stock || 0)}).` }, 400);
          }
          if (delta !== 0) {
            await env.DB.prepare(
              "UPDATE productos SET stock = MAX(0, stock + ?), actualizado_en = datetime('now') WHERE id = ? AND tienda_id = ?"
            ).bind(delta, prod.id, tiendaId).run();
          }
          if (mov.notas === 'Stock inicial' && accion === 'compra') {
            await env.DB.prepare(
              "UPDATE productos SET precio_compra = ?, actualizado_en = datetime('now') WHERE id = ? AND tienda_id = ?"
            ).bind(montoUnit, prod.id, tiendaId).run();
          }
        }
      }

      await env.DB.prepare(
        `UPDATE movimientos SET fecha = ?, accion = ?, unidades = ?, monto_unitario = ?, ganancia_fila = ?, notas = ?
         WHERE id = ? AND tienda_id = ?`
      ).bind(fecha, accion, unidades, montoUnit, gananciaFila, notas, mid, tiendaId).run();

      return json({ ok: true });
    }

    if (routeParts[0] === 'movimientos' && routeParts.length === 2 && method === 'DELETE') {
      const mid = decodeURIComponent(routeParts[1]);
      const reqTid = url.searchParams.get('tienda_id');
      const tiendaId = await resolveTiendaId(reqTid);
      const mov = await env.DB.prepare('SELECT * FROM movimientos WHERE id = ? AND tienda_id = ?').bind(mid, tiendaId).first();
      if (!mov) return json({ ok: false, error: 'Movimiento no encontrado' }, 404);

      if (mov.producto_id) {
        const revDelta = mov.accion === 'compra' ? -Math.round(mov.unidades) : Math.round(mov.unidades);
        await env.DB.prepare('UPDATE productos SET stock = MAX(0, stock + ?) WHERE id = ? AND tienda_id = ?').bind(revDelta, mov.producto_id, tiendaId).run();
      }
      await env.DB.prepare('DELETE FROM movimientos WHERE id = ? AND tienda_id = ?').bind(mid, tiendaId).run();
      return json({ ok: true });
    }

    // ==================== SUPER ADMIN ====================
    if (routeParts[0] === 'super') {
      if (user.rol !== 'superadmin') {
        return json({ ok: false, error: 'Solo Super Admin' }, 403);
      }

      if (path === 'super/tiendas' && method === 'POST') {
        const body = await request.json();
        const nombre = String(body.nombre || '').trim();
        const slug = String(body.slug || '').trim().toLowerCase().replace(/[^a-z0-9\-]/g, '');
        const phone = normalizePhone(body.whatsapp);
        const password = String(body.password || '').trim();
        const plan = Math.min(3, Math.max(1, parseInt(body.plan || 1, 10) || 1));
        const color = String(body.color_principal || '#25d366').trim();
        const fechaVenc = String(body.fecha_vencimiento || '').trim();

        if (!nombre || !slug || phone.length < 8 || password.length < 4) {
          return json({ ok: false, error: 'Completa nombre, enlace (slug), WhatsApp y contraseña (mín. 4 caracteres).' }, 400);
        }
        if (['admin', 'api', 'app'].includes(slug)) {
          return json({ ok: false, error: 'Ese enlace está reservado por el sistema.' }, 400);
        }

        const dupSlug = await env.DB.prepare('SELECT id FROM tiendas WHERE LOWER(slug) = ?').bind(slug).first();
        if (dupSlug) return json({ ok: false, error: 'Ese enlace (slug) ya existe.' }, 409);

        const dupPhone = await env.DB.prepare('SELECT id FROM usuarios WHERE whatsapp = ?').bind(phone).first();
        if (dupPhone) return json({ ok: false, error: 'Ese número de WhatsApp ya está registrado.' }, 409);

        const res = await env.DB.prepare(
          `INSERT INTO tiendas (slug, nombre, celular, color_principal, plan, fecha_vencimiento, activa)
           VALUES (?, ?, ?, ?, ?, ?, 1)`
        ).bind(slug, nombre, phone, color, plan, fechaVenc).run();

        const newTiendaId = res.meta?.last_row_id;
        const pwHash = await hashPassword(password);
        await env.DB.prepare(
          `INSERT INTO usuarios (whatsapp, password_hash, password_visible, rol, tienda_id, nombre, activo)
           VALUES (?, ?, ?, 'dueno', ?, ?, 1)`
        ).bind(phone, pwHash, password, newTiendaId, nombre).run();

        return json({ ok: true, id: newTiendaId, slug }, 201);
      }

      if (routeParts[1] === 'tiendas' && routeParts.length === 3 && method === 'PUT') {
        const tid = Number(routeParts[2]);
        const body = await request.json();
        const existing = await env.DB.prepare('SELECT * FROM tiendas WHERE id = ?').bind(tid).first();
        if (!existing) return json({ ok: false, error: 'Tienda no encontrada' }, 404);

        const nombre = String(body.nombre || existing.nombre).trim();
        const plan = Math.min(3, Math.max(1, parseInt(body.plan ?? existing.plan, 10) || 1));
        const color = String(body.color_principal || existing.color_principal || '#25d366').trim();
        const fechaVenc = String(body.fecha_vencimiento ?? existing.fecha_vencimiento ?? '').trim();
        const activa = body.activa === false || Number(body.activa) === 0 ? 0 : 1;

        let newPhone = '';
        if (body.whatsapp) {
          newPhone = normalizePhone(body.whatsapp);
          if (newPhone.length < 8) {
            return json({ ok: false, error: 'Ingresa un número de WhatsApp válido (mín. 8 dígitos).' }, 400);
          }
          const dupPhone = await env.DB.prepare(
            `SELECT id FROM usuarios WHERE whatsapp = ? AND (tienda_id IS NULL OR tienda_id != ?) LIMIT 1`
          ).bind(newPhone, tid).first();
          if (dupPhone) {
            return json({ ok: false, error: 'Ese número de WhatsApp ya está registrado en otra cuenta.' }, 409);
          }
        }

        await env.DB.prepare(
          `UPDATE tiendas SET nombre = ?, plan = ?, color_principal = ?, fecha_vencimiento = ?, activa = ? WHERE id = ?`
        ).bind(nombre, plan, color, fechaVenc, activa, tid).run();

        if (newPhone) {
          await env.DB.prepare(
            `UPDATE usuarios SET whatsapp = ?, nombre = ? WHERE tienda_id = ? AND rol = 'dueno'`
          ).bind(newPhone, nombre, tid).run();
        }
        if (body.password && String(body.password).trim().length >= 4) {
          const newPw = String(body.password).trim();
          const pwHash = await hashPassword(newPw);
          await env.DB.prepare(
            `UPDATE usuarios SET password_hash = ?, password_visible = ?, session_version = session_version + 1 WHERE tienda_id = ? AND rol = 'dueno'`
          ).bind(pwHash, newPw, tid).run();
          await env.DB.prepare('DELETE FROM sesiones_activas WHERE tienda_id = ?').bind(tid).run();
        }

        return json({ ok: true });
      }

      // Historial y registro de pagos (por DÍAS + captura en R2)
      if (path === 'super/pagos' && method === 'GET') {
        const tid = url.searchParams.get('tienda_id');
        const q = tid
          ? env.DB.prepare('SELECT * FROM pagos_suscripcion WHERE tienda_id = ? ORDER BY fecha_pago DESC, creado_en DESC LIMIT 30').bind(Number(tid))
          : env.DB.prepare('SELECT p.*, t.nombre as tienda_nombre FROM pagos_suscripcion p JOIN tiendas t ON t.id = p.tienda_id ORDER BY p.fecha_pago DESC LIMIT 50');
        const res = await q.all();
        return json({ ok: true, pagos: res.results || [] });
      }

      if (path === 'super/pagos' && method === 'POST') {
        const body = await request.json();
        const tid = Number(body.tienda_id);
        const monto = Number(body.monto || 0);
        const dias = Math.max(1, parseInt(body.dias_sumados || 30, 10) || 30);
        const fechaPago = String(body.fecha_pago || new Date().toISOString().slice(0, 10)).slice(0, 10);
        const banco = String(body.banco || '').trim();
        const notas = String(body.notas || '').trim();
        const capturaUrl = String(body.captura_url || '').trim();

        const tienda = await env.DB.prepare('SELECT * FROM tiendas WHERE id = ?').bind(tid).first();
        if (!tienda) return json({ ok: false, error: 'Tienda no encontrada' }, 404);

        const pid = `pay_${crypto.randomUUID().slice(0, 8)}`;
        await env.DB.prepare(
          `INSERT INTO pagos_suscripcion (id, tienda_id, fecha_pago, banco, monto, meses_cubiertos, dias_sumados, captura_url, notas)
           VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)`
        ).bind(pid, tid, fechaPago, banco, monto, dias, capturaUrl, notas).run();

        const baseDate = (tienda.fecha_vencimiento && tienda.fecha_vencimiento >= fechaPago)
          ? new Date(tienda.fecha_vencimiento + 'T00:00:00Z')
          : new Date(fechaPago + 'T00:00:00Z');
        baseDate.setUTCDate(baseDate.getUTCDate() + dias);
        const nuevaVenc = baseDate.toISOString().slice(0, 10);

        await env.DB.prepare('UPDATE tiendas SET fecha_vencimiento = ?, activa = 1 WHERE id = ?').bind(nuevaVenc, tid).run();
        return json({ ok: true, id: pid, fecha_vencimiento: nuevaVenc }, 201);
      }

      if (path === 'super/pagos/limpiar-foto' && method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const key = r2KeyFromUrl(String(body.url || '').trim(), env);
        if (key && key.startsWith('pagos-sistema/')) {
          await env.FOTOS.delete(key).catch(() => {});
        }
        return json({ ok: true });
      }

      if (routeParts[1] === 'pagos' && routeParts.length === 3 && method === 'DELETE') {
        const pid = decodeURIComponent(routeParts[2]);
        const pago = await env.DB.prepare('SELECT * FROM pagos_suscripcion WHERE id = ? LIMIT 1').bind(pid).first();
        if (!pago) return json({ ok: false, error: 'Pago no encontrado' }, 404);
        await env.DB.prepare('DELETE FROM pagos_suscripcion WHERE id = ?').bind(pid).run();
        if (pago.captura_url) {
          const key = r2KeyFromUrl(pago.captura_url, env);
          if (key && (key.startsWith('pagos-sistema/') || key.includes('/pagos/'))) {
            await env.FOTOS.delete(key).catch(() => {});
          }
        }
        return json({ ok: true });
      }

      if (path === 'super/respaldo' && method === 'GET') {
        const reqTid = url.searchParams.get('tienda_id');
        if (reqTid) {
          const tid = Number(reqTid);
          const tiendaRow = await env.DB.prepare('SELECT * FROM tiendas WHERE id = ?').bind(tid).first();
          if (!tiendaRow) return json({ ok: false, error: 'Tienda no encontrada' }, 404);
          const [productos, movimientos, pagos] = await Promise.all([
            env.DB.prepare('SELECT * FROM productos WHERE tienda_id = ?').bind(tid).all(),
            env.DB.prepare('SELECT * FROM movimientos WHERE tienda_id = ?').bind(tid).all(),
            env.DB.prepare('SELECT * FROM pagos_suscripcion WHERE tienda_id = ?').bind(tid).all()
          ]);
          const dump = {
            generado_en: new Date().toISOString(),
            tienda: tiendaRow,
            productos: productos.results || [],
            movimientos: movimientos.results || [],
            pagos_suscripcion: pagos.results || []
          };
          return new Response(JSON.stringify(dump, null, 2), {
            status: 200,
            headers: {
              'Content-Type': 'application/json; charset=utf-8',
              'Content-Disposition': `attachment; filename="respaldo-${tiendaRow.slug}-${new Date().toISOString().slice(0, 10)}.json"`
            }
          });
        }

        const [tiendas, productos, movimientos, pagos] = await Promise.all([
          env.DB.prepare('SELECT * FROM tiendas').all(),
          env.DB.prepare('SELECT * FROM productos').all(),
          env.DB.prepare('SELECT * FROM movimientos').all(),
          env.DB.prepare('SELECT * FROM pagos_suscripcion').all()
        ]);
        const dump = {
          generado_en: new Date().toISOString(),
          tiendas: tiendas.results || [],
          productos: productos.results || [],
          movimientos: movimientos.results || [],
          pagos_suscripcion: pagos.results || []
        };
        return new Response(JSON.stringify(dump, null, 2), {
          status: 200,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Content-Disposition': `attachment; filename="respaldo-tiendanic-${new Date().toISOString().slice(0, 10)}.json"`
          }
        });
      }
    }

    return json({ ok: false, error: 'Ruta no encontrada' }, 404);
  } catch (err) {
    return json({ ok: false, error: err?.message || 'Error interno del servidor' }, 500);
  }
}
