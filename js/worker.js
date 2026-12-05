/* =====================================================================
   worker.js · Logística y abastecimiento de obra
   Lee 3 familias de pestañas y devuelve un tablero por cada una (en columnas y comprimido):
   · «DATA COMPRAS»                      → compras y pagos a proveedores   (LOG_COMPRAS)
   · «ENTREGA A CAMPO PLUZ» + «ENTREGA CAMPO PROYECTOS» → entregas a obra  (LOG_ENTREGAS)
   · «ORDEN DE COMPRA EN ALMACEN»        → órdenes de compra por ítem      (LOG_OC)
   Nunca abre pestañas de usuarios o claves.
   ===================================================================== */

const DESTINOS = [
  { key: "compras", sb: "LOG_COMPRAS", kind: "cmp", nombre: "Compras y pagos a proveedores", pat: [/^datacompras/],
    claves: ["motivo", "numero", "nombreproveedor", "centrocosto", "importe", "montopagado", "montoporpagar", "estadopago", "fecha"], min: 7,
    map: { motivo: "motivo", numero: "numero", numocos: "numOC", usuario: "usuario", factura: "factura", codigoproveedor: "provCod", nombreproveedor: "prov", centrocosto: "cc", glosa: "glosa", fecha: "fecha", formapago: "formaPago",
      moneda: "moneda", importe: "importe", montopagado: "pagado", montoporpagar: "porPagar", estadopago: "estadoPago", estado: "estado", atencion: "atencion", estadofactura: "estFact", fecharegistro: "fReg", detracimportesolesfac: "detrac" },
    txt: ["motivo", "numero", "numOC", "usuario", "factura", "provCod", "prov", "cc", "glosa", "formaPago", "moneda", "estadoPago", "estado", "atencion", "estFact", "fecha", "fReg"], num: ["importe", "pagado", "porPagar", "detrac"],
    oblig: ["numero", "prov", "importe", "pagado", "porPagar", "estadoPago", "fecha"], up: ["prov", "cc", "motivo", "formaPago", "usuario"], fechas: ["fecha", "fReg"] },
  { key: "entregas", sb: "LOG_ENTREGAS", kind: "ent", nombre: "Entregas a obra (PLUZ + Proyectos)", pat: [/^entregaacampopluz/, /^entregacampoproyectos/],
    claves: ["tipodematerial", "semana", "mes", "fechadevaciado", "obra", "jefedecuadrilla", "total", "estado", "m3cantidadgl"], min: 6,
    map: { tipodematerial: "material", semana: "semana", mes: "mesTxt", fechadevaciado: "fecha", horadevaciado: "hora", codigodediseno: "diseno", m3cantidadgl: "cant", obra: "obra", autoriza: "autoriza", solicitante: "solicitante",
      jefedecuadrilla: "jefe", cr: "cr", direccion: "direccion", concretera: "prov", proveedor: "prov", total: "total", gr: "gr", estado: "estado", transcurrido: "trans", oc: "oc", observaciones: "obs", estadodsige: "dsige", reprogramcion: "repro" },
    txt: ["material", "semana", "mesTxt", "fecha", "hora", "diseno", "obra", "autoriza", "solicitante", "jefe", "cr", "direccion", "prov", "gr", "estado", "oc", "obs", "dsige", "repro", "origen", "punt"], num: ["cant", "total", "trans"],
    oblig: ["material", "obra", "total", "estado", "fecha"], up: ["material", "obra", "prov", "jefe", "direccion", "solicitante", "autoriza"], fechas: ["fecha"] },
  { key: "oc", sb: "LOG_OC", kind: "oc", nombre: "Órdenes de compra de almacén", pat: [/^ordendecompra/],
    claves: ["fecha", "numero", "nombreproveedor", "nombreitem", "cantunt", "atendido", "saldo", "importe", "estado", "atencion", "undneg", "centrocostos"], min: 9,
    map: { motivo: "motivo", fecha: "fecha", fechaentrega: "fEntrega", numero: "numero", cproveedor: "provCod", nombreproveedor: "prov", codigoarticulo: "codArt", nombreitem: "item", und: "und", cantunt: "cant", atendido: "atendido", saldo: "saldo",
      mon: "moneda", costount: "costo", baseimp: "base", igv: "igv", importe: "importe", nonbfamilia: "familia", nonbsubfam: "subfam", undneg: "undNeg", centrocostos: "cc", formapago: "formaPago", estado: "estado", atencion: "atencion",
      usuario: "usuario", nombresolicitante: "solicitante", codigoordentrabajo: "ot" },
    txt: ["motivo", "fecha", "fEntrega", "numero", "provCod", "prov", "codArt", "item", "und", "moneda", "familia", "subfam", "undNeg", "cc", "formaPago", "estado", "atencion", "usuario", "solicitante", "ot", "conOT"], num: ["cant", "atendido", "saldo", "costo", "base", "igv", "importe"],
    oblig: ["numero", "prov", "item", "cant", "atendido", "saldo", "importe", "estado", "fecha"], up: ["prov", "item", "familia", "subfam", "cc", "undNeg", "solicitante", "usuario"], fechas: ["fecha", "fEntrega"] },
];
const ALIAS = {};

