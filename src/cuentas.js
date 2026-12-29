/* Cuentas: municipios con su alcalde o alcaldesa (las comunas de las regiones abiertas) y autoridades (diputados, senadores, consejeros regionales, concejales,
   gobernador regional y delegados presidenciales).
   Una cuenta de autoridad funciona con la misma lógica que la de un municipio: temas, menciones, reportes, respuestas y avisos,
   pero sus temas base son la persona y su territorio, y sus piezas y reportes están pensados para su cargo y su equipo.
   La entrada al sistema se elige por rol, zona y nombre. Nunca se inventan noticias sobre personas reales:
   las menciones de una autoridad salen solo de medios reales. */
const esAut = (c = cuenta()) => !!(c && c.perfil && c.perfil.tipo === "Autoridad");
const cargoCuenta = (c = cuenta()) => esAut(c) ? cargoDe(c.perfil.rol, c.perfil.g) : "";
function inst(c = cuenta()){ return esAut(c) ? `${cargoCuenta(c)} ${c.perfil.nombre}` : "Municipalidad de " + S.org; }
const territorio = (c = cuenta()) => esAut(c) ? c.perfil.comunas : [S.org];
/* Región de la cuenta: la de su comuna o de la primera comuna de su territorio. */
const regionCuenta = (c = cuenta()) => { const p = (c && c.perfil) || {}; return REGIONES[regionDeComuna(p.comuna || (p.comunas || [])[0] || S.org) || REGION_DEFECTO]; };
const datosLbl = () => esAut() ? "DATOS DE LA OFICINA" : "DATOS DEL MUNICIPIO";
const baseAutoridad = p => `[Completar] Comisiones o espacios que integra ${p.nombre}.\n[Completar] Proyectos, mociones o iniciativas que impulsa, con su estado.\n[Completar] Gestiones recientes en ${p.zonaNombre}, con fecha y resultado.\n[Completar] Vocería autorizada y contacto de prensa.`;

/* Temas base de una autoridad: la persona (por todas las formas en que la nombra la prensa) y su territorio. */
/* Temas propios de la persona: su nombre junto a palabras de su función (proyectos y votaciones, consejo, gestión) y a su partido.
   Exigen que la nota la nombre, así dos senadores de la misma circunscripción no quedan con los mismos temas. */
const PARTIDO_N = {PC: ["partido comunista", "comunista"], RN: ["renovacion nacional"], UDI: ["udi", "union democrata independiente"], PS: ["partido socialista", "socialista"],
  PPD: ["ppd", "partido por la democracia"], FA: ["frente amplio"], DC: ["democracia cristiana", "falange"], PDC: ["democracia cristiana", "falange"],
  REP: ["republicano", "republicanos", "partido republicano"], PREP: ["republicano", "republicanos", "partido republicano"], EVO: ["evopoli"], EVOP: ["evopoli"],
  PDG: ["partido de la gente", "pdg"], PL: ["partido liberal"], PNL: ["nacional libertario", "libertario"], PSC: ["social cristiano"], PR: ["partido radical"], FRVS: ["frvs", "regionalista verde"]};
function temasPropios(p){
  const v = (p.variantes || [p.nombre]).slice(), out = [], nom = p.nombre;
  const funcion = {
    diputado: [`Labor legislativa de ${nom}`, ["proyecto de ley", "mocion", "comision", "votacion", "voto", "sala", "tramitacion", "indicacion", "fiscalizacion", "oficio", "interpelacion", "acusacion constitucional"]],
    senador: [`Labor legislativa de ${nom}`, ["proyecto de ley", "mocion", "comision", "votacion", "voto", "sala", "tramitacion", "indicacion", "fiscalizacion", "oficio", "acusacion constitucional"]],
    core: [`${nom} en el consejo regional`, ["consejo regional", "core", "votacion", "voto", "sesion", "pleno", "comision", "fndr", "proyecto"]],
    gobernador: [`Gestión de ${nom}`, ["gobierno regional", "anuncio", "inversion", "fndr", "proyecto", "convenio", "licitacion", "programa"]],
    delegado: [`Gestión de ${nom}`, ["delegacion", "seguridad", "carabineros", "pdi", "emergencia", "gobierno", "ministro", "ministra"]],
    concejal: [`${nom} en el concejo`, ["concejo", "sesion", "votacion", "voto", "denuncia", "fiscalizacion", "alcalde", "alcaldesa"]]
  }[p.rol];
  if (funcion) out.push(T(funcion[0], "Candidato", v, funcion[1], [], {propio: true}));
  const part = PARTIDO_N[String(p.partido || "").toUpperCase().replace(/[^A-Z]/g, "")];
  if (part) out.push(T(`${nom} y su partido`, "Candidato", v, part.concat(["bancada", "directiva", "militancia", "militante"]), [], {propio: true}));
  return out;
}
function candidatosAut(p){
  const rp = REGIONES[regionDeComuna(p.comunas[0]) || REGION_DEFECTO];
  const cargo = cargoDe(p.rol, p.g), ctxTerr = ["comuna", "vecinos", normReg(rp.nombre), "municipio", "municipalidad", "alcalde", "alcaldesa", "gobierno regional", "core", "diputado", "diputada", "senador", "senadora"];
  const nucleo = [
    T(p.nombre, "Núcleo", p.variantes.slice(), [], [], {persona: true}),
    T(`${p.zonaNombre} (territorio)`, "Núcleo", p.comunas.slice(0, 40), p.comunas.length > 6 ? ctxTerr : [], ["marruecos", "colombia", "texas", "cartagena de indias"])
  ];
  const otros = temasPropios(p).concat([T(organoDe(p.rol, rp.id), "Candidato", [norm(organoDe(p.rol, rp.id)), cargo.toLowerCase()], p.comunas.length > 6 ? [normReg(rp.corto)] : p.comunas.slice())]);
  (p.agenda || []).forEach(a => { if (a.trim()) otros.push(T(a.trim(), "Agenda", [a.trim()])); });
  // Las ocho temáticas con la lente de su cargo y los dolores de su territorio; el contexto incluye su nombre, porque sus notas reales ya la nombran.
  Object.entries(ejesDe(p)).forEach(([key, s]) => otros.push(T(s.n, (p.sens || []).includes(key) ? "Sensibilidad" : "Descubrimiento", s.t.slice(), s.ctx.slice(), [], {sens: key})));
  return {nucleo, otros};
}
function crearCuentaAutoridad({rol, zona, a, nombre, g}){
  const z = zonaDe(rol, zona); if (!z) return null;
  const persona = a || {rol, zona, n: nombre.trim(), c: nombre.trim(), p: "", g};
  const perfil = {tipo: "Autoridad", rol, g: persona.g, zona, zonaNombre: rol === "concejal" ? "Comuna de " + z.n : z.n, comunas: z.comunas.slice(), autoridadId: a ? a.id : null,
    nombre: persona.n, completo: persona.c, partido: persona.p, variantes: variantesNombre(persona), plan: "regional", agenda: [], sens: sensDe(z.comunas), comuna: null};
  let key = persona.n; if (regionDeComuna(key) || (S.cuentas[key] && !esAut(S.cuentas[key]))) key += " (" + cargoDe(rol, persona.g) + ")";
  if (!S.cuentas[key]) { const pr = proponer(perfil); S.cuentas[key] = {perfil, temas: pr.base, sugeridos: pr.sugeridos, borradores: 0, caracterizada: true, visto: false, onbOculto: false, base: baseAutoridad(perfil), tv: TV}; }
  else {  // cuenta creada antes de los temas propios: se suman al comienzo de sus temas, sin tocar los que ya tiene
    const cu = S.cuentas[key], tiene = new Set(cu.temas.map(t => t.nombre));
    const faltan = temasPropios(cu.perfil).filter(t => !tiene.has(t.nombre)).map(t => ({...t, ...puntaje(t)}));
    if (faltan.length) { const i = cu.temas.findIndex(t => t.origen !== "Núcleo"); cu.temas.splice(i < 0 ? cu.temas.length : i, 0, ...faltan); }
  }
  return key;
}
/* Municipio de cualquier comuna de una región abierta, con su alcalde o alcaldesa: la persona se sigue por nombre como tema base. */
function crearCuentaMunicipio(c, a, nombre, g){
  if (!comunaAbierta(c)) return null;
  const persona = a || (nombre ? {rol: "alcalde", zona: c, n: nombre, c: nombre, p: "", g} : null);
  const extra = persona ? {autoridad: cargoDe("alcalde", persona.g) + " " + persona.n, alcaldeId: a ? a.id : null, g: persona.g, variantes: variantesNombre(persona)} : {autoridad: "", alcaldeId: null, variantes: []};
  const cu = S.cuentas[c];
  if (cu && !esAut(cu)) {
    if (cu.perfil.autoridad !== extra.autoridad || !cu.perfil.variantes) {
      Object.assign(cu.perfil, extra);
      const nuevo = candidatos(cu.perfil).nucleo[1], i = cu.temas.findIndex(t => t.origen === "Núcleo" && (t.terminos || []).includes("Alcalde de " + c));
      if (i >= 0) cu.temas[i] = {...nuevo, ...puntaje(nuevo)}; else cu.temas.splice(1, 0, {...nuevo, ...puntaje(nuevo)});
    }
    return c;
  }
  const perfil = {tipo: "Municipio", comuna: c, agenda: (AGENDA[c] || []).slice(), sens: sensDe([c]), plan: "comunal", ...extra}, pr = proponer(perfil);
  S.cuentas[c] = {perfil, temas: pr.base, sugeridos: pr.sugeridos, borradores: 0, caracterizada: false, visto: false, onbOculto: false, tv: TV};
  return c;
}
const munisCuenta = () => COMUNAS.concat(Object.keys(S.cuentas).filter(k => !COMUNAS.includes(k) && !esAut(S.cuentas[k])).sort((a, b) => a.localeCompare(b, "es")));
/* Selector del encabezado: municipios, autoridades ya agregadas y la opción de entrar con otra cuenta. */
function opcionesCuenta(){
  const auts = Object.keys(S.cuentas).filter(k => esAut(S.cuentas[k]));
  return `<optgroup label="Municipios">${munisCuenta().map(c => `<option value="${esc(c)}" ${c === S.org ? "selected" : ""}>${esc(c)}</option>`).join("")}</optgroup>`
    + (auts.length ? `<optgroup label="Autoridades">${auts.map(k => `<option value="${esc(k)}" ${k === S.org ? "selected" : ""}>${esc(k)} · ${esc(cargoCuenta(S.cuentas[k]))}</option>`).join("")}</optgroup>` : "")
    + `<option value="__entrar">Entrar con otra cuenta…</option>`;
}
function cambiarCuenta(key){
  if (!S.cuentas[key]) return;
  S.org = key; save();
  const sel = $("#org"); sel.innerHTML = opcionesCuenta(); sel.value = key;  // el cambio lee el valor del selector: primero debe existir la opción
  sel.dispatchEvent(new Event("change"));
}

