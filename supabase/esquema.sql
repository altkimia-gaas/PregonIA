-- PregonIA · esquema de la base de datos (etapa 2, piloto)
-- Se ejecuta completo en Supabase › SQL Editor. Es idempotente: se puede volver a correr sin perder datos.
-- Seguridad: cada usuario ve solo los datos de su municipio (Row Level Security). La lectura programada de medios
-- usa la clave secreta del servidor, que salta estas reglas, y nunca llega al navegador.


-- Catálogo de medios (se carga desde data/catalogo_medios.csv con supabase/semilla.sql)
create table if not exists medios (
  id          int primary key,
  nombre      text not null,
  ambito      text not null check (ambito in ('nacional', 'regional', 'local', 'institucional')),
  provincia   text,
  comunas     text,
  tipo        text,
  nivel       text,
  metodo      text,
  url_lectura text,
  estado      text,
  observacion text
);
-- Fuentes institucionales (nov 2026): en bases creadas antes, ampliar el ámbito permitido.
alter table medios drop constraint if exists medios_ambito_check;
alter table medios add constraint medios_ambito_check check (ambito in ('nacional', 'regional', 'local', 'institucional'));

-- Cuentas de Facebook e Instagram de medios (nov 2026): las inscribe un editor desde la aplicación y quedan en el catálogo,
-- compartidas por todos los municipios. La lectura programada las lee por la API de Meta y anota cuándo y si falló.
-- Nunca se borran (sus notas las referencian): al retirarlas quedan con estado 'retirado' y dejan de leerse.
alter table medios add column if not exists usuario_red    text;
alter table medios add column if not exists inscrito_muni  uuid;
alter table medios add column if not exists inscrito_por   uuid references auth.users (id) on delete set null;
alter table medios add column if not exists inscrito       timestamptz;
alter table medios add column if not exists ultima_lectura timestamptz;
alter table medios add column if not exists error_lectura  text;
create unique index if not exists medios_cuenta_red on medios (metodo, lower(usuario_red)) where usuario_red is not null and estado <> 'retirado';
create sequence if not exists medios_redes_id start 10000;

-- Municipios clientes. config guarda la caracterización y los temas tal como los usa la aplicación.
create table if not exists municipios (
  id      uuid primary key default gen_random_uuid(),
  comuna  text not null unique,
  nombre  text not null,
  plan    text not null default 'comunal' check (plan in ('comunal', 'regional')),
  activo  boolean not null default true,
  config  jsonb,
  creado  timestamptz not null default now(),
  actualizado timestamptz not null default now()
);
-- Autoridades como clientes del piloto (nov 2026). La tabla se sigue llamando municipios, pero también guarda cuentas de autoridad:
-- diputado, senador, core, concejal, gobernador y delegado. En ellas la comuna queda vacía y "autoridad" describe a la persona:
--   {"id": id de la nómina de PregonIA o null, "zona": distrito, circunscripción, comuna o provincia, "nombre": como la nombra la prensa,
--    "g": "F" o "M", "partido": opcional}. La lectura programada busca sus menciones por nombre, y la IA juzga relevancia y tono respecto de la persona.
alter table municipios add column if not exists tipo text not null default 'municipio';
alter table municipios add column if not exists autoridad jsonb;
alter table municipios alter column comuna drop not null;
alter table municipios drop constraint if exists municipios_tipo_check;
alter table municipios add constraint municipios_tipo_check check (tipo in ('municipio', 'diputado', 'senador', 'core', 'concejal', 'gobernador', 'delegado'));
alter table municipios drop constraint if exists municipios_cuenta_check;
alter table municipios add constraint municipios_cuenta_check check (
  (tipo = 'municipio' and comuna is not null) or
  (tipo <> 'municipio' and comuna is null and coalesce(autoridad ->> 'zona', '') <> '' and length(trim(coalesce(autoridad ->> 'nombre', ''))) >= 5));
create unique index if not exists municipios_autoridad on municipios (tipo, (autoridad ->> 'zona'), lower(autoridad ->> 'nombre')) where tipo <> 'municipio';

-- Usuarios: el registro en auth.users lo crea Supabase (invitación por correo); aquí se asigna municipio y rol.
create table if not exists perfiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  municipio_id uuid not null references municipios (id) on delete cascade,
  nombre       text,
  rol          text not null default 'lector' check (rol in ('admin', 'comunicaciones', 'alcalde', 'directivo', 'lector')),
  creado       timestamptz not null default now()
);
-- Rol "autoridad" (nov 2026): la persona titular de una cuenta de autoridad. Como el alcalde, solo lee y recibe lo urgente.
alter table perfiles drop constraint if exists perfiles_rol_check;
alter table perfiles add constraint perfiles_rol_check check (rol in ('admin', 'comunicaciones', 'alcalde', 'autoridad', 'directivo', 'lector'));

-- Una fila por publicación (enlace). Es compartida: la misma nota puede ser mención de varias comunas.
-- No se guarda el texto del medio: solo titular, enlace, medio y fecha.
create table if not exists notas (
  id        text primary key,           -- huella del enlace
  medio_id  int references medios (id),
  url       text not null unique,
  titulo    text not null,
  publicado timestamptz not null,
  leido     timestamptz not null default now(),
  via       text not null default 'lectura' check (via in ('lectura', 'google_news'))
);
create index if not exists notas_publicado on notas (publicado desc);