self.onmessage = async function (e) {
  const msg = e.data || {};
  const prog = (pct, label) => self.postMessage({ progress: true, pct, label });
  try {
    let libro;
    if (msg.buffer) {
      prog(4, "Cargando el lector de Excel…");
      if (typeof XLSX === "undefined") importScripts(msg.xlsxUrl);
      prog(10, "Leyendo los nombres de las pestañas…");
      const nb = XLSX.read(msg.buffer, { type: "array", bookSheets: true });
      const nombres = nb.SheetNames.filter(permitida);
      const sel = nombres.filter((n) => DESTINOS.some((d) => d.pat.some((p) => p.test(normKey(n)))));
      if (!sel.length) throw new Error("No encontré las pestañas de logística (DATA COMPRAS, ENTREGA…, ORDEN DE COMPRA…). Pestañas: " + nombres.slice(0, 12).join(", ") + ".");
      prog(18, `Abriendo ${sel.length} pestaña${sel.length === 1 ? "" : "s"} (puede tardar con archivos grandes)…`);
      const wb = XLSX.read(msg.buffer, { type: "array", cellDates: true, cellNF: false, cellStyles: false, cellHTML: false, cellFormula: false, sheets: sel });
      libro = {};
      sel.forEach((n) => { libro[n] = leerHoja(wb.Sheets[n]); });
    } else libro = msg.sheets || {};
    const out = [];
    const nd = DESTINOS.length;
    for (let i = 0; i < nd; i++) {
      const d = DESTINOS[i];
      prog(45 + Math.round((i / nd) * 45), `Procesando ${d.nombre}…`);
      const hojas = Object.keys(libro).filter((n) => permitida(n) && d.pat.some((p) => p.test(normKey(n))));
      if (!hojas.length) { out.push({ key: d.key, sb: d.sb, kind: d.kind, file: "log", sheet: "—", ok: false, error: `No encontré la pestaña de ${d.nombre}.` }); continue; }
      try {
        const t0 = Date.now();
        const r = procesar(d, hojas.map((n) => [n, libro[n]]));
        const json = JSON.stringify(r.enc);
        const z = await gzipB64(json);
        const payload = { meta: r.meta, kpis: r.kpis, ...(z ? { z } : { enc: r.enc }) };
        out.push({ key: d.key, sb: d.sb, kind: d.kind, file: "log", sheet: hojas.join(" + "), ok: true, payload, preview: r.preview, bytes: z ? z.length : json.length, crudo: json.length, ms: Date.now() - t0 });
      } catch (err) { out.push({ key: d.key, sb: d.sb, kind: d.kind, file: "log", sheet: hojas.join(" + "), ok: false, error: err.message || String(err) }); }
    }
    prog(95, "Listo");
    self.postMessage({ ok: true, resultado: out });
  } catch (err) {
    self.postMessage({ ok: false, error: err.message || String(err) });
  }
};
const permitida = (n) => !/pasw|passw|usuario|clave|contrase/i.test(n);
async function gzipB64(json) {
  if (typeof CompressionStream === "undefined") return null;
  const stream = new Blob([json]).stream().pipeThrough(new CompressionStream("gzip"));
  const buf = new Uint8Array(await new Response(stream).arrayBuffer());
  let bin = "";
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
  return btoa(bin);
}
function leerHoja(ws, maxFilas) {
  if (!ws || !ws["!ref"]) return [];
  const R = XLSX.utils.decode_range(ws["!ref"]);
  const e = { r: maxFilas ? Math.min(R.e.r, R.s.r + maxFilas) : R.e.r, c: Math.min(R.e.c, R.s.c + 90) };
  return XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: "", blankrows: false, range: { s: { r: R.s.r, c: R.s.c }, e } });
}
function puntaje(rows, claves) {
  let m = 0;
  (rows || []).slice(0, 12).forEach((r) => { const s = new Set((r || []).map((c) => normKey(c)).filter((c) => claves.includes(c))).size; if (s > m) m = s; });
  return m;
}