/* Entrada por rol, territorio y nombre, en pasos: 1 cargo (o búsqueda directa por nombre), 2 comuna, 3 persona, 4 revisión.
   Siempre se pregunta la comuna, que todos conocen; el distrito, la circunscripción o la circunscripción provincial se deducen de ella.
   En el teléfono es una decisión por pantalla; desde 760 px se agrega un riel con los pasos. Sin sesión de cliente, la entrada exige
   la prueba gratis con el correo validado (ver «Prueba gratis» más abajo); reemplaza a la antigua contraseña común de la demo. */
const ENT = {paso: 1, reg: REGION_DEFECTO, rol: "", zona: "", comuna: "", sel: "", libre: "", g: "F", qn: "", qc: "", enPortada: false};
/* Región de la entrada: la de la zona elegida o, antes de elegirla, la marcada en el paso 1 (solo se muestra con más de una región abierta). */
const comunaAbierta = c => { const r = regionDeComuna(c); return !!(r && REGIONES[r].activa); };
const variasRegiones = () => regionesActivas().length > 1;
const entReg = () => REGIONES[(ENT.zona && regionDeZona(entRolN(), ENT.zona)) || ENT.reg] || REGIONES[REGION_DEFECTO];
const nCom = r => COMUNAS_DE(r.id).length, nProv = r => Object.keys(r.provincias).length;
const conRegion = (s, r) => s.replace(/ de Valparaíso$/, " de " + r.corto);
const ENT_ROLES = [
  {k: "municipio", n: "Alcalde o alcaldesa", s: "Municipalidad", corto: "Alcaldía", ic: "M3 21h18M5 21V9l7-5 7 5v12M9 21v-6h6v6"},
  {k: "concejal", n: "Concejal o concejala", s: "Concejo Municipal", corto: "Concejal/a", ic: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"},
  {k: "diputado", n: "Diputado o diputada", s: "Cámara de Diputadas y Diputados", corto: "Diputado/a", ic: "M3 18a9 9 0 0 1 18 0M7 18a5 5 0 0 1 10 0M3 21h18"},
  {k: "senador", n: "Senador o senadora", s: "Senado", corto: "Senador/a", ic: "M3 21h18M4 10h16M12 3l9 5H3l9-5M6 10v8M10 10v8M14 10v8M18 10v8"},
  {k: "core", n: "Consejero o consejera regional", s: "Consejo Regional de Valparaíso", corto: "Consejero/a regional", ic: "M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2M9 4v14M15 6v14"},
  {k: "gobernador", n: "Gobernador o gobernadora regional", s: "Gobierno Regional de Valparaíso", corto: "Gobernador/a", ic: "M5 21V4M5 4h12l-2.5 4L17 12H5"},
  {k: "delegado", n: "Delegado o delegada presidencial", s: "Delegación regional o provincial", corto: "Delegado/a", ic: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z"}
];
/* Cargos con un solo territorio por región: la zona queda elegida y el paso 2 solo la confirma. */
const ROL_FIJO = {senador: true, gobernador: true};
const zonaFija = (rol, reg = ENT.reg) => ROL_FIJO[rol] ? (zonasDeRegion(rol, reg)[0] || {}).id || "" : "";
const entFija = (rol = ENT.rol) => !!ROL_FIJO[rol];
const eIco = (d, cl = "ico") => `<svg class="${cl}" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const I_ATR = "M15 18l-6-6 6-6", I_X = "M6 6l12 12M18 6L6 18", I_OK = "M5 12l5 5 9-10", I_BUS = "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16M21 21l-4.3-4.3", I_PIN = "M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11M12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5", I_SIG = "M9 6l6 6-6 6", I_LAP = "M4 20h4L19 9l-4-4L4 16v4";
const entRolN = (rol = ENT.rol) => rol === "municipio" ? "alcalde" : rol;  // en un municipio, la persona que se elige es el alcalde
const entRol = () => ENT_ROLES.find(r => r.k === ENT.rol);
const unir = a => a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " y " + a[a.length - 1];
/* La zona electoral de cada cargo a partir de la comuna. */
function zonaDeComuna(rol, c){
  if (rol === "municipio" || rol === "concejal") return c;
  const reg = regionDeComuna(c) || ENT.reg;
  if (ROL_FIJO[rol]) return zonaFija(rol, reg);
  if (rol === "delegado") { const ds = zonasDeRegion("delegado", reg), z = ds.find(x => !esZonaRegional(x.id) && x.comunas.includes(c)) || ds.find(x => esZonaRegional(x.id)); return z ? z.id : ""; }  // la provincia de la capital regional: la delegación regional
  const z = (ZONAS[rol] || []).find(x => x.comunas.includes(c)); return z ? z.id : "";
}
const entZona = () => ENT.rol === "municipio" || ENT.rol === "concejal" ? (comunaAbierta(ENT.zona) ? {id: ENT.zona, n: ENT.zona, comunas: [ENT.zona]} : null) : zonaDe(ENT.rol, ENT.zona);
const entNombres = () => AUTORIDADES.filter(a => a.rol === entRolN() && a.zona === ENT.zona);
const entPersona = () => ENT.sel && ENT.sel !== "__otra" ? AUTORIDADES.find(x => x.id === ENT.sel) : null;
const entLibre = () => ENT.libre.trim().replace(/\s+/g, " ");
const entLibreOk = () => entLibre().length >= 5 && entLibre().split(" ").length >= 2;
const entPersonaOk = () => !!entPersona() || ((ENT.sel === "__otra" || ENT.rol === "concejal") && entLibreOk());
const entZonaCorta = (rol, zona) => rol === "alcalde" || rol === "municipio" || rol === "concejal" ? zona : ROL_FIJO[rol] || (rol === "delegado" && esZonaRegional(zona)) ? (REGIONES[regionDeZona(rol, zona)] || {}).nombre || "" : (zonaDe(rol, zona) || {}).n || "";
/* Texto del territorio: lo que la comuna elegida significa para ese cargo. */
function entTerritorio(largo){
  const z = entZona(); if (!z) return "";
  const c = ENT.comuna, otras = z.comunas.filter(x => x !== c);
  if (ENT.rol === "municipio" || ENT.rol === "concejal") return `Comuna de ${z.n} · Provincia de ${provinciaDe(z.n)}`;
  const r = entReg();
  if (ENT.rol === "senador") return `Circunscripción ${r.senado.circ} · las ${nCom(r)} comunas de la ${r.nombre}`;
  if (ENT.rol === "gobernador") return `${r.nombre} · ${nCom(r)} comunas · ${nProv(r)} provincias`;
  if (ENT.rol === "delegado") return esZonaRegional(z.id) ? (largo ? `Toda la ${r.nombre}; gobierna en forma directa la provincia de ${r.corto}: ` + unir(r.provincias[r.corto] || []) + "." : `Delegación regional · ${nCom(r)} comunas`)
    : (largo ? `${z.n}: ${unir(z.comunas)}.` : `${z.n} · ${z.comunas.length} ${z.comunas.length === 1 ? "comuna" : "comunas"}`);
  if (ENT.rol === "diputado") return c ? `${c} pertenece al ${z.n}, que agrupa ${z.comunas.length} comunas.` : `${z.n} · ${z.comunas.length} comunas`;
  const cupos = AUTORIDADES.filter(a => a.rol === "core" && a.zona === z.id).length;
  if (!largo) return `${z.n} · ${unir(z.comunas)}`;
  return c ? `${c} elige consejeros regionales en ${z.n}${otras.length ? ", junto a " + unir(otras) : ""} · ${cupos} cupos.` : `${z.n}: ${unir(z.comunas)} · ${cupos} cupos.`;
}
function entChips(){
  const r = entRol(), ch = [];
  if (r) ch.push([1, r.corto]);
  if (ENT.paso >= 3 && entZona()) ch.push([2, entFija() || (ENT.rol === "delegado" && esZonaRegional(ENT.zona)) ? entReg().nombre : ENT.rol === "delegado" ? entZona().n : ENT.rol === "diputado" ? (ENT.comuna ? ENT.comuna + " · " : "") + entZona().n : ENT.rol === "core" ? (ENT.comuna ? ENT.comuna + " · " : "") + entZona().n.replace(/ (Norte|Sur)$/, "") : entZona().n]);
  return ch.map(([n, t]) => `<button class="ent-chip" type="button" data-act="ent-ir" data-v="${n}" aria-label="Cambiar ${esc(t)}">${esc(t)}${eIco(I_LAP)}</button>`).join("");
}
/* Paso 1: búsqueda por nombre en toda la nómina, o el cargo. */
function entHits(){
  const q = norm(ENT.qn.trim()); if (q.length < 2) return "";
  const hs = AUTORIDADES.filter(a => norm(a.c).split(" ").some(w => w.startsWith(q)) || norm(a.c).includes(q) || norm(a.n).includes(q)).slice(0, 6);
  if (!hs.length) return `<p class="ent-nota">No está en la nómina precargada. Elige el cargo y usa «Otra persona».</p>`;
  return `<ul class="ent-hits">${hs.map(a => `<li><button type="button" data-act="ent-hit" data-v="${a.id}"><span class="ent-av">${esc(iniciales(a.n))}</span><span class="ent-tx"><b>${esc(a.c)}</b><small>${esc(cargoDe(a.rol, a.g))} · ${esc(entZonaCorta(a.rol, a.zona))}</small></span>${eIco(I_SIG)}</button></li>`).join("")}</ul>`;
}
const iniciales = n => n.split(" ").filter(Boolean).slice(0, 2).map(w => w[0]).join("").toUpperCase();
/* Paso 2: comunas por provincia, o filtradas por la búsqueda (sin importar tildes ni mayúsculas). */
function entComunas(){
  const rg = entReg();
  const sub = c => ENT.rol === "diputado" ? (zonaDe("diputado", zonaDeComuna("diputado", c)) || {}).n : ENT.rol === "core" ? "Consejeros de " + ((zonaDe("core", zonaDeComuna("core", c)) || {}).n || "") : "Provincia de " + provinciaDe(c);
  const btn = c => `<button type="button" class="ent-op ${ENT.comuna === c ? "on" : ""}" data-act="ent-com" data-v="${esc(c)}" aria-pressed="${ENT.comuna === c}"><span class="ent-tx"><b>${esc(c)}</b><small>${esc(sub(c))}</small></span>${ENT.comuna === c ? eIco(I_OK, "ico ok") : ""}</button>`;
  const q = norm(ENT.qc.trim());
  if (q) {
    const r = COMUNAS_DE(rg.id).filter(c => norm(c).includes(q));
    return r.length ? `<section class="ent-grupo"><h4>${r.length === 1 ? "1 resultado" : r.length + " resultados"}</h4><div class="ent-ops">${r.map(btn).join("")}</div></section>`
      : `<p class="ent-vacio">No encontramos «${esc(ENT.qc.trim())}» entre las ${nCom(rg)} comunas de la ${esc(rg.nombre)}. Revisa la ortografía o borra la búsqueda.</p>`;
  }
  const pil = COMUNAS.filter(c => regionDeComuna(c) === rg.id);
  return (pil.length ? `<section class="ent-grupo"><h4>Comunas del piloto</h4><div class="ent-pils">${pil.map(c => `<button type="button" class="ent-pil" data-act="ent-com" data-v="${esc(c)}">${esc(c)}</button>`).join("")}</div></section>` : "")
    + Object.entries(rg.provincias).map(([pv, cs]) => `<section class="ent-grupo"><h4>Provincia de ${esc(pv)}</h4><div class="ent-ops">${cs.map(btn).join("")}</div></section>`).join("");
}
function entTitulo(){
  const z = entZona(), r = entRol();
  if (ENT.paso === 1) return ["¿A quién quieres monitorear?", "Elige el cargo. Después definimos el territorio y la persona."];
  const rg = entReg();
  if (ENT.paso === 2 && ENT.rol === "gobernador") return ["Territorio", `El gobierno regional responde por las ${nCom(rg)} comunas, así que la región ya queda seleccionada.`];
  if (ENT.paso === 2 && ENT.rol === "delegado") return ["¿Qué delegación?", `La delegación regional cubre toda la región; cada provincia, salvo ${rg.corto}, tiene además su delegación provincial.`];
  if (ENT.paso === 2) return ENT.rol === "senador" ? ["Territorio", `La ${rg.nombre} es una sola circunscripción senatorial, así que ya la dejamos seleccionada.`]
    : ["¿En qué comuna?", {municipio: "Buscamos a su alcalde o alcaldesa.", concejal: "Buscamos su concejo municipal.", diputado: "Con la comuna deducimos el distrito. No necesitas saber cuál es.", core: "Con la comuna deducimos la circunscripción que elige a sus consejeros."}[ENT.rol]];
  if (ENT.paso === 3) return [{municipio: "Alcaldía de " + (z && z.n), concejal: "Concejo Municipal de " + (z && z.n), diputado: "Diputados del " + (z && z.n), senador: "Senado · Circunscripción " + rg.senado.circ, core: "Consejo Regional · " + (z && z.n), gobernador: "Gobierno Regional de " + rg.corto, delegado: z && esZonaRegional(z.id) ? "Delegación Presidencial Regional" : "Delegación Presidencial · " + (z && z.n)}[ENT.rol], ENT.rol === "concejal" ? "Escribe el nombre de la persona que quieres seguir." : "Toca a la persona que quieres seguir."];
  return ["Revisa y entra", "Puedes cambiar cualquier dato antes de entrar."];
}
const entGenero = () => `<div class="ent-gen" role="radiogroup" aria-label="Cargo"><label><input type="radio" name="entG" value="F" ${ENT.g === "F" ? "checked" : ""}> ${cargoDe(entRolN(), "F")}</label><label><input type="radio" name="entG" value="M" ${ENT.g === "M" ? "checked" : ""}> ${cargoDe(entRolN(), "M")}</label></div>`;
const entCampoLibre = lbl => `<label class="ent-campo" for="entLibre">${lbl}</label><input id="entLibre" class="ent-in" value="${esc(ENT.libre)}" placeholder="Nombre y apellido" autocomplete="off">${entGenero()}`;
function entPaso(){
  if (ENT.paso === 1) return `<div class="ent-bloque"><label class="ent-campo" for="entQN">¿Ya sabes a quién? Búscalo por nombre</label>
      <div class="ent-bus">${eIco(I_BUS)}<input id="entQN" class="ent-in" type="search" value="${esc(ENT.qn)}" placeholder="Ej: Rosso, Brito, Martínez" autocomplete="off"></div><div id="entRes">${entHits()}</div></div>
    <p class="ent-o" aria-hidden="true"><span>o elige el cargo</span></p>
    ${variasRegiones() ? `<div class="ent-pils ent-regs" role="group" aria-label="Región">${regionesActivas().map(r => `<button type="button" class="ent-pil ${ENT.reg === r.id ? "on" : ""}" data-act="ent-reg" data-v="${r.id}" aria-pressed="${ENT.reg === r.id}">${esc(r.nombre)}</button>`).join("")}</div>` : ""}<div class="ent-roles">${ENT_ROLES.map(r => `<button type="button" class="ent-op ent-rol ${ENT.rol === r.k ? "on" : ""}" data-act="ent-rol" data-v="${r.k}" aria-pressed="${ENT.rol === r.k}"><span class="ent-ic">${eIco(r.ic)}</span><span class="ent-tx"><b>${r.n}</b><small>${esc(conRegion(r.s, entReg()))}</small></span>${eIco(I_SIG)}</button>`).join("")}</div>
    <p class="ent-nota">¿Tu cargo no aparece? <a href="mailto:soporte@altkimia.cl">Escríbenos</a> y lo sumamos.</p>`;
  const rg = entReg();
  if (ENT.paso === 2 && entFija()) return `<div class="ent-op on ent-fija"><span class="ent-ic">${eIco(entRol().ic)}</span><span class="ent-tx"><b>${esc(rg.nombre)}</b><small>${ENT.rol === "senador" ? "Circunscripción " + rg.senado.circ + " · " : ""}${nCom(rg)} comunas · ${nProv(rg)} provincias</small></span>${eIco(I_OK, "ico ok")}</div>`;
  if (ENT.paso === 2 && ENT.rol === "delegado") return `<div class="ent-ops">${zonasDeRegion("delegado", rg.id).map(z => `<button type="button" class="ent-op ${ENT.zona === z.id ? "on" : ""}" data-act="ent-zona" data-v="${z.id}" aria-pressed="${ENT.zona === z.id}"><span class="ent-tx"><b>${esc(esZonaRegional(z.id) ? "Delegación regional" : z.n)}</b><small>${esc(esZonaRegional(z.id) ? "Toda la región · gobierna directamente la provincia de " + rg.corto : unir(z.comunas))}</small></span>${ENT.zona === z.id ? eIco(I_OK, "ico ok") : eIco(I_SIG)}</button>`).join("")}</div>`;
  if (ENT.paso === 2) return `<div class="ent-bloque"><label class="ent-campo" for="entQC">Buscar comuna</label><div class="ent-bus">${eIco(I_BUS)}<input id="entQC" class="ent-in" type="search" value="${esc(ENT.qc)}" placeholder="Ej: Casablanca" autocomplete="off"></div></div><div id="entRes" class="ent-lista">${entComunas()}</div>`;
  const banner = `<p class="ent-banner">${eIco(I_PIN)}<span>${esc(entTerritorio(true))}</span></p>`;
  if (ENT.paso === 3 && ENT.rol === "concejal") return banner + `<div class="ent-bloque">${entCampoLibre("Nombre del concejal o concejala")}<p class="ent-nota">La nómina de concejos aún no está precargada. Escribe el nombre como aparece en la prensa.</p></div>`;
  if (ENT.paso === 3) {
    const ns = entNombres();
    return banner + `<div class="ent-ops ent-personas">${ns.map(a => `<button type="button" class="ent-op ${ENT.sel === a.id ? "on" : ""}" data-act="ent-n" data-v="${a.id}" aria-pressed="${ENT.sel === a.id}"><span class="ent-av">${esc(iniciales(a.n))}</span><span class="ent-tx"><b>${esc(a.c)}</b><small>${esc(cargoDe(a.rol, a.g))}${a.p ? " · " + esc(a.p) : a.rol === "alcalde" ? " · período 2024-2028" : ""}</small></span>${ENT.sel === a.id ? eIco(I_OK, "ico ok") : ""}</button>`).join("")}
      <button type="button" class="ent-op ent-otra ${ENT.sel === "__otra" ? "on" : ""}" data-act="ent-n" data-v="__otra" aria-pressed="${ENT.sel === "__otra"}"><span class="ent-av">+</span><span class="ent-tx"><b>Otra persona</b><small>Si hubo un reemplazo o no aparece</small></span></button></div>
      ${ENT.sel === "__otra" ? `<div class="ent-bloque">${entCampoLibre("Nombre de la autoridad")}</div>` : ""}
      <p class="ent-nota">Nómina al inicio del período. Corte: ${NOMINA_CORTE}.</p>`;
  }
  const a = entPersona(), nom = a ? a.c : entLibre(), g = a ? a.g : ENT.g, z = entZona();
  const cuentaTx = ENT.rol === "municipio" ? "Municipalidad de " + z.n : cargoDe(ENT.rol, g) + " · " + organoDe(ENT.rol, entReg().id);
  const prensa = ENT.rol === "municipio" || ENT.rol === "concejal" ? `Nacional, regional y local de ${z.n}` : `Nacional, regional y de las ${z.comunas.length} comunas de su territorio`;
  const fila = (k, v, n) => `<div class="ent-fila"><div><dt>${k}</dt><dd>${esc(v)}</dd></div>${n ? `<button type="button" class="ent-link" data-act="ent-ir" data-v="${n}">Cambiar</button>` : ""}</div>`;
  return `<section class="ent-resumen"><div class="ent-quien"><span class="ent-av xl">${esc(iniciales(nom))}</span><div><b>${esc(nom)}</b><small>${esc(cuentaTx)}</small></div></div>
      <dl>${fila("Cargo", ENT_ROLES.find(r => r.k === ENT.rol).n, 1)}${fila("Territorio", entTerritorio(false), 2)}${fila(ENT.rol === "municipio" ? "Alcalde o alcaldesa" : "Persona", nom, 3)}${fila("Prensa que seguiremos", prensa, 0)}</dl></section>
    <button type="button" class="ent-link ent-otra-aut" data-act="ent-reset">Elegir otra autoridad</button>`;
}
function entPuede(){
  if (ENT.paso === 2) return entFija();
  if (ENT.paso === 3) return entPersonaOk();
  return ENT.paso === 4;
}
function entCuerpo(){
  if (ENT.paso === 3 && ENT.rol !== "concejal" && !ENT.sel) { const ns = entNombres(); if (ns.length === 1) ENT.sel = ns[0].id; }  // una sola persona posible (alcaldía): queda elegida
  const [t, st] = entTitulo(), pie = ENT.paso >= 3 || (ENT.paso === 2 && entFija()), ok = entPuede();
  const rail = ["Cargo", "Territorio", "Persona", "Revisión"].map((l, i) => {
    const n = i + 1, val = n === 1 ? (entRol() || {}).n : n === 2 ? (ENT.paso > 2 || (entFija() && ENT.paso > 1) ? entTerritorio(false) : "") : n === 3 ? (ENT.paso > 3 ? (entPersona() || {}).c || entLibre() : "") : "";
    const est = ENT.paso > n ? "hecho" : ENT.paso === n ? "actual" : "";
    return `<li><button type="button" class="ent-r ${est}" data-act="ent-ir" data-v="${n}" ${n > ENT.paso ? "disabled" : ""} ${ENT.paso === n ? 'aria-current="step"' : ""}><span class="ent-rn">${ENT.paso > n ? eIco(I_OK) : n}</span><span class="ent-tx"><b>${l}</b><small>${esc(val || (ENT.paso === n ? "En curso" : "Pendiente"))}</small></span></button></li>`;
  }).join("");
  return `<header class="ent-h">
      <button class="ent-ib ent-atras" type="button" data-act="ent-atras" aria-label="Volver al paso anterior" ${ENT.paso === 1 ? "hidden" : ""}>${eIco(I_ATR)}</button>
      <div class="ent-marca"><b>Pregon<span>IA</span></b><small>La prensa no espera. Tú tampoco.</small></div>
      <span class="ent-pasoN" aria-live="polite">${ENT.paso <= 3 ? `Paso ${ENT.paso} de 3` : "Revisión"}</span>
      <button class="ent-ib" type="button" data-act="ent-cerrar" aria-label="Cerrar">${eIco(I_X)}</button></header>
    <div class="ent-prog" aria-hidden="true">${[1, 2, 3].map(i => `<i class="${ENT.paso >= i ? "on" : ""}"></i>`).join("")}</div>
    <div class="ent-cuerpo">
      <nav class="ent-rail" aria-label="Pasos"><ol>${rail}</ol><p>Nómina al inicio del período. Corte: ${NOMINA_CORTE}.</p></nav>
      <div class="ent-main">
        <div class="ent-scroll">
          ${ENT.paso > 1 && ENT.paso < 4 ? `<div class="ent-chips">${entChips()}</div>` : ""}
          <div class="ent-tit"><span class="ent-pasoT">${ENT.paso <= 3 ? `Paso ${ENT.paso} de 3` : "Revisión"}</span><h2 id="entT" tabindex="-1">${esc(t)}</h2><p>${esc(st)}</p></div>
          ${entPaso()}
          <p class="cap-err" id="entErr" role="alert" hidden></p>
        </div>
        ${pie ? `<footer class="ent-pie"><button class="btn alt ent-cta" type="submit" ${ok ? "" : 'aria-disabled="true"'}>${ENT.paso === 4 ? "Entrar a PregonIA" : "Continuar"}</button></footer>` : ""}
      </div>
    </div>`;
}
function entPintar(foco){
  const f = $("#entForm"); if (!f) return;
  const act = document.activeElement, id = act && act.id, pos = id && act.selectionStart != null ? act.selectionStart : null;
  f.innerHTML = entCuerpo();
  const el = foco === "titulo" ? $("#entT") : id && document.getElementById(id);
  if (el) { el.focus(); if (pos != null && el.setSelectionRange) try { el.setSelectionRange(pos, pos); } catch(e) {} }
}
function entIr(n){ ENT.paso = Math.max(1, Math.min(4, n)); if (ENT.paso <= 2) ENT.qc = ""; entPintar("titulo"); $("#entForm .ent-scroll")?.scrollTo(0, 0); }
/* Prueba gratis · inscripción antes de elegir la autoridad: nombre, correo, tipo de autoridad y territorio. Al correo llega un
   código de 6 dígitos generado al azar en el servidor (/api/contacto?prueba); al validarlo se abre la prueba en este navegador hasta la
   fecha que devuelve el servidor y la entrada parte con el cargo y el territorio ya elegidos. Con sesión de cliente no se pide. */
const PRUEBA_KEY = "pregonia-prueba";
/* Las pruebas activadas antes del pase firmado no lo traen: se pide validar el correo otra vez y la prueba sigue hasta su misma fecha. */
const pruebaGuardada = () => { try { const p = JSON.parse(localStorage.getItem(PRUEBA_KEY) || "null"); return p && (p.pase || Date.parse(p.hasta) <= Date.now()) ? p : null; } catch(e) { return null; } };
const pruebaVigente = () => { const p = pruebaGuardada(); return p && Date.parse(p.hasta) > Date.now() ? p : null; };
const pruebaOk = () => !!pruebaVigente() || (typeof PILOTO !== "undefined" && !!PILOTO && !!PILOTO.activo);
/* Cabeceras que acreditan a la persona ante /api/ia y /api/voz: su sesión de cliente o el pase de la prueba gratis. */
async function cabecerasAcceso(){
  if (typeof PILOTO !== "undefined" && PILOTO && PILOTO.activo && PILOTO.sb) { const {data} = await PILOTO.sb.auth.getSession(); if (data && data.session) return {authorization: "Bearer " + data.session.access_token}; }
  const p = pruebaVigente(); return p ? {"x-pase": p.pase} : {};
}
const INS = {etapa: "datos", nombre: "", correo: "", reg: REGION_DEFECTO, rol: "", terr: "", id: 0, minutos: 15, enPortada: false, ocupado: false};
function insTerritorios(rol){
  if (!rol) return {lbl: "Territorio", ops: []};
  const rg = REGIONES[INS.reg] || REGIONES[REGION_DEFECTO];
  if (ROL_FIJO[rol]) return {lbl: "Territorio", ops: [{v: zonaFija(rol, rg.id), n: rg.nombre}], fijo: true};
  if (rol === "delegado") return {lbl: "Delegación", ops: zonasDeRegion("delegado", rg.id).map(z => ({v: z.id, n: z.n}))};
  return {lbl: "Comuna", ops: COMUNAS_DE(rg.id).map(c => ({v: c, n: c})), nota: rol === "diputado" || rol === "core" ? "Con la comuna deducimos el distrito o la circunscripción." : ""};
}
const insTerrN = () => { const t = insTerritorios(INS.rol), o = t.ops.find(x => x.v === INS.terr); return o ? o.n : ""; };
function insCuerpo(){
  const cab = `<header class="ent-h"><span class="ins-esp" aria-hidden="true"></span><div class="ent-marca"><b>Pregon<span>IA</span></b><small>La prensa no espera. Tú tampoco.</small></div>
      <span class="ent-pasoN">Prueba gratis</span><button class="ent-ib" type="button" data-act="ins-cerrar" aria-label="Cerrar">${eIco(I_X)}</button></header>`;
  const vencida = pruebaGuardada() && !pruebaVigente();
  let cuerpo, pie;
  if (INS.etapa === "codigo") {
    cuerpo = `<div class="ent-tit"><span class="ent-pasoT">Paso 2 de 2</span><h2 id="insT" tabindex="-1">Revisa tu correo</h2>
        <p>Enviamos un código de 6 dígitos a <b>${esc(INS.correo)}</b>. Vence en ${INS.minutos} minutos.</p></div>
      <div class="ent-bloque"><label class="ent-campo" for="insCod">Código de validación</label>
        <input id="insCod" class="ent-in ins-cod" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" placeholder="000000" spellcheck="false"></div>
      <p class="ent-nota">¿No llegó? Revisa la carpeta de spam o <button type="button" class="ent-link ins-link" data-act="ins-otro">corrige el correo y pide otro</button>.</p>`;
    pie = "Validar y entrar";
  } else if (vencida) {
    cuerpo = `<div class="ent-tit"><span class="ent-pasoT">Prueba gratis</span><h2 id="insT" tabindex="-1">Tu prueba terminó</h2>
        <p>Gracias por probar PregonIA. Para seguir recibiendo tu prensa, agenda una demostración y te mostramos los planes.</p></div>
      <a class="btn alt ent-cta" href="https://www.pregonia.cl/#oferta">Agendar demostración</a>
      <p class="ent-nota">¿Otra persona o institución quiere probar en este equipo? <button type="button" class="ent-link ins-link" data-act="ins-nueva">Activar la prueba con otro correo</button>.</p>`;
    pie = "";
  } else {
    const t = insTerritorios(INS.rol);
    cuerpo = `<div class="ent-tit"><span class="ent-pasoT">Paso 1 de 2</span><h2 id="insT" tabindex="-1">Activa tu prueba gratis</h2>
        <p>7 días sin costo ni tarjeta. Tu edición parte con el último mes de noticias reales de tu territorio. Te enviaremos un código para validar tu correo.</p></div>
      <div class="ent-bloque"><label class="ent-campo" for="insNom">Nombre y apellido</label><input id="insNom" class="ent-in" value="${esc(INS.nombre)}" autocomplete="name" maxlength="120"></div>
      <div class="ent-bloque"><label class="ent-campo" for="insCor">Correo</label><input id="insCor" class="ent-in" type="email" value="${esc(INS.correo)}" autocomplete="email" inputmode="email" autocapitalize="off" spellcheck="false" maxlength="160"></div>
      ${variasRegiones() ? `<div class="ent-bloque"><label class="ent-campo" for="insReg">Región</label><select id="insReg" class="ent-in">${regionesActivas().map(r => `<option value="${r.id}" ${INS.reg === r.id ? "selected" : ""}>${esc(r.nombre)}</option>`).join("")}</select></div>` : ""}<div class="ent-bloque"><label class="ent-campo" for="insRol">Tipo de autoridad</label><select id="insRol" class="ent-in"><option value="">Elige una opción</option>${ENT_ROLES.map(r => `<option value="${r.k}" ${INS.rol === r.k ? "selected" : ""}>${esc(r.n)}</option>`).join("")}</select></div>
      <div class="ent-bloque"><label class="ent-campo" for="insTer">${t.lbl}</label><select id="insTer" class="ent-in" ${INS.rol && !t.fijo ? "" : "disabled"}>${INS.rol ? (t.fijo ? "" : `<option value="">Elige una opción</option>`) : `<option value="">Elige primero el tipo de autoridad</option>`}${t.ops.map(o => `<option value="${esc(o.v)}" ${INS.terr === o.v ? "selected" : ""}>${esc(o.n)}</option>`).join("")}</select>${t.nota ? `<p class="ent-nota">${t.nota}</p>` : ""}</div>
      <input id="insSitio" name="sitio" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;left:-9999px;width:1px;height:1px;opacity:0">
      <label class="ins-ok"><input id="insOk" type="checkbox"><span>Soy mayor de 18 años y acepto los <a href="/legal.html#terminos" target="_blank" rel="noopener">Términos</a> y que ALTKIMIA use estos datos para validar mi correo y activar la prueba, según la <a href="/legal.html#privacidad" target="_blank" rel="noopener">Política de privacidad</a>.</span></label>
      <label class="ins-ok"><input id="insCom" type="checkbox"><span>Quiero recibir información comercial de PregonIA (opcional).</span></label>`;
    pie = "Enviar código";
  }
  return `${cab}<div class="ent-cuerpo"><div class="ent-main"><div class="ent-scroll">${cuerpo}<p class="cap-err" id="insErr" role="alert" hidden></p></div>
      ${pie ? `<footer class="ent-pie"><button class="btn alt ent-cta" type="submit" id="insEnv">${pie}</button></footer>` : ""}</div></div>`;
}
function insPintar(){ const f = $("#insForm"); if (!f) return; f.innerHTML = insCuerpo(); setTimeout(() => ($("#insCod") || (matchMedia("(pointer: coarse)").matches ? $("#insT") : $("#insNom")) || $("#insT"))?.focus(), 30); }
function insAbrir(enPortada){
  Object.assign(INS, {etapa: "datos", id: 0, enPortada: !!enPortada, ocupado: false});
  $("#insBack")?.remove();
  const ov = document.createElement("div"); ov.className = "vid-back ent-back"; ov.id = "insBack";
  ov.innerHTML = `<section class="vid ent ins" role="dialog" aria-modal="true" aria-labelledby="insT"><form class="ent-f" id="insForm" novalidate></form></section>`;
  document.body.appendChild(ov); document.body.classList.add("vid-on"); insAbrir.vuelta = document.activeElement;
  insPintar();
}
function insCerrar(){ $("#insBack")?.remove(); if (!$("#entBack")) document.body.classList.remove("vid-on"); const o = insAbrir.vuelta; if (o && o.isConnected && !INS.enPortada) o.focus(); }
function insError(msg, foco){ const e = $("#insErr"); if (!e) return; e.textContent = msg; e.hidden = false; if (foco) foco.focus(); }
async function insLlamar(datos){
  const r = await fetch("/api/contacto?prueba", {method: "POST", headers: {"content-type": "application/json"}, body: JSON.stringify(datos)});
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new Error(j.error || "No pudimos completar la inscripción. Intenta de nuevo.");
  return j;
}
/* Abre la entrada con el cargo y el territorio de la inscripción: queda en el paso de la persona. */
function insContinuar(p){
  const reg = REGIONES[p.reg] && REGIONES[p.reg].activa ? p.reg : REGION_DEFECTO, pre = {rol: p.rol, reg};
  if (ROL_FIJO[p.rol]) pre.zona = zonaFija(p.rol, reg);
  else if (p.rol === "delegado") pre.zona = p.terr;
  else if (p.terr) Object.assign(pre, {comuna: p.terr, zona: zonaDeComuna(p.rol, p.terr)});
  pre.paso = pre.zona ? 3 : 2;
  const portada = INS.enPortada; insCerrar(); entAbrir(portada, pre);
  if (typeof pintarAcceso === "function") pintarAcceso();
}
async function insEnviar(e){
  e.preventDefault(); if (INS.ocupado) return;
  const b = $("#insEnv"), tx = b && b.textContent;
  const fin = () => { INS.ocupado = false; if (b && b.isConnected) { b.disabled = false; b.textContent = tx; } };
  if (INS.etapa === "codigo") {
    const c = $("#insCod"), codigo = (c.value || "").replace(/\D/g, "");
    if (codigo.length !== 6) return insError("Escribe los 6 dígitos del código.", c);
    INS.ocupado = true; b.disabled = true; b.textContent = "Validando…";
    try {
      const {prueba} = await insLlamar({accion: "verificar", id: INS.id, codigo});
      try { localStorage.setItem(PRUEBA_KEY, JSON.stringify({...prueba, reg: INS.reg, terr: INS.terr})); } catch(err) {}
      fin(); toast(prueba.ilimitada ? "Correo validado. Prueba comercial: sin límite de tiempo en este navegador." : prueba.extendida ? `Correo validado. Tu acceso de prueba está activo hasta el ${new Date(prueba.hasta).toLocaleDateString("es-CL", {day: "numeric", month: "long", year: "numeric"})}.` : `Correo validado. Tu prueba gratis de 7 días está activa hasta el ${new Date(prueba.hasta).toLocaleString("es-CL", {weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit"})}.`);
      insContinuar({rol: INS.rol || prueba.rol, terr: INS.terr, reg: INS.reg});
    } catch (err) { fin(); insError(err.message, c); c.select?.(); }
    return;
  }
  INS.nombre = $("#insNom").value.trim().replace(/\s+/g, " "); INS.correo = $("#insCor").value.trim().toLowerCase();
  INS.rol = $("#insRol").value; INS.terr = $("#insTer").value;
  if (INS.nombre.length < 3 || INS.nombre.split(" ").length < 2) return insError("Escribe tu nombre y apellido.", $("#insNom"));
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(INS.correo)) return insError("Revisa el correo.", $("#insCor"));
  if (!INS.rol) return insError("Elige el tipo de autoridad.", $("#insRol"));
  if (!INS.terr) return insError("Elige el territorio.", $("#insTer"));
  if (!$("#insOk").checked) return insError("Para activar la prueba debes aceptar los Términos y el uso de tus datos.", $("#insOk"));
  INS.ocupado = true; b.disabled = true; b.textContent = "Enviando…";
  try {
    const j = await insLlamar({accion: "solicitar", nombre: INS.nombre, correo: INS.correo, rol: INS.rol, territorio: insTerrN(), consentimiento: true, contacto: $("#insCom").checked,
      sitio: $("#insSitio").value, version: typeof LEGAL_VERSION !== "undefined" ? LEGAL_VERSION : ""});
    fin();
    if (j.prueba) {  // correo de demostración comercial: entra sin código
      try { localStorage.setItem(PRUEBA_KEY, JSON.stringify({...j.prueba, reg: INS.reg, terr: INS.terr})); } catch(err) {}
      toast("Prueba comercial: sin código y sin límite de tiempo en este navegador.");
      return insContinuar({rol: INS.rol, terr: INS.terr, reg: INS.reg});
    }
    Object.assign(INS, {etapa: "codigo", id: j.id, minutos: j.minutos || 15}); insPintar();
  } catch (err) { fin(); insError(err.message); }
}
document.addEventListener("submit", e => { if (e.target.id === "insForm") insEnviar(e); });
document.addEventListener("change", e => {
  if (e.target.id !== "insRol" && e.target.id !== "insReg") return;
  INS.nombre = $("#insNom").value; INS.correo = $("#insCor").value; INS.rol = $("#insRol").value; if ($("#insReg")) INS.reg = $("#insReg").value;
  const t = insTerritorios(INS.rol); INS.terr = t.fijo ? t.ops[0].v : t.ops.some(o => o.v === INS.terr) ? INS.terr : "";
  const foco = e.target.id; insPintar(); setTimeout(() => document.getElementById(foco)?.focus(), 40);
});
document.addEventListener("input", e => { if (e.target.id === "insCod") e.target.value = e.target.value.replace(/\D/g, "").slice(0, 6); });
document.addEventListener("click", e => {
  if (e.target.id === "insBack" && !INS.enPortada) return insCerrar();
  const b = e.target.closest("[data-act]"); if (!b || !b.closest("#insBack")) return;
  if (b.dataset.act === "ins-cerrar") return insCerrar();
  if (b.dataset.act === "ins-otro") { INS.etapa = "datos"; insPintar(); }
  // Una prueba vencida guardada en el navegador ya no deja la inscripción sin salida: se borra y vuelve el formulario.
  // El servidor sigue sin reabrir una prueba terminada para el mismo correo.
  if (b.dataset.act === "ins-nueva") { try { localStorage.removeItem(PRUEBA_KEY); } catch(err) {} Object.assign(INS, {etapa: "datos", correo: ""}); insPintar(); }
});
document.addEventListener("keydown", e => {
  if (!$("#insBack")) return;
  if (e.key === "Escape") { e.preventDefault(); insCerrar(); return; }
  if (e.key !== "Tab") return;  // el foco queda dentro del diálogo
  const f = [...document.querySelectorAll("#insBack button:not([disabled]), #insBack input:not([tabindex='-1']), #insBack select:not([disabled]), #insBack a[href]")].filter(x => x.offsetParent);
  if (!f.length) return; const i = f.indexOf(document.activeElement);
  if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && (i === f.length - 1 || i < 0)) { e.preventDefault(); f[0].focus(); }
});
function entAbrir(enPortada, pre){
  if (!pruebaOk()) return insAbrir(enPortada);
  Object.assign(ENT, {paso: 1, reg: REGION_DEFECTO, rol: "", zona: "", comuna: "", sel: "", libre: "", qn: "", qc: "", enPortada: !!enPortada}, pre || {});
  $("#entBack")?.remove();
  const ov = document.createElement("div"); ov.className = "vid-back ent-back"; ov.id = "entBack";
  ov.innerHTML = `<section class="vid ent" role="dialog" aria-modal="true" aria-labelledby="entT"><form class="ent-f" id="entForm" novalidate></form></section>`;
  document.body.appendChild(ov); document.body.classList.add("vid-on"); entAbrir.vuelta = document.activeElement;
  entPintar(); setTimeout(() => (matchMedia("(pointer: coarse)").matches ? $("#entT") : $("#entQN"))?.focus(), 30);  // en el teléfono no se abre el teclado sobre los cargos
}
function entCerrar(){ $("#entBack")?.remove(); document.body.classList.remove("vid-on"); const o = entAbrir.vuelta; if (o && o.isConnected && !ENT.enPortada) o.focus(); }
function entError(msg, foco){ const err = $("#entErr"); if (!err) return; err.textContent = msg; err.hidden = false; if (foco) { foco.focus(); foco.select?.(); } }
function entEntrar(e){
  e.preventDefault();
  if (ENT.paso < 4) {
    if (ENT.paso === 3 && !entPersonaOk()) return entError(ENT.sel || ENT.rol === "concejal" ? "Escribe nombre y apellido." : "Elige a la persona que quieres seguir.", $("#entLibre"));
    if (!entPuede()) return;
    return entIr(ENT.paso + 1);
  }
  if (!pruebaOk()) { const portada = ENT.enPortada; entCerrar(); return insAbrir(portada); }
  const a = entPersona(), libre = entLibre();
  if (!a && !entLibreOk()) return entIr(3);
  const pv = pruebaVigente();
  if (pv && pv.ilimitada) {  // prueba comercial: deja registro del ingreso (fecha, cargo, territorio y autoridad)
    const r = ENT_ROLES.find(x => x.k === ENT.rol);
    fetch("/api/contacto?prueba", {method: "POST", keepalive: true, headers: {"content-type": "application/json"}, body: JSON.stringify({accion: "ingreso",
      correo: pv.correo, rol: ENT.rol, territorio: [(entZona() || {}).n, ENT.comuna !== (entZona() || {}).n ? ENT.comuna : ""].filter(Boolean).join(" · "), autoridad: a ? a.c : libre, cuenta: r ? r.n : ""})}).catch(() => {});
  }
  const key = ENT.rol === "municipio" ? crearCuentaMunicipio(ENT.zona, a, libre, ENT.g) : crearCuentaAutoridad({rol: ENT.rol, zona: ENT.zona, a, nombre: libre, g: ENT.g});
  const portada = ENT.enPortada; entCerrar();
  if (portada) { mostrarPortada(false); if (!location.hash || location.hash === "#portada") location.hash = "inicio"; }
  if (key !== S.org) cambiarCuenta(key); else render(true);
  if (pruebaVigente() && typeof MODO !== "undefined" && MODO.disponible && !(MODO.tipo === "real" && MODO.info && MODO.info.comuna === S.org)) cargarReales(true);  // la prueba parte con el último mes real
  toast(`Entraste como ${esAut() ? inst() : inst() + (cuenta().perfil.autoridad ? " · " + cuenta().perfil.autoridad : "")}. ${typeof MODO !== "undefined" && MODO.disponible ? "Buscando sus menciones en medios reales…" : "Sus menciones se leen de medios reales en pregonia.cl."}`);
}
document.addEventListener("change", e => {
  const t = e.target; if (!t.closest || !t.closest("#entBack")) return;
  if (t.name === "entG") ENT.g = t.value;
});
document.addEventListener("input", e => {
  const t = e.target; if (!t.closest || !t.closest("#entBack")) return;
  if (t.id === "entQN") { ENT.qn = t.value; $("#entRes").innerHTML = entHits(); }
  if (t.id === "entQC") { ENT.qc = t.value; $("#entRes").innerHTML = entComunas(); }
  if (t.id === "entLibre") { const antes = entPuede(); ENT.libre = t.value; if (entPuede() !== antes) { const b = $("#entForm .ent-cta"); if (b) { if (entPuede()) b.removeAttribute("aria-disabled"); else b.setAttribute("aria-disabled", "true"); } } }
});
document.addEventListener("submit", e => { if (e.target.id === "entForm") entEntrar(e); });
document.addEventListener("click", e => {
  if (e.target.id === "entBack" && !ENT.enPortada) return entCerrar();
  const b = e.target.closest("[data-act]"); if (!b) return;
  const v = b.dataset.v;
  switch (b.dataset.act) {
    case "ent-abrir": return entAbrir(false);
    case "ent-cerrar": return entCerrar();
    case "ent-atras": return entIr(ENT.paso - 1);
    case "ent-ir": return entIr(+v);
    case "ent-reset": Object.assign(ENT, {rol: "", zona: "", comuna: "", sel: "", libre: "", qn: ""}); return entIr(1);
    case "ent-rol": {
      if (v !== ENT.rol) Object.assign(ENT, {rol: v, sel: "", libre: "", zona: ENT.comuna ? zonaDeComuna(v, ENT.comuna) : zonaFija(v) || ""});
      if (ROL_FIJO[v]) ENT.zona = zonaFija(v);
      return entIr(2);
    }
    case "ent-com": {
      const z = zonaDeComuna(ENT.rol, v);
      if (v !== ENT.comuna || z !== ENT.zona) Object.assign(ENT, {comuna: v, zona: z, sel: z === ENT.zona ? ENT.sel : "", libre: ""});
      return entIr(3);
    }
    case "ent-zona": { if (v !== ENT.zona) Object.assign(ENT, {zona: v, comuna: "", sel: "", libre: ""}); return entIr(3); }
    case "ent-n": { ENT.sel = v; entPintar(); if (v === "__otra") $("#entLibre")?.focus(); return; }
    case "ent-reg": { if (v !== ENT.reg && REGIONES[v]) Object.assign(ENT, {reg: v, zona: zonaFija(ENT.rol, v), comuna: "", sel: "", libre: ""}); return entPintar(); }
    case "ent-hit": {
      const a = AUTORIDADES.find(x => x.id === v); if (!a) return;
      Object.assign(ENT, {reg: regionDeZona(a.rol, a.zona) || ENT.reg, rol: a.rol === "alcalde" ? "municipio" : a.rol, zona: a.zona, comuna: a.rol === "alcalde" ? a.zona : "", sel: a.id, libre: "", g: a.g, qn: ""});
      return entIr(4);
    }
  }
});
document.addEventListener("keydown", e => {
  if (!$("#entBack")) return;
  if (e.key === "Escape") { e.preventDefault(); entCerrar(); return; }
  if (e.key === "Tab") { const f = [...document.querySelectorAll("#entBack button:not([disabled]), #entBack input, #entBack a[href]")].filter(x => x.offsetParent && !(x.type === "radio" && !x.checked)); if (!f.length) return; const i = f.indexOf(document.activeElement); if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); } }
});