-- La nota vista desde un municipio: si de verdad trata de la comuna, tono, resumen propio, palabras clave y hecho al que pertenece.
create table if not exists menciones (
  nota_id      text not null references notas (id) on delete cascade,
  municipio_id uuid not null references municipios (id) on delete cascade,
  rel          boolean not null default true,
  tono         text check (tono in ('cri', 'neu', 'pos')),
  resumen      text,
  palabras     text,
  grupo        text,
  ia           boolean not null default false,
  clasificado  timestamptz not null default now(),
  primary key (nota_id, municipio_id)
);
-- En cuentas de autoridad: 'persona' si la nota la nombra, 'institucion' si trata del órgano que integra en su territorio
-- (las mismas reglas que un municipio, que lee lo que trata de la comuna). En municipios queda vacío.
alter table menciones add column if not exists sobre text check (sobre in ('persona', 'institucion'));
-- Ficha editorial de la IA: área, encuadre, impulsor, papel, tono hacia la contraparte, gravedad y confianza (ver api/_lectura.js).
alter table menciones add column if not exists ficha jsonb;
create index if not exists menciones_muni on menciones (municipio_id, clasificado desc);
create index if not exists menciones_grupo on menciones (municipio_id, grupo);

-- Publicaciones de Facebook u otras redes ingresadas a mano (captura asistida).
create table if not exists capturas (
  id           text primary key,
  municipio_id uuid not null references municipios (id) on delete cascade,
  medio_id     int references medios (id),
  medio_nombre text not null,
  medio_ambito text not null default 'local' check (medio_ambito in ('nacional', 'regional', 'local')),
  url          text,
  titulo       text not null,
  resumen      text,
  palabras     text,
  tono         text check (tono in ('cri', 'neu', 'pos')),
  grupo        text,
  publicado    timestamptz not null,
  indice       text,                       -- palabras normalizadas para asignar tema; no es el texto del post
  autor        uuid references auth.users (id) on delete set null default auth.uid(),
  creado       timestamptz not null default now()
);
create index if not exists capturas_muni on capturas (municipio_id, publicado desc);

-- Marcas del equipo sobre un hecho: "no corresponde" (falso positivo) o "respondida".
create table if not exists marcas (
  municipio_id uuid not null references municipios (id) on delete cascade,
  grupo        text not null,
  tipo         text not null check (tipo in ('no_corresponde', 'respondida')),
  autor        uuid references auth.users (id) on delete set null default auth.uid(),
  creado       timestamptz not null default now(),
  primary key (municipio_id, grupo, tipo)
);

-- Respuestas aprobadas (comunicados, declaraciones, cartas).
create table if not exists comunicados (
  id           uuid primary key default gen_random_uuid(),
  municipio_id uuid not null references municipios (id) on delete cascade,
  grupo        text,
  pieza        text not null,
  origen       text,
  texto        text not null,
  autor        uuid references auth.users (id) on delete set null default auth.uid(),
  creado       timestamptz not null default now()
);
create index if not exists comunicados_muni on comunicados (municipio_id, creado desc);

-- Notas que llegan de cuentas de Instagram o Facebook (bases creadas antes: ampliar el origen permitido).
alter table notas drop constraint if exists notas_via_check;
alter table notas add constraint notas_via_check check (via in ('lectura', 'google_news', 'instagram', 'facebook'));

-- Registro de cada lectura programada de medios.
create table if not exists lecturas (
  id            bigint generated always as identity primary key,
  inicio        timestamptz not null default now(),
  fin           timestamptz,
  fuentes_ok    int,
  fuentes_total int,
  errores       text[],
  candidatas    int,
  nuevas        int,
  clasificadas  int,
  detalle       jsonb
);

-- Registro de actividad: quién hizo qué y cuándo.
create table if not exists actividad (
  id           bigint generated always as identity primary key,
  municipio_id uuid references municipios (id) on delete cascade,
  usuario      uuid references auth.users (id) on delete set null default auth.uid(),
  accion       text not null,
  detalle      jsonb,
  creado       timestamptz not null default now()
);
create index if not exists actividad_muni on actividad (municipio_id, creado desc);

-- Ayudantes para las reglas: municipio y rol del usuario conectado.
create or replace function mi_municipio() returns uuid language sql stable security definer set search_path = public as
$$ select municipio_id from perfiles where id = auth.uid() $$;
create or replace function mi_rol() returns text language sql stable security definer set search_path = public as
$$ select rol from perfiles where id = auth.uid() $$;
create or replace function puedo_editar() returns boolean language sql stable security definer set search_path = public as
$$ select coalesce((select rol in ('admin', 'comunicaciones') from perfiles where id = auth.uid()), false) $$;
-- Ayudantes solo para sesiones iniciadas (las reglas los usan); sin acceso anónimo por la API.
revoke execute on function mi_municipio() from public;
revoke execute on function mi_rol() from public;
revoke execute on function puedo_editar() from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke execute on function mi_municipio() from anon'; execute 'revoke execute on function mi_rol() from anon'; execute 'revoke execute on function puedo_editar() from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'grant execute on function mi_municipio() to authenticated'; execute 'grant execute on function mi_rol() to authenticated'; execute 'grant execute on function puedo_editar() to authenticated';
  end if;
