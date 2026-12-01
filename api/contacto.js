// Formulario de contacto de la página del servicio (/servicio).
// Guarda la solicitud en Supabase (tabla contactos, solo accesible con la clave secreta) y avisa por correo con Resend.
// Variables: SUPABASE_URL y SUPABASE_SECRET_KEY (guardar), RESEND_API_KEY y AVISOS_REMITENTE (correo),
// CONTACTO_DESTINO (por defecto soporte@altkimia.cl). Si no se logra ni guardar ni avisar, responde error
// para que la página ofrezca escribir directo al correo.
import { sb, json } from "./_servidor.js";
import { pruebaPOST } from "./_prueba.js";
import { aprobacion } from "./_aprobacion.js";

const VENTANA_MS = 10 * 60 * 1000, LIMITE = 5;
const visitas = new Map(); // freno simple por IP e instancia
const INTERESES = ["Municipio", "Parlamentario", "Otra autoridad", "Comunicaciones o prensa", "Otro"];
// Embudo de demostración (/demo): preguntas de calificación. Las listas son cerradas: lo que no esté aquí se descarta.
const DEMO = {
  dotacion: ["Nadie dedicado", "1 persona", "2 o más personas"],
  problema: ["Enterarme a tiempo de lo que sale", "Medir hasta dónde llegó un tema", "Preparar la respuesta", "Solo estoy explorando"],
  plazo: ["Este mes", "Este semestre", "Solo explorando"],
  decide: ["Decido yo", "Mi jefatura o el concejo", "Compra pública o licitación", "No lo sé aún"]
};
const eleg = (v, lista) => lista.includes(v) ? v : null;
// Encaja con el cliente ideal: institución pública o autoridad, con un problema concreto y un plazo que no sea "solo explorando".
const calificaDemo = c => ["Municipio", "Parlamentario", "Otra autoridad", "Comunicaciones o prensa"].includes(c.interes) && c.problema !== "Solo estoy explorando" && c.plazo !== "Solo explorando";
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
const corto = (v, n) => String(v ?? "").trim().slice(0, n);

function excedido(ip){
  const ahora = Date.now(), lista = (visitas.get(ip) || []).filter(t => ahora - t < VENTANA_MS);
  lista.push(ahora); visitas.set(ip, lista); if (visitas.size > 5000) visitas.clear();
  return lista.length > LIMITE;
}

async function avisarCorreo(c){
  if (!process.env.RESEND_API_KEY) return false;
  const destino = process.env.CONTACTO_DESTINO || "soporte@altkimia.cl";
  const filas = [["Nombre", c.nombre], ["Cargo", c.cargo], ["Institución o comuna", c.institucion], ["Correo", c.correo], ["Celular", c.telefono], ["Interés", c.interes], ["Equipo de comunicaciones", c.dotacion], ["Problema a resolver", c.problema], ["Plazo", c.plazo], ["Quién decide", c.decide],
    ["Calificación demo", c.calificado === undefined ? "" : c.calificado ? "Encaja: ofrecer agenda" : "No encaja aún: ofrecer prueba gratis"], ["Mensaje", c.mensaje]]
    .filter(([, v]) => v).map(([k, v]) => `<tr><td style="padding:6px 12px 6px 0;color:#555;vertical-align:top">${k}</td><td style="padding:6px 0;white-space:pre-wrap">${esc(v)}</td></tr>`).join("");
  const r = await fetch("https://api.resend.com/emails", {method: "POST", signal: AbortSignal.timeout(10000),
    headers: {authorization: "Bearer " + process.env.RESEND_API_KEY, "content-type": "application/json"},
    body: JSON.stringify({from: process.env.AVISOS_REMITENTE || "PregonIA <pregonia@avala.altkimia.com>", to: [destino], reply_to: c.correo,
      subject: `${c.calificado === undefined ? "Contacto" : c.calificado ? "Demo (encaja)" : "Demo (no encaja)"} PregonIA · ${c.institucion || c.nombre}`,
      html: `<div style="font:14px/1.5 Arial,sans-serif;color:#141414;max-width:560px"><p style="font-weight:700;margin:0 0 10px">Nueva solicitud desde www.pregonia.cl</p><table role="presentation" cellspacing="0" cellpadding="0">${filas}</table></div>`})});
  return r.ok;
}