/* Lista de pares por presencia en prensa (14 días, Google News): la usan autoridades y alcaldes. */
function paresLista(titulo, quien, grupo, pares){
  const filas = pares.slice().sort((a, b) => b.n - a.n), max = Math.max(1, ...filas.map(r => r.n)), yo = filas.findIndex(r => r.yo) + 1, tot = filas.reduce((s, r) => s + r.n, 0) || 1, mio = filas.find(r => r.yo) || {n: 0};
  return `<div class="card"><h3>${titulo}</h3>
    <p class="vtx" style="margin:0 0 10px">${esc(quien)} es ${yo}.° de ${filas.length} en presencia en prensa de ${esc(grupo)} en 14 días, con ${plural(mio.n, "nota", "notas")} (${pct(mio.n, tot)}% del total del grupo).</p>
    <ul class="hbars">${filas.map(r => `<li><span class="t"><i style="background:${r.yo ? "var(--accent)" : "var(--amb-l)"}"></i><span>${r.yo ? "<b>" + esc(r.n_) + "</b>" : esc(r.n_)}${r.p ? ` <small class="muted">${esc(r.p)}</small>` : ""}</span></span><span class="b" ${tipAttr(r.n + " notas")}><i style="width:${(r.n / max * 100).toFixed(1)}%;background:${r.yo ? "var(--accent)" : "var(--amb-l)"}"></i></span><span class="v mono">${r.n}</span></li>`).join("")}</ul>
    <p class="hint" style="margin:10px 0 0">Cuenta notas con el nombre en el titular o el resumen, en medios chilenos, según Google News. No mide tono. Uso interno.</p></div>`;
}
/* Pulso del territorio: para autoridades de distrito, circunscripción o región, cuántas notas nombran a cada comuna de su zona en los
   últimos 3 días (medios del catálogo, sin IA) y sus titulares. Se pide a /api/noticias?pulso y queda 30 minutos en memoria. */