end $$;

-- Row Level Security
alter table medios      enable row level security;
alter table municipios  enable row level security;
alter table perfiles    enable row level security;
alter table notas       enable row level security;
alter table menciones   enable row level security;
alter table capturas    enable row level security;
alter table marcas      enable row level security;
alter table comunicados enable row level security;
alter table lecturas    enable row level security;
alter table actividad   enable row level security;

drop policy if exists medios_leer on medios;
create policy medios_leer on medios for select to authenticated using (true);

drop policy if exists municipios_leer on municipios;
create policy municipios_leer on municipios for select to authenticated using (id = mi_municipio());
drop policy if exists municipios_config on municipios;
create policy municipios_config on municipios for update to authenticated using (id = mi_municipio() and puedo_editar()) with check (id = mi_municipio());
-- La aplicación solo escribe config y actualizado.
revoke update on municipios from anon, authenticated;
grant update (config, actualizado) on municipios to authenticated;

drop policy if exists perfiles_leer on perfiles;
create policy perfiles_leer on perfiles for select to authenticated using (municipio_id = mi_municipio());
drop policy if exists perfiles_admin on perfiles;
create policy perfiles_admin on perfiles for update to authenticated using (municipio_id = mi_municipio() and mi_rol() = 'admin') with check (municipio_id = mi_municipio());

drop policy if exists notas_leer on notas;
create policy notas_leer on notas for select to authenticated
  using (exists (select 1 from menciones m where m.nota_id = notas.id and m.municipio_id = mi_municipio()));

drop policy if exists menciones_leer on menciones;
create policy menciones_leer on menciones for select to authenticated using (municipio_id = mi_municipio());

drop policy if exists capturas_leer on capturas;
create policy capturas_leer on capturas for select to authenticated using (municipio_id = mi_municipio());
drop policy if exists capturas_crear on capturas;
create policy capturas_crear on capturas for insert to authenticated with check (municipio_id = mi_municipio() and puedo_editar());
drop policy if exists capturas_borrar on capturas;
create policy capturas_borrar on capturas for delete to authenticated using (municipio_id = mi_municipio() and puedo_editar());

drop policy if exists marcas_leer on marcas;
create policy marcas_leer on marcas for select to authenticated using (municipio_id = mi_municipio());
drop policy if exists marcas_crear on marcas;
create policy marcas_crear on marcas for insert to authenticated with check (municipio_id = mi_municipio() and puedo_editar());
drop policy if exists marcas_borrar on marcas;
create policy marcas_borrar on marcas for delete to authenticated using (municipio_id = mi_municipio() and puedo_editar());

drop policy if exists comunicados_leer on comunicados;
create policy comunicados_leer on comunicados for select to authenticated using (municipio_id = mi_municipio());
drop policy if exists comunicados_crear on comunicados;
create policy comunicados_crear on comunicados for insert to authenticated with check (municipio_id = mi_municipio() and puedo_editar());

-- lecturas ya no tiene política de lectura para cuentas con sesión (24 nov 2026): su detalle incluye a todas las cuentas. La aplicación lee solo el
-- estado por la función estado_lectura (abajo); el panel de consumo, por consumo_plataforma.
drop policy if exists lecturas_leer on lecturas;

drop policy if exists actividad_leer on actividad;
create policy actividad_leer on actividad for select to authenticated using (municipio_id = mi_municipio());
drop policy if exists actividad_crear on actividad;
create policy actividad_crear on actividad for insert to authenticated with check (municipio_id = mi_municipio() and usuario = auth.uid());

-- Inscribir y retirar cuentas de redes: solo administradores y comunicaciones, por funciones que validan todo en la base.
-- Si la cuenta ya está inscrita (por cualquier municipio) devuelve la existente en vez de duplicarla.
create or replace function inscribir_red(p_red text, p_usuario text, p_nombre text, p_ambito text, p_comunas text)
returns medios language plpgsql security definer set search_path = public as $$
declare fila medios; u text := trim(p_usuario);
begin
  if not puedo_editar() then raise exception 'Solo administración y comunicaciones pueden inscribir cuentas'; end if;
  if p_red not in ('instagram', 'facebook') then raise exception 'Red no válida'; end if;
  if p_ambito not in ('nacional', 'regional', 'local') then raise exception 'Alcance no válido'; end if;
  if (p_red = 'instagram' and u !~ '^[A-Za-z0-9._]{1,30}$') or (p_red = 'facebook' and u !~ '^[A-Za-z0-9.-]{5,80}$') then raise exception 'Usuario no válido'; end if;
  if length(trim(coalesce(p_nombre, ''))) < 2 then raise exception 'Falta el nombre del medio'; end if;
  if p_red = 'instagram' then u := lower(u); end if;
  select * into fila from medios where metodo = p_red and lower(usuario_red) = lower(u) and estado <> 'retirado';
  if found then return fila; end if;
  insert into medios (id, nombre, ambito, comunas, tipo, nivel, metodo, url_lectura, estado, observacion, usuario_red, inscrito_muni, inscrito_por, inscrito)
  values (nextval('medios_redes_id'), left(trim(p_nombre), 120), p_ambito, nullif(left(trim(coalesce(p_comunas, '')), 600), ''),
    case p_red when 'instagram' then 'Instagram' else 'Facebook' end, 'C', p_red,
    case when p_red = 'instagram' then 'https://www.instagram.com/' || u || '/'
         when u ~ '^[0-9]+$' then 'https://www.facebook.com/profile.php?id=' || u else 'https://www.facebook.com/' || u end,
    'inscrita', 'Inscrita desde la aplicación', u, mi_municipio(), auth.uid(), now())
  returning * into fila;
  insert into actividad (municipio_id, usuario, accion, detalle) values (mi_municipio(), auth.uid(), 'medios.inscribir', jsonb_build_object('id', fila.id, 'red', p_red, 'usuario', u, 'nombre', fila.nombre));
  return fila;
