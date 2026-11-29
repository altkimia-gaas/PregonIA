#!/usr/bin/env node
/* Parte diario por correo: arma el resumen de la edición con la MISMA lógica de la app (app.html) y lo envía por Resend.
   Uso:  node scripts/parte.js [--archivo notas.json] [--vista parte.html] [--sin-enviar]
   Variables: PARTE_COMUNA (por defecto «Casablanca»), PARTE_DESTINATARIOS (correos separados por coma),
              PARTE_REMITENTE (ej. «PregonIA <parte@pregonia.cl>»), RESEND_API_KEY, PREGONIA_URL (por defecto https://pregonia.cl). */
const fs = require("fs"), vm = require("vm"), path = require("path");
const arg = (k) => { const i = process.argv.indexOf("--" + k); return i < 0 ? null : (process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : true); };
const URL_BASE = (process.env.PREGONIA_URL || "https://pregonia.cl").replace(/\/$/, "");
const COMUNA = process.env.PARTE_COMUNA || "Casablanca";

function cargarApp() {
  const html = fs.readFileSync(path.join(__dirname, "..", "app.html"), "utf8");
  const code = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).sort((a, b) => b.length - a.length)[0];
  const mk = () => { const f = function () {}; return new Proxy(f, { get: (t, k) => k === Symbol.toPrimitive ? () => "" : k === "length" ? 0 : k === "then" ? undefined : (k in t ? t[k] : mk()), apply: () => mk(), construct: () => mk(), set: () => true }); };
  const store = {};
  const ctx = { console: { log() {}, error() {}, warn() {} }, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {}, Date, Math, JSON, Promise, Set, Map, Object, Array, String, Number, RegExp, Error, parseInt, parseFloat, isNaN, encodeURIComponent, decodeURIComponent, Intl, URL, URLSearchParams, atob, btoa, Blob: function () {},
    localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } }, sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    location: { hash: "#inicio", search: "", href: "http://x/", origin: "http://x", pathname: "/", hostname: "x", replace() {}, assign() {} }, navigator: { userAgent: "node", storage: {}, language: "es-CL", clipboard: {} },
    fetch: () => Promise.reject(new Error("sin red")), addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }), requestAnimationFrame() {}, history: { replaceState() {}, pushState() {} }, getComputedStyle: () => ({}), innerWidth: 1280, innerHeight: 800, scrollTo() {}, open() {}, Notification: undefined, MutationObserver: class { observe() {} disconnect() {} }, IntersectionObserver: class { observe() {} disconnect() {} }, ResizeObserver: class { observe() {} disconnect() {} } };
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
  ctx.document = new Proxy({}, { get: (t, k) => k === "readyState" ? "complete" : mk(), set: () => true });
  vm.createContext(ctx);
  try { vm.runInContext(code, ctx, { timeout: 30000 }); } catch (e) { if (process.env.PARTE_DEBUG) console.error("init:", e.message); }
  return s => vm.runInContext(s, ctx);
}

async function leerNotas() {
  const f = arg("archivo");
  if (f && f !== true) return JSON.parse(fs.readFileSync(f, "utf8"));
  let ultimo = "";
  for (let i = 1; i <= 4; i++) {  // la lectura de medios es lenta y a veces agota el tiempo: se reintenta con espera creciente
    try {
      const r = await fetch(`${URL_BASE}/api/noticias?comuna=${encodeURIComponent(COMUNA)}&dias=30`, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(120000) });
      if (r.ok) return r.json();
      ultimo = "HTTP " + r.status;
    } catch (e) { ultimo = e.message || String(e); }
    console.log(`Lectura de noticias, intento ${i}/4 sin éxito (${ultimo})`);
    if (i < 4) await new Promise(ok => setTimeout(ok, i * 20000));
  }
  throw new Error("La lectura de noticias falló tras 4 intentos: " + ultimo);
}