const PULSO = {};
function pulsoCard(){
  const p = cuenta().perfil;
  if (!esAut() || !p.comunas || p.comunas.length < 2 || !/^https?:$/.test(location.protocol)) return "";
  const k = p.rol + ":" + p.zona, e = PULSO[k];
  if (!e || (!e.cargando && Date.now() - e.ts > 30 * 6e4)) pedirPulso(k, p.rol, p.zona);
  return `<div class="card" id="pulsoCard" style="margin-top:14px">${pulsoHtml(PULSO[k], p)}</div>`;
}
async function pedirPulso(k, rol, zona){
  PULSO[k] = {...(PULSO[k] || {}), cargando: true, ts: Date.now()};
  try { const r = await fetch(`/api/noticias?pulso=1&rol=${encodeURIComponent(rol)}&zona=${encodeURIComponent(zona)}`); if (!r.ok) throw new Error(r.status); PULSO[k] = {d: await r.json(), ts: Date.now()}; }
  catch(e) { PULSO[k] = {error: true, ts: Date.now()}; }
  const el = $("#pulsoCard"), p = cuenta().perfil; if (el && p.rol + ":" + p.zona === k) el.innerHTML = pulsoHtml(PULSO[k], p);
}
function pulsoHtml(e, p){
  const tit = `<h3>Pulso de ${esc(p.zonaNombre)}</h3>`;
  if (!e || e.cargando) return tit + `<p class="muted" style="margin:0">Leyendo los medios de las ${p.comunas.length} comunas…</p>`;
  if (e.error || !e.d) return tit + `<p class="muted" style="margin:0">No se pudo leer el territorio ahora. Vuelve a abrir Reportes en unos minutos.</p>`;
  const cs = e.d.comunas, max = Math.max(1, ...cs.map(c => c.n)), con = cs.filter(c => c.n), sin = cs.filter(c => !c.n);
  return tit + `<p class="vtx" style="margin:0 0 10px">Dónde se movió la prensa del territorio en los últimos ${e.d.dias} días: ${plural(con.length, "comuna", "comunas")} con noticias${con.length ? `, encabeza ${esc(con[0].c)} con ${plural(con[0].n, "nota", "notas")}` : ""}.</p>
    <ul class="hbars">${con.map(c => `<li><span class="t"><i style="background:var(--amb-l)"></i><span>${esc(c.c)}${c.h24 ? ` <small class="muted">${c.h24} en 24 h</small>` : ""}</span></span><span class="b" ${tipAttr(plural(c.n, "nota", "notas") + " en " + plural(c.medios, "medio", "medios"))}><i style="width:${(c.n / max * 100).toFixed(1)}%;background:var(--amb-l)"></i></span><span class="v mono">${c.n}</span></li>`).join("")}</ul>
    ${con.length ? `<details class="corr" style="margin-top:10px"><summary>Titulares por comuna</summary><ul class="cors">${con.map(c => `<li><b>${esc(c.c)}</b>${c.t.map(x => `<span>${x.u ? `<a href="${esc(x.u)}" target="_blank" rel="noopener">${esc(x.t)}</a>` : esc(x.t)} · ${esc(x.m)}</span>`).join("")}</li>`).join("")}</ul></details>` : ""}
    ${sin.length ? `<p class="hint" style="margin:10px 0 0">Sin noticias en estos días: ${esc(sin.map(c => c.c).join(", "))}. Puede ser una oportunidad para generar agenda propia.</p>` : ""}
    <p class="hint" style="margin:6px 0 0">Medios del catálogo de PregonIA (${e.d.fuentes.leidas} de ${e.d.fuentes.total} leídos), sin Google News. Mide dónde hay prensa, no el tono hacia ${esc(p.nombre)}.</p>`;
}
/* Frente a sus pares: presencia en prensa de las autoridades del mismo cargo y zona (solo con noticias reales). */
function paresAutCard(){
  const p = cuenta().perfil, pares = MODO && MODO.tipo === "real" && MODO.info && MODO.info.pares;
  if (pares && pares.length) return paresLista("Frente a sus pares", p.nombre, p.zonaNombre, pares);
  if (!pares || !pares.length) return `<div class="card"><h3>Frente a sus pares</h3><p class="muted" style="margin:0">${p.autoridadId ? `Con noticias reales, aquí se compara la presencia en prensa de ${esc(p.nombre)} con la de ${CARGOS[p.rol].n.split(" o ")[0].toLowerCase()}s de ${esc(p.zonaNombre)} en los últimos 14 días.` : "La comparación con pares está disponible para las autoridades de la nómina."}</p></div>`;
}