end $$;
create or replace function retirar_red(p_id int) returns void language plpgsql security definer set search_path = public as $$
begin
  if not puedo_editar() then raise exception 'Solo administración y comunicaciones pueden retirar cuentas'; end if;
  update medios set estado = 'retirado' where id = p_id and inscrito_muni = mi_municipio() and estado <> 'retirado';
  if not found then raise exception 'Solo se pueden retirar cuentas que inscribió este municipio'; end if;
  insert into actividad (municipio_id, usuario, accion, detalle) values (mi_municipio(), auth.uid(), 'medios.retirar', jsonb_build_object('id', p_id));
end $$;
revoke execute on function inscribir_red(text, text, text, text, text) from public;
revoke execute on function retirar_red(int) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke execute on function inscribir_red(text, text, text, text, text) from anon';
    execute 'revoke execute on function retirar_red(int) from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'grant execute on function inscribir_red(text, text, text, text, text) to authenticated';
    execute 'grant execute on function retirar_red(int) to authenticated';
  end if;
end $$;

-- Municipios del piloto (litoral central). La configuración la completa la aplicación la primera vez que entra un editor.
insert into municipios (comuna, nombre) values
  ('Casablanca', 'Municipalidad de Casablanca'),
  ('San Antonio', 'Municipalidad de San Antonio'),
  ('Cartagena', 'Municipalidad de Cartagena'),
  ('El Quisco', 'Municipalidad de El Quisco'),
  ('El Tabo', 'Municipalidad de El Tabo'),
  ('Algarrobo', 'Municipalidad de Algarrobo')
on conflict (comuna) do nothing;

-- Registro automático de actividad (no depende de la aplicación): quién marcó, aprobó, agregó o cambió la configuración.
create or replace function registrar_actividad() returns trigger language plpgsql security definer set search_path = public as $$
declare fila jsonb; muni uuid; detalle jsonb;
begin
  fila := to_jsonb(coalesce(new, old));
  muni := coalesce((fila ->> 'municipio_id')::uuid, case when tg_table_name = 'municipios' then (fila ->> 'id')::uuid end);
  detalle := case tg_table_name
    when 'marcas' then jsonb_build_object('grupo', fila ->> 'grupo', 'tipo', fila ->> 'tipo')
    when 'comunicados' then jsonb_build_object('grupo', fila ->> 'grupo', 'pieza', fila ->> 'pieza', 'origen', fila ->> 'origen')
    when 'capturas' then jsonb_build_object('id', fila ->> 'id', 'medio', fila ->> 'medio_nombre', 'titulo', fila ->> 'titulo', 'url', fila ->> 'url')
    else jsonb_build_object('cambio', 'configuración de temas') end;
  insert into actividad (municipio_id, usuario, accion, detalle) values (muni, auth.uid(), tg_table_name || '.' || lower(tg_op), detalle);
  return coalesce(new, old);
end $$;
drop trigger if exists act_marcas on marcas;
create trigger act_marcas after insert or delete on marcas for each row execute function registrar_actividad();
drop trigger if exists act_comunicados on comunicados;
create trigger act_comunicados after insert on comunicados for each row execute function registrar_actividad();
drop trigger if exists act_capturas on capturas;
create trigger act_capturas after insert or delete on capturas for each row execute function registrar_actividad();
drop trigger if exists act_config on municipios;
create trigger act_config after update of config on municipios for each row when (old.config is distinct from new.config) execute function registrar_actividad();
-- La función del registro solo la usan los disparadores: nadie la llama por la API.
revoke execute on function registrar_actividad() from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then execute 'revoke execute on function registrar_actividad() from anon'; end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then execute 'revoke execute on function registrar_actividad() from authenticated'; end if;
end $$;