/* ---------- Utilidades ---------- */
function norm(v) { return v === undefined || v === null ? "" : String(v).replace(/\s+/g, " ").trim(); }
function normKey(k) { return norm(k).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, ""); }
function txt(v) { const s = norm(v); return /^(#n\/a|n\/a|#¡?ref!?|#value!|#¡valor!|#div\/0!|null|none|nan|undefined|\(en blanco\))$/i.test(s) ? "" : s; }
function numOrNull(v) {
  if (typeof v === "number") return isFinite(v) ? v : null;
  const s = norm(v);
  if (!s || /^#/.test(s)) return null;
  const n = parseFloat(s.replace(/[^\d.,\-]/g, "").replace(",", "."));
  return isFinite(n) ? n : null;
}
function isoFecha(v) {
  let y, mo, d;
  if (v instanceof Date) { if (isNaN(v)) return ""; const x = new Date(Math.round(v.getTime() / 60000) * 60000); y = x.getFullYear(); mo = x.getMonth() + 1; d = x.getDate(); }
  else if (typeof v === "number" && v > 30000 && v < 80000) { const x = new Date(Math.round((v - 25569) * 86400000)); y = x.getUTCFullYear(); mo = x.getUTCMonth() + 1; d = x.getUTCDate(); }
  else {
    const s = norm(v); let m;
    if ((m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/))) { y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; mo = +m[2]; d = +m[1]; }
    else if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) { y = +m[1]; mo = +m[2]; d = +m[3]; }
    else return "";
  }
  if (!y || y < 2000 || y > 2100) return "";
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
const serieKey = (v) => norm(v).replace(/\*/g, "").toUpperCase();
function columnar(registros, TF, NF) {
  const dicts = {}, idx = {}, cols = {};
  TF.forEach((f) => { dicts[f] = []; idx[f] = new Map(); cols[f] = []; });
  NF.forEach((f) => { cols[f] = []; });
  registros.forEach((r) => {
    TF.forEach((f) => { const s = r[f] == null ? "" : String(r[f]); let i = idx[f].get(s); if (i === undefined) { i = dicts[f].length; dicts[f].push(s); idx[f].set(s, i); } cols[f].push(i); });
    NF.forEach((f) => cols[f].push(r[f] == null ? null : r[f]));
  });
  return { n: registros.length, dicts, cols };
}
function cabecera(rows, claves, tope) {
  let hIdx = -1, mejor = 0;
  for (let i = 0; i < Math.min(rows.length, tope || 40); i++) {
    const s = new Set((rows[i] || []).map((c) => normKey(c)).filter((c) => claves.includes(c))).size;
    if (s > mejor) { mejor = s; hIdx = i; }
  }
  return { hIdx, mejor };
}


/* =========================== Proceso genérico =========================== */
const ESTADO_ENT = (s) => { const u = norm(s).toUpperCase(); if (!u) return ""; if (/^PDT/.test(u)) return "Pendiente"; if (/^ANULAD/.test(u)) return "Anulado"; if (u === "OK") return "OK"; return u.charAt(0) + u.slice(1).toLowerCase(); };
function procesar(d, hojas) {
  const regs = [], cols = {}, hojasInfo = [];
  let omitidas = 0, glosa = 0;
  const canon = {};
  const unif = (f, v, up) => { let s = txt(v); if (!s) return ""; if (up) s = s.toUpperCase(); const m = (canon[f] = canon[f] || {}); const k = s.toLowerCase(); return m[k] || (m[k] = s); };
  for (const [nombre, rows] of hojas) {
    const { hIdx, mejor } = cabecera(rows, d.claves, 12);
    if (hIdx < 0 || mejor < d.min) throw new Error(`No encontré los encabezados en "${nombre}".`);
    const map = {};
    rows[hIdx].forEach((h, j) => { const c = d.map[normKey(h)]; if (c && !Object.values(map).includes(c)) { map[j] = c; cols[c] = norm(h); } });
    const falt = d.oblig.filter((c) => !Object.values(map).includes(c));
    if (falt.length) throw new Error(`En "${nombre}" faltan columnas obligatorias: ${falt.join(", ")}.`);
    const origen = /proyectos/i.test(nombre) ? "Proyectos" : /pluz/i.test(nombre) ? "PLUZ" : "";
    let n0 = regs.length;
    for (let i = hIdx + 1; i < rows.length; i++) {
      const r = rows[i] || [];
      const o = {};
      for (const c in map) o[map[c]] = r[c];
      const reg = {};
      if (d.kind === "cmp") { if (!txt(o.numero) && !txt(o.prov)) { omitidas++; continue; } }
      else if (d.kind === "ent") { if (!txt(o.material) && !txt(o.obra)) { omitidas++; continue; } }
      else { if (!txt(o.numero)) { omitidas++; continue; } const cant = numOrNull(o.cant) || 0, art = txt(o.codArt); if (cant === 0 && (art === "" || art === "0")) { glosa++; continue; } }
      for (const f of d.txt) {
        if (f === "origen" || f === "punt" || f === "conOT") continue;
        let v = o[f];
        if (d.fechas.includes(f)) { reg[f] = isoFecha(v); continue; }
        if (v instanceof Date) v = "";
        reg[f] = unif(f, v, d.up.includes(f));
      }
      for (const f of d.num) reg[f] = f === "trans" || f === "costo" ? numOrNull(o[f]) : (numOrNull(o[f]) ?? 0);
      if (d.kind === "cmp") { reg.glosa = (reg.glosa || "").slice(0, 90); }
      if (d.kind === "ent") {
        reg.origen = origen; reg.estado = ESTADO_ENT(o.estado);
        const ob = norm(o.obs).toUpperCase(), ds = o.dsige instanceof Date ? "" : norm(o.dsige).toUpperCase();
        reg.punt = /DESTIEMPO/.test(ob) || /DESTIEMPO/.test(ds) ? "A destiempo" : /A TIEMPO|MISMO DIA/.test(ob) ? "A tiempo" : "";
        reg.repro = (o.dsige instanceof Date || norm(o.repro) || /REPROGRAM/.test(ds) || /MODIFICADA/.test(ob)) ? "Sí" : "";
        reg.dsige = o.dsige instanceof Date ? "" : reg.dsige;
        if (!reg.fecha && o.mesTxt) reg.fecha = "";
      }
      if (d.kind === "oc") { reg.conOT = reg.ot ? "Con OT" : "Sin OT"; if (reg.item) reg.item = reg.item.slice(0, 80); }
      regs.push(reg);
    }
    hojasInfo.push({ nombre, filas: regs.length - n0 });
  }
  if (!regs.length) throw new Error(`No hay filas en ${d.nombre}.`);
  let fechasFix = 0, fechasBlanco = 0;
  if (d.kind === "ent") {
    // Fechas con año mal tipeado (p. ej. 2029): se corrige al año más frecuente si el mes coincide con la columna MES; si no, queda sin fecha
    const MES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
    const cnt = {}; regs.forEach((r) => { if (r.fecha) { const y = r.fecha.slice(0, 4); cnt[y] = (cnt[y] || 0) + 1; } });
    const modal = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0];
    regs.forEach((r) => {
      if (!r.fecha || r.fecha.slice(0, 4) === modal) return;
      const mi = MES.indexOf(normKey(r.mesTxt)) + 1, cand = modal + r.fecha.slice(4);
      if (mi && +r.fecha.slice(5, 7) === mi) { r.fecha = cand; fechasFix++; } else { r.fecha = ""; fechasBlanco++; }
    });
  }
  const enc = columnar(regs, d.txt, d.num);
  const fs = regs.map((r) => r.fecha).filter(Boolean).sort();
  const imp = regs.reduce((a, r) => a + (r.moneda && r.moneda !== "S/" ? 0 : r.importe || r.total || 0), 0);
  const kp = { filas: regs.length, desde: fs[0] || "", hasta: fs[fs.length - 1] || "", monto: Math.round(imp) };
  if (d.kind === "oc") kp.ocs = new Set(regs.map((r) => r.numero)).size;
  if (d.kind === "cmp") kp.ocs = new Set(regs.map((r) => r.numero + "|" + r.motivo)).size;
  return { meta: { schema: 1, formato: "columnar", kind: d.kind, hoja: hojasInfo.map((h) => h.nombre).join(" + "), hojas: hojasInfo, columnas: cols, faltantes: [], filaEncabezado: 0, filasOmitidas: omitidas, registros: regs.length, avisos: { lineasGlosa: glosa, fechasCorregidas: fechasFix, fechasSinDato: fechasBlanco } },
    kpis: kp, preview: regs.slice(0, 8), enc };
}
