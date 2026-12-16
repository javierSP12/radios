(() => {
  // Datos de data/emisoras.json (se cargan al arrancar, ver "Carga" al final)
  let CADENAS = [], UNIVERSO = {}, AUDIENCIA = {};
  const ALCANCE_KM = 60;
  const TIPO_COLOR = { generalista: "#2A2620", musical: "#2A2620", otros: "#2A2620" };  // sin colores por tipo: todas las emisoras en tinta
  const TIPO_NOMBRE = { generalista: "Generalistas", musical: "Musicales", otros: "Deportivas" };
  const CORTO = { "cadena-ser":"SER", "cope":"COPE", "onda-cero":"Onda Cero", "rne-radio-nacional":"RNE", "rne-radio-3":"Radio 3",
    "rne-radio-cl-sica":"Clásica", "los40":"LOS40", "los40-classic":"Classic", "cadena-dial":"Dial", "cadena-100":"C100",
    "europa-fm":"Europa", "kiss-fm":"Kiss", "rock-fm":"Rock FM", "esradio":"esRadio", "canal-sur-radio":"Canal Sur",
    "catalunya-r-dio":"Cat Ràdio", "rac1":"RAC1", "radio-euskadi":"R. Euskadi", "radio-galega":"R. Galega", "onda-madrid":"Onda Madrid",
    "punt":"À Punt", "arag-n-radio":"Aragón R.", "ib3-r-dio":"IB3", "rpa-radio-del-principado":"RPA", "radio-castilla-la-mancha":"CMM",
    "canal-extremadura-radio":"Canal Extr.", "onda-regional-de-murcia":"ORM", "canarias-radio":"Canarias R.", "ser-mas":"SER+", "cope-mas":"COPE Más", "radio-marca":"Marca" };

  const state = { tipo: "todas", emisora: "", prov: null, punto: null };
  const $ = id => document.getElementById(id);
  const fmt = f => f.toFixed(1).replace(".", ",");
  const fmtE = e => [...e.f.map(fmt), ...(e.a || []).map(k => `${k} <small>AM</small>`)].join(" / ");
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;" }[c]));
  const km = (a, b, c, d) => { const r = Math.PI / 180, x = (c - a) * r, y = (d - b) * r;
    const h = Math.sin(x/2)**2 + Math.cos(a*r) * Math.cos(c*r) * Math.sin(y/2)**2; return 12742 * Math.asin(Math.sqrt(h)); };

  // ---------- Audiencia EGM ----------
  const CAT_PROV = new Set(["08", "17", "25", "43"]);
  function egm(c, pid) {
    const a = AUDIENCIA[c.id]; if (!a) return null;
    if (a.reg) return { pct: a.reg[0] / a.reg[2] * 100, n: a.reg[0], ola: a.reg[1], ambito: "su comunidad" };
    if (pid && CAT_PROV.has(pid) && a.cat) return { pct: a.cat[0] / UNIVERSO.cat * 100, n: a.cat[0], ola: a.cat[1], ambito: "Cataluña" };
    return { pct: a.es[0] / UNIVERSO.es * 100, n: a.es[0], ola: a.es[1], ambito: "España" };
  }
  // SER+ y COPE Más van dentro del bloque de su cadena matriz
  function componer(lista) {
    const ids = new Set(lista.map(g => g.c.id));
    return lista.filter(g => !(MATRIZ[g.c.id] && ids.has(MATRIZ[g.c.id])))
      .map(g => {
        const hijos = lista.filter(x => MATRIZ[x.c.id] === g.c.id);
        return hijos.length ? `<div class="familia">${g.html}${hijos.map(x => x.html).join("")}</div>` : g.html;
      }).join("");
  }
  const porEGM = (a, b) => (b.egm ? b.egm.pct : -1) - (a.egm ? a.egm.pct : -1);
  const pctTxt = e => e ? `<span class="pct" title="${e.n.toLocaleString("es-ES")} oyentes diarios en ${e.ambito} · EGM ${e.ola}">${e.pct.toFixed(1).replace(".", ",")} %</span>` : `<span class="pct none" title="Sin dato publicado en el EGM">s/d</span>`;

  // ---------- Filtros ----------
  const pasaTipo = c => state.tipo === "todas" || c.tipo === state.tipo;
  const cadenasVisibles = () => CADENAS.filter(c => (state.emisora ? c.id === state.emisora : pasaTipo(c)));

  function llenarSelect() {
    const sel = $("emisoraSel"), prev = state.emisora;
    const lista = CADENAS.filter(c => state.tipo === "todas" || c.tipo === state.tipo);
    const grupo = (t, f) => { const o = lista.filter(f).sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
      return o.length ? `<optgroup label="${t}">${o.map(c => `<option value="${c.id}">${esc(c.nombre)}</option>`).join("")}</optgroup>` : ""; };
    sel.innerHTML = `<option value="">Todas las emisoras</option>` +
      grupo("Nacionales", c => c.ambito === "nacional") + grupo("Autonómicas", c => c.ambito !== "nacional");
    state.emisora = lista.some(c => c.id === prev) ? prev : "";
    sel.value = state.emisora;
  }

  // ---------- Mapa ----------
  // Mapa base del Instituto Geográfico Nacional (WMTS público, sin clave). Licencia CC BY 4.0: el crédito va en el pie del panel.
  // Encuadre inicial: península y Baleares completas, se ajusta al ancho de la pantalla (móvil incluido)
  const ESPANA = L.latLngBounds([35.9, -9.5], [43.9, 4.4]);
  // Mapa fijo: sin arrastrar, sin zoom por gestos ni botones. Sí se puede tocar provincias, marcas y cambiar la capa base.
  const map = L.map("map", { zoomSnap: 0.25, minZoom: 3, maxZoom: 17, attributionControl: false,
    dragging: false, touchZoom: false, doubleClickZoom: false, scrollWheelZoom: false, boxZoom: false, keyboard: false, zoomControl: false });
  map.fitBounds(ESPANA, { padding: [8, 8] });
  const ign = (servicio, capa) => `https://www.ign.es/wmts/${servicio}?service=WMTS&request=GetTile&version=1.0.0&Format=image/jpeg` +
    `&layer=${capa}&style=default&tilematrixset=GoogleMapsCompatible&TileMatrix={z}&TileRow={y}&TileCol={x}`;
  const bases = {
    "Mapa": L.tileLayer(ign("ign-base", "IGNBase-gris"), { maxZoom: 17 }),
    "Mapa en color": L.tileLayer(ign("ign-base", "IGNBaseTodo"), { maxZoom: 17 }),
    "Satélite": L.tileLayer(ign("pnoa-ma", "OI.OrthoimageCoverage"), { maxZoom: 19 })
  };
  bases["Mapa"].addTo(map);
  L.control.layers(bases, null, { position: "topright" }).addTo(map);
  const capaMarcas = L.layerGroup().addTo(map);
  let capaProv = null, provincias = [];

  function enPoligono(pt, anillo) {
    let dentro = false;
    for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
      const [xi, yi] = anillo[i], [xj, yj] = anillo[j];
      if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi) dentro = !dentro;
    }
    return dentro;
  }
  function enFeature(pt, f) {
    const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
    return polys.some(p => enPoligono(pt, p[0]) && !p.slice(1).some(h => enPoligono(pt, h)));
  }
  function provinciaDe(lat, lon) {
    const pt = [lon, lat];
    const hit = provincias.find(p => p.bbox[0] <= lon && lon <= p.bbox[2] && p.bbox[1] <= lat && lat <= p.bbox[3] && enFeature(pt, p.f));
    if (hit) return hit;
    let mejor = null, dmin = Infinity;   // en la costa el punto puede caer en el mar: provincia más cercana
    for (const p of provincias) { const d = km(lat, lon, p.c[1], p.c[0]); if (d < dmin) { dmin = d; mejor = p; } }
    return dmin < 80 ? mejor : null;
  }

  function prepararDatos() {
    for (const c of CADENAS) for (const e of c.emisores) { const p = provinciaDe(e.la, e.lo); e.p = p ? p.id : null; }
  }

  function contarProvincia(pid) {
    let n = 0;
    for (const c of cadenasVisibles()) if (c.emisores.some(e => e.p === pid)) n++;
    return n;
  }

  function estiloProv(feature) {
    const pid = feature.id, n = contarProvincia(pid), sel = state.prov === pid;
    const max = state.emisora ? 1 : state.tipo === "otros" ? 60 : 18;
    const t = Math.min(1, n / max);
    return {
      color: sel ? "#C8421E" : "#2A2620", weight: sel ? 3 : 0.8, opacity: sel ? 1 : 0.55,
      fillColor: state.emisora ? (n ? "#2A2620" : "#ffffff") : "#2A2620",
      fillOpacity: state.emisora ? (n ? 0.4 : 0.05) : 0.04 + t * 0.4
    };
  }

  function pintarMarcas() {
    capaMarcas.clearLayers();
    const cs = state.emisora ? cadenasVisibles() : state.prov ? cadenasVisibles() : [];
    for (const c of cs) for (const e of c.emisores) {
      if (!state.emisora && e.p !== state.prov) continue;
      L.circleMarker([e.la, e.lo], { radius: state.emisora ? 6 : 4, color: "#fff", weight: 1.5,
        fillColor: TIPO_COLOR[c.tipo], fillOpacity: 1 })
        .bindTooltip(`${esc(c.nombre)} · ${esc(e.l)}: ${fmtE(e)}`, { className: "prov-tip", direction: "top" })
        .addTo(capaMarcas);
    }
    if (state.punto) L.circleMarker(state.punto, { radius: 7, color: "#2A2620", weight: 3, fillColor: "#C8421E", fillOpacity: 1 }).addTo(capaMarcas);
  }

  function refrescarMapa() { if (capaProv) capaProv.setStyle(estiloProv); pintarMarcas(); }

  // ---------- Dial ----------
  const X0 = 16, FMIN = 87.5, FMAX = 108;
  let W = 600, X1 = 584;
  const medirDial = () => { W = Math.round(Math.max(300, Math.min(640, $("view").clientWidth - (innerWidth <= 860 ? 28 : 44) - 20))); X1 = W - 16; };
  const xf = f => X0 + (f - FMIN) / (FMAX - FMIN) * (X1 - X0);

  // Ancho real del texto de una etiqueta del dial (misma fuente que .dial .lab)
  const lienzo = document.createElement("canvas").getContext("2d");
  const anchoEtiqueta = t => { lienzo.font = '600 12px "IBM Plex Sans", system-ui, sans-serif'; return lienzo.measureText(t).width; };

  function dialSVG(marcas) {
    // marcas: [{f, label, color, key, small}]
    medirDial();
    const filas = W < 420 ? 6 : 5, rowH = 15, top = 6, base = top + filas * rowH + 12, H = base + 26;
    const ocup = Array.from({ length: filas }, () => []);   // tramos [desde, hasta] ocupados en cada fila
    const libre = (fila, a, b) => ocup[fila].every(([p, q]) => b < p || a > q);
    marcas.sort((a, b) => a.f - b.f);
    let lab = "", lin = "";
    for (const m of marcas) {
      const x = xf(m.f);
      if (m.nolabel || m.small) {
        lin += `<line class="mk" data-k="${m.key}" x1="${x}" x2="${x}" y1="${base - (m.small ? 8 : 14)}" y2="${base}" stroke="${m.color}" stroke-width="${m.small ? 1.5 : 3}" stroke-opacity="${m.small ? 1 : 0.7}"><title>${esc(m.label)} ${fmt(m.f)}</title></line>`;
        continue;
      }
      const w = anchoEtiqueta(m.label) + 6;
      const fin = x + w > W - 4;                       // cerca del borde: el texto va a la izquierda de la marca
      const a = fin ? x - w : x - 2, b = fin ? x + 2 : x + w;
      // la fila debe estar libre para el texto, y la línea que baja no puede cruzar textos de filas inferiores
      let fila = -1;
      for (let r = 0; r < filas && fila < 0; r++)
        if (libre(r, a, b) && ocup.slice(r + 1).every((_, k) => libre(r + 1 + k, x - 1, x + 1))) fila = r;
      if (fila >= 0) {
        ocup[fila].push([a, b]);
        for (let k = fila + 1; k < filas; k++) ocup[k].push([x - 1, x + 1]);
        const y = top + fila * rowH + 10;
        lab += `<text class="lab" data-k="${m.key}" x="${fin ? x - 3 : x + 3}" y="${y}"${fin ? ' text-anchor="end"' : ""}>${esc(m.label)}</text>`;
        lin += `<line x1="${x}" x2="${x}" y1="${y - 9}" y2="${base}" stroke="${m.color}" stroke-opacity=".45" stroke-width="1"/>`;
      }
      lin += `<line class="mk" data-k="${m.key}" x1="${x}" x2="${x}" y1="${base - 14}" y2="${base}" stroke="${m.color}" stroke-width="3"><title>${esc(m.label)} ${fmt(m.f)}</title></line>`;
    }
    let esc_ = "";
    for (let f = 88; f <= 108; f += 0.5) {
      const x = xf(f), mayor = f % 2 === 0, medio = f % 1 === 0;
      esc_ += `<line x1="${x}" x2="${x}" y1="${base + 1}" y2="${base + (mayor ? 9 : medio ? 6 : 3)}" stroke="#6E6557" stroke-width="1"/>`;
      if (mayor && (W >= 420 || f % 4 === 0)) esc_ += `<text x="${x}" y="${base + 21}" text-anchor="middle">${f}</text>`;
    }
    return `<div class="dial"><span class="readout" id="readout"></span>
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Dial FM con las frecuencias de esta zona">
        <line x1="${X0}" x2="${X1}" y1="${base + 1}" y2="${base + 1}" stroke="#6E6557"/>
        <g class="scale">${esc_}</g>${lin}${lab}
        <g class="needle" id="needle" style="transform:translateX(${xf(FMIN) - X0}px)"><line x1="${X0}" x2="${X0}" y1="0" y2="${H - 2}" stroke="#C8421E" stroke-width="2.5"/></g>
      </svg></div>`;
  }

  function moverAguja(f, nombre) {
    const n = $("needle"); if (!n) return;
    n.style.transform = `translateX(${xf(f) - X0}px)`;
    $("readout").innerHTML = fmt(f) + " MHz" + (nombre ? `<small>${esc(nombre)}</small>` : "");
  }

  // ---------- Panel ----------
  const MATRIZ = { "ser-mas": "cadena-ser", "cope-mas": "cope" };
  function filaHTML(c, cuerpo, fq, key, e, extra = "") {
    return `<div class="st${MATRIZ[c.id] ? " sub" : ""}${extra}" data-k="${key}" data-f="${fq}" tabindex="0">
      <span class="nm">${esc(c.nombre)}</span>${cuerpo}${pctTxt(e)}</div>`;
  }

  function vistaProvincia(pid) {
    const prov = provincias.find(p => p.id === pid);
    const cs = cadenasVisibles(), marcas = [], grupos = { generalista: [], musical: [], otros: [] };
    let nf = 0;
    for (const c of cs) {
      const es = c.emisores.filter(e => e.p === pid);
      if (!es.length) continue;
      const key = c.id, todas = [...new Set(es.flatMap(e => e.f))];
      const conFM = es.filter(e => e.f.length);
      const ppal = conFM.length ? conFM.reduce((a, e) => km(e.la, e.lo, prov.c[1], prov.c[0]) < km(a.la, a.lo, prov.c[1], prov.c[0]) ? e : a).f[0] : "";
      todas.forEach(f => marcas.push({ f, label: CORTO[c.id] || c.nombre, color: TIPO_COLOR[c.tipo], key, nolabel: f !== ppal }));
      nf += todas.length + es.reduce((s, e) => s + (e.a ? e.a.length : 0), 0);
      const towns = es.sort((a, b) => a.l.localeCompare(b.l, "es"))
        .map(e => `<span>${esc(e.l)} <b>${fmtE(e)}</b></span>`).join("");
      const e = egm(c, pid);
      grupos[c.tipo].push({ c, egm: e, html: filaHTML(c, `<div class="towns">${towns}</div>`, ppal, key, e) });
    }
    let html = `<h2>${esc(prov.nombre)}</h2>
      <p class="sub">${nf} ${nf === 1 ? "frecuencia" : "frecuencias"} de cadenas.</p>`;
    if (!marcas.length) html += `<p class="empty">No hay emisoras de este tipo registradas en esta provincia. Prueba con otro filtro.</p>`;
    else html += dialSVG(marcas);
    for (const t of ["generalista", "musical", "otros"]) {
      if (!grupos[t].length) continue;
      grupos[t].sort(porEGM);
      html += `<section class="group"><h3>${TIPO_NOMBRE[t]}</h3>${componer(grupos[t])}</section>`;
    }
    return html;
  }

  function vistaPunto(lat, lon, etiqueta, pid) {
    const cs = cadenasVisibles(), marcas = [], grupos = { generalista: [], musical: [], otros: [] };
    for (const c of cs) {
      let m = null;   // emisora más próxima de la cadena a menos de ALCANCE_KM
      for (const e of c.emisores) { const d = km(lat, lon, e.la, e.lo); if (d <= ALCANCE_KM && (!m || d < m.d)) m = { e, d }; }
      const otras = pid ? c.emisores.filter(e => e.p === pid && (!m || e !== m.e)).sort((a, b) => a.l.localeCompare(b.l, "es")) : [];
      if (!m && !otras.length) continue;
      const label = CORTO[c.id] || c.nombre, color = TIPO_COLOR[c.tipo];
      if (m) m.e.f.forEach((f, i) => marcas.push({ f, label, color, key: c.id, nolabel: i > 0 }));
      otras.forEach(e => e.f.forEach(f => marcas.push({ f, label, color, key: c.id, small: true })));
      const aqui = m ? `<span class="aqui">${esc(m.e.l)} <b>${fmtE(m.e)}</b> a ${Math.round(m.d)} km</span>` : "";
      const towns = aqui + otras.map(e => `<span>${esc(e.l)} <b>${fmtE(e)}</b></span>`).join("");
      const fo = otras.find(e => e.f.length);
      const f0 = m && m.e.f.length ? m.e.f[0] : fo ? fo.f[0] : "";
      const ev = egm(c, pid);
      grupos[c.tipo].push({ c, egm: ev, cerca: !!m, html: filaHTML(c, `<div class="towns">${towns}</div>`, f0, c.id, ev, m ? " cerca" : "") });
    }
    const prov = provincias.find(p => p.id === pid);
    let html = `<h2>${esc(etiqueta)}</h2><p class="sub">Resaltadas, las que se reciben a menos de ${ALCANCE_KM} km${prov ? `. En cada una, también sus otras frecuencias en ${esc(prov.nombre)}` : ""}.</p>`;
    if (!marcas.length) html += `<p class="empty">No hay emisoras registradas cerca de este punto con el filtro actual. Prueba con otro filtro.</p>`;
    else html += dialSVG(marcas);
    for (const t of ["generalista", "musical", "otros"]) {
      if (!grupos[t].length) continue;
      grupos[t].sort((a, b) => (b.cerca - a.cerca) || porEGM(a, b));   // primero las que se reciben
      html += `<section class="group"><h3>${TIPO_NOMBRE[t]}</h3>${componer(grupos[t])}</section>`;
    }
    return html;
  }

  function vistaInicio() {
    const c = state.emisora && CADENAS.find(x => x.id === state.emisora);
    if (c) {
      const provs = new Set(c.emisores.map(e => e.p).filter(Boolean));
      return `<h2>${esc(c.nombre)}</h2><p class="sub">Emite en ${provs.size} provincias. Las marcadas en el mapa tienen al menos una frecuencia; toca una para ver el dial.</p>`;
    }
    return `<div class="intro"><h2>Elige una zona</h2>
      <p class="sub">Hay ${CADENAS.length} cadenas.</p>
      <ul><li>Toca una provincia en el mapa para ver todas sus frecuencias.</li>
      <li>O escribe un pueblo en el buscador: verás lo que se recibe a su alrededor.</li>
      <li>Filtra por tipo de radio o por una emisora concreta.</li></ul></div>`;
  }

  function pintarPanel() {
    let html;
    if (state.punto && state.etiqueta) html = vistaPunto(state.punto[0], state.punto[1], state.etiqueta, state.prov);
    else if (state.prov) html = vistaProvincia(state.prov);
    else html = vistaInicio();
    $("view").innerHTML = html;
    const filas = [...$("view").querySelectorAll(".st")].filter(el => el.dataset.f);
    if (filas.length) { const f0 = filas.reduce((a, b) => +b.dataset.f < +a.dataset.f ? b : a);
      requestAnimationFrame(() => requestAnimationFrame(() => moverAguja(+f0.dataset.f, (f0.querySelector(".nm") || f0.querySelector("span")).textContent))); }
  }

  // Interacción dial <-> lista
  $("view").addEventListener("click", ev => {
    const el = ev.target.closest("[data-k]"); if (!el) return;
    const k = el.dataset.k;
    $("view").querySelectorAll(".st.on").forEach(x => x.classList.remove("on"));
    const fila = $("view").querySelector(`.st[data-k="${k}"]`);
    if (fila) { fila.classList.add("on"); if (fila.dataset.f) moverAguja(+fila.dataset.f, (fila.querySelector(".nm") || fila.querySelector("span")).textContent); }
  });
  $("view").addEventListener("keydown", ev => { if (ev.key === "Enter" && ev.target.matches(".st")) ev.target.click(); });

  function actualizar() { refrescarMapa(); pintarPanel(); }
  const esMovil = () => matchMedia("(max-width: 860px)").matches;
  // En móvil el mezclador es fijo: reservamos su altura en la página
  const mezclador = document.querySelector(".controls");
  new ResizeObserver(() => document.documentElement.style.setProperty("--ctrl-h", mezclador.offsetHeight + "px")).observe(mezclador);
  let anchoPrev = innerWidth;
  addEventListener("resize", () => { if (Math.abs(innerWidth - anchoPrev) > 40) { anchoPrev = innerWidth; pintarPanel(); map.invalidateSize(); if (!state.prov && !state.punto) map.fitBounds(ESPANA, { padding: [8, 8] }); } });

  // ---------- Controles ----------
  $("tipoSeg").addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    state.tipo = b.dataset.t;
    $("tipoSeg").querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", x === b));
    llenarSelect(); actualizar();
  });
  $("emisoraSel").addEventListener("change", ev => { state.emisora = ev.target.value; actualizar(); });
  $("espanaBtn").addEventListener("click", () => {
    state.prov = null; state.punto = null; state.etiqueta = null;
    map.fitBounds(ESPANA, { padding: [8, 8] });
    actualizar();
    const behavior = matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
    (esMovil() ? document.scrollingElement : document.querySelector(".side")).scrollTo({ top: 0, behavior });
  });

  // Tras elegir ubicación: lleva los detalles justo debajo del mezclador
  function bajarAlPanel() {
    const delta = $("view").getBoundingClientRect().top - document.querySelector(".controls").getBoundingClientRect().bottom;
    const behavior = matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
    const panel = esMovil() ? document.scrollingElement : document.querySelector(".side");
    panel.scrollTo({ top: Math.max(0, panel.scrollTop + delta), behavior });
  }

  function irA(lat, lon, etiqueta) {
    const p = provinciaDe(lat, lon);
    state.punto = [lat, lon]; state.etiqueta = etiqueta; state.prov = p ? p.id : null;
    map.flyTo([lat, lon], 8, { duration: 0.8 });
    $("status").textContent = "";
    $("q").blur();
    actualizar();
    // espera a que se cierre el teclado (iOS) y a que el mezclador recoloque su altura
    setTimeout(bajarAlPanel, 400);
  }

  $("searchForm").addEventListener("submit", async ev => {
    ev.preventDefault();
    const q = $("q").value.trim(); if (!q) return;
    $("status").textContent = "Buscando…";
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=es&accept-language=es&q=${encodeURIComponent(q)}`);
      const d = await r.json();
      if (!d.length) { $("status").textContent = `No encuentro «${q}». Prueba con el nombre del municipio.`; return; }
      irA(+d[0].lat, +d[0].lon, d[0].display_name.split(",")[0]);
    } catch { $("status").textContent = "La búsqueda no responde. Comprueba la conexión y vuelve a intentarlo."; }
  });

  $("locBtn").addEventListener("click", () => {
    if (!navigator.geolocation) { $("status").textContent = "Este navegador no da la ubicación. Escribe tu pueblo en el buscador."; return; }
    $("status").textContent = "Obteniendo tu ubicación…";
    navigator.geolocation.getCurrentPosition(async pos => {
      const { latitude: lat, longitude: lon } = pos.coords;
      let etiqueta = "Tu ubicación";
      try {
        const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&zoom=10&accept-language=es&lat=${lat}&lon=${lon}`);
        const a = (await r.json()).address || {};
        etiqueta = a.city || a.town || a.village || a.municipality || etiqueta;
      } catch {}
      irA(lat, lon, etiqueta);
    }, () => { $("status").textContent = "Sin permiso para la ubicación. Escribe tu pueblo en el buscador."; }, { timeout: 10000 });
  });

  // ---------- Carga ----------
  $("status").textContent = "Cargando datos…";
  Promise.all([
    fetch("data/emisoras.json").then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }),
    fetch("https://cdn.jsdelivr.net/npm/es-atlas/es/provinces.json").then(r => r.json())
  ])
    .then(([datos, topo]) => {
      CADENAS = datos.cadenas; UNIVERSO = datos.universo; AUDIENCIA = datos.audiencia;
      llenarSelect();
      const fc = topojson.feature(topo, topo.objects.provinces);
      fc.features = fc.features.filter(f => f.id !== "54" && f.geometry);
      provincias = fc.features.map(f => {
        const b = L.geoJSON(f).getBounds();
        return { id: f.id, nombre: f.properties.name, f, bbox: [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()],
          c: [(b.getWest() + b.getEast()) / 2, (b.getSouth() + b.getNorth()) / 2] };
      });
      prepararDatos();
      capaProv = L.geoJSON(fc, {
        style: estiloProv,
        onEachFeature: (f, layer) => {
          layer.bindTooltip(f.properties.name, { className: "prov-tip", sticky: true, direction: "top" });
          layer.on("click", () => { state.prov = f.id; state.punto = null; state.etiqueta = null; actualizar(); requestAnimationFrame(bajarAlPanel); });
        }
      }).addTo(map);
      $("status").textContent = "";
      actualizar();
    })
    .catch(() => { $("status").textContent = "No se han podido cargar los datos. Recarga la página."; });
})();