-- Avisos (alertas): lo que la lectura programada detectó, las preferencias de cada persona y sus celulares suscritos.
-- Una fila por aviso emitido; la clave (hecho + regla + nivel) evita avisar dos veces lo mismo.
create table if not exists alertas (
  id           bigserial primary key,
  municipio_id uuid not null references municipios (id) on delete cascade,
  clave        text not null,
  grupo        text not null,
  tipo         text not null check (tipo in ('critica', 'escala', 'rafaga', 'positiva')),
  nivel        text not null check (nivel in ('urgente', 'importante', 'info')),
  titulo       text not null,
  titular      text,
  medio        text,
  url          text,
  creada       timestamptz not null default now(),
  unique (municipio_id, clave)
);
create index if not exists alertas_muni_creada on alertas (municipio_id, creada desc);
-- Qué quiere recibir cada persona: nivel mínimo, silencio nocturno (23:00 a 7:00, salvo lo urgente) y si también por correo.
create table if not exists avisos (
  usuario      uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  municipio_id uuid not null references municipios (id) on delete cascade,
  nivel        text not null default 'importante' check (nivel in ('urgente', 'importante', 'todo', 'nada')),
  silencio     boolean not null default true,
  correo       boolean not null default true,
  actualizado  timestamptz not null default now()
);
-- Parte diario por WhatsApp (nov 2026): celular de la persona y su aceptación expresa (Meta exige consentimiento previo).
alter table avisos add column if not exists whatsapp    text;
alter table avisos add column if not exists whatsapp_ok boolean not null default false;
-- Un parte por cuenta y día: la lectura de las 8:07 toma la fila antes de enviar; la de las 8:37 la encuentra y no repite.
create table if not exists partes_whatsapp (
  municipio_id uuid not null references municipios (id) on delete cascade,
  fecha        date not null,
  enviados     int,
  noticias     int,
  criticas     int,
  creado       timestamptz not null default now(),
  primary key (municipio_id, fecha)
);
alter table partes_whatsapp enable row level security;  -- sin políticas: solo el servidor (clave secreta) la usa
-- Celulares y computadores suscritos a notificaciones (Web Push). Las llaves son del navegador, no secretos del municipio.
create table if not exists suscripciones (
  endpoint     text primary key,
  usuario      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  municipio_id uuid not null references municipios (id) on delete cascade,
  p256dh       text not null,
  auth         text not null,
  dispositivo  text,
  creada       timestamptz not null default now()
);
alter table alertas       enable row level security;
alter table avisos        enable row level security;
alter table suscripciones enable row level security;
drop policy if exists alertas_leer on alertas;
create policy alertas_leer on alertas for select to authenticated using (municipio_id = mi_municipio());
drop policy if exists avisos_propios on avisos;
create policy avisos_propios on avisos for all to authenticated using (usuario = auth.uid()) with check (usuario = auth.uid() and municipio_id = mi_municipio());
drop policy if exists suscripciones_propias on suscripciones;
create policy suscripciones_propias on suscripciones for all to authenticated using (usuario = auth.uid()) with check (usuario = auth.uid() and municipio_id = mi_municipio());
-- Destinatarios de un municipio con su correo y preferencias. Solo la usa el servidor (lectura programada).
-- Sin preferencia guardada: el alcalde, la autoridad y los directivos reciben solo lo urgente; el resto, lo crítico.
create or replace function destinatarios_avisos(muni uuid)
returns table (usuario uuid, correo text, nivel text, silencio boolean, por_correo boolean)
language sql stable security definer set search_path = public, auth as $$
  select p.id, u.email::text,
         coalesce(a.nivel, case when p.rol in ('alcalde', 'autoridad', 'directivo') then 'urgente' else 'importante' end),
         coalesce(a.silencio, true), coalesce(a.correo, true)
  from perfiles p join auth.users u on u.id = p.id left join avisos a on a.usuario = p.id
  where p.municipio_id = muni
    -- Segundo resguardo, además de los permisos: nunca responde a una sesión de usuario ni a una visita anónima.
    and auth.uid() is null
    and coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') <> 'anon' $$;
revoke execute on function destinatarios_avisos(uuid) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then execute 'revoke execute on function destinatarios_avisos(uuid) from anon'; end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then execute 'revoke execute on function destinatarios_avisos(uuid) from authenticated'; end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then execute 'grant execute on function destinatarios_avisos(uuid) to service_role'; end if;
end $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- Cumplimiento (Ley 19.628 reformada por Ley 21.719): registro de aceptación de
-- Términos y Política de privacidad. Quién aceptó, qué versión y cuándo.
-- Las filas no se editan ni se borran desde la aplicación: solo se agregan con
-- aceptar_documentos(), que toma el usuario de la sesión (no del navegador).
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists aceptaciones (
  id           bigint generated always as identity primary key,
  usuario      uuid not null references auth.users (id) on delete cascade,
  municipio_id uuid references municipios (id) on delete set null,
  documento    text not null check (documento in ('terminos', 'privacidad')),
  version      text not null,
  aceptado_en  timestamptz not null default now(),
  agente       text
);
create index if not exists aceptaciones_usuario on aceptaciones (usuario, version);
alter table aceptaciones enable row level security;
drop policy if exists aceptaciones_leer on aceptaciones;
create policy aceptaciones_leer on aceptaciones for select to authenticated
  using (usuario = auth.uid() or (municipio_id = mi_municipio() and mi_rol() = 'admin'));

create or replace function aceptar_documentos(p_version text, p_agente text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Se requiere una sesión iniciada'; end if;
  if coalesce(trim(p_version), '') = '' then raise exception 'Falta la versión de los documentos'; end if;
  insert into aceptaciones (usuario, municipio_id, documento, version, agente)
  select auth.uid(), mi_municipio(), d, left(trim(p_version), 20), left(p_agente, 300)
  from unnest(array['terminos', 'privacidad']) as d;
end $$;
revoke execute on function aceptar_documentos(text, text) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then execute 'revoke execute on function aceptar_documentos(text, text) from anon'; end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then execute 'grant execute on function aceptar_documentos(text, text) to authenticated'; end if;
end $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- Redacción (nov 2026): las cuentas propias de PregonIA en Facebook e Instagram, como medio informativo.
-- Solo para editores de PregonIA (tabla editores), separado de los municipios y autoridades clientes:
-- un editor no ve datos de clientes y un cliente no ve nada de esto.
-- La lectura programada propone noticias de alto impacto de los territorios elegidos (api/_redaccion.js);
-- el editor las redacta con IA, las revisa, las aprueba y las programa en /redaccion. Nada se publica sin aprobación.
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists editores (
  usuario uuid primary key references auth.users (id) on delete cascade,
  nombre  text,
  creado  timestamptz not null default now()
);
create or replace function es_editor() returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from editores where usuario = auth.uid()) $$;

