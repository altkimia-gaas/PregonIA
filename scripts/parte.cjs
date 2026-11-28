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
  filas.forEach(f => { const w = palabras(f.t), g = out.find(o => [...w].filter(x => o.w.has(x)).length >= 3); if (g) { g.f.relacionadas = (g.f.relacionadas || 0) + 1; g.f.medios = Math.max(g.f.medios, f.medios); } else out.push({ f: { ...f }, w }); });
  return out.map(o => o.f);
}
function armar(run, j) {
  run(`S.org = ${JSON.stringify(COMUNA)}; aplicarReales(${JSON.stringify(j)}, ${JSON.stringify(COMUNA)}, null);`);
  const d = JSON.parse(run(`(() => {
    const c = cuenta(), fila = m => { const f = fichaDe(m); return {t: m.lead.t, medio: medioN(m.lead), hace: ago(m.last), medios: m.notas.length, tono: m.tono, prio: f.prio, area: areaDe(m) || "", url: m.lead.url || ""}; };
    const crit = pendientes(c).slice().sort((a, b) => (fichaDe(a).prio === "P1" ? 0 : 1) - (fichaDe(b).prio === "P1" ? 0 : 1) || b.last - a.last).slice(0, 5).map(fila);
    const posM = sobreCuenta(menciones(c, 2), c).filter(m => m.tono === "pos").slice(0, 3), enPos = new Set(posM.map(m => m.g));
    const RUIDO = /licitaci[oó]n|compras? [aá]gil|mercado p[uú]blico|adjudicaci[oó]n|orden de compra/i;
    const dia = sobreCuenta(menciones(c, 1), c).filter(m => m.tono !== "cri" && !enPos.has(m.g) && fichaDe(m).prio !== "R" && !RUIDO.test(m.lead.t) && !m.notas.every(n => OFICIALES[n.m])).slice(0, 6).map(fila), pos = posM.map(fila);
    const graves = menciones(c, 2).filter(m => m.grave && NOW - m.last < 2 * DAY).slice(0, 3).map(fila);
    const depura = ${process.env.PARTE_DEBUG ? "true" : "false"} ? menciones(c, 30).filter(m => m.tono === "cri").slice(0, 12).map(m => { const f = fichaDe(m); return [m.lead.t.slice(0, 50), f.prio, exigeRespuesta(m) ? "exige" : "-", NOW - m.last > 7 * DAY ? "vieja" : "vigente", m.notas.map(n => n.m).join(",")].join(" | "); }) : [];
    return JSON.stringify({crit, dia, pos, graves, depura, vencidas: pendientesViejas(c).length, generado: ${JSON.stringify(j.generado || null)}});
  })()`));
  if (d.depura && d.depura.length) console.log("Críticas de 30 días:\n" + d.depura.join("\n"));
  d.crit = agrupar(d.crit);
  return d;
}

const esc = s => String(s || "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;

function correo(d, fecha) {
  const li = (f, extra = "") => `<li style="margin:0 0 10px"><a href="${esc(f.url || URL_BASE + "/app#inicio")}" style="color:#1a1a1a;font-weight:600;text-decoration:none">${esc(f.t)}</a><br><span style="color:#666;font-size:13px">${esc(f.medio)} · ${esc(f.hace)}${f.medios > 1 ? " · en " + plural(f.medios, "medio", "medios") : ""}${f.relacionadas ? " · y " + plural(f.relacionadas, "publicación relacionada", "publicaciones relacionadas") : ""}${extra}</span></li>`;
  const sec = (tit, items, vacio) => `<h2 style="font-size:15px;margin:22px 0 8px;color:#1a1a1a">${tit}</h2>` + (items.length ? `<ul style="padding-left:18px;margin:0">${items.join("")}</ul>` : `<p style="margin:0;color:#666">${vacio}</p>`);
  const hay = d.crit.length + d.graves.length;
  const asunto = d.crit.length ? `Parte ${fecha}: ${plural(d.crit.length, "crítica pide decisión", "críticas piden decisión")}` : d.graves.length ? `Parte ${fecha}: hecho grave en la comuna` : `Parte ${fecha}: sin críticas abiertas`;
  const corto = !hay && !d.dia.length && !d.pos.length;
  const cuerpo = corto
    ? `<p style="margin:0">Sin críticas abiertas ni hechos graves. No hubo noticias nuevas sobre ${esc(COMUNA)} en las últimas 24 horas.</p>`
    : (d.crit.length ? sec("Piden decisión hoy", d.crit.map(f => li(f, ` · ${esc(f.prio === "P1" ? "Crisis" : "Atender")}`)), "") : `<p style="margin:0 0 4px">Sin críticas abiertas que pidan decisión.</p>`)
      + (d.graves.length ? sec("Hechos graves en la comuna", d.graves.map(f => li(f)), "") : "")
      + sec("Titulares de las últimas 24 horas", d.dia.map(f => li(f)), "Sin noticias nuevas.")
      + (d.pos.length ? sec("Oportunidades para difundir", d.pos.map(f => li(f)), "") : "")
      + (d.vencidas ? `<p style="margin:22px 0 0;color:#666;font-size:13px">${plural(d.vencidas, "tema lleva", "temas llevan")} más de 7 días sin decisión; se revisan desde Menciones.</p>` : "");
  const html = `<!doctype html><html lang="es"><body style="margin:0;background:#f4f2ee;font-family:Arial,Helvetica,sans-serif;color:#1a1a1a"><div style="max-width:620px;margin:0 auto;padding:24px"><div style="background:#fff;border-radius:10px;padding:24px"><p style="margin:0 0 4px;color:#666;font-size:13px">PregonIA · Parte de las 07:30</p><h1 style="font-size:20px;margin:0 0 14px">${esc(COMUNA)} · ${esc(fecha)}</h1>${cuerpo}<p style="margin:26px 0 0"><a href="${URL_BASE}/app#inicio" style="background:#2b50e6;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:600">Abrir mi edición</a></p></div></div></body></html>`;
  const txt = [`PregonIA · ${COMUNA} · ${fecha}`, "", d.crit.length ? "PIDEN DECISIÓN HOY\n" + d.crit.map(f => `- ${f.t} (${f.medio}, ${f.hace})`).join("\n") : "Sin críticas abiertas.", d.graves.length ? "\nHECHOS GRAVES\n" + d.graves.map(f => `- ${f.t}`).join("\n") : "", d.dia.length ? "\nÚLTIMAS 24 HORAS\n" + d.dia.map(f => `- ${f.t} (${f.medio})`).join("\n") : "", d.pos.length ? "\nOPORTUNIDADES\n" + d.pos.map(f => `- ${f.t}`).join("\n") : "", "", `${URL_BASE}/app#inicio`].filter(x => x !== "").join("\n");
  return { asunto, html, txt };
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
  if (!r.ok) process.exit(1);
})().catch(e => { console.error(e.message); process.exit(1); });
