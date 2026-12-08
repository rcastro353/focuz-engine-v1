// TiendaNic Engine v6.0 - Cloudflare D1 + R2 WebP + soporte de planes (sin CSV/PapaParse)

window.allProd = [];
window.carrito = [];
window.config = {};
window.catAct = "Todas";
window.prodIndex = {};
window.groupedByName = {};

// --- UTILIDADES ---
window.parsePrecioFocuz = function(val) {
    if (val === undefined || val === null || val === "") return 0;
    let limpio = String(val).replace(/[^\d.]/g, '');
    return parseFloat(limpio) || 0;
};

window.normalizarWhatsApp = function(val) {
    const digits = String(val || "").replace(/\D/g, '');
    if (digits.length === 8) return `505${digits}`;
    return digits;
};

window.escapeHtml = function(str) {
    return String(str ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
};

window.escapeJsStr = function(str) {
    return String(str ?? "")
        .replace(/\\/g, "\\\\")
        .replace(/'/g, "\\'")
        .replace(/"/g, "&quot;")
        .replace(/\n/g, "\\n");
};

window.usaControlStock = function() {
    return Number(window.config.plan || 1) >= 2;
};

window.normalizarHex = function(hex) {
    if (!hex) return null;
    hex = String(hex).trim().replace('#', '');
    if (hex.length === 3) {
        hex = hex.split('').map(c => c + c).join('');
    }
    if (!/^[0-9a-fA-F]{6}$/.test(hex)) return null;
    return `#${hex}`;
};

window.esColorClaro = function(hex) {
    const limpio = window.normalizarHex(hex);
    if (!limpio) return false;

    const h = limpio.replace('#', '');
    const r = parseInt(h.substring(0, 2), 16);
    const g = parseInt(h.substring(2, 4), 16);
    const b = parseInt(h.substring(4, 6), 16);

    const luminancia = (0.299 * r) + (0.587 * g) + (0.114 * b);
    return luminancia > 186;
};

window.formatearMoneda = function(valor) {
    const moneda = window.config.moneda || "C$";
    const num = Number(valor || 0);
    const texto = Number.isInteger(num) ? String(num) : num.toFixed(2);
    return `${moneda} ${texto}`;
};

window.getProdById = function(id) {
    return window.prodIndex[String(id)] || null;
};

window.getStockDisponibleProducto = function(id) {
    if (!window.usaControlStock()) return 999999;
    const p = window.getProdById(id);
    if (!p) return 0;
    return Number(p._stock || 0);
};

window.getCantidadEnCarrito = function(id) {
    const item = window.carrito.find(i => String(i.id) === String(id));
    return item ? Number(item.cant || 0) : 0;
};

window.puedeAgregarMas = function(id) {
    if (!window.usaControlStock()) return true;
    const stock = window.getStockDisponibleProducto(id);
    const cantidad = window.getCantidadEnCarrito(id);
    return cantidad < stock;
};

window.getCodigoProducto = function(p) {
    return String(p?.codigo || "").trim();
};

window.getNombreVariante = function(p) {
    return String(p?.variante || "").trim();
};

window.esVarianteTextoVacio = function(texto) {
    const t = String(texto || "").trim().toLowerCase();
    return t === "" || t === "único" || t === "unico";
};

window.tieneVariantesReales = function(variants) {
    return variants.some(v => !window.esVarianteTextoVacio(window.getNombreVariante(v)));
};

window.esFilaPadreVisual = function(p, variants) {
    if (!variants || variants.length <= 1) return false;
    if (!window.tieneVariantesReales(variants)) return false;
    return window.esVarianteTextoVacio(window.getNombreVariante(p));
};

window.getPadreVisual = function(variants) {
    if (!variants || !variants.length) return null;
    const padreVisual = variants.find(v => window.esFilaPadreVisual(v, variants));
    return padreVisual || variants[0];
};

window.getVariantesComprables = function(variants) {
    if (!variants || !variants.length) return [];
    if (!window.tieneVariantesReales(variants)) return variants;
    return variants.filter(v => !window.esFilaPadreVisual(v, variants));
};

window.getStockTotalComprable = function(variants) {
    if (!window.usaControlStock()) return 999999;
    const comprables = window.getVariantesComprables(variants);
    return comprables.reduce((acc, v) => acc + Number(v._stock || 0), 0);
};

window.esProductoConOpciones = function(variants) {
    return Array.isArray(variants) && variants.length > 1;
};

window.getEtiquetaVarianteCompra = function(p) {
    const variante = window.getNombreVariante(p);
    return window.esVarianteTextoVacio(variante) ? "" : variante;
};

window.getFotosProducto = function(p) {
    return [p?.imagen_1, p?.imagen_2, p?.imagen_3]
        .filter(f => f && String(f).trim() !== "");
};

window.seleccionarThumb = function(el, url) {
    const imgMain = document.getElementById('det-img-main');
    if (imgMain) imgMain.src = url;
    document.querySelectorAll('#det-thumbs .thumb-img').forEach(t => t.classList.remove('active'));
    if (el) el.classList.add('active');
};

window.renderThumbs = function(fotos) {
    const thumbs = document.getElementById('det-thumbs');
    if (!thumbs) return;
    const lista = fotos || [];
    if (lista.length <= 1) {
        thumbs.innerHTML = '';
        return;
    }
    thumbs.innerHTML = lista.map((f, idx) =>
        `<img src="${window.escapeHtml(f)}" class="thumb-img ${idx === 0 ? 'active' : ''}" loading="lazy" decoding="async" onclick="window.seleccionarThumb(this, '${window.escapeJsStr(f)}')">`
    ).join('');
};

window.renderDetalleVisual = function(p, options = {}) {
    const fotos = window.getFotosProducto(p);
    const imgMain = document.getElementById('det-img-main');
    const codeEl = document.getElementById('det-code');
    const priceEl = document.getElementById('det-price');
    const descEl = document.getElementById('det-desc');

    if (imgMain) {
        imgMain.src = fotos[0] || '';
    }

    window.renderThumbs(fotos);

    if (codeEl) {
        const codigo = window.getCodigoProducto(p);
        codeEl.innerText = options.ocultarCodigo ? "" : (codigo ? `COD: ${codigo}` : "");
    }

    if (priceEl) {
        if (options.ocultarPrecio) {
            priceEl.innerHTML = "";
        } else if (Number(p?._precioDescuento || 0) > 0 && Number(p?._precioDescuento) < Number(p?._precioNormal || 0)) {
            priceEl.innerHTML = `<span class="precio-anterior">${window.formatearMoneda(p._precioNormal)}</span>${window.formatearMoneda(p._precioFinal)}`;
        } else {
            priceEl.innerText = window.formatearMoneda(Number(p?._precioFinal || 0));
        }
    }

    if (descEl) {
        descEl.innerText = p?.descripcion || "Sin descripción.";
    }
};

window.normGroupKey = function(nombre) {
    return String(nombre || "").trim().toLowerCase();
};

window.getEtiquetaGrupo = function(variants, padre) {
    const comprables = window.getVariantesComprables(variants);
    let maxPct = 0;
    const candidatos = padre ? [padre, ...comprables] : comprables;
    for (const r of candidatos) {
        const p = Number(r?._precioNormal || 0);
        const d = Number(r?._precioDescuento || 0);
        if (p > 0 && d > 0 && d < p) {
            const pct = Math.round(((p - d) / p) * 100);
            if (pct > maxPct) maxPct = pct;
        }
    }
    return maxPct > 0 ? `${maxPct}% MENOS` : (padre?.etiqueta || "");
};

window.rebuildIndexes = function() {
    window.prodIndex = {};
    window.groupedByName = {};

    window.allProd.forEach(p => {
        window.prodIndex[String(p.id)] = p;
        const key = window.normGroupKey(p.nombre);
        if (!window.groupedByName[key]) {
            window.groupedByName[key] = [];
        }
        window.groupedByName[key].push(p);
    });
};

// --- INIT ---
window.initFocuz = function(tienda, productosRows) {
    window.config = tienda || {};

    const nombreTienda = window.config.nombre_tienda || "Catálogo Digital";
    const colorPrincipal = window.config.color_principal || "#4E0E86";

    document.documentElement.style.setProperty('--p-color', colorPrincipal);
    document.documentElement.style.setProperty(
        '--text-on-primary',
        window.esColorClaro(colorPrincipal) ? '#000000' : '#ffffff'
    );
    document.title = nombreTienda;

    const waFloatBtn = document.getElementById('wa-float-btn');
    if (waFloatBtn) {
        const num = window.normalizarWhatsApp(window.config.celular || "");
        if (num) {
            const msg = window.config.mensaje_base || "¡Hola! Tengo una consulta.";
            waFloatBtn.href = `https://wa.me/${num}?text=${encodeURIComponent(msg)}`;
            waFloatBtn.classList.remove('d-none');
        } else {
            waFloatBtn.classList.add('d-none');
        }
    }
    if (document.getElementById('brand-name')) {
        document.getElementById('brand-name').innerText = nombreTienda;
    }
    if (document.getElementById('dinamic-title')) {
        document.getElementById('dinamic-title').innerText = nombreTienda;
    }
    const SVG_STORE = `<svg viewBox="0 0 24 24" width="48" height="48" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="opacity:.9" aria-hidden="true"><path d="M3 9l1.5-5h15L21 9"/><path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"/><path d="M5 12v8h14v-8"/><path d="M10 20v-5h4v5"/></svg>`;
    const SVG_FB = `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13.5 21v-7.5h2.5l.4-3h-2.9V8.6c0-.9.3-1.5 1.5-1.5h1.5V4.4c-.3 0-1.2-.1-2.3-.1-2.3 0-3.8 1.4-3.8 3.9v2.3H8v3h2.4V21h3.1Z"/></svg>`;
    const SVG_IG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/></svg>`;
    const SVG_TT = `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M16.6 5.8A4.8 4.8 0 0 1 15.2 2h-3v13.2a2.6 2.6 0 1 1-1.8-2.5V9.6a5.6 5.6 0 1 0 4.8 5.6V8.5a7.8 7.8 0 0 0 4.6 1.5V7a4.9 4.9 0 0 1-3.2-1.2Z"/></svg>`;

    const heroEl = document.getElementById('hero');
    if (heroEl) {
        if (window.config.portada) {
            heroEl.style.backgroundImage = `url('${window.config.portada}')`;
            heroEl.innerHTML = '';
        } else if (window.config.slug !== 'vista-previa') {
            heroEl.style.backgroundImage = `linear-gradient(135deg, ${colorPrincipal}, ${colorPrincipal}bb)`;
            heroEl.innerHTML = window.config.favicon
                ? `<div class="hero-fallback-wrap"><img src="${window.escapeHtml(window.config.favicon)}" class="hero-fallback-logo" alt="${window.escapeHtml(nombreTienda)}"></div>`
                : `<div class="hero-fallback-wrap"><div class="text-center" style="color:var(--text-on-primary)">${SVG_STORE}</div></div>`;
        }
    }
    if (document.getElementById('favicon') && window.config.favicon) {
        document.getElementById('favicon').href = window.config.favicon;
    }

    const safeSocial = (raw, net) => {
        let v = String(raw || '').trim();
        if (!v || /^(javascript|data|vbscript|file):/i.test(v)) return '';
        if (v.startsWith('@')) {
            const h = v.slice(1).replace(/[^a-zA-Z0-9._-]/g, '');
            if (!h) return '';
            if (net === 'instagram') return `https://instagram.com/${h}`;
            if (net === 'tiktok') return `https://tiktok.com/@${h}`;
            if (net === 'facebook') return `https://facebook.com/${h}`;
            return '';
        }
        if (!/^https?:\/\//i.test(v)) v = `https://${v.replace(/^\/+/, '')}`;
        try {
            const u = new URL(v);
            return (u.protocol === 'https:' || u.protocol === 'http:') ? u.href : '';
        } catch { return ''; }
    };

    const fbUrl = safeSocial(window.config.facebook, 'facebook');
    const igUrl = safeSocial(window.config.instagram, 'instagram');
    const ttUrl = safeSocial(window.config.tiktok, 'tiktok');
    let socHTML = '';
    if (fbUrl) socHTML += `<a href="${window.escapeHtml(fbUrl)}" target="_blank" rel="noopener" aria-label="Facebook">${SVG_FB}</a>`;
    if (igUrl) socHTML += `<a href="${window.escapeHtml(igUrl)}" target="_blank" rel="noopener" aria-label="Instagram">${SVG_IG}</a>`;
    if (ttUrl) socHTML += `<a href="${window.escapeHtml(ttUrl)}" target="_blank" rel="noopener" aria-label="TikTok">${SVG_TT}</a>`;
    if (document.getElementById('socials')) {
        document.getElementById('socials').innerHTML = socHTML;
    }

    window.allProd = (productosRows || [])
        .filter(p => p && p.nombre)
        .map(p => {
            const precioNormal = window.parsePrecioFocuz(p.precio);
            const rawDesc = window.parsePrecioFocuz(p.precio_descuento);
            const precioDescuento = (precioNormal > 0 && rawDesc > 0 && rawDesc < precioNormal) ? rawDesc : 0;
            const precioFinal = precioDescuento > 0 ? precioDescuento : precioNormal;
            const stock = parseInt(p.stock || 0, 10);
            return {
                ...p,
                _precioNormal: precioNormal,
                _precioDescuento: precioDescuento,
                _precioFinal: precioFinal,
                _stock: isNaN(stock) ? 0 : stock
            };
        });

    window.rebuildIndexes();
    window.renderCats();
    window.filtrar();
    window.actualizarCarrito();
};

// --- CATEGORÍAS ---
window.renderCats = function() {
    const tieneOfertas = window.allProd.some(p => p._precioDescuento > 0 && p._precioDescuento < p._precioNormal);

    let cats = ["Todas"];
    if (tieneOfertas) cats.push("Ofertas");

    const catsDb = [...new Set(window.allProd.map(p => p.categoria).filter(Boolean))];
    cats = cats.concat(catsDb);

    const catDiv = document.getElementById('categories');
    if (!catDiv) return;

    catDiv.innerHTML = cats.map(c =>
        `<div class="cat-btn ${c === window.catAct ? 'active' : ''}" data-cat="${window.escapeHtml(c)}" onclick="window.setCat('${window.escapeJsStr(c)}')">${window.escapeHtml(c)}</div>`
    ).join('');
};

window.setCat = function(c) {
    window.catAct = c;

    document.querySelectorAll('.cat-btn').forEach(btn => {
        btn.classList.remove('active');
        if (btn.getAttribute('data-cat') === c) btn.classList.add('active');
    });

    window.filtrar();
};

// --- FILTRO Y RENDER DE PRODUCTOS ---
window.normalizarBusqueda = function(str) {
    return String(str || "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");
};

window.filtrar = function() {
    const searchRaw = document.getElementById('search')
        ? document.getElementById('search').value.trim()
        : "";
    const palabras = window.normalizarBusqueda(searchRaw).split(/\s+/).filter(Boolean);

    const groupKeys = Object.keys(window.groupedByName).filter(key => {
        const rows = window.groupedByName[key];
        const comprables = window.getVariantesComprables(rows);

        let cumpleCat = true;
        if (window.catAct === "Ofertas") {
            cumpleCat = comprables.some(p => p._precioDescuento > 0 && p._precioDescuento < p._precioNormal);
        } else if (window.catAct !== "Todas") {
            cumpleCat = rows.some(p => p.categoria === window.catAct);
        }
        if (!cumpleCat) return false;

        if (!palabras.length) return true;
        const textoGrupo = window.normalizarBusqueda(
            rows.map(p => `${p.nombre || ""} ${p.descripcion || ""} ${p.categoria || ""} ${p.variante || ""} ${p.codigo || ""}`).join(" ")
        );
        return palabras.every(w => textoGrupo.includes(w));
    });

    const productosDiv = document.getElementById('productos');
    if (!productosDiv) return;

    if (!groupKeys.length) {
        productosDiv.innerHTML = `<div class="col-12 text-center py-5 text-muted">No se encontraron productos.</div>`;
        return;
    }

    if (window.usaControlStock()) {
        groupKeys.sort((a, b) => {
            const agotA = window.getStockTotalComprable(window.groupedByName[a]) <= 0 ? 1 : 0;
            const agotB = window.getStockTotalComprable(window.groupedByName[b]) <= 0 ? 1 : 0;
            return agotA - agotB;
        });
    }

    productosDiv.innerHTML = groupKeys.map((key, indice) => {
        const variants = window.groupedByName[key];
        const padre = window.getPadreVisual(variants);
        const nombre = padre?.nombre || variants[0]?.nombre || "";
        const variantesComprables = window.getVariantesComprables(variants);
        const stockTotal = window.getStockTotalComprable(variants);
        const agotado = window.usaControlStock() && stockTotal <= 0;
        const productoConOpciones = window.esProductoConOpciones(variants);
        const esUnico = !productoConOpciones && variantesComprables.length === 1;
        const etiquetaGrupo = window.getEtiquetaGrupo(variants, padre);

        const keyJs = window.escapeJsStr(key);
        const clickImagen = `window.verDetalle('${keyJs}')`;
        const clickBoton = productoConOpciones
            ? `window.verDetalle('${keyJs}')`
            : `window.addAlCarrito('${window.escapeJsStr(variantesComprables[0].id)}')`;

        return `
            <div class="col-6 col-md-4 col-lg-3">
                <div class="p-card h-100 position-relative ${agotado ? 'opacity-75' : ''}">
                    ${etiquetaGrupo ? `<span class="badge bg-danger position-absolute m-2" style="z-index:5">${window.escapeHtml(etiquetaGrupo)}</span>` : ""}
                    <img src="${window.escapeHtml(padre?.imagen_1 || '')}" class="p-img" ${indice < 2 ? 'loading="eager" fetchpriority="high"' : 'loading="lazy" fetchpriority="low"'} decoding="async" onclick="${clickImagen}">
                    <div class="p-3 text-center">
                        <h6 class="fw-bold small text-truncate mb-1">${window.escapeHtml(nombre)}</h6>
                        <p class="text-success fw-bold mb-2">
                            ${productoConOpciones
                                ? 'Ver opciones'
                                : (variantesComprables[0]?._precioDescuento > 0 && variantesComprables[0]?._precioDescuento < variantesComprables[0]?._precioNormal
                                    ? `<span class="precio-anterior">${window.formatearMoneda(variantesComprables[0]._precioNormal)}</span>${window.formatearMoneda(variantesComprables[0]._precioFinal)}`
                                    : window.formatearMoneda(variantesComprables[0]?._precioFinal || 0))}
                        </p>
                        <button
                            class="btn btn-main btn-sm w-100 rounded-pill"
                            ${agotado ? 'disabled' : ''}
                            id="btn-main-${window.escapeHtml(padre.id)}"
                            data-mode="${productoConOpciones ? 'multi' : 'single'}"
                            data-nombre="${window.escapeHtml(key)}"
                            data-id-single="${esUnico ? window.escapeHtml(variantesComprables[0].id) : ''}"
                            onclick="${clickBoton}"
                        >
                            ${agotado ? 'Agotado' : (productoConOpciones ? 'Ver opciones' : '+ Agregar')}
                        </button>
                    </div>
                </div>
            </div>
        `;
    }).join('');
};

// --- DETALLE ---
window.verDetalle = function(nombreOKey) {
    const key = window.normGroupKey(nombreOKey);
    const variants = window.groupedByName[key] || window.groupedByName[nombreOKey] || [];
    if (!variants.length) return;

    const padre = window.getPadreVisual(variants);
    const nombre = padre?.nombre || variants[0]?.nombre || nombreOKey;
    const variantesComprables = window.getVariantesComprables(variants);
    const productoConOpciones = window.esProductoConOpciones(variants);

    document.getElementById('det-name').innerText = nombre;

    if (productoConOpciones) {
        window.renderDetalleVisual(padre, {
            ocultarCodigo: true,
            ocultarPrecio: true
        });
    } else {
        window.renderDetalleVisual(variantesComprables[0], {
            ocultarCodigo: false,
            ocultarPrecio: false
        });
    }

    let htmlSelector = "";

    if (productoConOpciones) {
        htmlSelector = `<select id="variant-select" class="form-select mb-3" onchange="window.updateVariantDetail(this)">
            <option value="" disabled selected>Seleccionar...</option>`;

        variantesComprables.forEach(v => {
            const agotadoVar = window.usaControlStock() && Number(v._stock || 0) <= 0;
            const agotadoTxt = agotadoVar ? " (Agotado)" : "";
            const tieneDescVar = Number(v._precioDescuento || 0) > 0 && Number(v._precioDescuento) < Number(v._precioNormal || 0);
            const precioTxt = tieneDescVar
                ? `${window.formatearMoneda(v._precioFinal)} (antes ${window.formatearMoneda(v._precioNormal)})`
                : window.formatearMoneda(v._precioFinal);
            htmlSelector += `<option value="${window.escapeHtml(v.id)}" ${agotadoVar ? 'disabled' : ''}>
                ${window.escapeHtml(window.getNombreVariante(v))} - ${precioTxt}${agotadoTxt}
            </option>`;
        });

        htmlSelector += `</select>`;
    }

    document.getElementById('det-selector-area').innerHTML = htmlSelector;

    const btn = document.getElementById('det-btn-add');
    if (btn) {
        clearTimeout(btn._listoTimer);
        btn.dataset.flash = '';
        btn.classList.remove('btn-success');
        btn.classList.add('btn-main');
    }

    if (productoConOpciones) {
        btn.setAttribute('data-single-pid', '');
        btn.disabled = true;
        btn.innerText = "SELECCIONA UNA OPCIÓN";
        btn.onclick = null;
    } else {
        const p = variantesComprables[0];
        const agotado = window.usaControlStock() && Number(p._stock || 0) <= 0;
        const puedeAgregar = window.puedeAgregarMas(p.id);

        btn.setAttribute('data-single-pid', String(p.id));
        btn.disabled = agotado || !puedeAgregar;
        btn.innerText = agotado ? "AGOTADO" : (!puedeAgregar ? "LÍMITE ALCANZADO" : "AGREGAR AL CARRITO");
        btn.onclick = () => window.addAlCarrito(p.id);
    }

    bootstrap.Modal.getOrCreateInstance(document.getElementById('detalleModal')).show();
};

window.updateVariantDetail = function(select) {
    const p = window.getProdById(select.value);
    if (!p) return;

    window.renderDetalleVisual(p, {
        ocultarCodigo: false,
        ocultarPrecio: false
    });

    const btn = document.getElementById('det-btn-add');
    clearTimeout(btn._listoTimer);
    btn.dataset.flash = '';
    btn.classList.remove('btn-success');
    btn.classList.add('btn-main');

    const agotado = window.usaControlStock() && Number(p._stock || 0) <= 0;
    const puedeAgregar = window.puedeAgregarMas(p.id);

    btn.disabled = agotado || !puedeAgregar;
    btn.innerText = agotado ? "AGOTADO" : (puedeAgregar ? "AGREGAR AL CARRITO" : "LÍMITE ALCANZADO");
    btn.onclick = () => window.addAlCarrito(p.id);
};

// --- CARRITO ---
window.addAlCarrito = function(id) {
    const p = window.getProdById(id);
    if (!p) return;

    const stock = window.getStockDisponibleProducto(id);
    if (window.usaControlStock() && stock <= 0) return;

    const index = window.carrito.findIndex(item => String(item.id) === String(id));

    if (index > -1) {
        if (window.usaControlStock() && window.carrito[index].cant >= stock) {
            return;
        }
        window.carrito[index].cant += 1;
    } else {
        window.carrito.push({
            id: String(p.id),
            codigo: window.getCodigoProducto(p),
            n: p.nombre,
            v: window.getEtiquetaVarianteCompra(p),
            p: Number(p._precioFinal || 0),
            f: p.imagen_1 || "",
            cant: 1,
            stock: stock
        });
    }

    window.actualizarCarrito();

    const modal = document.getElementById('detalleModal');
    const btnAction = modal && modal.classList.contains('show')
        ? document.getElementById('det-btn-add')
        : document.getElementById(`btn-main-${id}`);

    if (btnAction) {
        clearTimeout(btnAction._listoTimer);
        btnAction.dataset.flash = '1';
        btnAction.innerText = "¡LISTO! ✅";
        btnAction.classList.remove('btn-main');
        btnAction.classList.add('btn-success');

        btnAction._listoTimer = setTimeout(() => {
            btnAction.dataset.flash = '';
            btnAction.classList.remove('btn-success');
            btnAction.classList.add('btn-main');
            window.refrescarBotonesSegunStock();
        }, 700);
    }

    window.refrescarBotonesSegunStock();
};

window.cambiarCant = function(idx, delta) {
    const item = window.carrito[idx];
    if (!item) return;

    const stock = window.getStockDisponibleProducto(item.id);

    if (delta > 0) {
        if (!window.usaControlStock() || item.cant < stock) {
            item.cant += 1;
        }
    } else if (delta < 0) {
        if (item.cant > 1) {
            item.cant -= 1;
        } else {
            window.carrito.splice(idx, 1);
        }
    }

    window.actualizarCarrito();
    window.refrescarBotonesSegunStock();
};

window.actualizarCarrito = function() {
    const cartList = document.getElementById('cart-list');
    if (!cartList) return;

    if (!window.carrito.length) {
        cartList.innerHTML = `<div class="text-center text-muted py-4 small">Tu pedido está vacío.<br>Agregá productos del catálogo para pedir por WhatsApp.</div>`;
    } else {
        cartList.innerHTML = window.carrito.map((i, idx) => {
            const limiteAlcanzado = window.usaControlStock() && Number(i.cant) >= Number(i.stock || 0);

            return `
                <div class="d-flex align-items-center mb-3">
                    <img src="${window.escapeHtml(i.f)}" loading="lazy" decoding="async" style="width:50px;height:50px;object-fit:cover" class="me-3 rounded">
                    <div class="flex-grow-1">
                        <h6 class="mb-0 small">${window.escapeHtml(i.n)}</h6>
                        ${i.v ? `<small class="d-block text-muted">${window.escapeHtml(i.v)}</small>` : ""}
                        <small>${window.formatearMoneda(i.p)} c/u</small>
                    </div>

                    <div class="text-end ms-2">
                        <div class="fw-bold small mb-2">${window.formatearMoneda(i.p * i.cant)}</div>
                        <div class="d-flex align-items-center gap-1 justify-content-end">
                            <button class="btn btn-sm btn-outline-secondary rounded-pill px-2" onclick="window.cambiarCant(${idx}, -1)">−</button>
                            <button class="btn btn-sm text-danger px-2" onclick="window.borrarItem(${idx})" aria-label="Eliminar">
                                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/></svg>
                            </button>
                            <button class="btn btn-sm btn-outline-secondary rounded-pill px-2" onclick="window.cambiarCant(${idx}, 1)" ${limiteAlcanzado ? 'disabled' : ''}>+</button>
                        </div>
                        <div class="small fw-bold mt-1">${i.cant}</div>
                    </div>
                </div>
            `;
        }).join('');
    }

    const total = window.carrito.reduce((s, i) => s + (Number(i.p) * Number(i.cant)), 0);

    const cCount = document.getElementById('c-count');
    const cTotal = document.getElementById('c-total');
    const totalVal = document.getElementById('total-val');

    if (cCount) cCount.innerText = window.carrito.reduce((s, i) => s + Number(i.cant), 0);
    if (cTotal) cTotal.innerText = window.formatearMoneda(total);
    if (totalVal) totalVal.innerText = window.formatearMoneda(total);
};

window.refrescarBotonesSegunStock = function() {
    document.querySelectorAll('[id^="btn-main-"]').forEach(btn => {
        if (btn.dataset.flash === '1') return;
        const mode = btn.getAttribute('data-mode');

        if (mode === 'multi') {
            const nombre = btn.getAttribute('data-nombre');
            const variants = window.groupedByName[nombre] || [];
            const agotado = window.usaControlStock() && window.getStockTotalComprable(variants) <= 0;

            if (agotado) {
                btn.disabled = true;
                btn.innerText = 'Agotado';
            } else {
                btn.disabled = false;
                btn.innerText = 'Ver opciones';
            }
            return;
        }

        const id = btn.getAttribute('data-id-single') || btn.id.replace('btn-main-', '');
        const p = window.getProdById(id);
        if (!p) return;

        const agotado = window.usaControlStock() && Number(p._stock || 0) <= 0;
        const puedeAgregar = window.puedeAgregarMas(id);

        if (agotado) {
            btn.disabled = true;
            btn.innerText = 'Agotado';
        } else if (!puedeAgregar) {
            btn.disabled = true;
            btn.innerText = 'Límite alcanzado';
        } else {
            btn.disabled = false;
            btn.innerText = '+ Agregar';
        }
    });

    const select = document.getElementById('variant-select');
    const btnDet = document.getElementById('det-btn-add');

    if (btnDet && btnDet.dataset.flash !== '1') {
        const pid = (select && select.value) ? select.value : btnDet.getAttribute('data-single-pid');
        if (pid) {
            const p = window.getProdById(pid);
            if (p) {
                const agotado = window.usaControlStock() && Number(p._stock || 0) <= 0;
                const puedeAgregar = window.puedeAgregarMas(p.id);

                btnDet.disabled = agotado || !puedeAgregar;
                btnDet.innerText = agotado ? "AGOTADO" : (puedeAgregar ? "AGREGAR AL CARRITO" : "LÍMITE ALCANZADO");
            }
        }
    }
};

window.borrarItem = function(idx) {
    window.carrito.splice(idx, 1);
    window.actualizarCarrito();
    window.refrescarBotonesSegunStock();
};

window.vaciarCarrito = function() {
    if (!window.carrito.length) return;
    if (confirm("¿Vaciar pedido?")) {
        window.carrito = [];
        window.actualizarCarrito();
        window.refrescarBotonesSegunStock();
    }
};

window.enviarWhatsApp = function() {
    if (!window.carrito.length) {
        alert("Tu pedido está vacío. Agregá al menos un producto primero.");
        return;
    }

    const saludo = window.config.mensaje_base || "Hola! Quiero hacer este pedido:";
    const numero = window.normalizarWhatsApp(window.config.celular || "");
    if (!numero) {
        alert("Esta tienda aún no tiene número de WhatsApp configurado.");
        return;
    }

    let m = `${saludo}\n\n`;

    window.carrito.forEach(i => {
        const codigo = String(i.codigo || "").trim();
        const variante = String(i.v || "").trim();

        const encabezado = codigo
            ? `${codigo} - ${i.n}`
            : `${i.n}`;

        const encabezadoConVariante = variante
            ? `${encabezado} (${variante})`
            : encabezado;

        m += `• ${encabezadoConVariante}\n`;
        m += `x${i.cant} - ${window.formatearMoneda(i.p * i.cant)}\n\n`;
    });

    const total = window.carrito.reduce((s, i) => s + (Number(i.p) * Number(i.cant)), 0);
    m += `*TOTAL: ${window.formatearMoneda(total)}*`;

    const waUrl = `https://wa.me/${numero}?text=${encodeURIComponent(m)}`;
    const isInAppBrowser = /FBAN|FBAV|Instagram|TikTok|BytedanceWebview|Line\//i.test(navigator.userAgent || '');
    if (isInAppBrowser) {
        window.location.href = waUrl;
        return;
    }
    const win = window.open(waUrl, '_blank');
    if (!win || win.closed) {
        window.location.href = waUrl;
    }
};