-- Territorios y preferencias de cada editor. cercanos: términos que activan la revisión reforzada (conflicto de interés).
create table if not exists redaccion_config (
  usuario         uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  comunas         text[] not null default '{}',
  nacional        boolean not null default true,
  umbral          int not null default 80 check (umbral between 30 and 100),
  silencio        boolean not null default true,
  resumen_hora    int not null default 8 check (resumen_hora between 5 and 11),
  resumen_enviado date,
  cercanos        text[] not null default '{}',
  pesos           jsonb,
  meta_diaria     int not null default 4 check (meta_diaria between 1 and 10),
  actualizado     timestamptz not null default now()
);

-- Hechos propuestos: notas agrupadas, puntaje y por qué. Solo titular, enlace, medio y fecha de cada nota (no su texto).
create table if not exists redaccion_propuestas (
  id          text primary key,
  titulo      text not null,
  resumen     text,
  comunas     text[] not null default '{}',
  alcance     text check (alcance in ('comunal', 'regional', 'nacional')),
  puntaje     int not null default 0,
  senales     jsonb,
  detalle     jsonb,
  notas       jsonb not null default '[]',
  sensible    boolean not null default false,
  cercanos    text[],
  estado      text not null default 'nueva' check (estado in ('nueva', 'tomada', 'descartada')),
  motivo      text,
  ia          boolean not null default false,
  avisado     boolean not null default false,
  detectado   timestamptz not null default now(),
  ultima      timestamptz,
  actualizado timestamptz not null default now()
);
create index if not exists redaccion_prop_act on redaccion_propuestas (actualizado desc);
create index if not exists redaccion_prop_puntaje on redaccion_propuestas (estado, puntaje desc);

-- Publicaciones: textos para Facebook e Instagram, datos de las piezas (feed, historia, carrusel, reel), estado y agenda.
-- Las imágenes y videos se generan en el navegador a partir de estos datos; en la fase 2 se guardarán para publicarlos por Meta.
create table if not exists redaccion_posts (
  id           uuid primary key default gen_random_uuid(),
  propuesta_id text references redaccion_propuestas (id) on delete set null,
  estado       text not null default 'borrador' check (estado in ('borrador', 'aprobado', 'programado', 'publicado', 'descartado')),
  titulo       text,
  contenido    jsonb not null default '{}',
  formatos     text[] not null default '{feed,historia}',
  comunas      text[] not null default '{}',
  sensible     boolean not null default false,
  programado   timestamptz,
  recordado    boolean not null default false,
  publicado    timestamptz,
  enlaces      jsonb,
  aprobado     timestamptz,
  aprobado_por uuid references auth.users (id) on delete set null,
  revision     jsonb,
  autor        uuid references auth.users (id) on delete set null default auth.uid(),
  creado       timestamptz not null default now(),
  actualizado  timestamptz not null default now()
);
create index if not exists redaccion_posts_estado on redaccion_posts (estado, programado);
-- Publicación por la API de Meta (fase 2): id de la publicación en Facebook, si quedó programada en Meta o ya salió, y cuándo.
alter table redaccion_posts add column if not exists meta jsonb;

-- Celulares y computadores del editor suscritos a los avisos de Redacción (Web Push).
create table if not exists redaccion_suscripciones (
  endpoint    text primary key,
  usuario     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  p256dh      text not null,
  auth        text not null,
  dispositivo text,
  creada      timestamptz not null default now()
);

alter table editores                enable row level security;
alter table redaccion_config        enable row level security;
alter table redaccion_propuestas    enable row level security;
alter table redaccion_posts         enable row level security;
alter table redaccion_suscripciones enable row level security;
drop policy if exists editores_leer on editores;
create policy editores_leer on editores for select to authenticated using (usuario = auth.uid());
drop policy if exists redaccion_config_propia on redaccion_config;
create policy redaccion_config_propia on redaccion_config for all to authenticated using (usuario = auth.uid() and es_editor()) with check (usuario = auth.uid() and es_editor());
drop policy if exists redaccion_prop_editor on redaccion_propuestas;
create policy redaccion_prop_editor on redaccion_propuestas for all to authenticated using (es_editor()) with check (es_editor());
drop policy if exists redaccion_posts_editor on redaccion_posts;
create policy redaccion_posts_editor on redaccion_posts for all to authenticated using (es_editor()) with check (es_editor());
drop policy if exists redaccion_subs_propias on redaccion_suscripciones;
create policy redaccion_subs_propias on redaccion_suscripciones for all to authenticated using (usuario = auth.uid() and es_editor()) with check (usuario = auth.uid() and es_editor());

