// Quién puede usar las funciones que cuestan dinero (IA y voz): una cuenta de cliente activa, un editor de Redacción o una prueba gratis vigente.
// - Clientes y editores: el token de su sesión de Supabase (cabecera Authorization).
// - Prueba gratis: un pase firmado por el servidor al validar el correo (cabecera X-Pase). No lleva el correo, solo su resumen, y vence con la prueba.
// Cada persona tiene un cupo diario que se cuenta en la base (función usar_cupo de supabase/esquema.sql).
// Variables opcionales: IA_CUPO_CLIENTE (200), IA_CUPO_PRUEBA (40), VOZ_CUPO_CLIENTE (120), VOZ_CUPO_PRUEBA (40), NOTICIAS_CUPO_CLIENTE y
// NOTICIAS_CUPO_PRUEBA (40). La firma usa una clave derivada de SUPABASE_SECRET_KEY: si esa clave cambia, las pruebas vigentes validan su correo otra vez.
// El guion bajo evita que Vercel lo publique como ruta.
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { sb, json } from "./_servidor.js";

const CUPOS = {ia: {cliente: 200, prueba: 40}, voz: {cliente: 120, prueba: 40}, noticias: {cliente: 40, prueba: 40}};
const MEMORIA_MS = 5 * 60 * 1000;
const sesiones = new Map(); // sesiones ya comprobadas por esta instancia, para no consultar la base en cada escena de un video

// Correos de demostración comercial (PRUEBA_SIN_LIMITE, separados por coma). Al quitar uno de la lista, su pase deja de servir.
export const SIN_LIMITE = (process.env.PRUEBA_SIN_LIMITE || "avillalobos@altkimia.com").split(",").map(x => x.trim().toLowerCase()).filter(Boolean);

const resumen = t => createHash("sha256").update(String(t)).digest("hex").slice(0, 32);
const firma = cuerpo => createHmac("sha256", createHmac("sha256", process.env.SUPABASE_SECRET_KEY || "").update("pregonia-pase-v1").digest()).update(cuerpo).digest("base64url");

export function crearPase(correo, hasta, demo = false){
  const cuerpo = Buffer.from(JSON.stringify({c: resumen(String(correo).toLowerCase()), h: Date.parse(hasta), ...(demo ? {d: 1} : {})})).toString("base64url");
  return cuerpo + "." + firma(cuerpo);
}
export function leerPase(pase){
  if (!process.env.SUPABASE_SECRET_KEY || typeof pase !== "string" || pase.length > 400) return null;
  const [cuerpo, f, sobra] = pase.split("."); if (!cuerpo || !f || sobra !== undefined) return null;
  const a = Buffer.from(f), b = Buffer.from(firma(cuerpo)); if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  let d; try { d = JSON.parse(Buffer.from(cuerpo, "base64url").toString("utf8")); } catch { return null; }
  if (!d || !d.c || !(d.h > Date.now())) return null;
  if (d.d && !SIN_LIMITE.some(c => resumen(c) === d.c)) return null;
  return {tipo: "prueba", clave: "p:" + d.c};
}

/* Sesión de un cliente con su cuenta activa, o de un editor de Redacción. Lanza un error si la base no responde. */
async function leerSesion(token){
  const k = resumen(token), previa = sesiones.get(k); if (previa && previa.hasta > Date.now()) return previa.quien;
  const r = await fetch(`${process.env.SUPABASE_URL}/auth/v1/user`, {headers: {apikey: process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_SECRET_KEY, authorization: "Bearer " + token}, signal: AbortSignal.timeout(8000)});
  if (r.status >= 500) throw new Error("Supabase Auth " + r.status);
  if (!r.ok) return null;
  const u = await r.json(); if (!u || !u.id) return null;
  const [perfil, ed] = await Promise.all([sb(`perfiles?id=eq.${u.id}&select=municipios(activo)`), sb(`editores?usuario=eq.${u.id}&select=usuario`)]);
  const activo = Boolean(perfil && perfil[0] && perfil[0].municipios && perfil[0].municipios.activo);
  if (!activo && !(ed && ed.length)) return null;
  const quien = {tipo: "cliente", clave: "u:" + u.id};
  if (sesiones.size > 1000) sesiones.clear();
  sesiones.set(k, {quien, hasta: Date.now() + MEMORIA_MS});
  return quien;
}

/* Devuelve null si puede seguir, o la respuesta de error que hay que entregar. Descuenta uno del cupo diario. */
export async function exigirAcceso(req, uso){
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SECRET_KEY) return json({error: "El servicio no está disponible por ahora."}, 503);
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  let quien = null;
  try { quien = (token && await leerSesion(token)) || leerPase(req.headers.get("x-pase")); }
  catch (e) { console.error("acceso", e.message); return json({error: "No pudimos comprobar tu acceso. Intenta de nuevo en un momento."}, 503); }
  if (!quien) return json({error: "Ingresa con tu cuenta o activa la prueba gratis para usar esta función."}, 401);
  const tope = Math.max(1, parseInt(process.env[`${uso.toUpperCase()}_CUPO_${quien.tipo.toUpperCase()}`], 10) || CUPOS[uso][quien.tipo]);
  try {
    if (await sb("rpc/usar_cupo", {method: "POST", body: {p_clave: uso + ":" + quien.clave, p_tope: tope}}) === false)
      return json({error: "Llegaste al máximo de hoy para esta función. Mañana se renueva."}, 429);
  } catch (e) { console.error("cupo", e.message); }  // sin el contador (esquema sin actualizar) sigue el freno por IP de cada función
  return null;
}