const SUELTAS = new Set(["casablanca", "colegio", "durante", "jornada", "representantes", "alcalde", "municipalidad", "través", "dirigida", "gremio"]);
const palabras = t => new Set(String(t).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^a-z0-9]+/).filter(w => w.length >= 6 && !SUELTAS.has(w)));
function agrupar(filas) {  // una sola línea por tema: las críticas que comparten tres palabras propias son el mismo hecho
  const out = [];
  filas.forEach(f => { const w = palabras(f.t), g = out.find(o => [...w].filter(x => o.w.has(x)).length >= 3); if (g) { g.f.relacionadas = (g.f.relacionadas || 0) + 1; const vistas = new Set(g.f.fuentes.map(x => x.url || x.medio + x.cuando)); (f.fuentes || []).forEach(x => { if (!vistas.has(x.url || x.medio + x.cuando)) g.f.fuentes.push(x); }); g.f.medios = new Set(g.f.fuentes.map(x => x.medio)).size; } else out.push({ f: { ...f }, w }); });
  return out.map(o => o.f);
}
function armar(run, j) {
  run(`S.org = ${JSON.stringify(COMUNA)}; aplicarReales(${JSON.stringify(j)}, ${JSON.stringify(COMUNA)}, null);`);
  const d = JSON.parse(run(`(() => {
    const c = cuenta(), fila = m => { const f = fichaDe(m); return {t: m.lead.t, medio: medioN(m.lead), hace: ago(m.last), medios: m.notas.length, tono: m.tono, prio: f.prio, area: areaDe(m) || "", url: m.lead.url || "", res: (m.lead.res || "").slice(0, 260), fuentes: m.notas.slice().sort((a, b) => b.ts - a.ts).map(n => ({medio: nomMedio(n), url: n.url || "", cuando: new Date(n.ts).toLocaleString("es-CL", {day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/Santiago"}).replace(",", "")}))}; };
    const crit = pendientes(c).slice().sort((a, b) => (fichaDe(a).prio === "P1" ? 0 : 1) - (fichaDe(b).prio === "P1" ? 0 : 1) || b.last - a.last).slice(0, 5).map(fila);
    const posM = sobreCuenta(menciones(c, 2), c).filter(m => m.tono === "pos").slice(0, 3), enPos = new Set(posM.map(m => m.g));
    const RUIDO = /licitaci[oó]n|compras? [aá]gil|mercado p[uú]blico|adjudicaci[oó]n|orden de compra/i;
    const dia = sobreCuenta(menciones(c, 1), c).filter(m => m.tono !== "cri" && !enPos.has(m.g) && fichaDe(m).prio !== "R" && !RUIDO.test(m.lead.t) && !m.notas.every(n => OFICIALES[n.m])).slice(0, 6).map(fila), pos = posM.map(fila);
    const graves = menciones(c, 2).filter(m => m.grave && NOW - m.last < 2 * DAY).slice(0, 3).map(fila);
    const depura = ${process.env.PARTE_DEBUG ? "true" : "false"} ? menciones(c, 30).filter(m => m.tono === "cri").slice(0, 12).map(m => { const f = fichaDe(m); return [m.lead.t.slice(0, 50), f.prio, exigeRespuesta(m) ? "exige" : "-", NOW - m.last > 7 * DAY ? "vieja" : "vigente", m.notas.map(n => n.m).join(",")].join(" | "); }) : [];
    const ini = new Date(NOW); ini.setHours(0, 0, 0, 0); const serie = [0, 1, 2, 3, 4, 5, 6].map(() => ({pos: 0, neu: 0, cri: 0}));
    menciones(c, 7).forEach(m => { const k = Math.round((ini - new Date(m.last).setHours(0, 0, 0, 0)) / DAY); if (k >= 0 && k < 7) serie[6 - k][m.tono]++; });
    const t24 = {pos: 0, neu: 0, cri: 0}; menciones(c, 1).forEach(m => { t24[m.tono]++; });
    return JSON.stringify({crit, dia, pos, graves, serie, t24, depura, vencidas: pendientesViejas(c).length, generado: ${JSON.stringify(j.generado || null)}});
  })()`));
  if (d.depura && d.depura.length) console.log("Críticas de 30 días:\n" + d.depura.join("\n"));
  d.crit = agrupar(d.crit);
  d.leidas = j.fuentes ? { ok: j.fuentes.leidas, total: j.fuentes.total } : null; d.generado = j.generado || null;
  return d;
}