-- Registro editorial (control 6 del checklist): quién creó, aprobó, programó, publicó o descartó cada publicación, y cuándo.
-- Queda en la tabla actividad sin municipio. Lo escribe la base, no la aplicación.
create or replace function registrar_redaccion() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.estado is distinct from old.estado then
    insert into actividad (municipio_id, usuario, accion, detalle)
    values (null, auth.uid(), 'redaccion.' || case when tg_op = 'INSERT' then 'crear' else new.estado end,
            jsonb_build_object('post', new.id, 'propuesta', new.propuesta_id, 'titulo', left(coalesce(new.titulo, ''), 160), 'programado', new.programado, 'sensible', new.sensible));
  end if;
  return new;
end $$;
drop trigger if exists act_redaccion on redaccion_posts;
create trigger act_redaccion after insert or update of estado on redaccion_posts for each row execute function registrar_redaccion();
drop policy if exists actividad_editor on actividad;
create policy actividad_editor on actividad for select to authenticated using (municipio_id is null and accion like 'redaccion.%' and es_editor());
-- es_editor() solo para sesiones iniciadas; la función del registro solo la usa el disparador (nadie la llama por la API).
revoke execute on function es_editor() from public;
revoke execute on function registrar_redaccion() from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then execute 'revoke execute on function es_editor() from anon'; execute 'revoke execute on function registrar_redaccion() from anon'; end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then execute 'grant execute on function es_editor() to authenticated'; execute 'revoke execute on function registrar_redaccion() from authenticated'; end if;
end $$;
-- Para habilitar a un editor (una vez, en SQL Editor, con el correo de su cuenta de Supabase):
--   insert into editores (usuario, nombre) select id, 'Nombre' from auth.users where email = 'correo@dominio.cl' on conflict do nothing;

-- ─────────────────────────────────────────────────────────────────────────────
-- Contacto (nov 2026): solicitudes del formulario de la página del servicio (/servicio).
-- Solo las escribe y lee el servidor (api/contacto.js) con la clave secreta: sin políticas para anon ni authenticated.
-- Plazo: 12 meses desde la solicitud, o antes si la persona pide eliminarla (ver legal.html).
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists contactos (
  id                 bigint generated always as identity primary key,
  creado_en          timestamptz not null default now(),
  nombre             text not null,
  cargo              text,
  institucion        text not null,
  correo             text not null,
  telefono           text,
  interes            text,
  mensaje            text,
  origen             text,
  version_privacidad text
);
alter table contactos enable row level security;

-- Prueba gratis (/api/contacto?prueba): inscripción con verificación del correo por código de 6 dígitos.
-- Guarda solo el resumen con sal del código (se borra al verificar). Sin políticas: solo la clave secreta del servidor accede.
create table if not exists public.pruebas (
  id bigint generated always as identity primary key,
  creado_en timestamptz not null default now(),
  nombre text not null,
  correo text not null,
  rol text not null,
  territorio text not null,
  codigo_hash text,
  expira timestamptz not null,
  intentos int not null default 0,
  verificado_en timestamptz,
  acepta_contacto boolean not null default false,
  version_privacidad text
);
create index if not exists pruebas_correo_creado on public.pruebas (correo, creado_en desc);
alter table public.pruebas enable row level security;

-- Ingresos a la demostración de los correos sin límite (PRUEBA_SIN_LIMITE): fecha, cargo, territorio y autoridad elegida.
create table if not exists public.pruebas_ingresos (
  id bigint generated always as identity primary key,
  creado_en timestamptz not null default now(),
  correo text not null,
  rol text not null,
  territorio text,
  autoridad text,
  cuenta text
);
create index if not exists pruebas_ingresos_correo_creado on public.pruebas_ingresos (correo, creado_en desc);
alter table public.pruebas_ingresos enable row level security;

-- Regiones (src/regiones.js): un turno de lectura por región. Cada lectura queda marcada con su región para que la app y la
-- página de cobertura muestren el estado del turno que corresponde. Las lecturas anteriores son de la Región de Valparaíso.
alter table lecturas add column if not exists region text not null default 'V';
create index if not exists lecturas_region_fin on lecturas (region, fin desc);

-- Panel de consumo de la plataforma (23-24 nov 2026): solo para el equipo de la plataforma, no para los administradores de cada institución.
-- La lista plataforma_admins no tiene políticas: solo la lee la función de abajo, que corre con permisos de la base.
create table if not exists plataforma_admins (user_id uuid primary key references auth.users(id) on delete cascade);
alter table plataforma_admins enable row level security;
revoke all on plataforma_admins from anon, authenticated;
-- Cuenta inicial: la única administración existente al crear el panel (Casablanca).
-- Solo si la lista está vacía (primera instalación).
insert into plataforma_admins (user_id) select id from perfiles where rol = 'admin' and not exists (select 1 from plataforma_admins) on conflict do nothing;

