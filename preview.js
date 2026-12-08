// Generador de Vista Previa de Tienda (100% local en navegador, 0 consumo en Cloudflare)
(function () {
    const state = {
        logo: "",
        p1: { f1: "", f2: "" },
        p2: { f1: "", f2: "" },
        p3: { f1: "", f2: "" },
        mostrarP3: false
    };

    const COLORES = ["#25d366", "#7FB5B5", "#EFB810", "#E84393", "#4E0E86", "#2D3436", "#0984E3", "#D63031"];

    // Comprime imagen en el navegador para usar mínima memoria RAM en celulares
    function comprimirImagen(file, maxSide = 750) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onerror = () => reject(new Error("No se pudo leer la foto"));
            reader.onload = () => {
                const img = new Image();
                img.onerror = () => reject(new Error("Formato de imagen no soportado"));
                img.onload = () => {
                    let w = img.width;
                    let h = img.height;
                    if (Math.max(w, h) > maxSide) {
                        const ratio = maxSide / Math.max(w, h);
                        w = Math.max(1, Math.round(w * ratio));
                        h = Math.max(1, Math.round(h * ratio));
                    }
                    const canvas = document.createElement("canvas");
                    canvas.width = w;
                    canvas.height = h;
                    const ctx = canvas.getContext("2d");
                    ctx.drawImage(img, 0, 0, w, h);
                    let dataUrl = canvas.toDataURL("image/webp", 0.78);
                    if (!dataUrl.startsWith("data:image/webp")) {
                        ctx.fillStyle = "#ffffff";
                        ctx.fillRect(0, 0, w, h);
                        ctx.drawImage(img, 0, 0, w, h);
                        dataUrl = canvas.toDataURL("image/jpeg", 0.78);
                    }
                    resolve(dataUrl);
                };
                img.src = reader.result;
            };
            reader.readAsDataURL(file);
        });
    }

    function bloqueFoto(idInput, idThumb, label, obligatorio) {
        return `
            <div class="col-6">
                <label class="pv-photo-box d-flex flex-column align-items-center justify-content-center text-center p-2" for="${idInput}">
                    <img id="${idThumb}" class="pv-photo-thumb d-none" alt="Vista previa">
                    <div id="${idThumb}-empty" class="pv-photo-empty">
                        <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" class="mb-1" aria-hidden="true"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>
                        <div class="small fw-semibold">${label}${obligatorio ? ' *' : ''}</div>
                        <div style="font-size:11px;opacity:.7">${obligatorio ? 'Toca para subir' : 'Opcional'}</div>
                    </div>
                </label>
                <input type="file" id="${idInput}" accept="image/*" class="d-none">
            </div>
        `;
    }

    function bloqueProducto(num, obligatorio) {
        const req = obligatorio ? ' <span class="text-danger">*</span>' : ' <span class="text-muted fw-normal">(Opcional)</span>';
        return `
            <div class="card border-0 shadow-sm rounded-4 mb-3 ${obligatorio ? '' : 'd-none'}" id="pv-card-p${num}">
                <div class="card-body p-3 p-md-4">
                    <div class="d-flex justify-content-between align-items-center mb-3">
                        <h6 class="fw-bold mb-0">🛍️ Producto ${num}${req}</h6>
                        ${obligatorio ? '<span class="badge bg-light text-dark border">1 foto obligatoria</span>' : '<button type="button" class="btn btn-sm btn-outline-danger rounded-pill" id="pv-quitar-p3">Quitar</button>'}
                    </div>
                    <div class="row g-2 mb-3">
                        <div class="col-8">
                            <label class="form-label small fw-semibold mb-1">Nombre del producto${obligatorio ? ' *' : ''}</label>
                            <input type="text" id="pv-p${num}-nombre" class="form-control rounded-3" placeholder="Ej: Camisa Oversize">
                        </div>
                        <div class="col-4">
                            <label class="form-label small fw-semibold mb-1">Precio (C$)${obligatorio ? ' *' : ''}</label>
                            <input type="number" id="pv-p${num}-precio" class="form-control rounded-3" placeholder="250" min="0" step="any">
                        </div>
                        <div class="col-6">
                            <label class="form-label small fw-semibold mb-1">Categoría</label>
                            <input type="text" id="pv-p${num}-cat" class="form-control rounded-3" placeholder="Ej: Ropa">
                        </div>
                        <div class="col-6">
                            <label class="form-label small fw-semibold mb-1">Descripción corta</label>
                            <input type="text" id="pv-p${num}-desc" class="form-control rounded-3" placeholder="Ej: Talla única, algodón">
                        </div>
                    </div>
                    <div class="row g-2">
                        ${bloqueFoto(`pv-p${num}-f1`, `pv-p${num}-t1`, "Foto 1", obligatorio)}
                        ${bloqueFoto(`pv-p${num}-f2`, `pv-p${num}-t2`, "Foto 2", false)}
                    </div>
                </div>
            </div>
        `;
    }

    function bindFoto(inputId, thumbId, onSave, maxSide = 750) {
        const input = document.getElementById(inputId);
        const thumb = document.getElementById(thumbId);
        const empty = document.getElementById(`${thumbId}-empty`);
        if (!input) return;

        input.addEventListener("change", async (e) => {
            const file = e.target.files && e.target.files[0];
            if (!file) return;
            try {
                const dataUrl = await comprimirImagen(file, maxSide);
                onSave(dataUrl);
                if (thumb) {
                    thumb.src = dataUrl;
                    thumb.classList.remove("d-none");
                }
                if (empty) empty.classList.add("d-none");
            } catch (err) {
                alert("No se pudo cargar esa imagen. Probá con otra foto.");
            }
        });
    }

    function mostrarAviso(texto) {
        const box = document.getElementById("pv-alert");
        if (!box) return;
        box.textContent = texto;
        box.classList.remove("d-none");
        box.scrollIntoView({ behavior: "smooth", block: "center" });
    }

    function ocultarAviso() {
        const box = document.getElementById("pv-alert");
        if (box) box.classList.add("d-none");
    }

    function renderBuilder() {
        const root = document.getElementById("preview-builder");
        if (!root) return;

        root.innerHTML = `
            <style>
                .pv-wrap { max-width: 640px; margin: 0 auto; padding: 24px 16px 40px; }
                .pv-badge-top { background: #e8faf0; color: #157347; font-size: 12px; font-weight: 700; padding: 6px 14px; border-radius: 50px; display: inline-block; }
                .pv-photo-box { border: 2px dashed #cfd8dc; border-radius: 14px; min-height: 112px; cursor: pointer; background: #fafbfc; overflow: hidden; position: relative; transition: border-color .2s; }
                .pv-photo-box:hover { border-color: #25d366; }
                .pv-photo-thumb { width: 100%; height: 112px; object-fit: cover; border-radius: 12px; }
                .pv-photo-empty { color: #607d8b; }
                .pv-swatch { width: 28px; height: 28px; border-radius: 50%; border: 2px solid #fff; box-shadow: 0 0 0 1px #ccc; cursor: pointer; padding: 0; }
                .pv-swatch.active { box-shadow: 0 0 0 2px #000; transform: scale(1.1); }
                .pv-hero-logo-wrap { display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100%; padding: 16px; }
                .pv-hero-logo { width: 116px; height: 116px; border-radius: 50%; object-fit: cover; border: 4px solid #fff; box-shadow: 0 6px 18px rgba(0,0,0,.18); background: #fff; }
            </style>

            <div class="pv-wrap">
                <div class="text-center mb-4">
                    <span class="pv-badge-top mb-2">✨ Prueba gratis · Sin registro</span>
                    <h2 class="fw-bold mb-1">Crea una vista previa de tu tienda</h2>
                    <p class="text-muted small mb-0">
                        Mira al instante cómo se vería tu catálogo con carrito y pedidos por WhatsApp. No guardamos tus datos.
                    </p>
                </div>

                <div id="pv-alert" class="alert alert-danger rounded-4 small d-none" role="alert"></div>

                <form id="pv-form" novalidate>
                    <div class="card border-0 shadow-sm rounded-4 mb-3">
                        <div class="card-body p-3 p-md-4">
                            <h6 class="fw-bold mb-3">🏪 Datos de tu tienda</h6>
                            <div class="mb-3">
                                <label class="form-label small fw-semibold mb-1">Nombre de tu tienda <span class="text-danger">*</span></label>
                                <input type="text" id="pv-nombre" class="form-control form-control-lg rounded-3" placeholder="Ej: Boutique Luna" required>
                            </div>
                            <div class="mb-3">
                                <label class="form-label small fw-semibold mb-1">Tu WhatsApp / Celular <span class="text-danger">*</span></label>
                                <input type="tel" id="pv-celular" class="form-control form-control-lg rounded-3" placeholder="Ej: 8888 8888" required>
                                <div class="form-text">Se usará para probar el botón de pedido por WhatsApp.</div>
                            </div>

                            <div class="row g-3 align-items-center">
                                <div class="col-6">
                                    <label class="form-label small fw-semibold mb-1">Logo <span class="text-muted fw-normal">(Opcional)</span></label>
                                    <label class="pv-photo-box d-flex flex-column align-items-center justify-content-center text-center p-2" for="pv-logo-input" style="min-height:92px;">
                                        <img id="pv-logo-thumb" class="pv-photo-thumb d-none" style="height:92px;object-fit:contain;" alt="Logo">
                                        <div id="pv-logo-thumb-empty" class="pv-photo-empty">
                                            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" class="mb-1" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>
                                            <div class="small fw-semibold">Subir logo</div>
                                        </div>
                                    </label>
                                    <input type="file" id="pv-logo-input" accept="image/*" class="d-none">
                                </div>
                                <div class="col-6">
                                    <label class="form-label small fw-semibold mb-2">Color principal <span class="text-muted fw-normal">(Opcional)</span></label>
                                    <div class="d-flex flex-wrap gap-2 mb-2" id="pv-swatches">
                                        ${COLORES.map((c, i) => `<button type="button" class="pv-swatch ${i === 0 ? 'active' : ''}" data-color="${c}" style="background:${c}" aria-label="Color ${c}"></button>`).join('')}
                                    </div>
                                    <input type="color" id="pv-color" value="#25d366" class="form-control form-control-color w-100" title="Elegir otro color">
                                </div>
                            </div>
                        </div>
                    </div>

                    ${bloqueProducto(1, true)}
                    ${bloqueProducto(2, true)}

                    <div class="text-center mb-3" id="pv-add-p3-wrap">
                        <button type="button" id="pv-add-p3" class="btn btn-outline-secondary rounded-pill btn-sm px-4">
                            + Agregar 3er producto (opcional)
                        </button>
                    </div>

                    ${bloqueProducto(3, false)}

                    <button type="submit" class="btn btn-success btn-lg w-100 rounded-pill fw-bold py-3 shadow-sm">
                        👀 Ver mi tienda
                    </button>
                </form>
            </div>
        `;

        // Color swatches
        const colorInput = document.getElementById("pv-color");
        document.querySelectorAll(".pv-swatch").forEach(btn => {
            btn.addEventListener("click", () => {
                const c = btn.getAttribute("data-color");
                colorInput.value = c;
                document.querySelectorAll(".pv-swatch").forEach(b => b.classList.remove("active"));
                btn.classList.add("active");
            });
        });
        colorInput.addEventListener("input", () => {
            document.querySelectorAll(".pv-swatch").forEach(b => b.classList.remove("active"));
        });

        // Bind fotos
        bindFoto("pv-logo-input", "pv-logo-thumb", (u) => { state.logo = u; }, 512);
        bindFoto("pv-p1-f1", "pv-p1-t1", (u) => { state.p1.f1 = u; });
        bindFoto("pv-p1-f2", "pv-p1-t2", (u) => { state.p1.f2 = u; });
        bindFoto("pv-p2-f1", "pv-p2-t1", (u) => { state.p2.f1 = u; });
        bindFoto("pv-p2-f2", "pv-p2-t2", (u) => { state.p2.f2 = u; });
        bindFoto("pv-p3-f1", "pv-p3-t1", (u) => { state.p3.f1 = u; });
        bindFoto("pv-p3-f2", "pv-p3-t2", (u) => { state.p3.f2 = u; });

        // Toggle Producto 3
        document.getElementById("pv-add-p3").addEventListener("click", () => {
            state.mostrarP3 = true;
            document.getElementById("pv-card-p3").classList.remove("d-none");
            document.getElementById("pv-add-p3-wrap").classList.add("d-none");
        });
        document.getElementById("pv-quitar-p3").addEventListener("click", () => {
            state.mostrarP3 = false;
            state.p3 = { f1: "", f2: "" };
            ["pv-p3-nombre", "pv-p3-precio", "pv-p3-cat", "pv-p3-desc", "pv-p3-f1", "pv-p3-f2"].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.value = "";
            });
            ["pv-p3-t1", "pv-p3-t2"].forEach(id => {
                const t = document.getElementById(id);
                const e = document.getElementById(`${id}-empty`);
                if (t) { t.src = ""; t.classList.add("d-none"); }
                if (e) e.classList.remove("d-none");
            });
            document.getElementById("pv-card-p3").classList.add("d-none");
            document.getElementById("pv-add-p3-wrap").classList.remove("d-none");
        });

        // Submit -> abrir vista previa real
        document.getElementById("pv-form").addEventListener("submit", (e) => {
            e.preventDefault();
            ocultarAviso();

            const nombre = document.getElementById("pv-nombre").value.trim();
            const celular = document.getElementById("pv-celular").value.trim();
            const color = document.getElementById("pv-color").value || "#25d366";

            if (!nombre) return mostrarAviso("Escribe el nombre de tu tienda.");
            if (celular.replace(/\D/g, "").length < 8) return mostrarAviso("Escribe un número de celular / WhatsApp válido (mínimo 8 dígitos).");

            const leerProd = (num, fotosObj, obligatorio) => {
                const pNom = document.getElementById(`pv-p${num}-nombre`).value.trim();
                const pPre = parseFloat(document.getElementById(`pv-p${num}-precio`).value);
                const pCat = document.getElementById(`pv-p${num}-cat`).value.trim() || "Catálogo";
                const pDesc = document.getElementById(`pv-p${num}-desc`).value.trim();

                if (obligatorio) {
                    if (!pNom) { mostrarAviso(`Escribe el nombre del Producto ${num}.`); return null; }
                    if (isNaN(pPre) || pPre <= 0) { mostrarAviso(`Escribe un precio válido para el Producto ${num}.`); return null; }
                    if (!fotosObj.f1 && !fotosObj.f2) { mostrarAviso(`Sube al menos 1 foto para el Producto ${num}.`); return null; }
                } else {
                    if (!pNom && isNaN(pPre) && !fotosObj.f1 && !fotosObj.f2) return "skip";
                    if (!pNom) { mostrarAviso("Escribe el nombre del Producto 3 o dale a Quitar."); return null; }
                    if (isNaN(pPre) || pPre <= 0) { mostrarAviso("Escribe un precio válido para el Producto 3."); return null; }
                    if (!fotosObj.f1 && !fotosObj.f2) { mostrarAviso("Sube al menos 1 foto para el Producto 3."); return null; }
                }

                return {
                    id: `preview_p${num}`,
                    nombre: pNom,
                    codigo: "",
                    precio: pPre,
                    precio_descuento: 0,
                    categoria: pCat,
                    variante: "",
                    descripcion: pDesc || "Producto disponible para pedido por WhatsApp.",
                    etiqueta: "",
                    stock: 99,
                    imagen_1: fotosObj.f1 || fotosObj.f2,
                    imagen_2: fotosObj.f1 && fotosObj.f2 ? fotosObj.f2 : "",
                    imagen_3: ""
                };
            };

            const prod1 = leerProd(1, state.p1, true);
            if (!prod1) return;
            const prod2 = leerProd(2, state.p2, true);
            if (!prod2) return;

            const productos = [prod1, prod2];
            if (state.mostrarP3) {
                const prod3 = leerProd(3, state.p3, false);
                if (!prod3) return;
                if (prod3 !== "skip") productos.push(prod3);
            }

            const nombresSet = new Set();
            for (const p of productos) {
                const k = p.nombre.trim().toLowerCase();
                if (nombresSet.has(k)) {
                    return mostrarAviso(`Pusiste el mismo nombre "${p.nombre}" en dos productos. Usa un nombre distinto para cada uno.`);
                }
                nombresSet.add(k);
            }

            const tienda = {
                slug: "vista-previa",
                nombre_tienda: nombre,
                celular: celular,
                color_principal: color,
                portada: "",
                favicon: state.logo || "",
                mensaje_base: `Hola ${nombre}! Quiero hacer este pedido:`,
                moneda: "C$",
                facebook: "",
                instagram: "",
                tiktok: "",
                plan: 1
            };

            // Mostrar catálogo real con datos en memoria
            window.carrito = [];
            window.catAct = "Todas";
            const searchEl = document.getElementById("search");
            if (searchEl) searchEl.value = "";

            document.getElementById("preview-builder").classList.add("d-none");
            document.getElementById("store-app").classList.remove("d-none");
            document.getElementById("preview-bar").classList.remove("d-none");

            // Botón "¡Quiero mi tienda!" directo a WhatsApp del Super Admin
            const btnPedir = document.getElementById("pv-btn-pedir");
            if (btnPedir) {
                const txt = `¡Hola! Acabo de probar la vista previa de mi tienda "${nombre}" en tiendanic.pages.dev y quiero activar la mía 🚀`;
                btnPedir.href = `https://wa.me/50581536640?text=${encodeURIComponent(txt)}`;
            }

            // Personalizar hero con color + logo opcional
            const hero = document.getElementById("hero");
            if (hero) {
                hero.style.backgroundImage = `linear-gradient(135deg, ${color}, ${color}bb)`;
                hero.innerHTML = state.logo
                    ? `<div class="pv-hero-logo-wrap"><img src="${state.logo}" class="pv-hero-logo" alt="Logo"></div>`
                    : `<div class="pv-hero-logo-wrap"><div class="text-center" style="color:var(--text-on-primary)"><svg viewBox="0 0 24 24" width="48" height="48" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="opacity:.9" aria-hidden="true"><path d="M3 9l1.5-5h15L21 9"/><path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"/><path d="M5 12v8h14v-8"/><path d="M10 20v-5h4v5"/></svg></div></div>`;
            }

            window.initFocuz(tienda, productos);
            window.scrollTo({ top: 0, behavior: "instant" });
        });

        // Volver a editar
        const btnEditar = document.getElementById("pv-btn-editar");
        if (btnEditar) {
            btnEditar.addEventListener("click", () => {
                document.getElementById("store-app").classList.add("d-none");
                document.getElementById("preview-bar").classList.add("d-none");
                document.getElementById("preview-builder").classList.remove("d-none");
                document.title = "Crea tu Vista Previa | TiendaNic";
                window.scrollTo({ top: 0, behavior: "instant" });
            });
        }
    }

    window.iniciarVistaPrevia = function () {
        document.title = "Crea tu Vista Previa | TiendaNic";
        document.getElementById("store-app").classList.add("d-none");
        document.getElementById("preview-builder").classList.remove("d-none");
        renderBuilder();
    };
})();
