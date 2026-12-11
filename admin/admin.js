// TiendaNic PWA Control v3 - Todas las mejoras v3
(() => {
  const $ = (id) => document.getElementById(id);

  const SVG_OJO_ON = `<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>`;
  const SVG_OJO_OFF = `<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.94 10.94 0 0 1 12 19c-6.5 0-10-7-10-7a21.8 21.8 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 5c6.5 0 10 7 10 7a21.8 21.8 0 0 1-3.17 4.49"/><path d="M1 1l22 22"/></svg>`;
  const SVG_TRASH = `<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/></svg>`;
  const SVG_EDIT = `<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>`;
  const SVG_WPP = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.55L3 21l1.95-5.6A8.5 8.5 0 1 1 21 11.5Z"/></svg>`;
  const SVG_CAM = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>`;
  const SVG_UP = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5"/><path d="m5 12 7-7 7 7"/></svg>`;
  const SVG_DOWN = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14"/><path d="m19 12-7 7-7-7"/></svg>`;

  const state = {
    user: null,
    tienda: null,
    productos: [],
    papelera: [],
    movimientos: [],
    tiendasSuper: [],
    activeTiendaId: null,
    seccion: 'catalogo',
    seleccionActiva: false,
    seleccionados: new Set(), // stores group keys (product names)
    prodFotos: ['', '', ''],
    editingGroupIds: [],
    modalVariantes: [], // [{ id, variante, precio, precio_descuento, _promoOn, precio_compra, stock, descripcion, imagen_1, imagen_2, imagen_3 }]
    modalBasePrecio: 0,
    modalBaseDesc: 0,
    varPhotoIndex: 0,
    varPhotoSlot: 0,
    uploadSlotIndex: 0,
    assetKind: 'logo',
    pagoCapturaUrl: '',
    subiendoFotos: 0,
    reordenando: false,
    deferredPrompt: null,
    toastTimer: null
  };

  function setSubiendoFoto(delta) {
    state.subiendoFotos = Math.max(0, state.subiendoFotos + delta);
    const btn = $('btnGuardarProducto');
    if (btn) {
      btn.disabled = state.subiendoFotos > 0;
      btn.textContent = state.subiendoFotos > 0 ? 'Subiendo fotos…' : 'Guardar';
    }
  }

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function norm(str) {
    return String(str || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }

  function fmtMoney(val) {
    const n = Number(val || 0);
    return `C$${Number.isInteger(n) ? n : n.toFixed(2)}`;
  }

  function fmtMB(bytes) {
    const mb = Number(bytes || 0) / (1024 * 1024);
    return mb >= 1024 ? `${(mb / 1024).toFixed(2)} GB` : `${mb.toFixed(2)} MB`;
  }

  function toast(msg) {
    const el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('oculto');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => el.classList.add('oculto'), 2600);
  }

  function esColorClaro(hex) {
    const clean = String(hex || '').replace('#', '');
    if (clean.length !== 6) return false;
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return (0.299 * r + 0.587 * g + 0.114 * b) > 186;
  }

  function aplicarMarca(tienda) {
    const color = tienda?.color_principal || '#25d366';
    document.documentElement.style.setProperty('--marca', color);
    document.documentElement.style.setProperty('--sobre-marca', esColorClaro(color) ? '#000000' : '#ffffff');
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', color);

    const logo = tienda?.favicon_url || tienda?.portada_url || '';
    const splash = tienda?.splash_url || logo;
    if (logo) {
      $('appLogo').src = logo; $('appLogo').classList.remove('oculto');
      $('drawerLogo').src = logo; $('drawerLogo').classList.remove('oculto');
      $('loginLogo').src = logo;
    } else {
      $('appLogo').classList.add('oculto');
      $('drawerLogo').classList.add('oculto');
    }
    if (splash) {
      $('splashImg').src = splash;
      $('splashImg').classList.remove('oculto');
    }
    const parts = location.pathname.split('/').filter(Boolean);
    const esAdminGeneralSuper = !parts[1] && state.user?.rol === 'superadmin';
    if (esAdminGeneralSuper) {
      $('manifestLink').href = '/admin/manifest.json';
      $('faviconLink').href = '/admin/icon.svg';
      $('appleIconLink').href = '/admin/icon.svg';
    } else if (tienda?.slug) {
      $('manifestLink').href = `/api/manifest/${encodeURIComponent(tienda.slug)}?mode=admin`;
      if (logo) {
        $('faviconLink').href = logo;
        $('appleIconLink').href = logo;
      }
    }
  }

  async function api(url, opts = {}) {
    const res = await fetch(url, {
      credentials: 'same-origin',
      headers: opts.body instanceof ArrayBuffer || opts.body instanceof Blob
        ? opts.headers
        : { 'Content-Type': 'application/json', ...(opts.headers || {}) },
      ...opts
    });
    const data = await res.json().catch(() => ({ ok: false, error: 'Respuesta inválida' }));
    if (res.status === 401 && !url.includes('/api/auth/')) {
      mostrarLogin();
      throw new Error('Sesión expirada');
    }
    if (!res.ok || !data.ok) {
      throw new Error(data.error || 'Error de servidor');
    }
    return data;
  }

  function comprimirAWebp(file, maxSide = 900, quality = 0.78) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('No se pudo leer la imagen'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Imagen no válida'));
        img.onload = () => {
          let w = img.width, h = img.height;
          if (Math.max(w, h) > maxSide) {
            const r = maxSide / Math.max(w, h);
            w = Math.max(1, Math.round(w * r));
            h = Math.max(1, Math.round(h * r));
          }
          const canvas = document.createElement('canvas');
          canvas.width = w; canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          canvas.toBlob((blob) => {
            if (blob && (blob.type === 'image/webp' || blob.type === 'image/png')) {
              resolve(blob);
            } else {
              ctx.fillStyle = '#ffffff';
              ctx.fillRect(0, 0, w, h);
              ctx.drawImage(img, 0, 0, w, h);
              canvas.toBlob((b2) => b2 ? resolve(b2) : reject(new Error('Error comprimiendo')), 'image/jpeg', quality);
            }
          }, 'image/webp', quality);
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  async function subirImagenR2(file, kind = 'producto', maxSide = 900, tiendaIdOverride = null) {
    const blob = await comprimirAWebp(file, maxSide, 0.78);
    const tid = tiendaIdOverride || state.tienda?.id || '';
    const res = await fetch(`/api/admin/upload?tienda_id=${encodeURIComponent(tid)}&kind=${encodeURIComponent(kind)}`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': blob.type || 'image/webp' },
      body: blob
    });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || 'Error subiendo foto');
    return data.url;
  }

  // --- AGRUPAMIENTO DE PRODUCTOS Y VARIANTES ---
  function agruparProductos(lista) {
    const map = new Map();
    for (const p of lista) {
      const key = String(p.nombre || '').trim().toLowerCase();
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(p);
    }
    const grupos = [];
    for (const [, rows] of map.entries()) {
      const conVariante = rows.filter(r => r.variante && r.variante.trim() && !['unico', 'único'].includes(r.variante.trim().toLowerCase()));
      const tieneVariantes = rows.length > 1 || conVariante.length > 0;
      const padre = rows.find(r => !r.variante || !r.variante.trim()) || rows[0];
      const nombre = String(padre?.nombre || rows[0]?.nombre || '').trim();
      const comprables = conVariante.length > 0 ? conVariante : rows;
      const stockTotal = comprables.reduce((s, r) => s + Number(r.stock || 0), 0);
      const visible = rows.some(r => Number(r.visible) === 1);
      grupos.push({
        nombre,
        rows,
        comprables,
        padre,
        tieneVariantes,
        stockTotal,
        visible,
        ids: rows.map(r => r.id)
      });
    }
    return grupos;
  }

  // --- VISTAS ---
  function mostrarSplash() {
    $('vistaSplash').classList.remove('oculto');
    $('vistaLogin').classList.add('oculto');
    $('vistaApp').classList.add('oculto');
  }
  function mostrarLogin() {
    $('vistaSplash').classList.add('oculto');
    $('vistaLogin').classList.remove('oculto');
    $('vistaApp').classList.add('oculto');
  }
  function mostrarApp() {
    $('vistaSplash').classList.add('oculto');
    $('vistaLogin').classList.add('oculto');
    $('vistaApp').classList.remove('oculto');
  }

  function cambiarSeccion(sec) {
    state.seccion = sec;
    ['catalogo', 'papelera', 'movimientos', 'finanzas', 'config', 'super'].forEach(s => {
      const el = $('sec' + s.charAt(0).toUpperCase() + s.slice(1));
      if (el) el.classList.toggle('oculto', s !== sec);
    });
    document.querySelectorAll('.drawer-item[data-seccion]').forEach(btn => {
      btn.classList.toggle('activo', btn.dataset.seccion === sec);
    });
    document.querySelectorAll('.bottom-nav-btn[data-seccion]').forEach(btn => {
      btn.classList.toggle('activo', btn.dataset.seccion === sec);
    });
    const titulos = {
      catalogo: 'Catálogo',
      papelera: 'Papelera (7 días)',
      movimientos: 'Vender / Comprar',
      finanzas: 'Mis Finanzas',
      config: 'Configuración',
      super: 'Super Admin'
    };
    $('appTitulo').textContent = titulos[sec] || 'Catálogo';
    const soloCatalogo = sec === 'catalogo';
    $('btnToggleBuscar').classList.toggle('oculto', !soloCatalogo);
    $('btnToggleSeleccion').classList.toggle('oculto', !soloCatalogo);
    if (!soloCatalogo) cancelarSeleccion();
    cerrarDrawer();

    if (sec === 'movimientos') {
      renderListaProdMov();
      cargarMovimientosYFinanzas();
    } else if (sec === 'finanzas') {
      cargarMovimientosYFinanzas();
    }
  }

  function abrirDrawer() {
    $('drawerOverlay').classList.remove('oculto');
    verificarSaludTienda();
  }
  function cerrarDrawer() { $('drawerOverlay').classList.add('oculto'); }

  async function verificarSaludTienda() {
    const t = state.tienda;
    const pill = $('drawerEstadoOnline');
    const btnRep = $('btnRepararCatalogo');
    if (!t) return;

    pill.textContent = '● Verificando…';
    pill.className = 'estado-pill cargando';
    btnRep.classList.add('oculto');

    try {
      const res = await fetch(`/api/tienda/${encodeURIComponent(t.slug)}?ping=1`, { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        pill.textContent = '● Todo funciona bien';
        pill.className = 'estado-pill';
        btnRep.classList.add('oculto');
      } else if (res.status === 403 || data.error === 'inactive') {
        pill.textContent = '● Tienda pausada';
        pill.className = 'estado-pill pausada';
        btnRep.classList.add('oculto');
      } else {
        pill.textContent = '● Error en catálogo';
        pill.className = 'estado-pill pausada';
        btnRep.classList.remove('oculto');
      }
    } catch {
      pill.textContent = '● Sin respuesta';
      pill.className = 'estado-pill pausada';
      btnRep.classList.remove('oculto');
    }
  }

  // --- CARGA PRINCIPAL ---
  async function cargarBootstrap(tiendaIdOverride = null, slugOverride = null) {
    const tid = tiendaIdOverride || state.activeTiendaId || '';
    let q = '';
    if (tid) q = `?tienda_id=${encodeURIComponent(tid)}`;
    else if (slugOverride) q = `?slug=${encodeURIComponent(slugOverride)}`;
    const data = await api(`/api/admin/bootstrap${q}`);
    state.user = data.user;
    state.tienda = data.tienda;
    state.productos = data.productos || [];
    state.papelera = data.papelera || [];
    state.tiendasSuper = data.tiendasSuper || [];
    if (state.tienda) state.activeTiendaId = state.tienda.id;

    aplicarMarca(state.tienda);
    renderDrawer();
    renderCatalogo();
    renderPapelera();
    renderConfigForm();
    renderSuperAdmin();
    if (state.seccion === 'movimientos') renderListaProdMov();
    mostrarApp();
  }

  function renderDrawer() {
    const t = state.tienda;
    const isSuper = state.user?.rol === 'superadmin';
    $('btnNavSuper').classList.toggle('oculto', !isSuper);
    $('drawerSelectorWrap').classList.toggle('oculto', !isSuper);
    $('drawerWppUsuario').textContent = `Sesión: +${state.user?.whatsapp || ''}`;

    if (isSuper) {
      $('drawerSelectorTienda').innerHTML = state.tiendasSuper.map(st =>
        `<option value="${st.id}" ${t && st.id === t.id ? 'selected' : ''}>${esc(st.nombre)} (Plan ${st.plan})</option>`
      ).join('');
    }

    if (t) {
      const pausada = Number(t.activa) !== 1;
      if ($('bannerPausada')) {
        $('bannerPausada').classList.toggle('oculto', !pausada);
        if (pausada && $('btnRenovarPausada')) {
          const msgRen = `Hola! Mi tienda "${t.nombre}" aparece pausada y quiero reactivarla.`;
          $('btnRenovarPausada').href = `https://wa.me/50581536640?text=${encodeURIComponent(msgRen)}`;
        }
      }
      $('drawerNombreTienda').textContent = t.nombre;
      $('statHoy').textContent = Number(t.visitas_hoy || 0);
      $('statTotal').textContent = Number(t.visitas_totales || 0);

      const urlWeb = `${location.origin}/${t.slug}`;
      $('drawerAbrirWeb').href = urlWeb;
      $('drawerAbrirWeb').textContent = 'Abrir catálogo ↗';

      const tieneFinanzas = t.limites?.finanzas || false;
      $('btnNavMovs').classList.toggle('oculto', !tieneFinanzas);
      $('btnNavFinanzas').classList.toggle('oculto', !tieneFinanzas);
      // Barra inferior rápida (solo Plan 2 y 3)
      $('bottomNav').classList.toggle('oculto', !tieneFinanzas);
      document.body.classList.toggle('con-bottom-nav', tieneFinanzas);

      const grupos = agruparProductos(state.productos);
      $('badgeCountCatalogo').textContent = grupos.length;
      $('badgeCountPapelera').textContent = state.papelera.length;

      $('drawerResumenTienda').classList.remove('oculto');
      const maxProdsTxt = t.limites.maxProductos > 0 ? `${grupos.length}/${t.limites.maxProductos}` : `${grupos.length} (Ilim.)`;
      $('resumenLinea1').textContent = `Plan ${t.limites.nombre} · ${fmtMB(t.uso.bytes)} / ${fmtMB(t.limites.maxBytes)}`;
      const pct = t.limites.maxBytes > 0 ? Math.min(100, Math.round((t.uso.bytes / t.limites.maxBytes) * 100)) : 0;
      $('resumenBarraFill').style.width = `${pct}%`;
      $('resumenLinea2').textContent = `Prods: ${maxProdsTxt} · Fotos: ${t.uso.fotos}/${t.limites.maxFotos}`;
    }
  }

  // --- CATÁLOGO (agrupado por producto + buscador inteligente) ---
  function renderCatalogo() {
    const cats = state.tienda?.categorias || [];
    const grupos = agruparProductos(state.productos);
    const sel = $('selectFiltroCategoria');
    const prevVal = sel.value || 'TODAS';
    sel.innerHTML = `<option value="TODAS">Todas las categorías (${grupos.length})</option>` +
      cats.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
    sel.value = [...sel.options].some(o => o.value === prevVal) ? prevVal : 'TODAS';
    pintarListaProductos();
  }

  function obtenerGruposFiltrados() {
    const palabras = norm($('inputBuscar').value || '').trim().split(/\s+/).filter(Boolean);
    const cat = $('selectFiltroCategoria').value || 'TODAS';
    return agruparProductos(state.productos).filter(g => {
      const okCat = cat === 'TODAS' || g.rows.some(r => r.categoria === cat);
      if (!okCat) return false;
      if (!palabras.length) return true;
      const texto = norm(g.rows.map(r => `${r.nombre} ${r.descripcion} ${r.categoria} ${r.variante} ${r.codigo}`).join(' '));
      return palabras.every(w => texto.includes(w));
    });
  }

  function pintarListaProductos() {
    const usaStock = state.tienda?.limites?.stock;
    const grupos = obtenerGruposFiltrados();

    const cont = $('listaProductos');
    if (!grupos.length) {
      cont.innerHTML = `<div class="vacio-box">No hay productos aquí todavía. Tocá el botón <strong>+</strong> para agregar el primero.</div>`;
      return;
    }

    cont.innerHTML = grupos.map((g, idx) => {
      const p = g.padre;
      const pPrecio = g.comprables[0] || p;
      const tieneDesc = Number(pPrecio.precio_descuento) > 0 && Number(pPrecio.precio_descuento) < Number(pPrecio.precio);
      const precioFinal = tieneDesc ? Number(pPrecio.precio_descuento) : Number(pPrecio.precio);
      const checked = state.seleccionados.has(g.nombre) ? 'checked' : '';
      const subParts = [];
      if (g.tieneVariantes) subParts.push(`${g.comprables.length} variantes`);
      else if (p.codigo) subParts.push(p.codigo);
      if (p.categoria) subParts.push(p.categoria);
      const disUp = idx === 0 || state.reordenando ? 'disabled' : '';
      const disDown = idx === grupos.length - 1 || state.reordenando ? 'disabled' : '';

      return `
        <div class="prod-row ${g.visible ? '' : 'oculto-web'}" data-grupo="${esc(g.nombre)}">
          ${state.seleccionActiva ? `<input type="checkbox" class="prod-check" data-grupo="${esc(g.nombre)}" ${checked}>` : ''}
          <img class="prod-thumb" src="${esc(p.imagen_1 || '/admin/icon.svg')}" loading="lazy" alt="">
          <div class="prod-info">
            <div class="prod-nombre">${esc(g.nombre)}</div>
            ${subParts.length ? `<div class="prod-sub">${esc(subParts.join(' · '))}</div>` : ''}
            ${usaStock ? `<span class="stock-mini ${g.stockTotal <= 0 ? 'cero' : ''}">Stock: ${g.stockTotal}</span>` : ''}
          </div>
          <div class="prod-right">
            <div class="prod-top-right">
              <div class="prod-orden-btns">
                <button type="button" class="btn-ico-orden btn-orden-up" data-grupo="${esc(g.nombre)}" title="Subir" aria-label="Subir" ${disUp}>${SVG_UP}</button>
                <button type="button" class="btn-ico-orden btn-orden-down" data-grupo="${esc(g.nombre)}" title="Bajar" aria-label="Bajar" ${disDown}>${SVG_DOWN}</button>
              </div>
              <div class="prod-precio">
                ${tieneDesc ? `<span class="precio-tachado">${fmtMoney(pPrecio.precio)}</span>` : ''}${fmtMoney(precioFinal)}
              </div>
            </div>
            <div class="prod-icons">
              <button type="button" class="btn-ico-fila btn-toggle-vis ${g.visible ? 'ojo-activo' : 'ojo-oculto'}" data-grupo="${esc(g.nombre)}" data-vis="${g.visible ? 1 : 0}" title="${g.visible ? 'Ocultar' : 'Mostrar'}">
                ${g.visible ? SVG_OJO_ON : SVG_OJO_OFF}
              </button>
              <button type="button" class="btn-ico-fila btn-del-prod" data-grupo="${esc(g.nombre)}" title="Enviar a papelera">
                ${SVG_TRASH}
              </button>
              <button type="button" class="btn-ico-fila btn-edit-prod" data-grupo="${esc(g.nombre)}" title="Editar">
                ${SVG_EDIT}
              </button>
            </div>
          </div>
        </div>
      `;
    }).join('');
  }

  // --- PAPELERA (7 DÍAS) ---
  function renderPapelera() {
    const cont = $('listaPapelera');
    if (!state.papelera.length) {
      cont.innerHTML = `<div class="vacio-box">La papelera está vacía.</div>`;
      return;
    }
    cont.innerHTML = state.papelera.map(p => {
      const delDate = p.eliminado_en ? new Date(p.eliminado_en.replace(' ', 'T') + 'Z') : new Date();
      const diasPasados = Math.max(0, Math.floor((Date.now() - delDate.getTime()) / 86400000));
      const quedan = Math.max(1, 7 - diasPasados);
      return `
        <div class="trash-card">
          <img class="prod-thumb" src="${esc(p.imagen_1 || '/admin/icon.svg')}" loading="lazy" alt="">
          <div class="prod-info">
            <div class="prod-nombre">${esc(p.nombre)}${p.variante ? ' · ' + esc(p.variante) : ''}</div>
            <div class="etiqueta-suave">Se borra definitivamente en ${quedan} día${quedan === 1 ? '' : 's'}</div>
            <div class="trash-btns">
              <button type="button" class="btn-secundario btn-compacto btn-restaurar-prod" data-id="${esc(p.id)}">Restaurar</button>
              <button type="button" class="btn-peligro-suave btn-compacto btn-borrar-perm" data-id="${esc(p.id)}">Borrar ya</button>
            </div>
          </div>
        </div>
      `;
    }).join('');
  }

  function cancelarSeleccion() {
    state.seleccionActiva = false;
    state.seleccionados.clear();
    $('barraSeleccion').classList.add('oculto');
    pintarListaProductos();
  }
  function actualizarBarraSeleccion() {
    $('textoSeleccion').textContent = `${state.seleccionados.size} seleccionados`;
  }

  // --- CHIPS DE CATEGORÍAS EN MODAL PRODUCTO ---
  function renderCategoryPicker(selectedCat) {
    const cats = [...(state.tienda?.categorias || [])];
    if (selectedCat && !cats.includes(selectedCat)) cats.push(selectedCat);

    $('prodCategoria').value = selectedCat || '';
    $('pickerCategorias').innerHTML = cats.length
      ? cats.map(c =>
          `<button type="button" class="cat-chip ${c === selectedCat ? 'activo' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`
        ).join('')
      : `<span class="etiqueta-suave">Crea tus categorías en Configuración → Categorías.</span>`;
  }

  // --- VARIANTES EN MODAL PRODUCTO ---
  function renderVariantesModal() {
    const usaStock = !!state.tienda?.limites?.stock;
    $('listaVariantesModal').innerHTML = state.modalVariantes.map((v, i) => `
      <div class="var-card" data-vidx="${i}">
        <div class="var-card-head">
          <input type="text" class="v-nombre" data-vidx="${i}" value="${esc(v.variante)}" placeholder="Nombre de variante (Ej: Rojo / Talla M)">
          <button type="button" class="var-del-btn" data-vdel="${i}" aria-label="Quitar">×</button>
        </div>
        <div class="var-fotos-grid">
          ${[0, 1, 2].map(s => {
            const url = v[`imagen_${s + 1}`] || '';
            if (url) {
              return `
                <div class="var-foto-slot" data-vphoto="${i}" data-vslot="${s}">
                  <img src="${esc(url)}" alt="Foto ${s + 1}">
                  <button type="button" class="btn-del-vfoto" data-vdelphoto="${i}" data-vslot="${s}" aria-label="Quitar">×</button>
                </div>
              `;
            }
            return `<div class="var-foto-slot" data-vphoto="${i}" data-vslot="${s}">${SVG_CAM}<span>Foto ${s + 1}</span></div>`;
          }).join('')}
        </div>
        <div class="var-nums-grid ${usaStock ? '' : 'sin-stock'}">
          <label class="var-mini-campo">
            <span>Precio venta</span>
            <input type="number" class="v-precio" data-vidx="${i}" value="${v.precio ?? ''}" placeholder="0" step="any" min="0">
          </label>
          ${usaStock ? `
            <label class="var-mini-campo">
              <span>Precio compra</span>
              <input type="number" class="v-compra" data-vidx="${i}" value="${v.precio_compra ?? 0}" placeholder="0" step="any" min="0">
            </label>
            <label class="var-mini-campo">
              <span>Stock</span>
              <input type="number" class="v-stock" data-vidx="${i}" value="${v.stock ?? 0}" placeholder="0" min="0" step="1">
            </label>
          ` : ''}
        </div>
        <div class="var-desc-promo-row">
          <label class="var-promo-check">
            <input type="checkbox" class="v-promo-on" data-vidx="${i}" ${(v._promoOn || Number(v.precio_descuento || 0) > 0) ? 'checked' : ''}>
            <span>🔥 Descuento</span>
          </label>
          <input type="number" class="v-descuento ${(v._promoOn || Number(v.precio_descuento || 0) > 0) ? '' : 'oculto'}" data-vidx="${i}" value="${Number(v.precio_descuento || 0) > 0 ? v.precio_descuento : ''}" placeholder="Precio oferta C$" step="any" min="0">
        </div>
        <input type="text" class="var-desc-input v-desc" data-vidx="${i}" value="${esc(v.descripcion || '')}" placeholder="Descripción de esta variante (opcional)">
      </div>
    `).join('');
  }

  function renderGridFotos() {
    $('gridFotos').innerHTML = [0, 1, 2].map(i => {
      const url = state.prodFotos[i];
      if (url) {
        return `
          <div class="foto-slot" data-slot="${i}">
            <img src="${esc(url)}" alt="Foto ${i + 1}">
            <button type="button" class="btn-del-foto" data-del-slot="${i}" aria-label="Quitar">×</button>
          </div>
        `;
      }
      return `<div class="foto-slot" data-slot="${i}">${SVG_CAM}<span>Foto ${i + 1}</span></div>`;
    }).join('');
  }

  function toggleModoVariantes(on) {
    $('wrapVariantes').classList.toggle('oculto', !on);
    const usaStock = !!state.tienda?.limites?.stock;
    $('wrapProdStock').classList.toggle('oculto', on || !usaStock);
    $('wrapProdCompra').classList.toggle('oculto', on || !usaStock);
    if (on && !state.modalVariantes.length) {
      const promoOn = $('prodPromocion').checked;
      const descVal = promoOn ? Number($('prodDescuento').value || 0) : 0;
      state.modalVariantes.push({
        id: '',
        variante: '',
        precio: Number($('prodPrecio').value || 0) || '',
        precio_descuento: descVal,
        _promoOn: promoOn,
        precio_compra: Number($('prodPrecioCompra').value || 0),
        stock: Number($('prodStock').value || 1),
        descripcion: '',
        imagen_1: '',
        imagen_2: '',
        imagen_3: ''
      });
      renderVariantesModal();
    }
  }

  function abrirModalProducto(grupo = null) {
    const usaStock = !!state.tienda?.limites?.stock;
    $('wrapProdCompra').classList.toggle('oculto', !usaStock);
    $('formError').classList.add('oculto');

    if (grupo) {
      const p = grupo.padre;
      const refP = grupo.comprables[0] || p;
      const descGeneral = p.descripcion || refP.descripcion || '';
      const basePrecio = Number(p.precio || 0) > 0 ? Number(p.precio) : Number(refP.precio || 0);
      const baseDesc = Number(p.precio_descuento || 0) > 0 ? Number(p.precio_descuento) : Number(refP.precio_descuento || 0);
      $('modalTitulo').textContent = 'Editar producto';
      state.editingGroupIds = [...grupo.ids];
      $('prodNombre').value = grupo.nombre || '';
      $('prodPrecio').value = basePrecio || '';
      $('prodPrecioCompra').value = refP.precio_compra ?? 0;
      const tieneDesc = baseDesc > 0;
      $('prodPromocion').checked = tieneDesc;
      $('campoDescuento').classList.toggle('oculto', !tieneDesc);
      $('prodDescuento').value = tieneDesc ? baseDesc : '';
      state.modalBasePrecio = basePrecio;
      state.modalBaseDesc = baseDesc;
      $('prodStock').value = refP.stock ?? 0;
      $('prodCodigo').value = p.codigo || refP.codigo || '';
      $('prodDescripcion').value = descGeneral;
      state.prodFotos = [p.imagen_1 || '', p.imagen_2 || '', p.imagen_3 || ''];
      renderCategoryPicker(p.categoria || refP.categoria || '');

      $('prodTieneVariantes').checked = grupo.tieneVariantes;
      state.modalVariantes = grupo.tieneVariantes
        ? grupo.comprables.map(r => ({
            id: r.id,
            variante: r.variante || '',
            precio: r.precio,
            precio_descuento: Number(r.precio_descuento || 0),
            _promoOn: Number(r.precio_descuento || 0) > 0,
            precio_compra: r.precio_compra ?? 0,
            stock: r.stock,
            descripcion: (r.descripcion && r.descripcion !== descGeneral) ? r.descripcion : '',
            imagen_1: r.imagen_1 || '',
            imagen_2: r.imagen_2 || '',
            imagen_3: r.imagen_3 || ''
          }))
        : [];
      renderVariantesModal();
      toggleModoVariantes(grupo.tieneVariantes);
    } else {
      $('modalTitulo').textContent = 'Nuevo producto';
      $('formProducto').reset();
      state.editingGroupIds = [];
      state.modalVariantes = [];
      state.modalBasePrecio = 0;
      state.modalBaseDesc = 0;
      $('prodPromocion').checked = false;
      $('campoDescuento').classList.add('oculto');
      $('prodTieneVariantes').checked = false;
      $('prodStock').value = 1;
      state.prodFotos = ['', '', ''];
      renderCategoryPicker('');
      renderVariantesModal();
      toggleModoVariantes(false);
    }
    renderGridFotos();
    $('modalProducto').classList.remove('oculto');
  }
  function cerrarModalProducto() { $('modalProducto').classList.add('oculto'); }

  // --- VENDER / COMPRAR (AL TOQUE, ESTILO VIDEO APPSHEET) ---
  function renderListaProdMov() {
    const palabras = norm($('inputBuscarMov').value || '').trim().split(/\s+/).filter(Boolean);
    // Mostrar cada producto/variante comprable (omitiendo filas padre vacías si hay variantes reales)
    const grupos = agruparProductos(state.productos);
    const items = [];
    for (const g of grupos) {
      for (const r of g.comprables) items.push(r);
    }

    const filtrados = items.filter(p => {
      if (!palabras.length) return true;
      const texto = norm(`${p.nombre} ${p.variante} ${p.categoria} ${p.codigo}`);
      return palabras.every(w => texto.includes(w));
    }).sort((a, b) => {
      const hasA = Number(a.stock || 0) > 0 ? 0 : 1;
      const hasB = Number(b.stock || 0) > 0 ? 0 : 1;
      return hasA - hasB;
    });

    const cont = $('listaProdMov');
    if (!filtrados.length) {
      cont.innerHTML = `<div class="vacio-box">No se encontraron productos.</div>`;
      return;
    }
    cont.innerHTML = filtrados.map(p => `
      <div class="mov-prod-row" data-pid="${esc(p.id)}">
        <img class="prod-thumb" src="${esc(p.imagen_1 || '/admin/icon.svg')}" loading="lazy" alt="">
        <div class="prod-info">
          <div class="prod-nombre">${esc(p.nombre)}</div>
          ${p.variante ? `<div class="prod-sub">${esc(p.variante)}</div>` : ''}
        </div>
        <span class="mov-stock-num ${Number(p.stock) <= 0 ? 'cero' : ''}">${Number(p.stock || 0)}</span>
      </div>
    `).join('');
  }

  function abrirModalMov(prod) {
    $('movEditId').value = '';
    $('movModalTitulo').textContent = 'Venta / Compra';
    $('movProdId').value = prod.id;
    $('movProdImg').src = prod.imagen_1 || '/admin/icon.svg';
    $('movProdNombre').textContent = prod.variante ? `${prod.nombre} · ${prod.variante}` : prod.nombre;
    $('movStockLabel').textContent = `📦 Stock disponible: ${Number(prod.stock || 0)} unidades`;
    $('movUnidades').value = 1;
    $('movNotas').value = '';
    $('movFecha').value = new Date().toISOString().slice(0, 10);
    setAccionMov('venta', prod, false);
    $('modalMov').classList.remove('oculto');
  }

  function abrirModalEditarMov(mov) {
    const prod = mov.producto_id ? state.productos.find(p => p.id === mov.producto_id) : null;
    $('movEditId').value = mov.id;
    $('movModalTitulo').textContent = 'Editar movimiento';
    $('movProdId').value = mov.producto_id || '';
    $('movProdImg').src = prod?.imagen_1 || '/admin/icon.svg';
    $('movProdNombre').textContent = mov.nombre_producto || 'Movimiento';
    $('movStockLabel').textContent = prod
      ? `📦 Stock actual: ${Number(prod.stock || 0)} unidades`
      : 'Registro en Mis Finanzas';
    $('movUnidades').value = Math.max(1, Math.round(Number(mov.unidades || 1)));
    $('movMonto').value = Number(mov.monto_unitario || 0);
    $('movNotas').value = mov.notas || '';
    $('movFecha').value = String(mov.fecha || '').slice(0, 10) || new Date().toISOString().slice(0, 10);
    setAccionMov(mov.accion || 'venta', prod, true);
    $('modalMov').classList.remove('oculto');
  }

  function setAccionMov(accion, prodRef = null, mantenerMonto = false) {
    const prod = prodRef || state.productos.find(p => p.id === $('movProdId').value);
    $('movAccion').value = accion;
    document.querySelectorAll('.mov-toggle-btn').forEach(b => {
      b.classList.toggle('activo', b.dataset.accion === accion);
    });
    $('movMontoLabel').textContent = accion === 'compra'
      ? 'Costo de Compra (Cada uno) *'
      : 'Precio de Venta (Cada uno) *';
    if (prod && !mantenerMonto) {
      const pVenta = (Number(prod.precio_descuento) > 0 && Number(prod.precio_descuento) < Number(prod.precio))
        ? prod.precio_descuento
        : prod.precio;
      $('movMonto').value = accion === 'compra' ? (prod.precio_compra || 0) : (pVenta || 0);
    }
  }

  async function cargarMovimientosYFinanzas() {
    if (!state.tienda) return;
    if (!$('finMes').value) $('finMes').value = new Date().toISOString().slice(0, 7);

    try {
      const mes = $('finMes').value;
      const verTodos = $('finFiltroLista')?.value === 'todos' ? '1' : '0';
      const data = await api(`/api/admin/movimientos?tienda_id=${state.tienda.id}&mes=${encodeURIComponent(mes)}&todos=${verTodos}`);
      state.movimientos = data.movimientos || [];
      const r = data.resumen;
      $('finVentasMes').textContent = fmtMoney(r.ventas_mes);
      $('finComprasMes').textContent = fmtMoney(r.compras_mes);
      $('finGananciaMes').textContent = fmtMoney(r.ganancia_mes);
      $('finGananciaMes').className = `fin-val ${r.ganancia_mes >= 0 ? 'verde' : 'rojo'}`;

      $('finVentasTot').textContent = fmtMoney(r.ventas_total);
      $('finComprasTot').textContent = fmtMoney(r.compras_total);
      $('finGananciaTot').textContent = fmtMoney(r.ganancia_total);
      $('finGananciaTot').className = `fin-val ${r.ganancia_total >= 0 ? 'verde' : 'rojo'}`;

      const htmlLista = !state.movimientos.length
        ? `<div class="vacio-box">${verTodos === '1' ? 'Aún no hay ventas ni compras registradas.' : 'No hay movimientos en este mes.'}</div>`
        : state.movimientos.map(m => `
            <div class="mov-item">
              <div>
                <span class="mov-tag ${m.accion}">${m.accion}</span>
                <strong style="margin-left:6px;font-size:14px;">${esc(m.nombre_producto)}</strong>
                <div class="etiqueta-suave">${esc(m.fecha)} · ${m.unidades} u. × ${fmtMoney(m.monto_unitario)}${m.notas ? ' · ' + esc(m.notas) : ''}</div>
              </div>
              <div style="display:flex;align-items:center;gap:6px;">
                <strong class="${m.ganancia_fila >= 0 ? 'verde' : 'rojo'}" style="font-size:14px;">${fmtMoney(m.ganancia_fila)}</strong>
                <button type="button" class="btn-ico-fila btn-edit-mov" data-id="${esc(m.id)}" title="Editar">${SVG_EDIT}</button>
                <button type="button" class="btn-ico-fila btn-del-mov" data-id="${esc(m.id)}" title="Deshacer">${SVG_TRASH}</button>
              </div>
            </div>
          `).join('');

      if ($('listaMovimientos')) $('listaMovimientos').innerHTML = htmlLista;
      if ($('listaMovimientosFin')) $('listaMovimientosFin').innerHTML = htmlLista;
    } catch (err) { toast(err.message); }
  }

  // --- CONFIGURACIÓN + GESTOR DE CATEGORÍAS ---
  function renderConfigForm() {
    const t = state.tienda;
    if (!t) return;
    $('cfgNombre').value = t.nombre || '';
    $('cfgWhatsapp').value = t.celular || '';
    $('cfgColorPicker').value = t.color_principal || '#25d366';
    $('cfgColorHex').value = t.color_principal || '#25d366';
    $('cfgMensaje').value = t.mensaje_base || '';
    $('cfgFacebook').value = t.facebook || '';
    $('cfgInstagram').value = t.instagram || '';
    $('cfgTiktok').value = t.tiktok || '';

    $('boxAssetSplash').classList.toggle('oculto', state.user?.rol !== 'superadmin');

    const setPrev = (imgId, phId, url) => {
      if (url) { $(imgId).src = url; $(imgId).classList.remove('oculto'); $(phId).classList.add('oculto'); }
      else { $(imgId).classList.add('oculto'); $(phId).classList.remove('oculto'); }
    };
    setPrev('prevLogo', 'phLogo', t.favicon_url);
    setPrev('prevPortada', 'phPortada', t.portada_url);
    setPrev('prevSplash', 'phSplash', t.splash_url);

    // Gestor de categorías
    const cats = t.categorias || [];
    const maxC = t.limites?.maxCategorias || 5;
    $('cfgCatCupo').textContent = `${cats.length} / ${maxC}`;
    $('cfgAddCatWrap').classList.toggle('oculto', state.user?.rol !== 'superadmin' && cats.length >= maxC);
    $('cfgListaCats').innerHTML = cats.length
      ? cats.map(c => `
          <div class="cat-mgr-row" data-cat-orig="${esc(c)}">
            <input type="text" class="cfg-cat-input" value="${esc(c)}">
            <button type="button" class="btn-secundario btn-compacto btn-cfg-save-cat" title="Guardar nombre">✓</button>
            <button type="button" class="btn-ico-fila btn-cfg-del-cat" title="Eliminar categoría">${SVG_TRASH}</button>
          </div>
        `).join('')
      : `<div class="etiqueta-suave">Aún no tienes categorías. Agrega la primera abajo.</div>`;

    const box = $('cfgSuscripcionBox');
    if (t.fecha_vencimiento) {
      const hoy = new Date();
      hoy.setHours(0, 0, 0, 0);
      const venc = new Date(t.fecha_vencimiento + 'T00:00:00');
      const diff = Math.round((venc - hoy) / 86400000);
      box.classList.remove('oculto');
      box.classList.toggle('vencida', diff <= 0);
      if (diff > 0) {
        box.textContent = `Te quedan ${diff} día${diff === 1 ? '' : 's'} de suscripción (vence: ${t.fecha_vencimiento})`;
      } else if (diff === 0) {
        box.textContent = `Tu suscripción vence hoy (${t.fecha_vencimiento})`;
      } else {
        const d = Math.abs(diff);
        box.textContent = `Tu suscripción venció hace ${d} día${d === 1 ? '' : 's'} (${t.fecha_vencimiento})`;
      }
    } else {
      box.classList.add('oculto');
    }
  }

  // --- SUPER ADMIN (vista limpia, sin Uso total R2) ---
  function renderSuperAdmin() {
    if (state.user?.rol !== 'superadmin') return;
    $('listaTiendasSuper').innerHTML = state.tiendasSuper.map(t => {
      const wppNum = String(t.owner_whatsapp || t.celular || '').replace(/\D/g, '');
      const msgCobro = `Hola ${t.nombre}! Te saludamos de TiendaNic para recordarte sobre tu suscripción${t.fecha_vencimiento ? ' (vencimiento: ' + t.fecha_vencimiento + ')' : ''}.`;
      const wppHref = wppNum ? `https://wa.me/${wppNum}?text=${encodeURIComponent(msgCobro)}` : '#';
      const disp = Number(t.dispositivos_activos || 0);
      return `
        <div class="tienda-super-card">
          <div class="ts-top">
            <img class="ts-logo" src="${esc(t.favicon_url || '/admin/icon.svg')}" alt="">
            <div class="ts-meta">
              <strong>${esc(t.nombre)}</strong>
              <div class="ts-sub-line">
                <span>/${esc(t.slug)}</span>
                <span>·</span>
                <span>Plan ${t.plan} (${t.limites.nombre})</span>
                <span>·</span>
                <span>${t.total_prods} prods</span>
                <span>·</span>
                <span>${fmtMB(t.r2_bytes_usados)}</span>
                <span>·</span>
                <span>${disp} disp. ${disp === 1 ? 'activo' : 'activos'}</span>
                ${t.fecha_vencimiento ? `<span>· Vence ${esc(t.fecha_vencimiento)}</span>` : ''}
              </div>
            </div>
            <span class="estado-pill ${Number(t.activa) === 1 ? '' : 'pausada'}">${Number(t.activa) === 1 ? 'Activa' : 'Pausada'}</span>
          </div>
          <div class="ts-actions-bar" style="flex-wrap:wrap;">
            <button type="button" class="btn-primario-soft btn-super-entrar" data-id="${t.id}">Administrar</button>
            <button type="button" class="btn-secundario btn-compacto btn-super-editar" data-id="${t.id}">Editar</button>
            <button type="button" class="btn-secundario btn-compacto btn-super-pago" data-id="${t.id}">Pago</button>
            <button type="button" class="btn-secundario btn-compacto btn-super-respaldo" data-id="${t.id}">Respaldar</button>
            <a class="btn-secundario btn-compacto" style="text-decoration:none;" href="/admin/${esc(t.slug)}" target="_blank">App</a>
            ${wppNum ? `<a class="btn-wpp-discreto" style="margin-left:auto;" href="${wppHref}" target="_blank" rel="noopener" title="Escribir por WhatsApp">${SVG_WPP}</a>` : ''}
          </div>
        </div>
      `;
    }).join('');
  }

  function abrirModalTienda(tienda = null) {
    $('tiendaError').classList.add('oculto');
    if (tienda) {
      $('tituloModalTienda').textContent = `Editar: ${tienda.nombre}`;
      $('tiendaId').value = tienda.id;
      $('tiendaNombre').value = tienda.nombre || '';
      $('tiendaSlug').value = tienda.slug || '';
      $('campoTiendaSlug').classList.add('oculto');
      $('tiendaWpp').value = tienda.owner_whatsapp || tienda.celular || '';
      $('tiendaPass').value = '';
      $('labelTiendaPass').textContent = 'Nueva contraseña (dejar vacío para no cambiar)';
      if (tienda.owner_password) {
        $('txtPassActual').textContent = tienda.owner_password;
        $('boxPassActual').classList.remove('oculto');
      } else {
        $('boxPassActual').classList.add('oculto');
      }
      $('tiendaPlan').value = String(tienda.plan || 1);
      $('tiendaVencimiento').value = tienda.fecha_vencimiento || '';
      $('tiendaColor').value = tienda.color_principal || '#25d366';
      $('tiendaActiva').checked = Number(tienda.activa) === 1;
      $('campoTiendaActiva').classList.remove('oculto');
    } else {
      $('tituloModalTienda').textContent = 'Nueva tienda';
      $('formTienda').reset();
      $('tiendaId').value = '';
      $('campoTiendaSlug').classList.remove('oculto');
      $('boxPassActual').classList.add('oculto');
      $('labelTiendaPass').textContent = 'Contraseña de acceso *';
      $('tiendaPlan').value = '1';
      const venc30 = new Date();
      venc30.setDate(venc30.getDate() + 30);
      $('tiendaVencimiento').value = venc30.toISOString().slice(0, 10);
      $('tiendaColor').value = '#25d366';
      $('tiendaActiva').checked = true;
      $('campoTiendaActiva').classList.add('oculto');
    }
    $('modalTienda').classList.remove('oculto');
  }

  async function cerrarModalPago(limpiarFoto = false) {
    if (limpiarFoto && state.pagoCapturaUrl) {
      const urlToClean = state.pagoCapturaUrl;
      state.pagoCapturaUrl = '';
      fetch('/api/admin/super/pagos/limpiar-foto', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: urlToClean })
      }).catch(() => {});
    }
    $('modalPago').classList.add('oculto');
  }

  async function abrirModalPago(tienda) {
    $('tituloModalPago').textContent = `Registrar pago · ${tienda.nombre}`;
    $('pagoTiendaId').value = tienda.id;
    $('pagoFecha').value = new Date().toISOString().slice(0, 10);
    $('pagoDias').value = 30;
    $('pagoMonto').value = '';
    $('pagoBanco').value = '';
    $('pagoNotas').value = '';
    state.pagoCapturaUrl = '';
    $('pagoCapturaPrev').classList.add('oculto');
    $('pagoCapturaPh').classList.remove('oculto');
    $('pagoHistorialWrap').classList.add('oculto');
    $('modalPago').classList.remove('oculto');

    try {
      const res = await api(`/api/admin/super/pagos?tienda_id=${tienda.id}`);
      if (res.pagos && res.pagos.length) {
        $('pagoHistorialWrap').classList.remove('oculto');
        $('pagoHistorialList').innerHTML = res.pagos.map(pg => `
          <div class="pago-hist-item">
            <div>
              <strong>${fmtMoney(pg.monto)}</strong> · +${pg.dias_sumados || (pg.meses_cubiertos * 30)} días
              <div class="etiqueta-suave">${esc(pg.fecha_pago)}${pg.banco ? ' · ' + esc(pg.banco) : ''}${pg.notas ? ' · ' + esc(pg.notas) : ''}</div>
            </div>
            <div style="display:flex;align-items:center;gap:6px;">
              ${pg.captura_url ? `<a href="${esc(pg.captura_url)}" target="_blank" rel="noopener" class="btn-secundario btn-compacto" style="text-decoration:none;">Ver foto</a>` : ''}
              <button type="button" class="btn-ico-fila btn-del-pago" data-pid="${esc(pg.id)}" title="Eliminar pago">${SVG_TRASH}</button>
            </div>
          </div>
        `).join('');
      }
    } catch {}
  }

  function mostrarGuiaInstalar() {
    if (state.deferredPrompt) {
      state.deferredPrompt.prompt();
      state.deferredPrompt.userChoice.finally(() => { state.deferredPrompt = null; });
      return;
    }
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
    $('contenidoInstalarPwa').innerHTML = isIOS
      ? `<p class="texto-suave">Para instalar con el logo de tu tienda en <strong>iPhone / iPad</strong>:</p>
         <ol style="margin:0;padding-left:20px;font-size:14px;display:flex;flex-direction:column;gap:8px;">
           <li>Tocá el botón <strong>Compartir</strong> abajo en Safari.</li>
           <li>Elegí <strong>"Agregar a pantalla de inicio"</strong>.</li>
           <li>Tocá <strong>Agregar</strong> arriba a la derecha.</li>
         </ol>`
      : `<p class="texto-suave">Para instalar con el logo de tu tienda en <strong>Android o PC</strong>:</p>
         <ol style="margin:0;padding-left:20px;font-size:14px;display:flex;flex-direction:column;gap:8px;">
           <li>Tocá los <strong>3 puntitos (⋮)</strong> arriba a la derecha en Chrome.</li>
           <li>Elegí <strong>"Instalar aplicación"</strong> o <strong>"Agregar a la pantalla principal"</strong>.</li>
         </ol>`;
    $('modalInstalarPwa').classList.remove('oculto');
  }

  // --- EVENTOS ---
  function bindEvents() {
    window.addEventListener('online', () => $('bannerOffline').classList.add('oculto'));
    window.addEventListener('offline', () => $('bannerOffline').classList.remove('oculto'));
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      state.deferredPrompt = e;
      $('btnInstalarLogin').classList.remove('oculto');
    });

    $('btnToggleLoginPass').addEventListener('click', () => {
      const inp = $('loginPassword');
      inp.type = inp.type === 'password' ? 'text' : 'password';
    });

    $('formLogin').addEventListener('submit', async (e) => {
      e.preventDefault();
      $('loginError').classList.add('oculto');
      $('btnLogin').disabled = true;
      try {
        await api('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ whatsapp: $('loginWhatsapp').value, password: $('loginPassword').value })
        });
        mostrarSplash();
        const parts = location.pathname.split('/').filter(Boolean);
        const slugUrl = (parts[0] === 'admin' && parts[1]) ? parts[1] : null;
        await cargarBootstrap(null, slugUrl);
      } catch (err) {
        $('loginError').textContent = err.message;
        $('loginError').classList.remove('oculto');
      } finally { $('btnLogin').disabled = false; }
    });

    $('btnAbrirOlvide').addEventListener('click', () => {
      $('olvideNoEncontrado').classList.add('oculto');
      $('olvideWhatsapp').value = $('loginWhatsapp').value;
      $('modalOlvide').classList.remove('oculto');
    });
    $('btnCerrarOlvide').addEventListener('click', () => $('modalOlvide').classList.add('oculto'));
    $('formOlvide').addEventListener('submit', async (e) => {
      e.preventDefault();
      const wpp = $('olvideWhatsapp').value.trim();
      if (!wpp) return;
      try {
        const res = await api('/api/auth/check-whatsapp', { method: 'POST', body: JSON.stringify({ whatsapp: wpp }) });
        if (res.exists) {
          const txt = `Hola! Olvidé la contraseña de mi tienda ${res.tienda_nombre || ''} (WhatsApp: ${wpp}). ¿Me ayudas a reiniciarla?`;
          const waUrl = `https://wa.me/50581536640?text=${encodeURIComponent(txt)}`;
          $('modalOlvide').classList.add('oculto');
          const win = window.open(waUrl, '_blank');
          if (!win || win.closed) window.location.href = waUrl;
        } else { $('olvideNoEncontrado').classList.remove('oculto'); }
      } catch { $('olvideNoEncontrado').classList.remove('oculto'); }
    });

    $('btnMenu').addEventListener('click', abrirDrawer);
    $('btnCerrarDrawer').addEventListener('click', cerrarDrawer);
    $('drawerOverlay').addEventListener('click', (e) => { if (e.target === $('drawerOverlay')) cerrarDrawer(); });

    $('btnRepararCatalogo').addEventListener('click', async () => {
      toast('Reparando catálogo…');
      try {
        if ('caches' in window) {
          const keys = await caches.keys();
          await Promise.all(keys.map(k => caches.delete(k)));
        }
        if ('serviceWorker' in navigator) {
          const regs = await navigator.serviceWorker.getRegistrations();
          await Promise.all(regs.map(r => r.update().catch(() => {})));
        }
        await api('/api/admin/reparar', { method: 'POST', body: JSON.stringify({ tienda_id: state.tienda?.id }) });
        await cargarBootstrap();
        await verificarSaludTienda();
        toast('Catálogo verificado y reparado');
      } catch (err) { toast(err.message); }
    });

    document.querySelectorAll('.drawer-item[data-seccion], .bottom-nav-btn[data-seccion]').forEach(btn => {
      btn.addEventListener('click', () => cambiarSeccion(btn.dataset.seccion));
    });

    $('drawerSelectorTienda').addEventListener('change', async (e) => {
      state.activeTiendaId = Number(e.target.value);
      cerrarDrawer();
      await cargarBootstrap(state.activeTiendaId);
      toast(`Tienda activa: ${state.tienda?.nombre}`);
    });

    $('btnCopiarEnlaceDrawer').addEventListener('click', async () => {
      const link = `${location.origin}/${state.tienda?.slug || ''}`;
      try { await navigator.clipboard.writeText(link); toast('Enlace copiado'); }
      catch { toast(link); }
    });

    $('btnRefrescar').addEventListener('click', async () => {
      toast('Actualizando…');
      await cargarBootstrap();
      if (state.seccion === 'movimientos' || state.seccion === 'finanzas') await cargarMovimientosYFinanzas();
      toast('Actualizado');
    });

    $('btnToggleBuscar').addEventListener('click', () => {
      $('wrapBuscador').classList.toggle('oculto');
      if (!$('wrapBuscador').classList.contains('oculto')) $('inputBuscar').focus();
    });
    $('inputBuscar').addEventListener('input', () => {
      $('btnLimpiarBuscar').classList.toggle('oculto', !$('inputBuscar').value);
      pintarListaProductos();
    });
    $('btnLimpiarBuscar').addEventListener('click', () => {
      $('inputBuscar').value = '';
      $('btnLimpiarBuscar').classList.add('oculto');
      pintarListaProductos();
    });
    $('selectFiltroCategoria').addEventListener('change', pintarListaProductos);

    // Selección múltiple -> Papelera directa sin confirmación
    $('btnToggleSeleccion').addEventListener('click', () => {
      state.seleccionActiva = !state.seleccionActiva;
      state.seleccionados.clear();
      $('barraSeleccion').classList.toggle('oculto', !state.seleccionActiva);
      actualizarBarraSeleccion();
      pintarListaProductos();
    });
    $('btnCancelarSeleccion').addEventListener('click', cancelarSeleccion);
    $('btnBorrarSeleccion').addEventListener('click', async () => {
      if (!state.seleccionados.size) return;
      const btn = $('btnBorrarSeleccion');
      if (btn.disabled) return;
      btn.disabled = true;
      const grupos = agruparProductos(state.productos);
      const ids = [];
      grupos.forEach(g => { if (state.seleccionados.has(g.nombre)) ids.push(...g.ids); });
      try {
        await api('/api/admin/productos/bulk-delete', {
          method: 'POST',
          body: JSON.stringify({ tienda_id: state.tienda.id, ids })
        });
        cancelarSeleccion();
        await cargarBootstrap();
        toast('Enviados a la papelera');
      } catch (err) { toast(err.message); }
      finally { btn.disabled = false; }
    });

    // Acciones en lista de productos (orden ↑/↓, ojito, basurero SIN confirmación, editar)
    $('listaProductos').addEventListener('click', async (e) => {
      const btnOrden = e.target.closest('.btn-orden-up, .btn-orden-down');
      if (btnOrden) {
        if (btnOrden.disabled || state.reordenando) return;
        const visibles = obtenerGruposFiltrados();
        const idx = visibles.findIndex(x => x.nombre === btnOrden.dataset.grupo);
        const dir = btnOrden.classList.contains('btn-orden-up') ? -1 : 1;
        const targetIdx = idx + dir;
        if (idx === -1 || targetIdx < 0 || targetIdx >= visibles.length) return;

        const gActual = visibles[idx];
        const gVecino = visibles[targetIdx];
        state.reordenando = true;
        pintarListaProductos();
        try {
          const data = await api('/api/admin/productos/reordenar', {
            method: 'POST',
            body: JSON.stringify({
              tienda_id: state.tienda.id,
              ids_a: gActual.ids,
              ids_b: gVecino.ids
            })
          });
          if (data?.orden) {
            state.productos.forEach(p => {
              if (data.orden[p.id] !== undefined) p.orden = data.orden[p.id];
            });
            state.productos.sort((a, b) => Number(b.orden || 0) - Number(a.orden || 0));
          }
        } catch (err) {
          toast(err.message);
        } finally {
          state.reordenando = false;
          pintarListaProductos();
        }
        return;
      }
      const grupos = agruparProductos(state.productos);
      const chk = e.target.closest('.prod-check');
      if (chk) {
        if (chk.checked) state.seleccionados.add(chk.dataset.grupo);
        else state.seleccionados.delete(chk.dataset.grupo);
        actualizarBarraSeleccion();
        return;
      }
      const btnVis = e.target.closest('.btn-toggle-vis');
      if (btnVis) {
        if (btnVis.disabled) return;
        const g = grupos.find(x => x.nombre === btnVis.dataset.grupo);
        if (!g) return;
        btnVis.disabled = true;
        const nuevoVis = Number(btnVis.dataset.vis) === 1 ? 0 : 1;
        try {
          await api('/api/admin/productos/grupo-visible', {
            method: 'PUT',
            body: JSON.stringify({ tienda_id: state.tienda.id, ids: g.ids, visible: nuevoVis })
          });
          g.rows.forEach(r => { r.visible = nuevoVis; });
          pintarListaProductos();
          toast(nuevoVis ? 'Visible en catálogo' : 'Ocultado del catálogo');
        } catch (err) { toast(err.message); }
        finally { btnVis.disabled = false; }
        return;
      }
      const btnEdit = e.target.closest('.btn-edit-prod');
      if (btnEdit) {
        const g = grupos.find(x => x.nombre === btnEdit.dataset.grupo);
        if (g) abrirModalProducto(g);
        return;
      }
      const btnDel = e.target.closest('.btn-del-prod');
      if (btnDel) {
        if (btnDel.disabled) return;
        const g = grupos.find(x => x.nombre === btnDel.dataset.grupo);
        if (!g) return;
        btnDel.disabled = true;
        try {
          await api('/api/admin/productos/bulk-delete', {
            method: 'POST',
            body: JSON.stringify({ tienda_id: state.tienda.id, ids: g.ids })
          });
          await cargarBootstrap();
          toast('Enviado a la papelera');
        } catch (err) { toast(err.message); }
        finally { btnDel.disabled = false; }
      }
    });

    // Papelera
    $('listaPapelera').addEventListener('click', async (e) => {
      const btnRest = e.target.closest('.btn-restaurar-prod');
      if (btnRest) {
        if (btnRest.disabled) return;
        btnRest.disabled = true;
        try {
          await api(`/api/admin/productos/${encodeURIComponent(btnRest.dataset.id)}/restaurar`, {
            method: 'POST',
            body: JSON.stringify({ tienda_id: state.tienda.id })
          });
          await cargarBootstrap();
          toast('Producto restaurado');
        } catch (err) { toast(err.message); }
        finally { btnRest.disabled = false; }
        return;
      }
      const btnPerm = e.target.closest('.btn-borrar-perm');
      if (btnPerm) {
        if (btnPerm.disabled) return;
        if (!confirm('¿Eliminar permanentemente este producto y sus fotos?')) return;
        btnPerm.disabled = true;
        try {
          await api(`/api/admin/productos/${encodeURIComponent(btnPerm.dataset.id)}/permanente?tienda_id=${state.tienda.id}`, { method: 'DELETE' });
          await cargarBootstrap();
          toast('Eliminado definitivamente');
        } catch (err) { toast(err.message); }
        finally { btnPerm.disabled = false; }
      }
    });

    // Modal Producto: Categorías + Variantes + Fotos
    $('pickerCategorias').addEventListener('click', (e) => {
      const chip = e.target.closest('.cat-chip[data-cat]');
      if (chip) {
        const cat = chip.dataset.cat;
        renderCategoryPicker($('prodCategoria').value === cat ? '' : cat);
      }
    });

    $('prodTieneVariantes').addEventListener('change', (e) => toggleModoVariantes(e.target.checked));
    $('btnAgregarVariante').addEventListener('click', () => {
      const promoOn = $('prodPromocion').checked;
      const descVal = promoOn ? Number($('prodDescuento').value || 0) : 0;
      state.modalVariantes.push({
        id: '',
        variante: '',
        precio: Number($('prodPrecio').value || 0) || '',
        precio_descuento: descVal,
        _promoOn: promoOn,
        precio_compra: Number($('prodPrecioCompra').value || 0),
        stock: 1,
        descripcion: '',
        imagen_1: '',
        imagen_2: '',
        imagen_3: ''
      });
      renderVariantesModal();
    });

    $('listaVariantesModal').addEventListener('input', (e) => {
      const idx = Number(e.target.dataset.vidx);
      if (isNaN(idx) || !state.modalVariantes[idx]) return;
      if (e.target.classList.contains('v-nombre')) state.modalVariantes[idx].variante = e.target.value;
      if (e.target.classList.contains('v-precio')) state.modalVariantes[idx].precio = Number(e.target.value || 0);
      if (e.target.classList.contains('v-compra')) state.modalVariantes[idx].precio_compra = Number(e.target.value || 0);
      if (e.target.classList.contains('v-stock')) state.modalVariantes[idx].stock = Number(e.target.value || 0);
      if (e.target.classList.contains('v-descuento')) {
        state.modalVariantes[idx].precio_descuento = Number(e.target.value || 0);
        state.modalVariantes[idx]._promoOn = true;
      }
      if (e.target.classList.contains('v-desc')) state.modalVariantes[idx].descripcion = e.target.value;
    });

    $('listaVariantesModal').addEventListener('change', (e) => {
      const idx = Number(e.target.dataset.vidx);
      if (isNaN(idx) || !state.modalVariantes[idx]) return;
      if (e.target.classList.contains('v-promo-on')) {
        const on = e.target.checked;
        state.modalVariantes[idx]._promoOn = on;
        if (on) {
          if (!state.modalVariantes[idx].precio_descuento && state.modalBaseDesc > 0) {
            state.modalVariantes[idx].precio_descuento = state.modalBaseDesc;
          }
        } else {
          state.modalVariantes[idx].precio_descuento = 0;
        }
        renderVariantesModal();
        if (on) {
          const inp = $('listaVariantesModal').querySelector(`.v-descuento[data-vidx="${idx}"]`);
          if (inp) inp.focus();
        }
      }
    });

    $('listaVariantesModal').addEventListener('click', (e) => {
      const delPhoto = e.target.closest('[data-vdelphoto]');
      if (delPhoto) {
        e.stopPropagation();
        const idx = Number(delPhoto.dataset.vdelphoto);
        const slot = Number(delPhoto.dataset.vslot);
        if (state.modalVariantes[idx]) {
          state.modalVariantes[idx][`imagen_${slot + 1}`] = '';
          renderVariantesModal();
        }
        return;
      }
      const del = e.target.closest('[data-vdel]');
      if (del) {
        state.modalVariantes.splice(Number(del.dataset.vdel), 1);
        renderVariantesModal();
        return;
      }
      const photo = e.target.closest('[data-vphoto]');
      if (photo) {
        const idx = Number(photo.dataset.vphoto);
        const slot = Number(photo.dataset.vslot || 0);
        state.varPhotoIndex = idx;
        state.varPhotoSlot = slot;
        if (slot === 0) {
          $('inputFotoVarianteMulti').value = '';
          $('inputFotoVarianteMulti').click();
        } else {
          $('inputFotoVariante').value = '';
          $('inputFotoVariante').click();
        }
      }
    });

    $('inputFotoVarianteMulti').addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []).slice(0, 3);
      if (!files.length) return;
      const v = state.modalVariantes[state.varPhotoIndex];
      if (!v) return;
      setSubiendoFoto(1);
      toast(`Subiendo ${files.length} foto${files.length > 1 ? 's' : ''} de variante…`);
      try {
        for (let i = 0; i < files.length; i++) {
          const url = await subirImagenR2(files[i], 'producto', 900);
          v[`imagen_${i + 1}`] = url;
          renderVariantesModal();
        }
        toast(files.length > 1 ? `${files.length} fotos listas` : 'Foto lista');
      } catch (err) { toast(err.message); }
      finally { setSubiendoFoto(-1); }
    });

    $('inputFotoVariante').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const v = state.modalVariantes[state.varPhotoIndex];
      if (!v) return;
      setSubiendoFoto(1);
      toast('Subiendo foto de variante…');
      try {
        const url = await subirImagenR2(file, 'producto', 900);
        v[`imagen_${(state.varPhotoSlot || 0) + 1}`] = url;
        renderVariantesModal();
        toast('Foto lista');
      } catch (err) { toast(err.message); }
      finally { setSubiendoFoto(-1); }
    });

    $('btnNuevoProducto').addEventListener('click', () => abrirModalProducto(null));
    $('btnCerrarModalX').addEventListener('click', cerrarModalProducto);
    $('btnCancelarModal').addEventListener('click', cerrarModalProducto);

    $('prodPrecio').addEventListener('input', () => {
      const oldBase = state.modalBasePrecio;
      const newBase = Number($('prodPrecio').value || 0);
      state.modalBasePrecio = newBase;
      if ($('prodTieneVariantes').checked && state.modalVariantes.length) {
        let changed = false;
        state.modalVariantes.forEach(v => {
          if (Number(v.precio || 0) === oldBase || !Number(v.precio || 0)) {
            v.precio = newBase;
            changed = true;
          }
        });
        if (changed) renderVariantesModal();
      }
    });

    $('prodPromocion').addEventListener('change', (e) => {
      const oldDesc = state.modalBaseDesc;
      const on = e.target.checked;
      $('campoDescuento').classList.toggle('oculto', !on);
      if (!on) {
        $('prodDescuento').value = '';
        state.modalBaseDesc = 0;
        if ($('prodTieneVariantes').checked && state.modalVariantes.length) {
          state.modalVariantes.forEach(v => {
            if (Number(v.precio_descuento || 0) === oldDesc) {
              v.precio_descuento = 0;
              v._promoOn = false;
            }
          });
          renderVariantesModal();
        }
      } else {
        state.modalBaseDesc = Number($('prodDescuento').value || 0);
      }
    });

    $('prodDescuento').addEventListener('input', () => {
      const oldDesc = state.modalBaseDesc;
      const newDesc = $('prodPromocion').checked ? Number($('prodDescuento').value || 0) : 0;
      state.modalBaseDesc = newDesc;
      if ($('prodTieneVariantes').checked && state.modalVariantes.length) {
        state.modalVariantes.forEach(v => {
          if (Number(v.precio_descuento || 0) === oldDesc || Number(v.precio_descuento || 0) === 0) {
            v.precio_descuento = newDesc;
            v._promoOn = newDesc > 0;
          }
        });
        renderVariantesModal();
      }
    });

    $('gridFotos').addEventListener('click', (e) => {
      const del = e.target.closest('[data-del-slot]');
      if (del) {
        e.stopPropagation();
        state.prodFotos[Number(del.dataset.delSlot)] = '';
        renderGridFotos();
        return;
      }
      const slot = e.target.closest('[data-slot]');
      if (slot) {
        const idx = Number(slot.dataset.slot);
        state.uploadSlotIndex = idx;
        if (idx === 0) {
          $('inputFotoMultiple').value = '';
          $('inputFotoMultiple').click();
        } else {
          $('inputFotoArchivo').value = '';
          $('inputFotoArchivo').click();
        }
      }
    });

    $('inputFotoMultiple').addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []).slice(0, 3);
      if (!files.length) return;
      setSubiendoFoto(1);
      toast(`Subiendo ${files.length} foto${files.length > 1 ? 's' : ''}…`);
      try {
        for (let i = 0; i < files.length; i++) {
          const url = await subirImagenR2(files[i], 'producto', 900);
          state.prodFotos[i] = url;
          renderGridFotos();
        }
        toast(files.length > 1 ? `${files.length} fotos listas` : 'Foto lista');
      } catch (err) { toast(err.message); }
      finally { setSubiendoFoto(-1); }
    });

    $('inputFotoArchivo').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      setSubiendoFoto(1);
      toast('Subiendo foto…');
      try {
        const url = await subirImagenR2(file, 'producto', 900);
        state.prodFotos[state.uploadSlotIndex] = url;
        renderGridFotos();
        toast('Foto lista');
      } catch (err) { toast(err.message); }
      finally { setSubiendoFoto(-1); }
    });

    $('formProducto').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (state.subiendoFotos > 0) {
        toast('Espera a que terminen de subir las fotos…');
        return;
      }
      $('formError').classList.add('oculto');
      $('btnGuardarProducto').disabled = true;
      try {
        const payload = {
          tienda_id: state.tienda.id,
          existing_ids: state.editingGroupIds,
          nombre: $('prodNombre').value.trim(),
          categoria: $('prodCategoria').value.trim(),
          precio: Number($('prodPrecio').value || 0),
          precio_compra: Number($('prodPrecioCompra').value || 0),
          precio_descuento: $('prodPromocion').checked ? Number($('prodDescuento').value || 0) : 0,
          stock: Number($('prodStock').value || 0),
          codigo: $('prodCodigo').value.trim(),
          descripcion: $('prodDescripcion').value.trim(),
          imagen_1: state.prodFotos[0] || '',
          imagen_2: state.prodFotos[1] || '',
          imagen_3: state.prodFotos[2] || '',
          tiene_variantes: $('prodTieneVariantes').checked,
          variantes: state.modalVariantes
        };
        await api('/api/admin/productos/guardar-grupo', { method: 'POST', body: JSON.stringify(payload) });
        cerrarModalProducto();
        await cargarBootstrap();
        toast('Producto guardado');
      } catch (err) {
        $('formError').textContent = err.message;
        $('formError').classList.remove('oculto');
      } finally { $('btnGuardarProducto').disabled = state.subiendoFotos > 0; }
    });

    // Vender / Comprar (al toque)
    $('inputBuscarMov').addEventListener('input', renderListaProdMov);
    $('listaProdMov').addEventListener('click', (e) => {
      const row = e.target.closest('.mov-prod-row');
      if (!row) return;
      const p = state.productos.find(x => x.id === row.dataset.pid);
      if (p) abrirModalMov(p);
    });
    $('btnCerrarModalMov').addEventListener('click', () => $('modalMov').classList.add('oculto'));
    document.querySelectorAll('.mov-toggle-btn').forEach(btn => {
      btn.addEventListener('click', () => setAccionMov(btn.dataset.accion, null, !!$('movEditId').value));
    });
    $('btnMovMenos').addEventListener('click', () => {
      const v = Math.max(1, (parseInt($('movUnidades').value, 10) || 1) - 1);
      $('movUnidades').value = v;
    });
    $('btnMovMas').addEventListener('click', () => {
      const v = (parseInt($('movUnidades').value, 10) || 0) + 1;
      $('movUnidades').value = v;
    });

    $('formMov').addEventListener('submit', async (e) => {
      e.preventDefault();
      $('btnGuardarMov').disabled = true;
      try {
        const editId = $('movEditId').value.trim();
        const payload = {
          tienda_id: state.tienda.id,
          accion: $('movAccion').value,
          fecha: $('movFecha').value,
          producto_id: $('movProdId').value,
          unidades: Number($('movUnidades').value || 1),
          monto_unitario: Number($('movMonto').value || 0),
          notas: $('movNotas').value.trim()
        };
        if (editId) {
          await api(`/api/admin/movimientos/${encodeURIComponent(editId)}`, {
            method: 'PUT',
            body: JSON.stringify(payload)
          });
        } else {
          await api('/api/admin/movimientos', {
            method: 'POST',
            body: JSON.stringify(payload)
          });
        }
        $('modalMov').classList.add('oculto');
        await cargarBootstrap();
        await cargarMovimientosYFinanzas();
        toast(editId ? 'Movimiento actualizado' : 'Guardado y stock actualizado');
      } catch (err) { toast(err.message); }
      finally { $('btnGuardarMov').disabled = false; }
    });

    $('finMes').addEventListener('change', cargarMovimientosYFinanzas);
    if ($('finFiltroLista')) $('finFiltroLista').addEventListener('change', cargarMovimientosYFinanzas);

    const onClickListaMov = async (e) => {
      const btnEdit = e.target.closest('.btn-edit-mov');
      if (btnEdit) {
        const mov = state.movimientos.find(m => m.id === btnEdit.dataset.id);
        if (mov) abrirModalEditarMov(mov);
        return;
      }
      const btnDel = e.target.closest('.btn-del-mov');
      if (!btnDel || btnDel.disabled || !confirm('¿Eliminar este movimiento y revertir el stock?')) return;
      btnDel.disabled = true;
      try {
        await api(`/api/admin/movimientos/${encodeURIComponent(btnDel.dataset.id)}?tienda_id=${state.tienda.id}`, { method: 'DELETE' });
        await cargarBootstrap();
        await cargarMovimientosYFinanzas();
        toast('Movimiento eliminado');
      } catch (err) { toast(err.message); }
      finally { btnDel.disabled = false; }
    };
    if ($('listaMovimientos')) $('listaMovimientos').addEventListener('click', onClickListaMov);
    if ($('listaMovimientosFin')) $('listaMovimientosFin').addEventListener('click', onClickListaMov);

    // Configuración: Categorías CRUD
    $('btnCfgAgregarCat').addEventListener('click', async () => {
      const btn = $('btnCfgAgregarCat');
      if (btn.disabled) return;
      const val = $('cfgNuevaCatInput').value.trim();
      if (!val) return;
      btn.disabled = true;
      try {
        await api('/api/admin/categorias', {
          method: 'POST',
          body: JSON.stringify({ tienda_id: state.tienda.id, accion: 'agregar', nombre: val })
        });
        $('cfgNuevaCatInput').value = '';
        await cargarBootstrap();
        toast('Categoría agregada');
      } catch (err) { toast(err.message); }
      finally { btn.disabled = false; }
    });

    $('cfgListaCats').addEventListener('click', async (e) => {
      const row = e.target.closest('.cat-mgr-row');
      if (!row) return;
      const orig = row.dataset.catOrig;

      if (e.target.closest('.btn-cfg-save-cat')) {
        const nueva = row.querySelector('.cfg-cat-input').value.trim();
        if (!nueva || nueva === orig) return;
        try {
          await api('/api/admin/categorias', {
            method: 'POST',
            body: JSON.stringify({ tienda_id: state.tienda.id, accion: 'renombrar', anterior: orig, nueva })
          });
          await cargarBootstrap();
          toast('Categoría actualizada');
        } catch (err) { toast(err.message); }
        return;
      }
      if (e.target.closest('.btn-cfg-del-cat')) {
        if (!confirm(`¿Eliminar la categoría "${orig}"? (Los productos no se borran, solo quedan sin esa categoría).`)) return;
        try {
          await api('/api/admin/categorias', {
            method: 'POST',
            body: JSON.stringify({ tienda_id: state.tienda.id, accion: 'eliminar', nombre: orig })
          });
          await cargarBootstrap();
          toast('Categoría eliminada');
        } catch (err) { toast(err.message); }
      }
    });

    $('cfgColorPicker').addEventListener('input', (e) => { $('cfgColorHex').value = e.target.value; });
    $('cfgColorHex').addEventListener('input', (e) => {
      if (/^#[0-9a-fA-F]{6}$/.test(e.target.value)) $('cfgColorPicker').value = e.target.value;
    });

    document.querySelectorAll('.asset-box').forEach(box => {
      box.addEventListener('click', () => {
        if (box.dataset.kind === 'splash' && state.user?.rol !== 'superadmin') return;
        state.assetKind = box.dataset.kind;
        $('inputAssetArchivo').value = '';
        $('inputAssetArchivo').click();
      });
    });

    $('inputAssetArchivo').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      toast('Subiendo imagen…');
      try {
        const maxSide = state.assetKind === 'portada' ? 1200 : 512;
        const url = await subirImagenR2(file, state.assetKind, maxSide);
        if (state.assetKind === 'logo') state.tienda.favicon_url = url;
        if (state.assetKind === 'portada') state.tienda.portada_url = url;
        if (state.assetKind === 'splash') state.tienda.splash_url = url;
        await api('/api/admin/config', {
          method: 'PUT',
          body: JSON.stringify({
            tienda_id: state.tienda.id,
            favicon_url: state.tienda.favicon_url,
            portada_url: state.tienda.portada_url,
            splash_url: state.tienda.splash_url
          })
        });
        renderConfigForm();
        aplicarMarca(state.tienda);
        toast('Imagen guardada');
      } catch (err) { toast(err.message); }
    });

    $('formConfig').addEventListener('submit', async (e) => {
      e.preventDefault();
      $('btnGuardarConfig').disabled = true;
      try {
        await api('/api/admin/config', {
          method: 'PUT',
          body: JSON.stringify({
            tienda_id: state.tienda.id,
            nombre: $('cfgNombre').value.trim(),
            celular: $('cfgWhatsapp').value.trim(),
            color_principal: $('cfgColorHex').value.trim() || '#25d366',
            mensaje_base: $('cfgMensaje').value.trim(),
            facebook: $('cfgFacebook').value.trim(),
            instagram: $('cfgInstagram').value.trim(),
            tiktok: $('cfgTiktok').value.trim()
          })
        });
        await cargarBootstrap();
        toast('Configuración guardada');
      } catch (err) { toast(err.message); }
      finally { $('btnGuardarConfig').disabled = false; }
    });

    // Super Admin
    $('btnNuevaTienda').addEventListener('click', () => abrirModalTienda(null));
    $('btnCerrarModalTienda').addEventListener('click', () => $('modalTienda').classList.add('oculto'));
    $('btnCerrarModalPago').addEventListener('click', () => cerrarModalPago(true));
    $('btnDescargarRespaldo').addEventListener('click', () => { window.location.href = '/api/admin/super/respaldo'; });

    $('listaTiendasSuper').addEventListener('click', async (e) => {
      const btnEntrar = e.target.closest('.btn-super-entrar');
      if (btnEntrar) {
        state.activeTiendaId = Number(btnEntrar.dataset.id);
        await cargarBootstrap(state.activeTiendaId);
        cambiarSeccion('catalogo');
        return;
      }
      const btnEdit = e.target.closest('.btn-super-editar');
      if (btnEdit) {
        const t = state.tiendasSuper.find(x => x.id === Number(btnEdit.dataset.id));
        if (t) abrirModalTienda(t);
        return;
      }
      const btnPago = e.target.closest('.btn-super-pago');
      if (btnPago) {
        const t = state.tiendasSuper.find(x => x.id === Number(btnPago.dataset.id));
        if (t) abrirModalPago(t);
        return;
      }
      const btnResp = e.target.closest('.btn-super-respaldo');
      if (btnResp) {
        window.location.href = `/api/admin/super/respaldo?tienda_id=${encodeURIComponent(btnResp.dataset.id)}`;
      }
    });

    $('formTienda').addEventListener('submit', async (e) => {
      e.preventDefault();
      $('tiendaError').classList.add('oculto');
      $('btnGuardarTienda').disabled = true;
      try {
        const id = $('tiendaId').value;
        const payload = {
          nombre: $('tiendaNombre').value.trim(),
          slug: $('tiendaSlug').value.trim().toLowerCase(),
          whatsapp: $('tiendaWpp').value.trim(),
          password: $('tiendaPass').value.trim(),
          plan: Number($('tiendaPlan').value),
          fecha_vencimiento: $('tiendaVencimiento').value,
          color_principal: $('tiendaColor').value,
          activa: $('tiendaActiva').checked ? 1 : 0
        };
        if (id) {
          await api(`/api/admin/super/tiendas/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
        } else {
          await api('/api/admin/super/tiendas', { method: 'POST', body: JSON.stringify(payload) });
        }
        $('modalTienda').classList.add('oculto');
        await cargarBootstrap();
        toast(id ? 'Tienda actualizada' : 'Tienda creada');
      } catch (err) {
        $('tiendaError').textContent = err.message;
        $('tiendaError').classList.remove('oculto');
      } finally { $('btnGuardarTienda').disabled = false; }
    });

    // Comprobante de pago en R2 (aparte del cupo del cliente)
    $('pagoCapturaBox').addEventListener('click', () => {
      $('inputPagoCaptura').value = '';
      $('inputPagoCaptura').click();
    });
    $('inputPagoCaptura').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      $('btnGuardarPago').disabled = true;
      toast('Subiendo comprobante…');
      try {
        const prevUrl = state.pagoCapturaUrl;
        const tid = Number($('pagoTiendaId').value);
        const url = await subirImagenR2(file, 'pago', 1000, tid);
        state.pagoCapturaUrl = url;
        $('pagoCapturaPrev').src = url;
        $('pagoCapturaPrev').classList.remove('oculto');
        $('pagoCapturaPh').classList.add('oculto');
        if (prevUrl) {
          fetch('/api/admin/super/pagos/limpiar-foto', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url: prevUrl })
          }).catch(() => {});
        }
        toast('Comprobante listo');
      } catch (err) { toast(err.message); }
      finally { $('btnGuardarPago').disabled = false; }
    });

    $('pagoHistorialList').addEventListener('click', async (e) => {
      const btn = e.target.closest('.btn-del-pago');
      if (!btn || btn.disabled || !confirm('¿Eliminar este registro de pago? (Si hace falta, ajusta la fecha de vencimiento en Editar tienda).')) return;
      btn.disabled = true;
      try {
        await api(`/api/admin/super/pagos/${encodeURIComponent(btn.dataset.pid)}`, { method: 'DELETE' });
        const t = state.tiendasSuper.find(x => x.id === Number($('pagoTiendaId').value));
        if (t) await abrirModalPago(t);
        toast('Pago eliminado');
      } catch (err) { toast(err.message); }
      finally { btn.disabled = false; }
    });

    $('formPago').addEventListener('submit', async (e) => {
      e.preventDefault();
      $('btnGuardarPago').disabled = true;
      try {
        await api('/api/admin/super/pagos', {
          method: 'POST',
          body: JSON.stringify({
            tienda_id: Number($('pagoTiendaId').value),
            fecha_pago: $('pagoFecha').value,
            dias_sumados: Number($('pagoDias').value || 30),
            monto: Number($('pagoMonto').value || 0),
            banco: $('pagoBanco').value.trim(),
            notas: $('pagoNotas').value.trim(),
            captura_url: state.pagoCapturaUrl
          })
        });
        state.pagoCapturaUrl = '';
        cerrarModalPago(false);
        await cargarBootstrap();
        toast('Pago guardado y días sumados');
      } catch (err) { toast(err.message); }
      finally { $('btnGuardarPago').disabled = false; }
    });

    $('btnInstalarLogin').addEventListener('click', mostrarGuiaInstalar);
    $('btnInstalarDrawer').addEventListener('click', () => { cerrarDrawer(); mostrarGuiaInstalar(); });
    $('btnCerrarInstalarPwa').addEventListener('click', () => $('modalInstalarPwa').classList.add('oculto'));

    $('btnCerrarSesion').addEventListener('click', async () => {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
      state.user = null;
      cerrarDrawer();
      mostrarLogin();
      toast('Sesión cerrada');
    });
  }

  async function init() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/admin/sw.js').catch(() => {});
    }
    bindEvents();

    const parts = location.pathname.split('/').filter(Boolean);
    const slugUrl = (parts[0] === 'admin' && parts[1]) ? parts[1] : null;
    if (slugUrl) {
      try {
        const res = await fetch(`/api/tienda/${encodeURIComponent(slugUrl)}?ping=1`);
        const d = await res.json();
        if (d.tienda) {
          aplicarMarca({
            slug: d.tienda.slug,
            color_principal: d.tienda.color_principal,
            favicon_url: d.tienda.favicon,
            portada_url: d.tienda.portada
          });
          $('loginTitulo').textContent = d.tienda.nombre_tienda;
        }
      } catch {}
    }

    try {
      await cargarBootstrap(null, slugUrl);
    } catch {
      mostrarLogin();
    }
  }

  init();
})();