create or replace function consumo_plataforma(dias int default 14)
returns jsonb
language plpgsql
security definer
set search_path = public
stable
as $$
declare r jsonb;
begin
  if not exists (select 1 from plataforma_admins where user_id = auth.uid()) then return null; end if;
  dias := greatest(1, least(coalesce(dias, 14), 60));
  select jsonb_build_object(
    'dias', coalesce((select jsonb_agg(x order by x->>'dia' desc, x->>'region') from (
      select jsonb_build_object('dia', (inicio at time zone 'America/Santiago')::date, 'region', region, 'ciclos', count(*),
        'clasificadas', coalesce(sum(clasificadas), 0), 'max_ciclo', coalesce(max(clasificadas), 0),
        'alertas', count(*) filter (where detalle ? 'alerta'),
        'fuentes_ok', round(avg(fuentes_ok) filter (where fuentes_total is not null), 1),
        'fuentes_total', round(avg(fuentes_total) filter (where fuentes_total is not null), 0)) x
      from lecturas where inicio >= now() - make_interval(days => dias)
      group by (inicio at time zone 'America/Santiago')::date, region) t), '[]'::jsonb),
    'alertas', coalesce((select jsonb_agg(a order by a->>'inicio' desc) from (
      select jsonb_build_object('inicio', inicio, 'region', region, 'tipo', detalle->'alerta'->>'tipo', 'mensajes', detalle->'alerta'->'mensajes') a
      from lecturas where inicio >= now() - make_interval(days => dias) and detalle ? 'alerta' order by inicio desc limit 20) t), '[]'::jsonb),
    'limites', jsonb_build_object('tope_diario', 1500, 'umbral_ciclo', 80),
    'generado', now()) into r;
  return r;
end;
$$;
revoke all on function consumo_plataforma(int) from public, anon;
grant execute on function consumo_plataforma(int) to authenticated;

-- Estado de la última lectura de una región para las cuentas con sesión: solo fin y fuentes leídas, sin el detalle de otras cuentas.
create or replace function public.estado_lectura(p_region text default null)
returns table (fin timestamptz, fuentes_ok integer, fuentes_total integer)
language sql
security definer
set search_path = public
stable
as $$
  select l.fin, l.fuentes_ok, l.fuentes_total from public.lecturas l
  where l.fin is not null and l.fuentes_total is not null and (p_region is null or l.region = p_region)
  order by l.id desc limit 1
$$;
revoke all on function public.estado_lectura(text) from public, anon;
grant execute on function public.estado_lectura(text) to authenticated;

-- Aprobación externa por enlace: quien decide (alcalde, gerente, jurídico) abre un enlace privado desde el celular, lee el texto exacto
-- y responde «Aprobado» o «Pido cambios» sin tener cuenta. El enlace lleva un código al azar (128 bits), vence a los 7 días y se responde una sola vez.
-- Las cuentas ven y crean solo lo de su institución; la página pública lee y responde únicamente a través de /api/contacto?aprobar=… con la clave secreta.
create table if not exists aprobaciones (
  id           uuid primary key default gen_random_uuid(),
  token        text not null unique check (token ~ '^[a-f0-9]{32}$'),
  municipio_id uuid not null references municipios (id) on delete cascade,
  clave        text not null,
  titulo       text,
  texto        text not null check (length(texto) between 1 and 12000),
  h            text not null,
  estado       text not null default 'pendiente' check (estado in ('pendiente', 'aprobado', 'cambios')),
  revisor      text,
  comentario   text,
  creado_por   uuid references auth.users (id) on delete set null default auth.uid(),
  creado       timestamptz not null default now(),
  vence        timestamptz not null default now() + interval '7 days',
  resuelto     timestamptz
);
create index if not exists aprobaciones_muni on aprobaciones (municipio_id, creado desc);
alter table aprobaciones enable row level security;
drop policy if exists aprobaciones_leer on aprobaciones;
-- El código del enlace permite responder: lo ve solo quien puede editar, no los perfiles de solo lectura.
create policy aprobaciones_leer on aprobaciones for select to authenticated using (municipio_id = mi_municipio() and puedo_editar());
drop policy if exists aprobaciones_crear on aprobaciones;
create policy aprobaciones_crear on aprobaciones for insert to authenticated
  with check (municipio_id = mi_municipio() and puedo_editar() and estado = 'pendiente' and resuelto is null and revisor is null);

-- Cupo diario por persona de las funciones con costo (IA, voz y lecturas a pedido; ver api/_acceso.js). La clave es el id de la cuenta o un
-- resumen del correo de la prueba, nunca el correo. Los registros se borran a los 35 días. Solo la usa el servidor.
create table if not exists consumo_diario (
  clave text not null,
  dia   date not null,
  n     int  not null default 0,
  primary key (clave, dia)
);
create index if not exists consumo_diario_dia on consumo_diario (dia);
alter table consumo_diario enable row level security;
revoke all on consumo_diario from anon, authenticated;
create or replace function usar_cupo(p_clave text, p_tope int) returns boolean
language plpgsql security definer set search_path = public as $$
declare hoy date := (now() at time zone 'America/Santiago')::date;
begin
  delete from consumo_diario where dia < hoy - 35;
  insert into consumo_diario as c (clave, dia, n) values (left(p_clave, 120), hoy, 1)
  on conflict (clave, dia) do update set n = c.n + 1 where c.n < p_tope;
  return found;
end $$;
revoke all on function usar_cupo(text, int) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then execute 'revoke all on function usar_cupo(text, int) from anon'; end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then execute 'revoke all on function usar_cupo(text, int) from authenticated'; end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then execute 'grant execute on function usar_cupo(text, int) to service_role'; end if;
end $$;