export async function POST(req){
  { const t = new URL(req.url).searchParams.get("aprobar"); if (t !== null) return aprobacion(req, t); }  // respuesta de quien aprueba por enlace (/aprobar/<código>)
  if (new URL(req.url).searchParams.has("prueba")) return pruebaPOST(req);  // inscripción de la prueba gratis
  const propio = new URL(req.url).origin, origen = req.headers.get("origin");
  if (origen && origen !== propio) return json({error: "Origen no permitido"}, 403);
  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "anonimo";
  if (excedido(ip)) return json({error: "Recibimos varias solicitudes desde tu conexión. Intenta en unos minutos."}, 429);
  let d; try { d = await req.json(); } catch { return json({error: "Solicitud inválida"}, 400); }
  if (d && d.sitio) return json({ok: true}); // campo trampa: lo llenan los robots, no las personas
  const c = {nombre: corto(d?.nombre, 120), cargo: corto(d?.cargo, 120), institucion: corto(d?.institucion, 160), correo: corto(d?.correo, 160).toLowerCase(),
    telefono: corto(d?.telefono, 40), interes: INTERESES.includes(d?.interes) ? d.interes : "Otro", mensaje: corto(d?.mensaje, 2000)};
  if (!c.nombre || !c.institucion) return json({error: "Falta tu nombre o tu institución."}, 400);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.correo)) return json({error: "Revisa el correo."}, 400);
  if (d?.consentimiento !== true) return json({error: "Necesitamos tu autorización para usar estos datos."}, 400);
  const demo = d?.modo === "demo";
  if (demo) {  // calificación del embudo /demo: el servidor decide, no el navegador
    c.dotacion = eleg(d?.dotacion, DEMO.dotacion); c.problema = eleg(d?.problema, DEMO.problema);
    c.plazo = eleg(d?.plazo, DEMO.plazo); c.decide = eleg(d?.decide, DEMO.decide);
    if (!c.dotacion || !c.problema || !c.plazo || !c.decide) return json({error: "Responde las cuatro preguntas."}, 400);
    c.calificado = calificaDemo(c);
  }
  const base = {nombre: c.nombre, cargo: c.cargo, institucion: c.institucion, correo: c.correo, telefono: c.telefono, interes: c.interes, mensaje: c.mensaje};
  const origenReg = corto(d?.origen, 60) || (demo ? "demo" : "servicio"), version = corto(d?.version, 20) || null;
  let guardado = false, correo = false;
  if (process.env.SUPABASE_URL && process.env.SUPABASE_SECRET_KEY) {
    try {
      const extra = demo ? {dotacion: c.dotacion, problema: c.problema, plazo: c.plazo, decide: c.decide, calificado: c.calificado} : {};
      try { await sb("contactos", {method: "POST", body: {...base, ...extra, origen: origenReg, version_privacidad: version}, prefer: "return=minimal"}); }
      catch (e) {
        if (!demo) throw e;  // si aún no se aplicó la migración de columnas, se guarda igual con las respuestas dentro del mensaje
        const resumen = `[Demo] Equipo: ${c.dotacion} · Problema: ${c.problema} · Plazo: ${c.plazo} · Decide: ${c.decide} · ${c.calificado ? "encaja" : "no encaja"}`;
        await sb("contactos", {method: "POST", body: {...base, mensaje: (resumen + (c.mensaje ? "\n" + c.mensaje : "")).slice(0, 2000), origen: origenReg, version_privacidad: version}, prefer: "return=minimal"});
      }
      guardado = true;
    } catch (e) { console.error("contacto guardar", e.message); }
  }
  try { correo = await avisarCorreo(c); } catch (e) { console.error("contacto correo", e.message); }
  if (!guardado && !correo) return json({error: "No pudimos registrar tu solicitud. Escríbenos a soporte@altkimia.cl."}, 502);
  if (!demo) return json({ok: true});
  // La agenda solo se entrega a quien encaja. DEMO_AGENDA_URL: enlace de Calendly de la demostración (variable de entorno en Vercel).
  return json({ok: true, calificado: c.calificado, agenda: c.calificado && /^https:\/\/calendly\.com\//.test(process.env.DEMO_AGENDA_URL || "") ? process.env.DEMO_AGENDA_URL : null});
}
export const GET = req => { const t = new URL(req.url).searchParams.get("aprobar"); return t !== null ? aprobacion(req, t) : json({ok: true}); };