const esc = s => String(s || "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;

function correo(d, fecha) {
  const C = { ink: "#141414", mut: "#555555", line: "#DADADA", bg: "#FFFFFF", sup2: "#F5F5F2", acc: "#2B4BE0", accS: "#EEF1FD", cri: "#B3261E", criS: "#F8E3E1", criI: "#9A1F18", pos: "#1E6B3F", posS: "#E3F1E8", neu: "#CC9A10", neuS: "#FBEFD9", neuI: "#8F560C", gris: "#858A93", grisS: "#EEEFF1", grisI: "#4F545C" };
  const F = "Inter,Arial,Helvetica,sans-serif", SERIF = "'Source Serif 4','Newsreader',Georgia,'Times New Roman',serif";
  const app = h => `${URL_BASE}/app#${h}`;
  const corta = (t, n) => { t = String(t || "").replace(/\s+/g, " ").trim(); if (t.length <= n) return t; const c = t.slice(0, n); return c.slice(0, c.lastIndexOf(" ") > n * 0.6 ? c.lastIndexOf(" ") : n).replace(/[ ,;:.]+$/, "") + "…"; };
  const hora = d.generado ? new Date(d.generado).toLocaleString("es-CL", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/Santiago" }) : "";
  const fechaMay = fecha[0].toUpperCase() + fecha.slice(1);
  const hay = d.crit.length + d.graves.length;
  const asunto = `PregonIA · Parte ${COMUNA} · ${fecha.replace(",", "")}: ` + (d.crit.length ? plural(d.crit.length, "crítica pide decisión", "críticas piden decisión") : d.graves.length ? "hecho grave en la comuna" : "sin críticas abiertas");
  const corto = !hay && !d.dia.length && !d.pos.length;
  const principal = d.crit[0] || d.graves[0];
  const veredicto = d.crit.length ? `${plural(d.crit.length, "crítica pide decisión", "críticas piden decisión")} hoy.${principal ? " La más urgente: " + corta(principal.t, 70) : ""}` : d.graves.length ? `Hecho grave en la comuna: ${corta(principal.t, 90)}` : `Sin críticas abiertas ni hechos graves.${d.dia.length ? " " + plural(d.dia.length, "titular", "titulares") + " en las últimas 24 horas." : " Sin noticias nuevas en 24 horas."}`;

  const logo = `<table role="presentation" cellpadding="0" cellspacing="0"><tr><td valign="bottom" style="padding-right:9px"><table role="presentation" cellpadding="0" cellspacing="0"><tr valign="bottom"><td width="5" height="7" bgcolor="#9FB0F2" style="font-size:0;line-height:0">&nbsp;</td><td width="2" style="font-size:0">&nbsp;</td><td width="5" height="12" bgcolor="#6F86E8" style="font-size:0;line-height:0">&nbsp;</td><td width="2" style="font-size:0">&nbsp;</td><td width="5" height="18" bgcolor="${C.acc}" style="font-size:0;line-height:0">&nbsp;</td></tr></table></td><td style="font:700 25px ${SERIF};color:${C.ink};letter-spacing:-.01em">PregonIA</td></tr></table>`;

  const kpi = (n, lbl, col, soft) => `<td width="33%" valign="top" style="padding:0 4px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td bgcolor="${soft}" align="center" style="background:${soft};border-radius:14px;padding:12px 6px"><div style="font:700 30px ${SERIF};color:${col};line-height:1">${n}</div><div style="font:600 13px ${F};color:${C.ink};margin-top:5px">${lbl}</div></td></tr></table></td>`;
  const kpis = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed"><tr>${kpi(d.crit.length, "Decisión", C.cri, C.criS)}${kpi(d.dia.length, "Titulares", C.acc, C.accS)}${kpi(d.pos.length, "Oportunidades", C.pos, C.posS)}</tr></table>`;

  const t = d.t24, tot = t.pos + t.neu + t.cri;
  const seg = (n, col) => n ? `<td width="${Math.max(6, Math.round(n * 100 / tot))}%" bgcolor="${col}" height="14" style="font-size:0;line-height:0">&nbsp;</td>` : "";
  const leyenda = (n, col, a, b) => `<td style="padding-right:14px;font:13px ${F};color:${C.mut}"><span style="color:${col};font-size:14px">&#9632;</span> ${plural(n, a, b)}</td>`;
  const tonoBar = tot ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${seg(t.cri, C.cri)}${seg(t.neu, C.gris)}${seg(t.pos, C.pos)}</tr></table><table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:7px"><tr>${leyenda(t.cri, C.cri, "crítica", "críticas")}${leyenda(t.neu, C.gris, "neutra", "neutras")}${leyenda(t.pos, C.pos, "positiva", "positivas")}</tr></table>` : `<p style="margin:0;font:13px ${F};color:${C.mut}">Sin menciones nuevas en las últimas 24 horas.</p>`;

  const mx = Math.max(1, ...d.serie.map(x => x.pos + x.neu + x.cri)), px = 48 / mx;
  const dias = [6, 5, 4, 3, 2, 1, 0].map(k => new Date(Date.now() - k * 864e5).toLocaleDateString("es-CL", { weekday: "short", timeZone: "America/Santiago" }).replace(".", "").slice(0, 3));
  const barra = (x, i) => { const parts = [["cri", C.cri], ["neu", C.gris], ["pos", C.pos]].filter(([k]) => x[k]).map(([k, col]) => `<tr><td height="${Math.max(3, Math.round(x[k] * px))}" bgcolor="${col}" style="font-size:0;line-height:0">&nbsp;</td></tr>`).join(""), n = x.pos + x.neu + x.cri;
    return `<td align="center" valign="bottom" style="padding:0 5px"><div style="font:700 12px ${F};color:${C.ink};padding-bottom:3px">${n || ""}</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${parts || `<tr><td height="2" bgcolor="${C.line}" style="font-size:0;line-height:0">&nbsp;</td></tr>`}</table><div style="font:${i === 6 ? 700 : 400} 12px ${F};color:${i === 6 ? C.ink : C.mut};padding-top:4px">${i === 6 ? "hoy" : dias[i]}</div></td>`; };
  const serie = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed"><tr valign="bottom">${d.serie.map(barra).join("")}</tr></table>`;

  const chip = (txt, col, fondo, tinta) => `<span style="display:inline-block;background:${fondo};color:${tinta};font:700 12px ${F};padding:3px 10px;border-radius:99px">${txt}</span>`;
  const enl = x => x.url ? `<a href="${esc(x.url)}" style="color:${C.acc};text-decoration:none;font-weight:600">${esc(x.medio)} &#8599;</a>` : `<b>${esc(x.medio)}</b>`;
  // Una fuente: va en la línea del medio. Dos o más: lista corta debajo.
  const fuentes = f => { const l = f.fuentes || []; if (l.length < 2) return "";
    const n = l.length <= 4 ? l.length : 3, ver = l.slice(0, n).map(enl).join(" · "), mas = l.length - n;
    return `<div style="margin-top:9px;padding-top:8px;border-top:1px solid ${C.line};font:13px/1.5 ${F};color:${C.mut}"><b style="font:700 11px ${F};letter-spacing:.07em;text-transform:uppercase">Fuentes (${l.length})</b><br>${ver}${mas > 0 ? ` · <a href="${app("menciones")}" style="color:${C.acc};text-decoration:none;font-weight:600">+${mas} en la app</a>` : ""}</div>`; };
  const meta = f => { const l = f.fuentes || [], uno = l.length === 1 ? l[0] : null;
    return `${uno ? enl(uno) : esc(f.medio)} · ${esc(f.hace)}${f.medios > 1 ? ` · en ${plural(f.medios, "medio", "medios")}` : ""}${f.relacionadas ? ` · ${plural(f.relacionadas, "publicación relacionada", "publicaciones relacionadas")}` : ""}`; };
  const card = (f, col, chipTxt, chipFondo, chipTinta, cta) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 12px;border:1px solid ${C.line};border-left:4px solid ${col};border-radius:14px"><tr><td bgcolor="#ffffff" style="padding:14px 16px">${chip(chipTxt, col, chipFondo, chipTinta)}${f.area ? ` <span style="font:13px ${F};color:${C.mut};margin-left:6px">${esc(f.area)}</span>` : ""}<div style="margin:8px 0 4px;font:700 19px/1.3 ${SERIF}"><a href="${esc(f.url || app("menciones"))}" style="color:${C.ink};text-decoration:none">${esc(f.t)}</a></div><div style="font:13px/1.4 ${F};color:${C.mut}">${meta(f)}</div>${f.res && f.res.length > 40 ? `<p style="margin:8px 0 0;font:14px/1.5 ${F};color:#333333">${esc(corta(f.res, 150))}</p>` : ""}${fuentes(f)}${cta ? `<p style="margin:10px 0 0"><a href="${app("menciones")}" style="font:700 13px ${F};color:${C.acc};text-decoration:none">${cta} &rarr;</a></p>` : ""}</td></tr></table>`;
  const colorTono = t => t === "cri" ? C.cri : t === "pos" ? C.pos : C.gris;
  const linea = f => `<tr><td style="padding:9px 0;border-bottom:1px solid ${C.line}"><span style="color:${colorTono(f.tono)};font-size:11px">&#9679;</span> <a href="${esc(f.url || app("menciones"))}" style="font:600 15px/1.35 ${F};color:${C.ink};text-decoration:none">${esc(f.t)}</a><div style="font:13px ${F};color:${C.mut};margin:2px 0 0 15px">${meta(f)}</div></td></tr>`;
  const titulo = (n, txt) => `<div style="margin:28px 0 12px;border-left:4px solid ${C.ink};padding-left:10px;font:700 21px/1.2 ${SERIF};color:${C.ink}">${txt}</div>`;

  let cuerpo = "", n = 0;
  const num = () => String(++n).padStart(2, "0");
  if (corto) cuerpo = `<p style="margin:22px 0 0;font:15px/1.5 ${F}">No hubo noticias nuevas sobre ${esc(COMUNA)} en las últimas 24 horas.</p>`;
  else {
    const vis = d.crit.slice(0, 3), mas = d.crit.length - vis.length;
    cuerpo = titulo(num(), "Requiere decisión hoy") + (vis.length ? vis.map(f => f.prio === "P1" ? card(f, C.cri, "Crisis", C.criS, C.criI, "Preparar respuesta") : card(f, C.neu, "Atender", C.neuS, C.neuI, "Preparar respuesta")).join("") + (mas > 0 ? `<p style="margin:0 0 4px;font:13px ${F};color:${C.mut}">y ${plural(mas, "tema más", "temas más")} en la app</p>` : "") : `<p style="margin:0;font:14px ${F};color:${C.mut}">Sin críticas abiertas que pidan decisión.</p>`);
    if (d.graves.length) cuerpo += titulo(num(), "Hechos graves en la comuna") + d.graves.map(f => card(f, C.neu, "Hecho grave", C.neuS, C.neuI, "")).join("");
    cuerpo += titulo(num(), "Titulares de las últimas 24 horas") + (d.dia.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${d.dia.map(linea).join("")}</table>` : `<p style="margin:0;font:14px ${F};color:${C.mut}">Sin noticias nuevas.</p>`);
    if (d.pos.length) cuerpo += titulo(num(), "Oportunidades para difundir") + d.pos.map(f => card(f, C.pos, "Oportunidad", C.posS, C.pos, "")).join("");
    if (d.vencidas) cuerpo += `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:18px"><tr><td bgcolor="${C.neuS}" style="background:${C.neuS};border-radius:14px;padding:11px 14px;font:13px/1.45 ${F};color:${C.neuI}"><b>${plural(d.vencidas, "tema lleva", "temas llevan")} más de 7 días sin decisión.</b> Se revisan desde Menciones.</td></tr></table>`;
  }
  const pulso = titulo(num(), "Pulso de medios") + `<div style="font:13px ${F};color:${C.mut};margin:0 0 8px">Tono de lo publicado en las últimas 24 horas</div>${tonoBar}<div style="font:13px ${F};color:${C.mut};margin:18px 0 8px">Menciones por día</div>${serie}`;

  const metodo = [`${d.leidas ? `${d.leidas.ok} de ${d.leidas.total} fuentes leídas` : "Lectura de medios"}${hora ? ` · datos al ${hora} h` : ""}.`, "«Pide decisión»: la crítica exige respuesta y tiene menos de 7 días. Las notas de un mismo hecho se agrupan en una línea.", "Licitaciones y avisos oficiales no cuentan como titulares. Cada enlace lleva a la nota original del medio."];
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><title>${esc(asunto)}</title></head><body style="margin:0;background:${C.bg};font-family:${F};color:${C.ink}"><div style="display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#ffffff">${esc(veredicto)}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${C.bg}" style="background:${C.bg}"><tr><td align="center" style="padding:0 10px 20px"><table role="presentation" width="640" cellpadding="0" cellspacing="0" style="max-width:640px;width:100%"><tr><td style="padding:20px 0 14px;border-bottom:2px solid ${C.ink}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td>${logo}</td><td align="right" style="font:600 12px ${F};color:${C.mut};letter-spacing:.08em;text-transform:uppercase">Parte de las 07:30</td></tr></table><div style="font:700 16px ${F};color:${C.ink};margin-top:12px">Municipalidad de ${esc(COMUNA)}</div><div style="font:14px ${F};color:${C.mut};margin-top:2px">${esc(fechaMay)}</div></td></tr><tr><td style="padding:22px 0 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td bgcolor="${C.accS}" style="background:${C.accS};border-radius:14px;padding:14px 16px"><div style="font:700 12px ${F};letter-spacing:.08em;text-transform:uppercase;color:${C.acc};margin-bottom:4px">Resumen del día</div><div style="font:600 17px/1.4 ${F};color:${C.ink}">${esc(veredicto)}</div></td></tr></table><div style="height:16px;line-height:16px;font-size:0">&nbsp;</div>${kpis}</td></tr><tr><td style="padding:0 0 24px;border-bottom:1px solid ${C.line}">${cuerpo}${pulso}<p style="margin:28px 0 0"><a href="${app("inicio")}" style="background:${C.acc};color:#fff;font:700 14px ${F};padding:12px 22px;border-radius:99px;text-decoration:none;display:inline-block">Abrir mi edición en PregonIA</a></p></td></tr><tr><td bgcolor="${C.sup2}" style="background:${C.sup2};border-radius:14px;padding:16px 20px"><div style="font:700 12px ${F};letter-spacing:.09em;text-transform:uppercase;color:${C.ink};margin-bottom:6px">Trazabilidad del parte</div>${metodo.map(l => `<div style="font:13px/1.55 ${F};color:${C.mut}">${esc(l)}</div>`).join("")}<div style="font:13px ${F};color:${C.mut};margin-top:10px">PregonIA · Monitoreo de medios · <a href="${URL_BASE}" style="color:${C.acc};text-decoration:none">pregonia.cl</a></div></td></tr></table></td></tr></table></body></html>`;

  const bloque = (tit, l) => l.length ? "\n" + tit + "\n" + l.map(f => `- ${f.t}\n  ${f.medio} · ${f.hace}${f.medios > 1 ? ` · en ${f.medios} medios` : ""}` + (f.fuentes || []).filter(x => x.url).slice(0, 4).map(x => `\n  Fuente: ${x.medio} (${x.cuando}) ${x.url}`).join("")).join("\n") : "";
  const txt = [`PregonIA · Parte de las 07:30 · ${COMUNA} · ${fechaMay}`, veredicto,
    bloque("REQUIERE DECISIÓN HOY", d.crit.slice(0, 3)), bloque("HECHOS GRAVES", d.graves), bloque("TITULARES DE 24 HORAS", d.dia), bloque("OPORTUNIDADES PARA DIFUNDIR", d.pos),
    d.vencidas ? `\n${plural(d.vencidas, "tema lleva", "temas llevan")} más de 7 días sin decisión.` : "", "\nTrazabilidad: " + metodo.join(" "), `\nAbrir mi edición: ${app("inicio")}`].filter(Boolean).join("\n");
  return { asunto, html, txt };
}

async function avisarFalla(motivo) {  // si el parte no sale, se avisa a quien administra (PARTE_ALERTA), no a los destinatarios
  const para = (process.env.PARTE_ALERTA || "").split(",").map(s => s.trim()).filter(Boolean), key = process.env.RESEND_API_KEY;
  if (!para.length || !key) { console.log("::warning::Falló el parte y no hay PARTE_ALERTA o RESEND_API_KEY para avisarlo."); return; }
  const corrida = process.env.GITHUB_RUN_ID ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}` : "";
  const texto = `El parte de hoy no salió.\n\nMotivo: ${motivo}\n${corrida ? "\nCorrida: " + corrida + "\n" : ""}\nPuedes reintentarlo desde Actions › Parte diario › Run workflow.`;
  try {
    const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { authorization: "Bearer " + key, "content-type": "application/json" },
      body: JSON.stringify({ from: process.env.PARTE_REMITENTE || "PregonIA <parte@pregonia.cl>", to: para, subject: "PregonIA · El parte de hoy no salió", text: texto }) });
    console.log("Aviso de falla:", r.status);
  } catch (e) { console.log("No se pudo enviar el aviso de falla:", e.message); }
}

(async () => {
  const run = cargarApp();
  const j = await leerNotas();
  const fecha = new Date().toLocaleDateString("es-CL", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Santiago" });
  const parte = correo(armar(run, j), fecha);
  const vista = arg("vista"); if (vista && vista !== true) fs.writeFileSync(vista, parte.html);
  console.log("Asunto:", parte.asunto);
  if (arg("sin-enviar")) return;
  const para = (process.env.PARTE_DESTINATARIOS || "").split(",").map(s => s.trim()).filter(Boolean), key = process.env.RESEND_API_KEY;
  if (!para.length || !key) { console.log("::notice::Faltan PARTE_DESTINATARIOS o RESEND_API_KEY; no se envía."); return; }
  const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { authorization: "Bearer " + key, "content-type": "application/json" },
    body: JSON.stringify({ from: process.env.PARTE_REMITENTE || "PregonIA <parte@pregonia.cl>", to: para, subject: parte.asunto, html: parte.html, text: parte.txt }) });
  const out = await r.text(); console.log("Resend:", r.status, out.slice(0, 200));
  if (!r.ok) { await avisarFalla("Resend rechazó el envío (HTTP " + r.status + "): " + out.slice(0, 200)); process.exit(1); }
})().catch(async e => { console.error(e.message); await avisarFalla(e.message); process.exit(1); });
