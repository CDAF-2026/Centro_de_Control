# MEMORIA del proyecto — Centro de Control CDAF

Plataforma de gestión + CRM del **Centro Deportivo Alejandro Falla** (club de tenis/pádel, Colombia).
Cliente: Laura Salazar (Vena Digital). Trabaja en **español**, de forma iterativa (revisa en local y pide
ajustes uno a uno). Explicarle lo técnico en lenguaje simple, con ejemplos; preguntar antes de decidir
temas de producto; **verificar cifras contra datos reales antes de afirmar**.

## Stack
Next.js 16 (App Router, Turbopack) · React 19 · TS · Tailwind v4 · shadcn **base-nova sobre Base UI
(NO Radix)** · Supabase (Postgres + RLS + Storage, proyecto `rxkfgbxdxhrirsscvfwe`) · Resend (correos
branded) · OpenAI (agente) · Integraciones: **Siigo** (ERP, dinero) y **EasyCancha** (reservas).

## Comandos
| Qué | Cómo |
|---|---|
| Dev server | `nohup npm run dev > /tmp/cdaf-dev.log 2>&1 & disown` (localhost:3000; log en /tmp/cdaf-dev.log) |
| Build (verificar SIEMPRE antes de commit) | `npm run build` (si falla por Google Fonts, reintentar) |
| **Pruebas (verificar SIEMPRE antes de commit)** | `npm test` — incluye `tests/academias-render.test.tsx` y `tests/eventos-render.test.tsx`, que RENDERIZAN las páginas de verdad. ⚠️ **El build NO sustituye a esto**: ver abajo |
| **Migraciones** | `npm run db:apply` (Management API/HTTPS con PAT en .env). ⚠️ `db:push` NO sirve desde el agente (Postgres directo es IPv6-only) |
| Sync facturas Siigo (manual) | `npm run sync:siigo` (`--full` reimporta desde 2026-06-01) |
| **Refrescar solo el catálogo de productos** | `npm run sync:productos` (`-- --dry` para simulacro). Úsalo cuando el club renombre un grupo en Siigo: el sync completo solo refresca este caché si encuentra facturas nuevas, y con el rezago de ~1 día puede pasar medio día sin hacerlo |
| **Importar el planeador de academias** | `npm run import:planeador -- "ruta/PLANEADOR BASE.xlsx"` (simulacro; `--apply` para escribir). Lee la hoja **BASE DE DATOS**, NO las rejillas por profesor |
| **Importar el horario de pádel** | `npm run import:padel -- "ruta/HORARIO ACADEMIA DE PADEL LEO.xlsx"` (simulacro; `--apply`). Otro formato (una rejilla); cada importador toca SOLO su deporte |
| Backfill cédulas por nombre | `npm run match:siigo -- --apply` |
| Sync clientes EasyCancha | `npm run sync:clientes` (nuevos entran ya con cédula/tipo/nacimiento) |
| Backfill documentos EasyCancha | `npm run sync:documentos` (simulacro; `-- --apply` para escribir). Rellena SOLO vacíos de fichas viejas |
| Redeploy Edge Function siigo-sync | `node --env-file=.env scripts/deploy-siigo-fn.mjs`; re-agendar cron: `scripts/schedule-siigo-cron.mjs` |
| Redeploy tarea que borra fotos de turno | `npm run deploy:turnos-fn`; re-agendar cron: `npm run cron:turnos` |
| Verificar esquema/datos | script one-off con Management API (`POST /v1/projects/$REF/database/query`, token de .env) o service-role |

> ⚠️ **`npm run build` en verde NO significa que la página abra.** El 25-ago-2026 `/academias/[id]`
> cayó en producción con "This page couldn't load": una función leía una `const` declarada veinte
> líneas más abajo → `ReferenceError: Cannot access 'X' before initialization` en CADA render.
> No lo vio NADIE: `tsc` no lo ve porque la lectura ocurre dentro de una función; `next build` no lo
> ve porque las páginas son dinámicas y no se renderizan al compilar; y pedir la URL con `curl` solo
> llega al **307 hacia /login**, así que el componente ni se ejecuta — un 500 y un redirect se ven
> igual desde fuera. Por eso existe **`tests/academias-render.test.tsx`**: monta las páginas con
> `renderToStaticMarkup`, saltándose el guardia de sesión (`vi.mock` de `@/lib/auth`) y usando
> service_role. Verificado que caza la regresión: con el bug puesto, 2 pruebas fallan con ese mismo
> ReferenceError. **Al tocar una pantalla, agregarle su render aquí.**
> ⚠️ Efecto secundario al leer ese HTML: `staff_directorio` exige `auth.uid()`, así que con
> service_role los nombres del staff salen vacíos y todo aparece como "sin profesor". Es del arnés,
> no de la app (verificado simulando sesión: devuelve los 17).

> **Turbopack "stale"**: si el dev tira `require is not defined` en un chunk de `node_modules_*.js` con el badge **(stale)**, es caché corrupta de Turbopack, NO código (verificar: `grep -rn "require(" src/` vacío + `npm run build` pasa). Fix: `pkill -f "next dev"` + `rm -rf .next` + relanzar dev.

## 🚀 Despliegue (Vercel)
**Producción: https://alejandrofallacd.com** (+ `www.`). Proyecto `centro-de-control` del equipo
`centro-deportivo-alejandro-falla`, **plan Pro desde el 14-sep-2026** (antes Hobby).
- **Es automático: `git push` a `main` = despliegue a producción.** No hay comando, ni CLI de Vercel,
  ni token en `.env`. El agente llega hasta el push; Vercel construye al ver el commit (~40-60 s).
  Por eso "desplegar" no es una acción aparte: si el push está hecho, ya está en camino.
- Verificar que entró: `curl -o /dev/null -w "%{http_code}" https://alejandrofallacd.com/login` → 200,
  y en el panel de Vercel el último *Deployment* debe decir **Ready** con el hash del commit.
- ⚠️ **La URL `centro-control-cdaf.vercel.app` YA NO EXISTE** (404 `DEPLOYMENT_NOT_FOUND`): es de
  julio-2026, antes de renombrar el proyecto. Aparece en transcripciones viejas y llevó a diagnosticar
  "producción caída" cuando estaba perfecta. Usar siempre el dominio propio.

## Reglas duras
1. **Migraciones**: escribir SQL en `supabase/migrations/` + actualizar `src/lib/database.types.ts` A MANO
   (es manual, no generado) + `npm run db:apply` + verificar por API. Nunca asumir aplicada sin verificar.
   ⚠️ **La versión sale del NOMBRE del archivo, y si se repite la migración NO CORRE — en silencio.**
   `db-apply` compara el prefijo contra `supabase_migrations.schema_migrations`, así que un archivo
   nuevo con una versión ya usada se da por aplicado y dice "✅ No hay migraciones pendientes" sin
   ejecutar nada. Pasó el 24-ago-2026: un `20260609120060_academia_grupos.sql` chocó con
   `20260609120060_perfil_y_acceso.sql` y las tablas nunca se crearon; el mensaje de éxito no lo
   delató. **Antes de nombrar una migración: `ls supabase/migrations/ | tail -3`** y usar una versión
   posterior a la última. Y siempre verificar por API que el objeto exista (`to_regclass`), no confiar
   en el "ok" del script.
2. **PostgREST corta a 1000 filas**: NUNCA traer facturas/filas masivas y agregarlas en JS. Toda
   suma/agrupación va en **RPCs SQL** (ya existen: `siigo_recaudo`, `siigo_ingreso_diario`,
   `siigo_top_clientes`, `siigo_ingreso_servicio`, `siigo_cartera`, `siigo_resumen_cliente`).
   ⚠️ `siigo_recaudo`, `siigo_ingreso_diario`, `siigo_facturado_diario` y `siigo_facturado_servicio`
   tienen un 3er parámetro **`p_excluir_eventos` (default false)**: SOLO el dashboard lo pasa en
   `true`, para que un torneo aporte su utilidad neta y no su bruto. Con el default, `/ingresos`,
   `/cartera`, `/reportes` y la **liquidación** (comisión de alto rendimiento vía
   `siigo_ingreso_servicio`, que NO se tocó) siguen viendo el 100% y cuadrando con Siigo.
   Al agregar parámetros hay que **DROP + CREATE**: dejar las dos firmas vuelve ambigua la llamada.
3. **Siigo manda para el dinero** (ingresos/pagos/deuda = facturas de Siigo; deuda = `saldo`).
   El cálculo interno viejo de saldos ya no se usa. **NIT de Siigo = cédula** del cliente.
4. **Secretos solo en `.env`** (gitignored): service_role, OpenAI, Resend, EasyCancha, Siigo
   (`SIIGO_USERNAME`/`SIIGO_ACCESS_KEY`), `SUPABASE_ACCESS_TOKEN` (PAT), `SYNC_SECRET`. Nunca al repo
   ni NEXT_PUBLIC. Server-side only.
5. **Diseño**: sistema guardado en `.interface-design/system.md` (leerlo antes de tocar UI). Lima
   `#d4e157` solo acción/estado/acento; sombras suaves; Montserrat headings / Open Sans cuerpo;
   números `tabular-nums`. `Input` requiere strings; selects nativos con clase `border-input bg-background h-9…`.
6. **Git**: trabajar en `main`, commit al terminar cada bloque verificado + push. Mensajes en español
   con firma `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>`.
7. Next 16 tiene breaking changes: ante dudas de API, leer `node_modules/next/dist/docs/`.
   ⚠️ **Subir archivos: el tope real lo pone Next, no nuestro código.** Todo lo que se sube en esta
   app (foto de perfil, contratos, documentos de cliente, soportes de gasto, Excel de importación)
   viaja por una **Server Action**, y Next las corta en **1 MB por defecto** — el archivo se rechaza
   antes de llegar a validarse, así que los `if (size > 10MB)` del código eran decorativos. Está
   subido a **12 MB** en `experimental.serverActions.bodySizeLimit` (next.config.ts) para que quepan
   de verdad los 10 MB que prometen los documentos. **Al subir el tope de algo, hay que revisar los
   dos sitios.** Se confirma que quedó activo porque `next dev` imprime "Experiments · serverActions".
   Los buckets de Storage no estorban: ninguno tiene `file_size_limit` propio (usan el global del
   proyecto).
8. `tsconfig` excluye `supabase/functions/` (código Deno; no lo toca el typecheck de Next).
9. **Nunca leer `public.profiles` directo para listar compañeros**: `profiles_select` (0001) solo deja
   ver el propio perfil salvo a SA/CA, así que a recepción/coord. deportivo/profesor los selectores
   les salen VACÍOS y los nombres como "—". Usar los helpers de **`src/lib/staff.ts`**
   (`profesoresActivos` para elegir · `profesoresParaFiltrar` para filtros históricos, incluye
   inactivos · `mapaNombresStaff`/`nombreStaff` para nombres de registros viejos · `staffDirectorio`
   para el @ de notas), que pasan por el RPC **`staff_directorio(p_solo_activos, p_role)`**
   (SECURITY DEFINER; devuelve solo id/nombre/rol/activo, nunca documento ni teléfono. Migración
   0046). Excepción legítima: `/empleados`, `/liquidacion` y `/agente`, que son solo SA/CA y sí
   necesitan los datos completos.

## Datos (dominios → tablas)
- **Clientes/CRM**: `clientes` (deportes[], documento=cédula + `tipo_documento` CC/TI/CE/PP/NIT,
  `fecha_nacimiento`; documento/tipo/nacimiento vienen de EasyCancha `userFoidNumber`/`userFoidType`/
  `userBirthDate`, cruce por correo, ver `documentoDeBooking()` en easycancha/client.ts), `acudientes`,
  `cliente_documentos` (Storage). Ficha: situación financiera = `siigo_resumen_cliente(id)`.
- 📝 **Crear y editar la ficha usan UN SOLO formulario** (`clientes/cliente-form.tsx`, 24-sep-2026).
  Eran dos copias y la de crear se quedó sin el bloque de **Facturación** y sin la casilla de "mismos
  datos": recepción tenía que guardar, volver a entrar a Editar y llenarlos ahí (video del club,
  23-sep-2026). Sin `cliente` = crear. `createCliente` ya guarda los campos de facturación, valida
  que el NIT no sea de otro cliente (`choqueNitFacturacion`, compartido con editar, y ANTES de crear el
  acudiente para no dejarlo huérfano) y ata las facturas libres de ese NIT (`reatribuirFacturas`).
  · La casilla **va en el bloque del ACUDIENTE y copia el CONTACTO DE EMERGENCIA** (antes vivía en la
    emergencia y copiaba al revés, aunque el acudiente sale DESPUÉS en el formulario). Así lo pidió
    Laura: se llena la emergencia y el acudiente la toma. Copia nombre, teléfono y parentesco; el
    **documento del acudiente se escribe aparte** porque la emergencia no lo tiene. El bloque del
    acudiente sale apenas la fecha de nacimiento dice menor, y va justo debajo de la emergencia.
  · Prueba: `tests/clientes-form.test.tsx`.
- 💳 **Varios datos de facturación por ficha** (21-oct-2026, pedido de Laura y su clienta: a un niño le
  paga el papá o la mamá, cada uno con su cédula, y ningún pago debe quedar por fuera). Medido ese día:
  **84 facturas ($11.737.700) en la Bolsa sin dueño** pagadas con la cédula de 16 mamás o papás que ya eran
  acudientes de la ficha de sus hijos. Migraciones `20261021100000`–`102000`.
  · **Modelo**: `clientes.factura_*` sigue siendo el PRIMER dato (nada de lo que ya lo leía cambia) y
    **`cliente_facturacion_extra`** (cliente_id, nit, nombre, tipo, email) guarda los DEMÁS. Siigo ata a la
    ficha toda factura cuyo número sea el documento, el primer NIT o cualquiera de los adicionales.
  · **Un NIT, una ficha se mantiene** (Laura): índice único en `nit` + `private.nit_en_uso`, que ahora
    mira también los adicionales. Lo usan el formulario (`choqueNitFacturacion`), el QR y la bandeja.
  · **Formulario de la ficha**: el bloque Facturación trae "+ Agregar otro dato de facturación"; cada
    adicional son cuatro campos que viajan como arreglos paralelos (`extraNit`…, `getAll`). Si se vacía el
    primero, el siguiente sube a ser el primero. Un adicional sin NIT o un NIT repetido en la misma ficha
    se rechaza. `guardarFacturacionExtra` deja la tabla igual a la lista del formulario.
  · **La ficha** muestra un renglón por pagador (con su correo) cuando hay más de uno, y "Situación
    financiera" dice de qué NIT incluye facturas.
  · **QR**: lo que la familia escribe sigue la regla D1 de siempre (sin NIT previo o el mismo → directo;
    distinto → bandeja). Nuevo: si el NIT ya es un adicional de la ficha, se refrescan sus datos sin bandeja.
  · **Bandeja**: si la ficha ya tenía otro NIT, la tarjeta dice "Otro dato de facturación para la ficha. Se
    conserva el que ya tiene" y el botón es **"Agregar a la ficha"** (ya no tacha nada). La decide UNA
    función, `registro_facturacion_decidir(p_cambios[], p_aprobar)`, en una transacción (antes la app
    decidía campo por campo y un NIT que fallaba dejaba media facturación aprobada). Si el NIT es de OTRA
    ficha, la tarjeta lo nombra y no deja aprobar. `registro_cambio_decidir` (uno por uno) quedó solo para
    el código viejo de producción; `decidirCambio` (singular) se borró: nadie lo usaba.
  · `reatribuirFacturas(supabase, clienteId)` ahora lee ella misma el documento y TODOS los NIT
    (`nitsDeFacturacion`), así ningún llamador se queda con una lista vieja.
  · ⚠️ **La Edge Function `siigo-sync` hay que redesplegarla al subir** (`node --env-file=.env
    scripts/deploy-siigo-fn.mjs`): mientras corra la vieja, las facturas NUEVAS de un NIT adicional caen en
    la Bolsa (las viejas sí las ata `reatribuirFacturas` al guardar la ficha). El CLI `sync-siigo.mjs` y los
    dos sync de EasyCancha ya leen los adicionales.
  · 🐛 **Cazado por la prueba el mismo día**: `private.user_role() not in (…)` con rol NULL da NULL y NO
    lanza → la función dejaba pasar a quien no tenía rol. Se cambió a `coalesce(…, '') not in (…)`
    (migración `…102000`). `registro_cambio_decidir` y otras funciones viejas tienen el mismo patrón.
  · 🐛 **Segundo arreglo del mismo día** (migración `…103000`, caso Manuel Mejía Puyo): la tarjeta solo guarda
    los campos que DIFIEREN del primer dato, así que al AGREGAR, un nombre o tipo igual (la mamá con su NIT
    y el mismo nombre que ya figuraba) quedaba en NULL. Ahora lo que falta sale del `payload` de la solicitud.
    ✅ Aplicado ese día a la ficha 369 (Manuel Mejía Puyo), a pedido de Laura: primer dato corregido a
    **Santiago Mejía Isaza** (el NIT 3399830 es de él en Siigo; decía "Marcela Puyo") + **Marcela Puyo
    43976396** agregada; sus 2 facturas libres ($294.700) se ataron. La ficha quedó con 8 facturas por
    $6.879.700 y la bandeja de facturación en 0. Rastro `cliente.corregir_facturacion` y `registro.cambio.aprobar`.
  · Pruebas: `tests/facturacion-extra.test.ts` (6, Postgres revertido) y `tests/clientes-form.test.tsx` (+3).
  · ✅ **Oriana Sanchez y Maximiliano Ortega, una sola ficha** (21-oct-2026, Laura). Ella propuso por el QR
    su cédula para la ficha de su hijo (419), pero esa cédula era el documento de SU ficha (84, es clienta).
    Le dije que unir no servía y **estaba mal**: una ficha puede tener de titular al adulto y al niño de
    hijo (como "Agregar hijo"); solo se junta la situación financiera, como en toda ficha familiar. Se
    unió la 419 en la 84 en SQL, una transacción, repuntando las 15 tablas con `cliente_id` (incluida
    `cliente_facturacion_extra`). La 84 quedó con Oriana titular, Maximiliano hijo (inscripción, 3
    asistencias, firma y PDF), la dirección de la 419, **facturación Oriana (1183661) + Mario Ortega
    (1003861, así sale en Siigo; la ficha vieja lo tenía "a nombre de Oriana")**, 44 facturas por
    $7.724.000. La acudiente 74 (Oriana de sí misma) se fue en cascada; los cambios 130–131 quedaron
    aprobados. Rastro `cliente.fusionar` (entity 419) y `registro.cambio.aprobar` en `audit_log`.
    💡 Regla: cuando el papá o la mamá ya es cliente con su propia ficha, se une la del niño en la del
    adulto, no al revés. **Excepción** (Néstor Vergara, abajo): si la del adulto es chica y la de la familia
    lleva todo, el adulto entra a la familiar como miembro.
  · ✅ **Néstor Vergara (239) → ficha familiar de Valerie y Leire (350)** (22-oct-2026, Laura). Propuso por el
    QR su cédula 79601257, que era el documento de su ficha propia (de EasyCancha, 2 clases particulares, 0
    facturas). Se unió la 239 en la 350 (15 tablas repuntadas): Néstor quedó como miembro 44 con sus 2 clases
    (se les puso `miembro_id = 44`, que ya decía su asistencia), y la tarjeta 185–187 se aprobó como dato
    adicional: facturación Surt Londoño (40937114) + Néstor Vergara (79601257). Rastro `cliente.fusionar`
    (entity 239) y `registro.cambio.aprobar`.
  · ✅ **Luis Alejandro Santa (39) → ficha de su hija Alicia Santa Bonilla (428)** (22-oct-2026, Laura). Mismo
    caso que Néstor: su ficha propia no tenía clases ni inscripciones, solo 5 facturas ($731.000; la FV-4-15940
    incluía la academia de Alicia). Quedó como miembro de la 428 y la tarjeta 190–192 se aprobó como dato
    adicional: Karla Bonilla (1036929840) + Luis Alejandro Santa (1036924788). La 428 quedó con 8 facturas por
    $2.095.000. Rastro `cliente.fusionar` (entity 39) y `registro.cambio.aprobar`.
  · ✅ **Gemelos Carlota y Josué Hernández Ruiz (ficha 443) con los documentos CRUZADOS** (22-oct-2026, Laura). El
    Excel del club (ago-2026) decía Carlota 1035010791 / Josué 1035010792; la mamá (Luz Dariana Ruiz Jaramillo)
    escribió lo contrario las 4 veces por el QR, así que todo cayó en `documento_ajeno`, y Carolina asignó desde
    la bandeja la firma de Carlota al miembro que tenía su número (Josué). Laura decidió tomar los de la mamá:
    Carlota **1035010792**, Josué **1035010791** (los dos TI: la mamá marcó RC para Carlota, se dejó TI por ser
    gemelos de 9 años). Firma de Carlota (y su PDF, doc 93) devuelta a Carlota; la de Josué asignada a él (doc
    100); la segunda firma de Carlota, anulada por repetida. Los datos de Josué se aplicaron con
    `registro_aplicar_datos`; los de Carlota a mano, porque su formulario traía el celular de la mamá
    (3116441194) como su cédula y como NIT. Rastro `cliente.corregir_documentos` en `audit_log`.
    ⚠️ Si el club ve después las tarjetas de identidad y es al revés, hay que volver a intercambiar.
  · ✅ **Maximiliano Echeverri Aristizabal (ficha 450)** (22-oct-2026, Laura): su firma quedó sin dueño porque la
    ficha decía "Echeverry" (`documento_ajeno`). Se asignó a la 450 (doc 101), el apellido se corrigió como lo
    escribió la mamá, y se borró la **313**, una ficha repetida y vacía de EasyCancha (recontada en la misma
    transacción; rastro `cliente.fusionar`, entity 313).
  · ✅ **Firma de "María Emilia Mejía Restrepo" asignada a Emilia Mejia (ficha 437, miembro 436)** (23-oct-2026,
    Laura). Quedó en `documento_ajeno` porque la ficha dice "Emilia Mejia" y el papá escribió "María Emilia": mismo
    documento (1034999870), mismo papá (Alberto Mejía, 71788159, mismo correo y NIT). Asignada con
    `consentimiento_asignar` simulando la sesión de Laura (documento 141 en la ficha). La ficha NO se tocó: nombre
    corto y nacimiento 14-abr-2012 contra el 18-abr-2012 que escribió el papá; queda por confirmar con la familia.
  · ✅ **Sophia Serrano Fernandez = ficha 411 ("Sofia Serrano")** (23-oct-2026, Laura). Datos y firma en
    `documento_ajeno` por Sofia/Sophia; mismo documento (1013358648) y mismo papá (Diego Serrano, 91175482,
    mismo celular, correo y NIT). Se aplicaron los datos (`registro_aplicar_datos`, modo actualizar, miembro 403)
    y se asignó la firma (documento 142), las dos a nombre de Laura. La ficha quedó "Sophia Serrano Fernandez",
    **nacida el 6-nov-2010** (decía 2009; el papá escribió 2010 en los dos formularios), con dirección, lugar de
    nacimiento y cédula y correo de emergencia. Facturación igual: 0 cambios pendientes.
  · 🪧 **Las tarjetas de Registros dicen POR QUÉ quedaron en revisión** (22-oct-2026, `motivoRevision` en
    `registros/page.tsx`): con `documento_ajeno` dicen "El documento coincide con una ficha, pero el nombre no…";
    antes las firmas y los datos decían siempre "más de una ficha", que solo es el caso `ambiguo`.
- 👨‍👧 **"Agregar hijo" en la ficha de un adulto** (1-oct-2026). La tarjeta "Miembros de la familia" solo
  salía si la ficha era de un menor o ya tenía más de una persona, así que a la ficha de una mamá sola
  **no había forma de agregarle su hija** (lo notó la clienta con Alejandra Vila). Ahora sale a todo el que
  edita clientes, y el botón dice **"Agregar hijo"** si la titular es adulta y **"Agregar hermano"** si es
  un niño (`parentesco` en `hermanos.tsx`). Por dentro es la misma acción (`agregarHermano`). Prueba:
  `tests/familia-hijos.test.tsx`.
  · ✅ **Alejandra Vila → ficha de su hija Alanna Mondragón (447)**, mismo día, decisión de Laura: la
    ficha 283 de Alejandra (adulta, sin deporte) estaba **vacía** (0 clases, facturas, paquetes,
    inscripciones; recontado justo antes de borrar) y se borró con rastro en `audit_log`
    (`cliente.fusionar`). La 447 queda con Alanna de titular, Alejandra como **acudiente madre** (102,
    ahora con su correo) y contacto de emergencia, y su cédula **1110525056 como NIT de facturación**:
    lo que Siigo le facture a la mamá llega a la ficha de la niña. Antes eso era imposible, porque la
    cédula ya era el documento de la ficha 283 y en el sync **la cédula le gana al NIT de facturación**.
    Al hacerlo había 0 facturas con esa cédula.
  · ✅ **Valentino Gomez (473) → ficha de sus hermanos Sophia y David Craig (77)**, 21-oct-2026, decisión
    de Laura: Catalina Obando (cédula 32241443) es la mamá de los tres y tenía DOS fichas. La 473 ya
    facturaba a su NIT, así que cuando registró a Sophia por el QR la facturación fue a la bandeja ("un
    NIT, una ficha") y aprobarla habría fallado con "Ese NIT ya es de otro cliente". Se unificó en SQL,
    una transacción, **no con `scripts/fusionar-fichas.py`**: ese script solo repunta 3 tablas y al borrar
    la ficha se habrían ido EN CASCADA la inscripción y la asistencia de Valentino. Se repuntaron las 13
    tablas con `cliente_id`; la acudiente repetida (128) se fue en cascada (queda la 301). La 77 quedó con
    4 miembros, 18 facturas de Siigo, 19 asistencias, 3 documentos, 3 firmas y la facturación de Catalina;
    los 4 cambios de la bandeja (118–121) quedaron aprobados. Rastro: `cliente.fusionar` (ficha 473 entera)
    y `registro.cambio.aprobar` en `audit_log`. Sophia quedó repetida y se resolvió el mismo día (abajo).
  · ✅ **Sophia Craig, una sola** (21-oct-2026): el QR la había creado otra vez (miembro 743) con
    **1013359088**; Laura confirmó que el correcto es **1013356088**. Queda la titular (73) con los datos de
    la mamá (D1: RC, 16-jul-2010, Orlando, Sura, B+, pádel), sus 18 asistencias y 2 paquetes, y ahora la
    firma y su PDF. El 743 se borró con rastro (`cliente.fusionar`, entity `cliente_miembros`).
    ⚠ El PDF firmado dice **1013359088** (lo escribió la mamá); no se toca porque es lo que firmó. Si el
    club lo quiere con el número correcto, Catalina tiene que volver a firmar.
- 👤 **El nombre del deportista NUNCA se lee de `clientes`** (ago-2026, `src/lib/deportistas.ts`).
  El **profesor** no tiene el módulo de clientes y `clientes_select` lo excluye, así que esa consulta
  con su sesión devuelve **0 filas sin error** (medido: ve 0 de 320 en `clientes` y 276 en
  `cliente_miembros`) → el calendario y la cola de `/cierre` le salían con "—" en TODAS las clases
  particulares. Se lee de `cliente_miembros`, que sí lo incluye desde 0033 justo porque el roster de
  cierre depende de ella. De paso queda bien el caso de hermanos: con `miembro_id` se muestra quien
  tomó la clase, no el titular de la ficha. Mismo patrón que `staff.ts` con `profiles` (regla 9).
  ⚠️ Lo mismo mordía el **correo de confirmación** del cierre: el correo solo vive en `clientes`, así
  que al cerrar un profesor la familia no recibía nada, en silencio. Esa lectura puntual va con
  `createAdminClient()` (el permiso ya se validó arriba y no sale a pantalla).
- 🔒 **Toda ficha nace con su fila de titular** — lo hace el trigger `clientes_crear_titular`
  (migración 0066), NO el código. La operación (asistencia, paquetes, inscripciones) cuelga del
  MIEMBRO, así que una ficha sin titular sale como **"Sin deportista"** al cerrar la clase. Ya se
  arregló "en el código" una vez (0040, tres fugas) y la fuga volvió a abrirse por una **cuarta
  puerta**: `sincronizarClientesEC` (el botón de sincronizar EasyCancha DENTRO de la app) inserta en
  lote y nunca creó el miembro → 48 de 320 fichas rotas, que cuadran exactas con sus tres corridas
  del audit_log (27+10+11). Hay **cinco sitios** que crean fichas (formulario, las dos sincros de
  EasyCancha, importador de CSV y `import-easycancha.mjs`) y basta que uno lo olvide; y el fallo es
  invisible hasta semanas después, porque la ficha se ve perfecta en `/clientes`. Por eso la
  invariante la hace cumplir la base. 0066 trae también el trigger de UPDATE que mantiene el espejo
  al día (la ficha manda), que es lo que 0040 tuvo que corregir a mano tras los backfills.
  **Al crear una ficha desde código nuevo: no insertar el titular, ya está.**
- **Operación**: `academias`, `inscripciones` (dias[]), `clases` (tipo academia|individual,
  valor_facturado), `asistencias` (estado: presente/ausente/excusa_medica/reposicion),
  `paquetes_catalogo`, `paquetes_cliente` (inicia_el/vence_el), `eventos` + `evento_participantes`
  + `evento_profesores` (eventos NO crean pagos; su ingreso = facturas Siigo con evento_id).
- **P&G de eventos** (migraciones 0048–0049): `evento_gastos` (concepto, categoria
  refrigerios|premios|logistica|publicidad|arbitraje|staff_externo|otro, monto, proveedor, fecha,
  `soporte_path` en bucket **`evento-docs`**). Costo del evento = gastos **+ `evento_profesores.pago`**
  (se toma automático: registrarlo también como gasto lo contaría DOBLE). Utilidad = facturado − costo.
  💡 **Un gasto puede ir en $0** (ago-2026, pedido de Laura): sirve para dejar constancia de lo que
  cubrió un PATROCINADOR, que no le cuesta nada al club pero el club quiere verlo en el detalle del
  torneo. La base ya lo aceptaba (`check (monto >= 0)`); lo impedían el validador de la acción y el
  `min={1}` del formulario.
  **Cierre**: `eventos.cerrado_el/cerrado_por` + snapshot **congelado** `cierre_ingreso/cierre_costo/
  cierre_utilidad`. Se congela para que una factura tardía o un gasto corregido no muevan un mes ya
  publicado; para corregir hay que **reabrir** (SA y coord. deportivo, queda en audit_log). Con el evento cerrado
  no se puede editar gastos/participantes/profes ni atarle facturas desde `/pagos`.
  RPCs: `eventos_pyg(p_evento default null)` (P&G de uno o de todos, una sola llamada para el
  listado), `eventos_resultado_periodo(desde,hasta)` (utilidad congelada de los CERRADOS, con su
  fecha), `eventos_retenido(desde,hasta)` (bruto de los ABIERTOS que cae en el periodo → el aviso).
  ⚠️ **Atar facturas NO se hace (solo) desde `/pagos`** (migración 0050). La cola de `/pagos` lista
  únicamente las `pendiente`, pero una factura de torneo casi nunca llega ahí: si el NIT empareja con
  un cliente conocido el sync la marca **`auto`**, y si el pago es anónimo la marca **`mostrador`** —
  ninguna de las dos aparece en la cola. Medido en jun–jul 2026: de 42 facturas con línea de torneo,
  38 mostrador + 3 auto + 1 pendiente → el **98% del dinero de torneos nunca pasaba por un sitio donde
  atarlo**, así que el P&G salía sin ingresos (solo costos = pérdida) y el dashboard seguía contando el
  bruto. Fondo del asunto: *¿de quién es esta plata?* (`cliente_id`, conciliación) y *¿de cuál torneo
  es?* (`evento_id`) son preguntas distintas y el único botón para la segunda vivía dentro de la
  pantalla de la primera. Solución: **`evento_facturas_candidatas(p_evento)`** (mismo servicio,
  ventana **−5/+10 días**, `evento_id is null`, **sin filtrar por estado_conciliacion**; trae `n_candidatas`/
  `monto_candidatas` por window function para que el aviso sea exacto pese al `limit 200`) + selector
  en la ficha del evento (`facturas-evento.tsx`) con acciones `atarFacturas`/`soltarFactura`. **Atar no
  concilia**: `estado_conciliacion` y `cliente_id` se dejan intactos (una mostrador sigue anónima).
  Al cerrar, si quedan candidatas sueltas se avisa para no publicar el torneo con el ingreso corto.
- 💰 **Inscribir NO es haber pagado** (ago-2026). La insignia "pagado" de la lista de participantes
  salía de `monto > 0`, así que teclear el valor de la inscripción ya lo daba por cobrado. Son dos
  cosas distintas: `monto` es lo que DEBE y `estado` (inscrito|pagado|cancelado) si ya entregó. Ahora
  el formulario trae una casilla **"Ya pagó"** que arranca SIN marcar, y cada fila tiene "Marcar
  pagado / Marcar pendiente" (`cambiarPagoParticipante`) para el que paga después — sin eso, quien se
  inscribiera sin pagar se quedaba en pendiente para siempre. El título muestra "N sin pagar".
  ⚠️ Esto es **control interno del torneo** (quién entregó la plata), NO el ingreso del evento: ese
  sigue saliendo de las facturas de Siigo atadas, y `evento_participantes.monto` nunca ha alimentado
  el P&G.
- 💡 **El evento se mide por CONTRIBUCIÓN, no por inscripción pura** (decisión de Laura, jul-2026, y
  está zanjada — no reproponer partir por línea). La mitad de las facturas de torneo son **canastas
  mixtas** (21 de 42: inscripción + cafetería + almacén en el mismo documento; ej. FV-4-15577 = $90.000
  de TORNEO PADEL + $65.500 de agua, café, banano y gorra). Se ata la factura **COMPLETA** porque *si no
  hubiera torneo esa persona no habría estado en el club consumiendo*: el consumo durante el evento es
  plata que el evento generó. Por eso `evento_id` vive en `siigo_facturas` y NO en
  `siigo_factura_lineas`. Consecuencias a tener presentes al leer cifras: (a) la tajada de
  Cafetería/Almacén del dashboard se achica —esa plata pasa a la utilidad del evento—, el total del
  club NO cambia; (b) el margen del torneo sale **optimista**, porque entra la venta de cafetería a
  precio lleno pero su costo de mercancía no está en `evento_gastos` (registrarlo ahí si se quiere el
  margen fino). `monto_evento` del RPC es solo informativo (columna "Inscripción"), no parte la plata.
  `evento_facturas_candidatas(p_evento, p_solo_servicio default true)`: en **false** trae TODO lo
  facturado en la ventana (≈195 facturas / $21M en un fin de semana) para el asistente que vino al
  torneo y solo consumió; va como opción (`?todas=1`), nunca por defecto. El aviso del cierre usa
  siempre el conteo **estricto**, si no en modo ampliado sería falsa alarma.
  ⚠️ Un **centro de costos de Siigo no sirve para esto**: se marca en la factura completa, así que a
  la canasta mixta le pondría "Torneos" con banano incluido — es MÁS GRUESO que el grupo de producto,
  que ya distingue línea por línea. Descartado por segunda vez.
- ⏱️ **Ventana de captura: −5/+10 días** (migración 0067; el rango vive en `VENTANA_CANDIDATAS` de
  **`src/lib/eventos.ts`** y se le PASA al RPC, para que la etiqueta de pantalla y el filtro no puedan
  desincronizarse). Era ±15 y **solapaba torneos**: las facturas llegan en ráfagas cortas (jun 2–8 ·
  jun 26–27 · jul 8–10 · jul 17–20), así que medio mes desde un torneo alcanza al anterior — al evento
  del 7-8 de agosto le proponía una factura del 23-jul, de la ráfaga del 20-jul. Asimétrico a
  propósito: se inscriben pegado a la fecha, pero las cuentas de última hora se facturan DESPUÉS.
  Efecto medido: modo ampliado de 200 (tope) a 71 facturas. `-10/+10` se descartó porque en ampliado
  vuelve a 200. ⚠️ Hoy no hay NI UNA factura de "Patrocinio torneo" (las 42 son "Torneo"), por eso
  estrechar el lado de "antes" no se lleva pagos anticipados de patrocinadores; si algún día entran,
  revisar. 💡 **El club dice que los pagos entran EL DÍA del torneo** (Laura, 5-ago-2026): por eso el
  lado de "antes" sobra con 5 días y el margen que de verdad importa es el de DESPUÉS.
  ⚠️ Queda un hueco conocido: una factura FUERA de la ventana no se puede atar desde ningún
  sitio (falta un buscador por número en la ficha). **Decisión aplazada a propósito**: se mide con el
  torneo del 7-8 de agosto de 2026 y se decide la semana del 10-ago con el comportamiento real, en vez
  de construirlo a ciegas.
  ⚠️ **Decidido NO usar el centro de costos de Siigo**: en las facturas de venta está apagado
  (`cost_center:false` en los 3 tipos FV) y aun prendido diría "es de torneos" pero no **de cuál**
  torneo. `evento_id` sí lo distingue. En compras (FC) sí está activo, pero se decidió capturar los
  gastos a mano y no importar las ~600 compras.
- ⚠️ **Renombrar un grupo de producto en Siigo rompe la categorización en silencio.** El sync casa las
  líneas por el **nombre** del grupo (`servicios.siigo_grupo` ↔ `account_group`, con trim+lowercase).
  Si allá lo renombran, esa plata entra con `servicio_id = null`: el total del club sigue cuadrando y
  solo se desinfla la tajada de ese servicio, así que nadie se entera. Pasó el **30-jul-2026**: el club
  estandarizó los cuatro grupos de academia (migración 0058) —
  `Academia de Tenis ` → `Academia recreativa tenis` · `Alto rendimiento tenis` →
  `Academia competencia tenis` · `Academia de Padel` → `Academia recreativa padel` ·
  `Academia Alto Rendimiento Padel` → `Academia competencia padel`. `Alto rendimiento Joaquin` y
  `Preparación física` NO cambiaron. Al arreglarlo se **actualizan las filas existentes**, nunca se
  crean nuevas: sus ids los referencian `siigo_factura_lineas` (293 líneas de historia),
  `academias.servicio_id` y `profesor_regla.servicio_id` (la comisión del 25% de Joaquín y Leo, que
  habría empezado a liquidar $0). Aviso permanente en **`/config`**: lista los grupos de Siigo que
  ningún servicio reclama, con su nº de productos.
- 🏫 **"Alianzas colegios" reemplazó a "Convenios colegios"** (migración `20260925100000`,
  25-sep-2026, decisión de Laura). El 22-sep el club creó en Siigo el grupo **"Alianzas colegios"**
  (ALI-001 MONTELUNA TENIS · ALI-002 MONTESSORI TENIS · ALI-003 MONTESSORI PADEL) y su primera venta
  (FV-3-18606, $4.020.000) salió como **"Sin categoría"** en el dashboard — otra vez el fallo del
  grupo nuevo o renombrado. Se actualizó el servicio 14 (clave `convenios_colegios` se conserva),
  y el producto viejo **AF683 "Convenio"** (grupo CONVENIOS COLEGIOS, **0 ventas en toda la
  historia**) se reclama por código para que no quede huérfano. ⚠️ Esa factura salió a
  **consumidor final (222222222222)**, no al NIT del colegio: queda como mostrador, sin cliente.
- 🤖 **Los grupos de Siigo se reconocen SOLOS** (migraciones `20260925110000` y `…111000`,
  25-sep-2026, pedido de Laura). El emparejamiento por NOMBRE falló dos veces en silencio (renombre
  del 30-jul, grupo nuevo del 22-sep). Ahora:
  · **`servicios.siigo_grupo_id`** = el número del grupo en Siigo, que no cambia al renombrar. Es la
    llave; `siigo_grupo` guarda el nombre actual. `siigo_productos.account_group_id` también.
  · **Una sola regla, en SQL: `siigo_catalogo_aplicar(p_productos, p_simulacro)`** (solo
    service_role). La llaman los TRES que leen el catálogo: el sync de consola, la Edge Function y
    `sync:productos` — antes cada uno tenía su copia y la de `sync:productos` ya había perdido la
    regla de los códigos de matrícula. Orden: **código → número de grupo → nombre** (respaldo).
  · **Grupo RENOMBRADO en Siigo → el servicio toma el nombre nuevo solo** (decisión de Laura: que
    cambie automático). **Grupo NUEVO con productos → se crea su servicio** (clave `siigo_<id>`,
    nombre de Siigo, **sin color** = gris por defecto hasta asignarle uno con el validador).
    No se crea si todos sus productos ya los reclama alguien por código (CONVENIOS COLEGIOS).
  · En los dos casos: rastro en `audit_log` y **nota "Aviso automático"** a los superadministradores
    activos. Para eso `notas.autor_id` ahora admite **NULL = sistema**; `notas_listar` hace LEFT JOIN
    del autor, y el candado `notas_solo_autor_edita` pasó de `<>` a `is distinct from` (con `<>`, una
    nota sin autor la habría podido editar cualquiera).
  · Además re-categoriza las líneas que entraron con `servicio_id` NULL (nunca toca las que ya tienen
    categoría: pueden traer corrección manual).
  · ⚠️ La Edge Function solo lee el catálogo cuando hay facturas nuevas (o en el refresh nocturno),
    así que un grupo nuevo se detecta cuando llega su primera venta — que es cuando importa.
  · ⚠️ Si el grupo nuevo es en realidad un servicio existente con otro nombre, la función crea uno
    aparte: unirlos es a mano (mover `siigo_grupo_id` y re-categorizar), como se hizo con Alianzas.
  · `--dry` / `p_simulacro`: la función calcula, **revierte con una excepción `SIMULACRO`** y
    devuelve el resultado en el `details`. Pruebas: `tests/siigo-catalogo.test.ts` (todo en
    simulacro). Cazó un fallo real: un producto repetido en el catálogo tumbaba el sync entero.
- **Dinero (Siigo)**: `siigo_facturas` (siigo_id único, total, saldo=deuda, cliente_id, evento_id,
  estado_conciliacion: auto|pendiente|mostrador|conciliada), `siigo_factura_lineas` (servicio_id, monto),
  `siigo_productos` (caché código→grupo→servicio), `siigo_sync` (cursor). Catálogo `servicios`
  (clave, color, categoria_saldo, siigo_grupo ↔ account_group de Siigo).
- 🎓 **Matrículas separadas de las clases de academia** (migración 0072, ago-2026). El club pidió
  leer aparte cuánto entra por MATRÍCULA. **Siigo NO lo trae separado**: verificado contra su API,
  la matrícula (`AF209`) y la mensualidad (`AF297`) comparten `account_group` (id 2008), `type`
  (Service) y `tax_classification` — ningún campo las distingue. Lo único que las separa es el
  **código de producto**, y es señal confiable en ambos sentidos (medido sobre todo el histórico):
  ninguna matrícula usa otro código (**0 fugas**) y `AF209`/`AF184` nunca se usan para otra cosa
  (sus 128 líneas dicen MATRÍCULA).
  · Por eso `servicios` aprendió a reclamar **`siigo_codigos text[]`**: el CÓDIGO le gana al GRUPO.
    Es la excepción, no la regla — el resto sigue casando por grupo. Va en el sync **en los dos
    sitios** (`servicioDeProducto()` en CLI y Edge Function).
  · **Las matrículas de competencia se cobran con los códigos de recreativa** (confirmado con el
    club): no existe producto de matrícula para competencia. Por eso las categorías son por
    DEPORTE — "Matrícula Tenis" / "Matrícula Pádel" — y cada una cubre recreativa + competencia.
    **No renombrarlas a "Matrícula Recreativa …"**, sería falso.
  · **No rompe pagos**: las únicas reglas `pct_siigo_servicio` (25% de Joaquín y Leo) apuntan a
    *Competencia Pádel*, que no tiene matrículas. Verificado antes de aplicar.
  · 💡 **La dona no necesitó un color nuevo del top-5, y eso fue suerte medida, no diseño.** Se midió
    que **NO existe un 8º color** que se despegue de los 7 que pelean el top-5 (el mejor posible da
    ΔE 14,3 en visión normal, bajo el piso de 15). Pero separadas por deporte y por mes la matrícula
    queda en **puesto 7–9 (tenis) y 13–15 (pádel)**: nunca entra al top-5, así que cae en la tajada
    gris "Otros" y su color solo se ve en el listado, donde cada fila lleva nombre y cifra. ⚠️ La
    matrícula es **semestral**: si un arranque de semestre la sube al top-5, la leyenda igual la
    nombra, pero su color puede parecerse a un vecino. Colores del validador: `#463dc3` (tenis, el
    mejor separado porque es la grande) y `#1ebdca` (pádel) — ΔE 29,6 entre sí, 8,8 contra el top-5.
  · ⚠️ **Aviso nuevo en `/config`**: productos con "matrícula" en el nombre que ningún servicio
    reclame por código. Este fallo es **más callado** que el de los grupos huérfanos: una matrícula
    nueva SÍ tiene grupo (el de su academia), así que entraría como "Academia …" y el aviso viejo
    nunca la vería.
- 🎨 **`servicios.color` NO se elige a ojo** (migración 0064, 2-ago-2026). El club reportó que "los
  azules y grises no se diferencian"; la causa real era que **CINCO grupos compartían el mismo hex**
  (`#3e6280` = Clases de tenis + Clases de pádel + Clase particular; `#37474f` = las dos Academias
  Recreativas; `#8aa0a8` = los tres Alquileres; `#b591e0` = Patrocinio + Torneo + Patrocinio torneo;
  `#5c6bc0` = Comp. Tenis + Alto rendimiento Joaquín), o sea ΔE **0,0**: indistinguibles, no
  parecidos. Encima los azules tenían croma < 0,07 — por debajo de ~0,10 un tono se lee como gris.
  Los nuevos salieron del **validador de la skill `dataviz`** (`scripts/validate_palette.js`, ΔE en
  OKLab con daltonismo protan/deutan simulado), no del gusto: mis primeros intentos "sobrios" a mano
  fallaron todos, porque mantenía la misma luminosidad en los 7 tonos — **la separación necesita
  mover tono Y claridad a la vez.**
  ⚠️ **Hay un techo duro: ~9 colores.** Se midió por fuerza bruta sobre todo el espectro — pasados
  9, no existe ningún color que se despegue de los anteriores. Con 22 servicios eso obliga a dos
  niveles: los **7 que pelean el top-5 de la dona** (medido mes a mes: Patrocinio, Acad. Rec. Tenis,
  Clases tenis, Clases pádel, Cafetería, Alquiler pádel, Vacacionales) pasan *todos contra todos*
  (peor par ΔE 9,2 daltonismo / 17,7 visión normal); el resto vive dentro de **"Otros"** y solo sale
  en listados donde cada fila lleva nombre y cifra, así que ahí el color refuerza pero no carga solo
  la identidad. Al crear un servicio nuevo **no inventar un hex**: correr el validador contra la
  lista. Va por migración porque `/config` es solo lectura.
- **Nómina**: modelo de **reglas por entrenador** `profesor_regla` (nombre + concepto
  {clase_particular|paquete|academia|siigo|**clase**(comodín)|**salario**} + metodo {pct_facturado|
  fijo_por_clase|escalonado_asistentes|por_alumno|pct_siigo_servicio|**salario_fijo**|**comision_umbral**} +
  pct/valor/servicio_id/escalones/**umbral** + **filtro dias[]/hora_desde/hora_hasta**). `comision_umbral` =
  el fijo cubre las primeras `umbral` clases del mes y desde la (umbral+1) paga pct% del facturado, contando
  el **acumulado del mes** (Sebastián: 140 clases, luego 30%). Liquidación en
  `src/lib/liquidacion.ts` con **convivencia**: si el profe tiene reglas → se liquida por reglas; si no →
  modelo viejo `profesor_compensacion` (por_clase | fijo_comision | fisico) INTACTO. `clases.num_asistentes`
  (capturado al cerrar una particular en `/cierre`) alimenta el escalón. Alto rendimiento = % de
  `siigo_ingreso_servicio` del periodo. `salario_fijo`.valor = MENSUAL (prorrateado ×quincenas/2). El filtro
  día/hora hace que una regla de clase aplique solo a clases que inician en ese rango/días (ej. Willington:
  comisión 50% solo lun–sáb 07:00–08:00).
  ⚠️ **El concepto exacto le gana al comodín `clase`, sin importar el `orden`** (liquidacion.ts, dos
  `find` en cascada). Antes ganaba el primero por `orden`: como `clase` casa con TODO, una "Comisión
  50% de las clases de 7 a.m." le tapaba a la regla de academia solo por estar más arriba, y pagaba
  $60.000 donde van $0. Verificado con las reglas reales de Esteban: con el blindaje la academia paga
  $0 aunque la regla esté al final de la lista, y la clase particular de 7 a.m. sigue pagando 50%.
  ⚠️ Esteban, Jorge y Cristian dan academia con **salario fijo**: tienen regla explícita `academia` /
  `fijo_por_clase` en **$0** llamada "Academia · cubierta por salario fijo" (ids 25, 26 y 41, insertadas a
  mano en la BD, no en migración). No cambia el pago —ya era $0 por no casar ninguna regla— pero la
  liquidación ahora dice POR QUÉ: antes "$0 porque va en su salario" y "$0 porque falta configurar la
  regla" se veían idénticos, así que un olvido era invisible. Regla general: **todo el que dé academia
  necesita regla de academia, aunque sea en $0.**
  💡 **Y el corolario que faltaba: lo mismo aplica a las CLASES, no solo a la academia.** Al pasar a
  Cristian Castro a salario fijo (16-sep-2026) se le pusieron DOS reglas en $0, no una: `academia`
  (concepto exacto) y **`clase`** (comodín, que cubre particular Y paquete). Con solo la de academia,
  sus 35 clases habrían quedado en $0 sin explicación. **Al poner a alguien a salario fijo hay que
  tapar los dos frentes.**
  ⚠️ **El ROL dice qué ve; las REGLAS dicen cómo se le paga.** Eran la misma respuesta (`role =
  'profesor'`) y se rompió con **Willington**: es **coordinador deportivo** y además dicta las clases
  de 7 a.m., con salario fijo $4M + comisión 50% ya configurados. Al pasarlo a coordinador (jul-2026)
  desapareció de la liquidación —sus dos reglas no se calculaban, en silencio— y de los selectores de
  profesor, así que sus clases ni siquiera se le podían asignar. Arreglado en dos sitios:
  · `liquidacion.ts` → `esDocente()`: entra quien tenga rol profesor **O** reglas activas **O**
    compensación vieja. Es **aditivo a propósito**: quien tenga rol profesor sin reglas sigue saliendo
    (en $0 visible) en vez de desaparecer.
  · **ficha del empleado** (`/empleados/[id]`) → la tarjeta "Compensación" salía solo con
    `role === "profesor"`, así que **las reglas de Leo, Sebastián y Willington no se veían ni se
    podían editar** (Laura lo notó con Leo, 24-sep-2026). Ahora sale si es profesor **o** tiene
    reglas **o** compensación vieja; a cualquier otro empleado se le ofrece plegado "¿Dicta clases?
    Configurar reglas de pago". Prueba: `tests/empleados-render.test.tsx`.
  · **Cambiar el rol no puede borrar a quien dicta (Camilo Martinez, 15-dic-2026).** Pasó de profesor a
    coordinador deportivo el 11-dic **sin reglas de pago**, así que dejó de cumplir las tres condiciones:
    salió "—" en `/academias` (con 12 clases a la semana), se fue de los selectores y del filtro de
    `/cierre`, y desapareció de la liquidación. El permiso de cerrar nunca se le rompió. Ahora también es
    docente quien tenga **deporte marcado** (`profiles.deportes`) o **clases activas en el planeador**
    (migración `20261215100000`); en `liquidacion.ts`, además, quien tenga clases dictadas en el periodo.
    Sin reglas sale en $0 **visible**: falta que Laura diga cómo se le paga. Prueba: `tests/docentes.test.tsx`.
  · pickers → RPC **`staff_docentes(p_solo_activos)`** (migración 0061), que usan `profesoresActivos`
    y `profesoresParaFiltrar`. Va como función NUEVA y no como parámetro de `staff_directorio` para no
    hacer DROP+CREATE de una firma que ya usan cinco pantallas. SECURITY DEFINER porque
    `profesor_regla` guarda sueldos y recepción no puede leerla: la función la consulta por dentro y
    devuelve solo id/nombre/rol/estado. Verificado desde una sesión de recepción — ve **0 reglas** y
    **8 docentes**. **TODOS los entrenadores activos están migrados** al modelo de
  reglas (Leo, Joaquín, Dairon, Cristian, Willington, Esteban, Sebastián, Jorge); nadie usa ya el modelo
  viejo, pero `profesor_compensacion`/`profesor_valor_clase` quedan como respaldo/tumba. **Pickers de
  ♟️ **Movimiento de pádel (16-sep-2026, instrucción de Laura).** Entró **Juan Cruz** y se le
  cargaron **las mismas 4 reglas que tiene Leo Ruíz**: particulares 50% · paquetes 50% · Academia
  Recreativa Pádel `fijo_por_clase` **$90.000** · Academia Competencia Pádel `pct_siigo_servicio`
  **25%** (servicio 22). Y **Joaquín Della Mea SALE de las academias**: sus reglas 7 y 8 quedaron en
  `activo = false`; conserva particulares y paquetes al 50%. El 25% de Competencia Pádel queda
  repartido **Leo 25% + Juan 25%**, o sea el mismo 50% total que había con Leo + Joaquín — no cambia
  lo que paga el club, cambia a quién.
  ⚠️ Se desactivan, **no se borran**: la liquidación de quincenas pasadas tiene que poder explicarse.
  💼 **Cristian Castro pasó a SALARIO FIJO puro** (16-sep-2026, dictado por Laura): **$3.500.000
  mensuales y ninguna comisión.** Se desactivaron sus dos reglas por clase (id 11, particulares
  `escalonado_asistentes` 1→$35.000 / 2→$45.000 / 3→$55.000; id 12, "Apoyo Academia"
  `fijo_por_clase` $35.000) y entraron la de salario (id 40) más las dos en $0 (ids 41 y 42).
  · **Es un cambio grande de contrato, no un ajuste**: con las reglas viejas cobraba **$485.000 en
    agosto y $710.000 en septiembre** por clase dictada. Ahora son $3.500.000 fijos pase lo que pase.
  · 💡 **De paso se tapó un hueco que ya existía**: sus **2 clases de paquete de septiembre** no
    casaban NINGUNA regla (solo tenía `clase_particular` y `academia`), así que pagaban $0 en
    silencio. Ahora caen en "Clases · cubiertas por salario fijo" — el mismo $0, pero con nombre.
  · Verificado: sus 35 clases cerradas caen todas en una regla con nombre; antes eran 33 de 35.

  🕐 **Esteban Graciano se paga POR FRANJA HORARIA** (16-sep-2026, dictado por Laura). El salario
  fijo baja de **$4.000.000 a $1.834.996** y el día se parte en bandas: unas las cubre el salario y
  otras pagan comisión del 50%.

  **El fin de semana tiene sus propias bandas**, así que son TRES calendarios distintos:

  | Día | Franja | Cómo se paga | Regla |
  |---|---|---|---|
  | lun–vie | 07:00–08:00 | comisión 50% | id 19 |
  | lun–vie | 08:00–11:00 | cubierta por el salario ($0) | id 32 |
  | lun–vie | 11:00–12:00 | comisión 50% | id 33 |
  | lun–vie | 15:00–19:30 | cubierta por el salario ($0) | id 34 |
  | lun–vie | 19:30–23:59 | comisión 50% | id 35 |
  | **sábado** | 08:00–13:00 | cubierta por el salario ($0) | id 37 |
  | **sábado** | fuera de esa franja | comisión 50% | id 38 |
  | **domingo** | todo el día | comisión 50% | id 39 |
  | cualquier otra | **"Fuera de sus franjas · revisar"** ($0) | id 36 |

  · Se desactivó la vieja **"Comisión clases 1 p.m."** (id 20, 13:00–14:00): la franja 12–15 entre
    semana ya no es de comisión. **No movió plata**: medido, 0 clases a esa hora.
  · ⚠️ El rango es **[desde, hasta)** (`reglaClaseAplica` en liquidacion.ts), así que 08:00–11:00
    cubre las de 8, 9 y 10 y deja las de 11 para la banda siguiente. Al agregar una banda, pegarla al
    borde de la anterior o queda un hueco.
  · ⚠️ **En sábado el ORDEN es lo único que separa las dos reglas.** La de comisión (id 38) NO filtra
    por hora —cubre todo el sábado— y solo funciona porque la de salario (id 37) tiene `orden` menor
    y gana primero. Invertirlos le pagaría comisión también de 8 a 1. Igual con domingo (id 39), que
    tampoco filtra hora.
  · 💡 **La regla 36 es la red de seguridad, y se ganó el puesto el primer día.** Sin ella una clase
    fuera de todas las bandas paga $0 **sin que nadie lo vea** — el fallo que este archivo persigue
    en todas partes. Al ponerla cazó la clase **331 (domingo 23-ago, 8 a. m., $110.000)**, que caía
    fuera porque entonces todas las bandas eran lun–sáb; se le preguntó a Laura y de ahí salieron las
    reglas del fin de semana. Esa clase **pasó de $0 a $55.000**. Hoy la 36 no captura nada, y así
    debe seguir: si algún día aparece algo ahí, es que falta una banda.
  · Verificado contra sus 44 clases cerradas simulando `reglaClaseAplica` en SQL: cada una cae en una
    regla con nombre. Agosto $2.219.996 · septiembre $1.949.996 (salario + comisiones).
  🕐 **Yeison Bedoya también se paga POR FRANJA** (16-sep-2026, dictado por Laura). Mismo salario
  que Graciano —**$1.834.996**— pero **bandas propias**, que es justo por lo que se frenó "cópiale lo
  de Graciano": los dos dan a horas distintas.

  | Día | Franja | Cómo se paga | Regla |
  |---|---|---|---|
  | lun–vie | hasta 13:30 | comisión 50% | id 51 |
  | lun–vie | 13:30–21:00 | cubierta por el salario ($0) | id 52 |
  | **domingo** | 08:00–13:00 | cubierta por el salario ($0) | id 53 |
  | sábado | **no trabaja** | — (cae en la 54) | — |
  | cualquier otra | **"Fuera de sus franjas · revisar"** ($0) | id 54 |

  Más el **salario fijo** (id 49) y la **academia en $0** (id 50), por la regla de tapar los dos
  frentes al poner a alguien a salario.
  · 💰 **Su salario son $3.500.000, no los $1.834.996 de Graciano.** Laura dictó primero *"el mismo
    que Graciano"*, pero esa misma noche **la dueña la llamó a confirmarle el precio final** y ella
    lo corrigió a mano desde `/empleados/[id]` (16-sep-2026, 22:15). **Es el valor bueno y está
    confirmado**: no "arreglarlo" a $1.834.996 por más que la instrucción original dijera otra cosa.
    Que coincida con el de **Cristian Castro** es casualidad, no un copiado.
  · **De 12 a 1:30 es comisión, y eso ya lo confirmó Laura** (16-sep-2026). Ella dictó "de 1:30 a 9
    salario, todo lo de la mañana comisión" y no dijo nada de ese hueco; se estiró la banda de
    comisión hasta las 13:30 para que no quedara sin regla, y al preguntarle respondió *"de 12 a 1:30
    déjalo también como comisión"*. Ya no es interpretación.
  · El **50%** tampoco lo dijo esta vez: sale de su instrucción anterior (*"la misma configuración de
    Graciano"*), que es el único porcentaje que hay sobre la mesa.
  · **Después de las 9 p.m. y el domingo después de la 1 NO tienen banda, a propósito**: ella dijo
    dónde termina el salario y no qué pasa después. Caen en la 48 y salen con nombre para
    preguntarle, en vez de pagarse solas.
  · ⚠️ **El sábado no lleva regla porque no trabaja.** Una clase suya en sábado cae en la 48 y paga
    $0 CON NOMBRE: es exactamente lo que se quiere, porque significa "esto no debería existir,
    revísalo", no "se me olvidó configurarlo".
  · Verificado contra sus **50 reservas reales** de ago–sep en EasyCancha (las 57 menos 7 canceladas):
    **todas caen en una banda con nombre**, ninguna en la 48, y **no hay ni una en sábado** — la
    instrucción de Laura cuadra con lo que EasyCancha ya muestra. Su única clase cerrada, la **454**
    (martes 15-sep, 7 p.m.), cae en *Cubierta por salario*: sigue pagando $0, pero ahora **dice por
    qué**. Antes era $0 por no tener ninguna regla, que se ve igual y significa lo contrario.
  · 💡 Dato para leer su liquidación sin sustos: de sus 50 reservas, **solo 3 son de comisión** (las
    de miércoles a las 9 y 10 a. m.). Casi todo lo que dicta cae dentro del salario, así que su pago
    variable va a ser pequeño y eso **no es un fallo**.
  ⚠️⚠️ **Y aquí salió un fallo nuevo del que hay que acordarse: `reglas.update` BORRA Y REESCRIBE
  todas las reglas del profesor, y el `audit_log` solo guarda cuántas quedaron.** El 16-sep-2026 a
  las 22:15 Laura guardó las reglas de Yeison desde `/empleados/[id]` y eso **eliminó las seis que
  se habían insertado por SQL (ids 43–48) y creó otras seis (49–54)**. El cambio era legítimo —
  estaba corrigiendo el salario a $3.500.000 tras hablar con la dueña— pero la entrada del audit
  (`before: null`, `after: {"reglas": 6}`) **no permite reconstruir qué había antes**: se vio que el
  sueldo había cambiado solo porque se sabía de memoria qué se había insertado. **Un cambio de
  salario hecho desde la app hoy no deja rastro de su cifra anterior.**
  ✅ **Resuelto de rebote con la VIGENCIA de las reglas** (24-sep-2026, ver "📅 Vigencia de las
  reglas" abajo): guardar ya no borra y reescribe, y el `audit_log` guarda el `before` completo de lo
  que se cierra o se borra. (Sigue valiendo: los ids de las reglas no son estables — no citarlos como
  si lo fueran.)
  Ojo con el nombre: Laura dice **"Jason"** y la persona es **Yeison Bedoya**.
  ⚠️ **Victor Acosta** tiene solo `clase_particular` (escalonado 1→$40.000, 2→$60.000) y **NO tiene
  regla de paquetes**. Se le preguntó a Laura el 16-sep-2026 y decidió **"de momento dejémoslo así"**,
  así que es una decisión tomada, no un olvido: **no agregarle la regla por iniciativa propia.**
  Consecuencia conocida y aceptada: si dicta una clase de paquete, se liquida en $0.
  **Pickers de
  profesor filtran por `activo`** (clases/eventos/academias).
- **EasyCancha ↔ profesor**: el courtName ("Profesor Willinton - Cancha 3") da el profe del calendario
  vía `claveProfesor()` (normaliza sin prefijo/acentos) + tabla `easycancha_profesor_alias` (clave→perfil).
  Materializar reserva = se elige el perfil a mano (solo activos).
  - 💡 **Eran DOS duplicados distintos, no uno.** (a) En EasyCancha el mismo profesor aparece con
    varios prefijos ("Profesor Willinton" / "Entrenador  Willinton" / "/ Profesor Willinton") — eso
    sigue vivo y es lo que resuelve `claveProfesor()`. (b) En `profiles` había además una ficha
    duplicada "Entrenador  Willinton", nacida de esa misma importación; **se borró el 31-jul-2026**
    tras verificar 0 referencias en las 20 columnas que apuntan a un perfil. Hoy hay un solo
    Willington (coord. deportivo, activo).
  - ✅ **Renombrar en `profiles.nombre` NO rompe el enganche** (verificado jul-2026, cuando Laura
    limpió los nombres del staff): la clave sale del **texto de EasyCancha**, se resuelve a un
    `profesor_id` (uuid) y `profiles.nombre` solo se usa al final para PINTAR. El enganche es por id.
  - ⚠️ **Lo que sí lo rompe es que renombren la cancha en EasyCancha.** Si allá cambian "Profesor
    Willinton" por "Profesor Willington", la clave pasa a `willington`, ningún alias casa y el
    calendario deja de atribuir esas reservas — **en silencio**, igual que el renombre de grupos de
    producto en Siigo (ver arriba).
  - ✅ **Los 8 alias están completos** (jul-2026). No hay respaldo por nombre: si falta el alias, se
    muestra el texto crudo de EasyCancha. Las claves REALES medidas sobre jun–jul 2026 (2.554
    reservas) son: `leo ruiz` · `cristian castro` · `esteban graciano` · `joaquin` · `willinton` ·
    `jorge` · `sebastian nino` · `dairon guarin`. Cobertura verificada: **1.188 / 1.188 (100%)**.
    Ojo, la clave sale del texto de EasyCancha y no siempre es el nombre completo (`joaquin` →
    Joaquín Della Mea, `jorge` → Jorge Pérez): **al entrar un profesor nuevo hay que crearle su fila**,
    porque nada lo hace automáticamente y el fallo es silencioso.
  - 🩹 **Y el fallo silencioso OCURRIÓ: son 10 alias desde el 16-sep-2026.** Entraron dos profesores
    y a ninguno se le creó la fila, así que sus reservas venían sin profesor. Medido sobre septiembre
    (1.534 reservas): **`juan cruz` 37** ("Profesor Juan Cruz - Cancha 1/2/3" y "/ Profesor Juan
    Cruz - Cancha 4") y **`yeison bedoya` 56** ("Entrenador Yeison Bedoya - Cancha 1/2/3/4"). Ya
    están creados. **La comprobación que lo caza** es listar los `courtName` del mes, pasarlos por
    `claveProfesor()` y ver cuáles no tienen alias — vale la pena repetirla cada vez que entre gente
    nueva, porque nada avisa.
  - ⚠️ Queda **`mauricio`** sin alias (1 reserva de sep-2026, "Entrenador  Mauricio - Cancha 1"): no
    existe en `profiles`, así que no hay a quién apuntarlo. Es el mismo "Mauricio" de la nota de la
    clase 429. Preguntarle al club quién es antes de inventarle una ficha.
  - ✅ **Las variantes de un mismo profesor ya se unifican solas**: "Profesor Willinton",
    "Entrenador  Willinton" y "/ Profesor Willinton" dan las tres `willinton`, porque `claveProfesor()`
    quita prefijos, tildes y signos. Sus 99 reservas nunca se estuvieron perdiendo.
  - ⚠️ El ranking del dashboard (`src/lib/easycancha.ts`) tenía su **PROPIA copia** de
    `profesorDeCancha`, parecida pero no igual: quitaba el prefijo con `/^(entrenador|profesor)\s+/`,
    que no casa si el nombre empieza por otra cosa — partía a Willington en "Willinton" (98) y
    "/ Profesor Willinton" (1). Ya usa la función compartida + `claveProfesor()` y resuelve el nombre
    por alias. **Moraleja: una segunda copia de la normalización es una bomba de tiempo.**
- **Bloqueos de academia (EasyCancha)**: el club se auto-reserva las canchas de academia con el usuario
  **"BLOQUEOS ACADEMIAS"** (correo `agentecdaf@gmail.com`, userId 1759452). El correo es el criterio
  confiable → `esBloqueoAcademia()` en easycancha/client.ts (jun–jul 2026: las 529 reservas con ese correo
  son de ese usuario y ningún bloqueo llegó con otro correo). ⚠️ `bookedBy:"club"` NO sirve: sale así
  también cuando recepción reserva a nombre de un cliente (2.269 de 2.529). El campo **`comments`** de la
  API sí existe y ya se lee, pero **solo se muestra en los bloqueos de academia**: en las reservas de
  clientes esa nota trae datos privados ("PAGA LA PRIMERA SEMANA DE MAYO", "…pagadas por Peter Lemus").
  ⚠️ Datos duros antes de apoyarse en él: viene lleno en **14 de 529 bloqueos (2,6%)** y no siempre es el
  profesor ("ACADEMIA CON WILLY" sí; "Alicia Londoño", "esta mojada porque limpiaron los vidrios" no).
  El `courtName` de estos bloqueos es "Cancha N" pelado → `profesorDeCancha()` da null.
  ⚠️ **Un bloqueo ≠ una clase**: el 77% dura ≥2h (hay de 6,5h) y adentro caben varios grupos seguidos;
  la academia se paga `fijo_por_clase` (Leo $90k, Juan Cruz $90k; Joaquín y Cristian ya no), así que meter un
  bloque de 4h como UNA clase paga de menos. 30% de los bloqueos se cancela o permuta.
  💡 Y un bloque largo NO es "una academia repetida": son academias **distintas** seguidas (martes
  15:00–18:00 en Cancha 3 = Bola Roja + Bola Verde + Bola Amarilla). Por eso el modal propone
  **`academiasEnBloque()`** (types.ts): cruza día de la semana + solapamiento de horas + deporte, y
  recorta el horario de cada clase al bloque. **La cancha NO filtra, solo marca** (`mismaCancha`):
  exigirla dejaba fuera 19 de 22 bloques de julio porque las academias de la mañana están configuradas
  en Cancha 4 y el club bloquea la Cancha 1. Vienen marcadas solo las que coinciden en cancha; las de
  otra cancha se muestran sin marcar (si no, el mismo horario bloqueado en 2 canchas crearía la clase
  dos veces). Sin candidatas → modo manual (escoger academia + en cuántas clases partir el bloque).
- **Registrar un bloqueo como clase(s)**: botón **Academia** en el modal de `/clases`
  (`asignar-paquete.tsx` → `materializarAcademia`). En un bloqueo se muestra SOLO ese botón: paquete/
  particular crearían un "cliente" llamado BLOQUEOS ACADEMIAS. Las clases entran sin `cliente_id`
  (el cobro sale de la asistencia) y con el profesor de cada academia, con override opcional para todas.
  ⚠️ Migración **0052**: `clases_ec_booking_uidx` (ÚNICO) → `clases_ec_booking_idx` (normal), porque un
  bloqueo puede generar N clases. La deduplicación del calendario ya era por "existe alguna clase con
  este booking", no por unicidad.
- **Notas (relevo de turno)**: `notas` (texto, autor_id, prioridad normal|alta, estado
  pendiente|resuelta, `para_todos`, enganche opcional a cliente_id/clase_id/evento_id) +
  `nota_destinatarios` (nota_id + perfil_id + `leida_el`). Etiquetar con **@** = asignar responsable;
  **sin etiquetar = tablón general** y se reparte a todo el staff activo menos el autor. `leida_el`
  alimenta el contador de la campanita (leer ≠ resolver). Lectura por RPC **`notas_listar`**
  (filtros mias|todas|resueltas|**sin_leer**, o por cliente) porque agrega destinatarios en jsonb y
  resuelve nombres. Aviso en vivo por **Realtime** sobre `nota_destinatarios` filtrado por perfil.
  **"Para mí" = pendientes + cualquier nota sin abrir** (aunque esté resuelta), y la campanita usa
  `sin_leer`: si no, un comentario en una nota resuelta encendía el contador y la pestaña salía vacía.
  ⚠️ La pestaña por defecto es **"Todas"**, no "Para mí" (`esFiltro()` en notas.ts, jul-2026): desde
  la revisión de permisos, `/notas` es la pantalla de inicio de todo el que no es superadministrador,
  y al entrar debe ver el tablón del turno completo, no solo lo que le tocó a él.
  ⚠️ **EDITAR ≠ RESOLVER, y son dos banderas distintas** (migración 0063, 31-jul-2026). `puedeEditar`
  era `autor || admin || soy destinatario` — igual que la política `notas_update`, o sea consistente,
  pero cruzado con "sin etiquetar = se reparte a TODO el staff" el efecto real era que **cualquiera de
  los 9 podía reescribir cualquier nota del tablón general**, y `ADMIN_NOTAS` quedaba inerte. Ahora
  `puedeEditar = esAutor` y se agregó **`puedeResolver`** con la fórmula vieja. Ojo al tocar esto:
  `nota-card` ya tenía prop `puedeResolver` pero las pantallas lo alimentaban con `puedeEditar`, así
  que cambiar solo `puedeEditar` **habría dejado a los destinatarios sin poder resolver** lo que se
  les asigna, que es para lo que existe el módulo. El candado real es el trigger
  **`notas_solo_autor_edita`** (texto/prioridad/para_todos/`autor_id`), NO la política: resolver y
  reabrir también son UPDATE sobre `notas`, y RLS decide por fila, no por columna. Mismo patrón que
  `profiles_blindar_rol`. Verificado con prueba revertida simulando dos usuarios: el no-autor queda
  bloqueado al editar, **sí puede resolver**, y el autor edita sin problema.
- **Comentarios de nota** (`nota_comentarios`): hilo plegado dentro del post-it, la tarjeta solo
  muestra el contador (`notas_listar.n_comentarios`) y el hilo se pide al desplegar
  (`nota_comentarios_listar`). Se comenta por el RPC **`nota_comentar`** (SECURITY DEFINER, porque
  `nota_dest_insert` solo deja etiquetar al autor de la nota): guarda el texto y **vuelve a poner
  `leida_el = null`** para los involucrados = autor + quienes ya comentaron + etiquetados con @ en el
  comentario + los responsables de la nota **solo si NO es `para_todos`** (un comentario en el tablón
  general no re-avisa a los 9). Comentar una nota resuelta NO la reabre. Migración 0047.
  UI en `notas/` (`mencion-textarea`, `nota-composer`, `nota-card`, `nota-comentarios`,
  `nota-rapida`) + campanita en `app-shell/notas-campana.tsx`. Migraciones 0044–0045, 0047.
- ⚠️⚠️ **"Hoy" se saca con `hoyBogota()` (`src/lib/periodo.ts`), NUNCA con `new Date().getDate()` /
  `toISOString()` en el servidor** (1-oct-2026). Vercel corre en UTC: desde las **7 p. m.** de Colombia el
  servidor ya está en el día siguiente. El 30-sep a las 8 p. m. el dashboard pedía "1–1 de octubre" y el
  cliente vio todo en $0; todas las noches corría además el marcador de hoy y la semana un día. Para revisar
  el dashboard a otra hora en local: `/dashboard?ahora=2026-09-30T20:00:00-05:00` (solo en desarrollo) y
  levantar el servidor con `TZ=UTC` (config `cdaf-dev-utc`). Prueba: `tests/periodo-bogota.test.ts`.
- ⚠️ **Fechas en componentes de cliente**: usar `fechaHoraCorta`/`tiempoRelativo` de
  **`src/lib/fecha.ts`**, NUNCA `Intl.DateTimeFormat("es-CO")` en algo que se renderice en servidor
  y navegador: el español mete un espacio fino (U+202F) antes de "p. m." en Node pero no siempre en
  el navegador, React lo lee como texto distinto y **descarta la hidratación del árbol entero**
  (la pantalla deja de pintar). El helper arma el texto a mano desde `formatToParts`.
- 🗑️ **`pagos`, `asignaciones_pago` y `abonos` SE BORRARON** (migración 0077, 25-ago-2026). Eran el
  modelo viejo de cobros internos, muerto desde que Siigo manda para el dinero; medido antes de
  borrar: **0 filas las tres**, así que no había historia que perder.
  ⚠️ **Estar vacías no bastaba** — tenían dos amarras vivas que hubo que soltar primero, y por eso
  el orden importa: (a) `evento_participantes.pago_id`, una FK a `pagos` que ningún archivo leía;
  (b) **dos pantallas seguían consultándolas**, el *dashboard sencillo* y **`/agente`**, y como la
  tabla estaba vacía **sumaban $0 sin fallar**: el marcador decía "Conciliado este mes: $0" y el
  agente respondía con cifras en blanco. Ese es el fallo callado que justifica borrar en vez de
  dejar tablas muertas "por si acaso": nadie lo notó en meses.
  Las dos ya salen de los RPCs de Siigo — el marcador de `siigo_recaudo` (con
  `p_excluir_eventos: true`, igual que el dashboard del SA) y el agente de `siigo_recaudo` +
  `siigo_ingreso_servicio`. Verificado: el marcador pasa de $0 a **$159.342.003** en agosto, y el
  agente de `{}` a las cifras por servicio. Sus claves del JSON cambiaron de
  `conciliado_mes_por_servicio`/`total_conciliado_mes` a `facturado_mes_por_servicio`,
  `total_facturado_mes`, `total_cobrado_mes` y `pendiente_de_cobro_mes`.
- **Tablas en desuso** (persisten, no borrar aún): `profesor_valor_clase` y
  `profesor_compensacion` — son el respaldo del modelo viejo de pagos a profesores y **sí tienen
  filas** (2 y 5).
  ⚠️ **`profesor_valor_clase` ya NO SE ESCRIBE desde ningún sitio** (15-sep-2026). El formulario de
  `/empleados/nuevo` pedía un **"Valor por hora (COP)" OBLIGATORIO para profesores** que se guardaba
  ahí y **no lo leía nadie**: la liquidación calcula con `profesor_regla` y `profesor_compensacion`,
  y `liquidacion.ts` no menciona esa tabla ni una vez. Medido: a **Victor Acosta** le quedó en
  **"$100"** por un dedazo y su pago salía correcto igual, porque el número no se usa.
  💡 El daño no era el campo muerto sino lo que HACÍA CREER: que con eso el profesor quedaba
  configurado. Lo que decide su pago son las **REGLAS**, que se cargan aparte en su ficha — y
  **Yeison Bedoya quedó con 0 reglas**, o sea que su primera clase se habría liquidado en $0 sin un
  solo aviso. Se quitaron el campo, su validación (`valorClase` + el `refine` del esquema), el
  insert de `createEmpleado`, la acción `updateValorClase` y el componente **`valor-form.tsx`**, que
  encima estaba **huérfano** (nadie lo importaba; ojo, se llama `ValorClaseForm` igual que el de
  `/clases`, que sí está vivo y es otro).
  💡 El formulario de crear empleado NO pide las reglas de pago, y **así se queda** (Laura,
  24-sep-2026): el club le avisa cuando entra alguien y ella misma le construye las reglas desde su
  ficha. No proponer el aviso de "profesor sin regla".

## Sincronización Siigo (automática)
Edge Function **`siigo-sync`** (fuente: `supabase/functions/siigo-sync/index.ts`, misma lógica que el
CLI — mantener ambas en sintonía). pg_cron la invoca: **cada 20 min** (incremental) y **08:15 UTC =
03:15 Bogotá** (refresh de saldos desde jun). Protegida con header `x-sync-secret`. Salud: consultar
`cron.job_run_details` y `net._http_response`. La UI muestra "última sync" desde `siigo_sync.updated_at`.

## Módulos (rutas → fuente)
`/dashboard` tablero con gráficas de ECharts (RPCs Siigo + EasyCancha semanal; ver "📊 Dashboard
nuevo" más abajo; archivos en `dashboard/`: echart, echarts-nucleo, tablero-paneles, tablero-formato,
count-up) · `/ingresos` y `/cartera` detalle paginado
(20/pág, filtro por servicio; ingresos también por periodo) · `/pagos` cola de conciliación (SOLO
asignar cliente por NIT; "mostrador" no aparece. **Atar a un evento NO se hace aquí** — ver P&G de
eventos) · `/clientes` (paginado 30, autocomplete) · `/academias` (el **planeador** por profesor + la matrícula por academia)
· `/paquetes` · `/eventos` (P&G por evento + cierre + atar sus facturas; el dashboard solo ve la
utilidad de los cerrados y avisa cuánto hay retenido en los abiertos) · `/clases` (calendario; academia = morado #8b7cf6) · `/cierre` (solo fecha ≤
hoy; academia: asistencia por estado) · `/liquidacion` (facturado vs a pagar; periodo mes/q1/q2) ·
`/empleados` (compensación + **acceso**: rol, dar/quitar entrada, asignar contraseña) · `/config`
(catálogo de servicios, **solo lectura**) · `/agente` (lee los RPCs de Siigo desde 0077)
· `/notas` bandeja de recados del staff (ver abajo) · `/perfil` "Mi perfil", cualquier rol (ver abajo).

## 🔐 Permisos por rol (revisado con Laura el 31-jul-2026)
Fuente única: `PERMISSIONS` en `src/lib/auth/permissions.ts`. **E**=edita · **L**=solo ve · —=sin acceso.

| Módulo | SA | Coord. admin | Coord. deportivo | Recepción | Profesor | Gestión Eventos |
|---|:--:|:--:|:--:|:--:|:--:|:--:|
| dashboard (+ ingresos) | E | — | — | — | — | — |
| **cartera por cobrar** | E | **L** | — | — | — | — |
| clientes | E | E | **L** | E | — | **E** |
| ↳ plata del cliente (`cliente_finanzas`) | E | E | — | — | — | — |
| empleados | E | E | — | — | — | — |
| academias | E | E | E | **L** | — | — |
| clases (calendario) | E | E | E | E | **L** | — |
| paquetes | E | E | **L** | E | — | — |
| eventos (torneos) | E | E | E | **L** | — | **E** |
| notas | E | E | E | E | E | E |
| cierre de clases | E | — | E | — | E | — |
| pagos (conciliación) | E | E | — | — | — | — |
| liquidación · agente | E | — | — | — | — | — |
## ☕ Cafetería: carta por QR + panel (20-nov-2026, pedido de Laura)
Nació como una demo aparte (`../App pedidos cafetería/`, oct-2026, carta escrita en el código). El 20-nov
se trajo al Centro de Control para poder administrarla. **Estado: PUBLICADA en producción el 23-nov-2026**
(Laura: "publícala en producción"), con todo lo que pidió el 20-nov: carta rediseñada, buscador con
sugerencias, estados de pedido y un solo QR. Las cuatro migraciones ya estaban aplicadas desde el 20-nov.

| Ruta | Qué es |
|---|---|
| `/carta` (pública, sin sesión) | Lo que abre el QR de la cafetería (uno solo para todo el club). Carta → pedido → se abre WhatsApp con el mensaje escrito |
| `/carta/pedidos` (POST) | Guarda el pedido en el historial. La carta lo llama con `keepalive` justo antes de irse a WhatsApp |
| `/cafeteria` | El panel: tarjetas con foto e interruptor; la categoría se escoge en la columna (`?categoria=`) |
| `/cafeteria/producto/nuevo` · `/cafeteria/producto/[id]` | El editor de un producto, con el celular de "Así lo ve el comprador" |
| `/cafeteria/pedidos` | Pedidos por atender (lo de hoy abierto) e Historial (`?ver=historial`: Hoy · 7 días · Todos, 30 por página) |

**Decisiones de Laura (20-nov):** el panel va DENTRO del Centro de Control (no login aparte) · lo administran
**superadministrador, coord. administrativo y recepción** · **un solo interruptor** Disponible / No disponible
(lo no disponible no le aparece al comprador), eliminar aparte · todo debe servir en **computador y celular**,
incluida la foto · historial de pedidos · **sin "carrito protegido"** (no hay inventarios por ahora).

- 🎨 **Diseño del panel = la "mezcla" que armó Laura** (20-nov-2026, sobre tres propuestas en
  https://claude.ai/artifact/MXzKY3BCuytvyeaGg3eLHM): arriba a la derecha los botones y el marcador de cuatro
  cifras; a la izquierda las pestañas Carta / Pedidos y la columna de categorías; el buscador con su filtro; los
  productos en **tarjetas con foto** (5 por fila en computador, 2 en celular); y al tocar el lápiz o "Nuevo
  producto", el **editor con el celular que muestra en vivo cómo lo ve el comprador**. `marco.tsx` es lo que
  comparten las tres pantallas; `datos.ts` la lectura única.
  · La tarjeta solo tiene el interruptor y el lápiz: **eliminar se hace desde el editor**.
  · La columna tiene dos caras: normal (un toque filtra) y **"Editar"** (subir/bajar, lápiz para renombrar y
    **caneca para eliminar**). En la maqueta el botón decía "Ordenar"; se dejó "Editar" porque también renombra
    y elimina.
  · 🗑️ **Eliminar categoría sirve para CUALQUIERA** (Laura, 20-nov-2026; antes estaba escondido tras el lápiz y
    solo para las vacías): pide confirmar en la misma fila y, si tiene productos, hay que escoger a qué otra
    categoría pasan. **Los productos nunca se borran de paso.** Si es la única categoría y tiene productos, no
    deja y lo dice. El mensaje de lo hecho sale al pie de la columna («Eliminaste «X». Sus 7 productos pasaron
    a «Y».»). Verificado en navegador con categorías de prueba (con producto y vacía), ya borradas.
  · El WhatsApp quedó en una tarjeta pequeña al pie de la columna (no estaba en la maqueta).
  · 🚪 **Guardar CIERRA el editor y vuelve a la rejilla** (Laura, 20-nov-2026: "no debe dejarme ahí, porque el
    usuario va a creer que su acción no surtió efecto"). Lo mismo crear y eliminar. Se vuelve a la rejilla de
    donde se vino (el lápiz lleva `?de=<categoría>`; sin él, "Todas"), con una franja negra que dice qué se hizo
    («Guardaste los cambios de «X».») y la tarjeta a la vista y resaltada. Los parámetros `hecho`, `p`, `n` y
    `nota` los pone `volverALaCarta()` en `actions.ts` y la rejilla los borra de la dirección al mostrarlos.
    **No volver a dejar el editor abierto con un "Producto guardado."**
  · Única excepción: al CREAR sin precio o si la foto no subió, se cae al editor de ese producto con el aviso
    (`?aviso=precio|foto`), porque quedó algo por terminar.
  · En celular la columna se deshace (`contents` + `order`): pestañas → categorías en fila deslizable →
    contenido → WhatsApp.
- **Tablas** (migración `20261120100000`): `cafeteria_categorias`, `cafeteria_productos`, `cafeteria_pedidos`,
  `cafeteria_ajustes` (una sola fila: el WhatsApp). Bucket público `cafeteria` para las fotos.
- 🔒 **`anon` no lee nada**: la página pública lee y escribe desde el servidor con service_role
  (`src/lib/cafeteria/publica.ts` y la ruta), igual que `/registro`. Los pedidos solo los inserta el servidor.
- 🔒 **Nadie ve un producto en $0**: `check (not disponible or precio > 0)` en la base. Para prenderlo hay que
  ponerle precio; si se le quita el precio a uno prendido, la acción lo apaga y lo dice.
- **El total lo calcula el servidor con la carta de la base**, no con lo que mande el celular; un producto
  apagado o borrado no entra al pedido. Tope de 150 pedidos en 10 min contra abuso.
- **El historial guarda una FOTO del pedido** (`lineas` jsonb con nombre y precio): borrar o cambiar un producto
  no reescribe lo pedido ayer.
- 🚦 **Estado de cada pedido y dos listas** (Laura, 20-nov-2026; migración `20261120120000`). Un pedido nace
  `pendiente` y la cafetería lo pasa a `en_preparacion`, `entregado` o `cancelado` con los botones de su tarjeta
  en `/cafeteria/pedidos`:
  · **Por atender** = lo de HOY que sigue pendiente o en preparación (del más viejo al más nuevo).
  · **Historial** (`?ver=historial`, con Hoy / 7 días / Todos) = lo entregado, lo cancelado y **todo lo de días
    anteriores, esté como esté**. Así cada día la lista por atender arranca vacía, sin tarea nocturna: "hoy" se
    calcula al leer.
  · La pantalla **se refresca sola cada 30 s** (`al-dia.tsx`): los pedidos nuevos aparecen sin recargar y el
    cambio de día limpia la lista aunque la dejen abierta.
  · Tras cada cambio sale una franja negra «El pedido de X quedó como Y» con **Deshacer**; en el historial,
    "Corregir estado" plegado.
  · 🔒 El estado se cambia SOLO por la función **`cafeteria_pedido_estado(p_pedido, p_estado)`** (valida el rol
    por dentro, devuelve el estado anterior): la tabla sigue sin permiso de UPDATE para nadie, porque una
    política no puede limitar columnas. Verificado simulando sesiones y revirtiendo: profesor → rechazado;
    recepción → cambia; UPDATE directo de recepción → `permission denied`.
  · Los cuatro estados están en TRES sitios (`src/lib/cafeteria/estado.ts`, el `check` de la columna y la función).
- ⚠️ **Un pedido en el historial NO prueba que llegó**: se registra al tocar "Enviar pedido por WhatsApp"; la
  página no sabe si la persona tocó Enviar dentro de WhatsApp. La pantalla lo dice. Laura lo sabe.
- **El WhatsApp vive en la base, no en una variable de entorno** (`cafeteria_ajustes.whatsapp`); lo cambian
  solo SA y coord. admin (`PUEDE_CAMBIAR_WHATSAPP`, y la política dice lo mismo). Vacío = WhatsApp deja
  escoger el contacto.
- **La foto se reduce en el navegador** (`reducirFoto`, 1.400 px, JPG) antes de subir; el servidor valida tipo y
  5 MB. El formulario se envía a mano (no `action=`) para mandar la reducida y no perder lo escrito si hay error.
- **Carga inicial** (migración `20261120101000`, generada desde `Precios_Siigo_Cafeteria.xlsx`, corte de Siigo
  del 19-nov): **121 productos con precio real, todos disponibles**. Las 8 categorías las armé yo; se editan
  en el panel.
  · 🚫 **La carta trae SOLO lo del Excel de Siigo** (Laura, 20-nov-2026: "si no estaban en el excel hay que
    quitarlos"). Yo había cargado además 16 de la carta impresa sin precio y apagados (arepa, patacones,
    hamburguesa, cafés, helados…); se borraron ese día, con la fila entera en `audit_log`
    (`cafeteria.producto.eliminar`, actor nulo). **No volver a cargar productos de la carta impresa (MENU.pdf)
    por iniciativa propia.**
  · La hoja "Faltantes" del Excel (40 insumos sin precio: tocineta, huevos, salsas…) tampoco se cargó.
  · 🥛 **Milo partido en dos** (Laura, 20-nov-2026): "Milo" (id 23, con opciones Frío / Caliente) pasó a ser
    **"Milo caliente"** (id 23, bebidas calientes, sin opciones) y **"Milo frío"** (id 141, NUEVO, bebidas
    frías, mismo precio $8.000). Los dos con la foto `Milo máquina.png` (una copia por producto en el bucket:
    eliminar un producto borra su foto). Rastro en `audit_log`. La carta quedó en **122 productos**.
    "Milo máquina" (id 24) **se queda** (Laura); ese día se le cambió la foto por `milo_maquina.png` (el
    vaso verde) y ella lo pasó a bebidas frías desde el panel. "Proteína" (id 29) también cambió de foto
    (`Batido de proteína.png`). Las fotos sueltas se cambian con el script de una vez `foto_producto.mjs`
    (no está en el repo) o desde el panel.
- 📷 **Fotos cargadas el 20-nov-2026**: Laura hizo 113 imágenes (`../Carta Menu/Menu web - PNG/`, 500×500, PNG con
  fondo TRANSPARENTE). Se subieron **112** al bucket como WebP con transparencia (22,7 MB → 3,1 MB), una por
  producto, con un script de una sola vez (service_role; no pasó por el panel). 109 casaron por nombre; 3 a ojo:
  `images.png` → Hatsu lila, `chokis.png` → Chokis bola de chocolate, y de las dos de Chocolate La Abuela se usó
  la `(avif)`. **Sin foto quedan 9** (Jugos naturales, Papas naturales / de
  limón / de pimienta limón, Yucas naturales y los 4 Plátanos).
  · Por ser recortes transparentes, las fotos se pintan **completas sobre blanco** (`object-contain`), no
    recortadas. ⚠️ `reducirFoto` (subida desde el panel) aplana a JPG con fondo blanco: se ve igual sobre el
    recuadro blanco, pero pierde la transparencia.
- 🛒 **Carta del comprador rediseñada** (Laura, 20-nov-2026, "Impleméntala"; lienzo "Carta del comprador"):
  toda la carta en UNA página — arriba las categorías en cuadros grandes con foto (la del primer producto de
  la categoría que tenga), debajo todas las secciones; buscador (nombre, descripción o nombre de categoría);
  barra fija abajo con "Categorías" (abre la misma cuadrícula como hoja y marca "Estás aquí") y "Mi pedido".
  **Sin conteos de productos, sin letrero de zona y sin forma de pago** (la cafetería lleva el QR o el
  datáfono). "¿Dónde estás?" es un campo que la persona ESCRIBE.
  · **Ya no hay zonas ni `PAGOS`**: se borró `zonas.ts`; migración `20261120110000` (aplicada con la tabla en
    0 filas): `zona_nombre` → `ubicacion`, y se quitaron `zona_id` y `pago` de `cafeteria_pedidos`.
  · **Un solo QR para todo el club**: `npm run qr:cafeteria` genera `carta.png/svg` y una hoja con 4 copias.
  · **El buscador autocompleta** (Laura, mismo día): mientras se escribe salen hasta 6 sugerencias debajo del
    campo (categorías primero, luego productos; arriba lo que empieza igual), con foto, precio y lo escrito en
    negrita. Tocar un producto completa el campo con su nombre; tocar una categoría borra la búsqueda y baja a
    su sección. Flechas, Enter y Escape en computador. La lógica es pura y vive en `src/lib/cafeteria/buscar.ts`
    (`filtrar`, `sugerir`), con sus pruebas en `tests/cafeteria-pedido.test.ts`.
  · 🍓 **Dibujo de la fruta junto a cada sabor** (Laura, mismo día, por los Jugos naturales):
    `src/app/carta/icono-fruta.tsx` trae cinco dibujos hechos a mano (mango, mora, fresa, guanábana,
    maracuyá). Se escogen por el NOMBRE de la opción (texto libre del panel): una opción sin dibujo ("Lulo",
    "Frío") queda sin él. **Para una fruta nueva hay que agregar su dibujo a `FRUTAS`**; no se sube desde el panel.
  · **Un producto con opciones llega PLEGADO** (Laura, mismo día: "no quiero que jugos esté desplegado"): el
    botón lima «Elegir» despliega y recoge los sabores; plegado y con algo escogido, el botón se vuelve negro
    y dice cuántos lleva. En el celular del editor las opciones se muestran abiertas, a propósito.
  · En la barra de abajo "Mi pedido" va ENCIMA del total: en un renglón se cortaba con totales de cinco cifras.
  · **El pedido se llama por el NOMBRE de la persona, no por un código** (Laura, mismo día): la pantalla final
    dice "Pedido de Laura", el mensaje de WhatsApp empieza "*Pedido de Laura* · Cafetería CDAF" (ya sin el
    renglón "Nombre:") y el historial muestra solo el nombre (`tituloPedido`). El código de 4 letras se sigue
    generando y guardando en `cafeteria_pedidos.codigo`, pero solo por dentro (fila y avisos de error).
  · La vista del celular del editor (`vista-comprador.tsx`) se ajustó al diseño nuevo (sin pestañas ni banner).
  · Verificado en navegador a 375 px (cuadrícula, hoja, buscador, formulario, registro del pedido) y con
    build + pruebas (29 de cafetería). Sin commit.
- 💳 **Vuelve la forma de pago** (Laura, 23-nov-2026; revierte el "sin forma de pago" del 20-nov). En "¿A dónde
  te lo llevamos?", antes de las notas: **"Forma de pago"** con tres casillas — QR, Datáfono, Efectivo — de las
  que se escoge UNA (se portan como opciones: tocar otra cambia la elegida). Es **obligatoria** («Elige cómo vas
  a pagar.»). Con **Efectivo** se abre **"¿Devuelta de cuánto?"** (pesos con punto de miles, opcional: quien
  paga exacto lo deja vacío); si el billete es menor que el total, no deja enviar.
  · Migración `20261123100000` (aplicada en producción ese día, solo agrega): `cafeteria_pedidos.pago`
    (`qr|datafono|efectivo`, nulo en los pedidos de antes) y `devuelta_de` (entero).
  · El mensaje de WhatsApp lleva `*Pago:* Efectivo · devuelta de $50.000` después del total. La tarjeta del
    panel muestra "Pago: …" y, con efectivo y billete, "llevar $X de cambio".
  · Las tres opciones viven en `FORMAS_PAGO` (`src/lib/cafeteria/pedido.ts`), en el `z.enum` de
    `pedidoSchema` y en el `check` de la columna: cambiar las tres juntas.
- Los productos van en orden alfabético dentro de cada categoría; las categorías se ordenan con flechas.
- La demo vieja sigue publicada en `cdaf-pedidos-cafeteria.vercel.app` con la carta fija: decidir si se apaga.
- Pruebas: `tests/cafeteria-pedido.test.ts` (19, lógica) y `tests/cafeteria-render.test.tsx` (20, pantallas).
  Permisos verificados simulando sesiones (profesor ve 0 filas y no escribe; recepción administra la carta y no
  cambia el WhatsApp; nadie con sesión inserta pedidos; anon sin acceso).
- ✅ **Verificado en navegador con la sesión de Laura (20-nov-2026)**, en local contra la base real: el
  interruptor (apagar y prender; la carta pública lo refleja al instante), crear con foto (un PNG de 2000×1500
  llegó al bucket como JPG de 1400×1050), editar, eliminar (borra también la foto del bucket) y la bitácora con
  su nombre. Probado a 1366 px y a 375 px. El producto de prueba se borró. **Repetido con el diseño nuevo**: vista
  en vivo del celular, crear sin precio (cae al editor con el aviso), guardar con foto y opción, y eliminar.
- El WhatsApp ya está puesto: lo guardó Laura el 20-nov-2026 desde el panel.

| config (catálogo de servicios) | **L** | — | — | — | — | — |

- 🆕 **`gestion_eventos` — "Gestión de Eventos"** (migraciones 0068–0069, 5-ago-2026). Rol para la
  persona que maneja los torneos y nada más: eventos en control TOTAL + notas. Nace porque Laura pidió
  darle eventos a una sola persona y los permisos aquí son por ROL (`requireRole` mira `profiles.role`
  y las políticas `private.user_role()`), así que no había forma de abrirle un módulo a un usuario
  suelto; se descartó inventar excepciones por usuario porque habría que hacerlas visibles también
  desde Postgres. **No se le dio a ningún profesor existente**: se creó para una cuenta nueva (a Leo
  Ruíz se le probó y se revirtió — sigue `profesor`, porque el rol nuevo NO trae clases ni cierre y él
  dicta).
  · El valor del enum va SOLO en 0068: Postgres no deja **usar** un valor de enum en la misma
    transacción en que se agrega ("unsafe use of new value of enum type").
  · ⚠️ **`ALL_ROLES` en permissions.ts es el segundo sitio obligatorio.** `rolesForModule` solo recorre
    esa lista, y de ella salen casi todos los `requireRole`: un rol que esté en la matriz pero no en
    `ALL_ROLES` queda MUDO, con permisos que nunca se aplican.
  · ⚠️ **Había una TERCERA lista: `STAFF_ROLES` en `validations/empleado.ts`** — la que valida en el
    servidor al crear empleado (`z.enum`) y al cambiar de rol (`actions.ts:299`). Escrita a mano, no
    se enteró del rol nuevo, y el fallo salía **solo al guardar**: el selector sí ofrecía "Gestión de
    Eventos" (viene de `ROLE_LABEL`) pero el servidor respondía *"Rol inválido"* al cambiarlo y
| cafetería (carta + pedidos) | E | E | — | E | — | — |
    *"revisa los campos"* al crear. **Ya deriva de `ALL_ROLES`**, así que quedan dos sitios y el
    compilador amarra los dos (`AppRole` el tipo, `ALL_ROLES` la enumeración). Moraleja repetida: el
    selector viene de un lado y la validación de otro — probar SIEMPRE guardando, no solo abriendo.
  · **Atar facturas a un evento va por RPC, no por UPDATE** (`evento_atar_facturas` /
    `evento_soltar_factura`, SECURITY DEFINER). Atar solo cambia `evento_id`, pero una política de
    UPDATE **no puede limitar columnas**: darle write a `siigo_facturas` sería darle la tabla del
    dinero entera. La función valida el rol por dentro y toca esa única columna.
  · **También administra clientes** (`clientes` = E, migración 0070): al inscribir hay que mirar si la
    persona ya está y, si no, crearla — con solo lectura el flujo se rompía ahí y el participante nuevo
    solo podía entrar como "externo", que no engancha con la ficha ni con las facturas. Tiene lo mismo
    que recepción sobre `clientes`, `cliente_miembros`, `acudientes`, `cliente_documentos` y el bucket
    `cliente-docs`. **NO ve su plata**: ese bloque lo tapa `cliente_finanzas` (sigue en N), igual que
    con el coordinador deportivo. `buscarClientes` además acepta a quien edita eventos.
  · Verificado con prueba revertida simulando su sesión: crea y edita clientes (con su hermano y su
    acudiente), crea eventos, gastos y participantes y ata facturas por el RPC; queda BLOQUEADO al
    editar la factura directo, al crear academias y al crear clases; ve 0 filas en `clases`,
    `academias`, `paquetes_cliente` y `profesor_regla`, y solo su propio perfil.
- ⚠️ **`alter policy ... using (...)` NO toca el `with check`** (mordió en 0070, arreglado en 0071).
  Una política de UPDATE tiene dos mitades —`using` = qué filas puedo tocar · `with check` = cómo puede
  quedar la fila— y `alter policy` reemplaza SOLO la que se le nombra, conservando la otra. Al agregar
  el rol nuevo a `clientes_update` y `acudientes_update` solo con `using`, el rol podía abrir la ficha
  y el guardado rebotaba con *"new row violates row-level security policy"*. **No falla al aplicar la
  migración** y un vistazo a `pg_policies` con `coalesce(qual, with_check)` lo esconde: hay que mirar
  las DOS columnas. Las de `for all` (eventos, evento_gastos, cliente_miembros) salieron bien porque
  ahí se escribieron las dos mitades.
- ⚠️ **No verificar RLS dentro de un bloque `DO`.** plpgsql cachea el plan y la política se evalúa con
  un rol viejo: dio "BLOQUEADO" en inserts que por fuera SÍ pasaban, y habría hecho pasar por buenos
  unos permisos falsos. Verificar con **sentencias directas**, cada una en su transacción con
  `set local role authenticated` + `request.jwt.claims`, y revertir. Tampoco sirve cambiar el rol
  del perfil DENTRO de la misma transacción de la prueba: `private.user_role()` no ve ese cambio.
- ⚠️ **Un rol distinto de `profesor` NO saca a nadie de la liquidación ni de los selectores**
  (verificado con Leo, ago-2026): `staff_docentes` y `esDocente()` entran por **reglas de pago
  activas**, no por el rol. Es el arreglo que se hizo por Willington y sigue funcionando. Ojo al
  medirlo: `staff_docentes` tiene `auth.uid() is not null`, así que llamada desde service_role
  devuelve **0 filas** y parece que el docente desapareció — hay que simular sesión.
- ⚠️ **La matriz daba eventos al coord. deportivo desde el 31-jul, pero la BASE no** (arreglado en
  0069). Las políticas de escritura de `eventos`, `evento_participantes`, `evento_profesores` y
  `evento_gastos` seguían en solo SA/CA, así que Willington veía los botones de editar y **todo
  guardado le fallaba contra RLS**. Recordatorio: cambiar `PERMISSIONS` no cambia las políticas —
  son dos capas y hay que tocar las dos.
- ⚠️ **El dashboard era la puerta de entrada de todos** (login → `/dashboard`, y `requireRole`
  rebotaba ahí al que no tenía permiso). Al dejarlo solo para SA hubo que darle a cada rol otra
  pantalla de inicio: **`rutaInicio(role)`** en permissions.ts → SA a `/dashboard`, el resto a
  **`/notas`** (decisión de Laura: es el relevo de turno y el único módulo común a los cuatro roles).
  Se usa en tres sitios: el login, el redirect de `/login` con sesión abierta y el fallback de
  `requireRole`. Dejar `/dashboard` fijo en cualquiera de los tres deja al usuario rebotando.
- ⚠️ **`/dashboard` no validaba rol**, solo sesión: quitarlo del menú lo habría escondido sin
  cerrarlo. Ya tiene `requireRole`. De su rama de "dashboard sencillo" (no-SA) quedó código
  inalcanzable, conservado a propósito por si se le devuelve la pantalla a algún rol.
- ⚠️ **`/ingresos` no está en el menú**: solo se llega desde el dashboard, así que
  `reportes_financieros` es en la práctica SA-only.
- 💰 **`/cartera` se separó de `reportes_financieros`** (24-ago-2026, permiso propio `cartera` +
  entrada de menú). Las dos pantallas vivían bajo el mismo permiso pero dicen cosas distintas:
  `/ingresos` dice **cuánto entró** (la facturación del club) y `/cartera` solo **quién debe**. Laura
  pidió que el coordinador administrativo pudiera cobrar sin ver lo primero, y con el permiso
  compartido era imposible dar una sin la otra. No le abre un dato nuevo: en la Bolsa de pagos ya ve
  total y saldo factura por factura. Se descartó *crear un módulo aparte* (habría duplicado una
  consulta que ya pagina y filtra — el problema de las segundas copias que ya mordió dos veces) y
  también *recortar el dashboard* por rol (cada widget futuro necesitaría una decisión de "¿esto lo
  puede ver Juan?", y basta olvidar un condicional para filtrar la cifra que se protege).
- 💡 **El profesor VE el calendario pero no lo toca** (`clases` = L): abre el detalle de una reserva
  sin los controles de registrar. El gateo real es el prop `canAssign` de `CalendarGrid`/`DayView`,
  que decide si se pinta `MaterializarReserva`. Cerrar sus clases lo sigue haciendo en `/cierre`,
  que es otro módulo (`cierre_clase` = E).
- ⚠️ **`cerrarClase` tampoco validaba rol**, solo sesión — la pantalla `/cierre` sí, la acción no.
  Cualquiera con sesión podía cerrar una clase, y cerrar marca asistencia, que es lo que después se
  liquida. Mismo patrón que el dashboard: **el guardia de la página no protege la server action**.
- 💡 **Los guardias escritos a mano son el riesgo real, no la matriz.** La matriz solo pinta el menú;
  quien deja pasar o no es el `requireRole` de cada página y acción. Estaban desalineados: los
  torneos los llevaba `["superadmin","coord_admin"]` a mano (y ahora son del coordinador
  **deportivo**), y a recepción las acciones de paquetes la rechazaban aunque el módulo le apareciera.
  Ahora casi todos derivan de **`rolesForModule(modulo, "edit"|"read")`**. Los que siguen literales
  son los **solo-SA** deliberados, que no son de módulo: crear cuentas, cambiar rol, asignar
  contraseña y cerrar una clase vencida.
- 🏆 **Reabrir un evento ya NO es solo-SA** (24-ago-2026): entra también el **coordinador
  deportivo**, que es quien lleva los torneos (pedido de Laura: en eventos debe poder lo mismo que el
  superadministrador). La lista vive en **`PUEDE_REABRIR_EVENTO`** de `src/lib/eventos.ts`, y de ahí
  beben tanto la server action como el gateo del botón — una sola lista para las dos capas. Sigue
  siendo regla de DENTRO del módulo y no una fila de la matriz: `eventos` en E ya lo tienen también
  el coord. administrativo y Gestión de Eventos, que **no** pueden reabrir.
- ⚠️ **Los guardias se escriben de TRES formas y hay que barrer las tres.** Buscar solo
  `requireRole([…])` deja fuera las otras dos, y por ahí se colaron dos veces:
  1. lista literal — `requireRole(["superadmin", …])`
  2. **constante con nombre** — `const INSCRIBE: AppRole[] = [...]` (así seguía recepción
     matriculando niños después de dejarle academias en solo lectura: el módulo era L, pero
     `inscribirCliente` miraba una lista aparte que la incluía)
  3. **comparación suelta en la UI** — `["superadmin","coord_admin"].includes(profile.role)`
  Barrido: `grep -rnE "AppRole\[\] *=" src/`, `grep -rn 'requireRole(\[' src/` y
  `grep -rnE '\["superadmin"[^]]*\]\.includes' src/`. Solo deben quedar los solo-SA deliberados y
  `ADMIN_NOTAS` (regla de DENTRO del módulo: quién resuelve notas ajenas, no un permiso de módulo).
  ⚠️ El primer grep decía `"AppRole\[\] = \["` y **no atrapaba nada real**: las 7 constantes de
  este código son `const X: AppRole[] = rolesForModule(...)`, sin corchete después del `=`. O sea
  que el barrido daba "limpio" sin haber mirado ninguna. Corregido a `AppRole\[\] *=` en la
  auditoría del 31-jul-2026 (que, ya con el grep bueno, salió limpia: las 7 derivan del módulo
  correcto, incluidas `config` y `eventos`).
- ⚠️ **`inscribir a un niño ES editar la academia`**: no hay permiso separado. Si algún día se
  quiere "recepción inscribe pero no arma academias", hay que partir el permiso en dos.
- ⚠️ `/config` dejaba entrar al coordinador administrativo por la puerta de atrás: el módulo es
  solo-SA pero `config/actions.ts` tenía `ADMIN = ["superadmin","coord_admin"]` escrito a mano.
- `descuentos` es letra muerta (ningún archivo lo consulta); queda declarado por si se retoma.
- 🗑️ **`/reportes` se eliminó** (31-jul-2026, decisión de Laura). Mostraba conteos de clases,
  clientes activos/retirados, academias y paquetes, más el ingreso por servicio del año — y era
  solo-SA, igual que el dashboard, que ya hace lo financiero mejor. Se borró la carpeta, la clave
  `reportes_operativos` de la matriz y la entrada del menú. ⚠️ **`reportes_financieros` NO se
  tocó**: sigue vivo y es el que gatea `/ingresos` y `/cartera`. No confundirlos.
- ⚠️ **`/config` quedó en SOLO LECTURA** (31-jul-2026). Laura pidió quitarlo entero porque "esa
  información se trae de Siigo". **No es así, y ahí está la trampa**: `servicios` es una tabla
  LOCAL; Siigo ni sabe que existe. El sync compara el nombre del grupo de la factura
  (`account_group`) como TEXTO contra `servicios.siigo_grupo`, y ese emparejamiento se mantiene
  aquí. Borrar la pantalla habría dejado sin sitio dónde arreglarlo y —peor— sin el **aviso de
  grupos huérfanos**, único detector de un fallo que ya ocurrió una vez (30-jul-2026, renombre de
  los cuatro grupos de academia) y que es invisible: el total del club sigue cuadrando y solo se
  desinfla la tajada de un servicio. Se resolvió dejando la pantalla sin crear/editar/borrar:
  se eliminaron `config/actions.ts` y `servicio-form.tsx`, y la tarjeta ahora **muestra
  `siigo_grupo`**, que antes no se veía y es justo el campo que se rompe. Corregir un mapeo va por
  migración. Al medir: 0 grupos huérfanos hoy.

### 💰 Antigüedad de la cartera (24-ago-2026)
`/cartera` agrupa lo pendiente en **0–30 / 31–60 / +60 días**, con tarjetas que filtran el listado.
- ⚠️ **Se cuenta desde la FECHA DE LA FACTURA, no desde el vencimiento.** Verificado contra la API de
  Siigo: una factura trae `id, document, prefix, number, name, date, customer, seller, total,
  balance, observations, items, payments, stamp, mail, metadata, public_url` — **no hay `due_date`
  ni plazo de pago**, así que no es un dato que estemos dejando de sincronizar: no existe. Como el
  club factura casi todo en el momento, emisión ≈ vencimiento; por eso la columna se llama
  **"Espera"** y el pie aclara el criterio, en vez de decir "vencida" y afirmar lo que no sabemos.
- El agregado va en el RPC **`siigo_cartera_antiguedad(p_servicio)`** y no en JS (regla 2): hoy son
  58 facturas pendientes, pero PostgREST corta en 1.000 y el total se habría desinflado en silencio
  al crecer. El total que pintaba la pantalla tenía exactamente ese defecto.
- El RPC devuelve además los **límites de fecha** (`desde`/`hasta`) que usó cada tramo, y la pantalla
  filtra el listado con ESOS valores. Es a propósito: si la pantalla recalculara los bordes con el
  reloj de Node y el RPC usara `current_date` del servidor, la cifra de la tarjeta y las filas de
  abajo podrían desfasarse un día por zona horaria. "Hoy" también se deriva del RPC (borde de 0–30
  más 30 días) por lo mismo.

## Contexto de negocio (decisiones de Laura)
- Conciliación manual = solo deudas + facturas con cliente identificado; el mostrador anónimo queda
  cerrado como ingreso (pero siempre conciliable a mano). Conciliar una factura ata TODAS las del mismo
  NIT y guarda la cédula (auto-match futuro).
- Facturas "canasta mixta": se desglosan por línea; categoría = grupo del producto (18 grupos Siigo ↔
  catálogo `servicios`, match con trim/lowercase — ojo espacios finales en Siigo).
- Academia: cobro por sesión asistida (excusa médica no se cobra) + matrícula UNA por deporte, SEMESTRAL.
- Historia de datos arranca el **1-jun-2026**: comparativas "Mes vs anterior" serán completas desde agosto.

## 🎾 Academias: EL PLANEADOR manda (22-sep-2026 · migraciones 0078–0079 de academia)
El club pasó su Excel **"PLANEADOR BASE"** y con él se rehízo el módulo entero (tenis). **Pádel entró
el 24-sep-2026** con la misma lógica (ver "🏓 Pádel" abajo); `/academias` tiene un selector
**Tenis | Pádel** (`?deporte=padel`).

**El modelo, en una línea: la clase es `profesor + día + hora + duración`.**

```
clase_semanal      ← una celda del planeador. NO cuelga de una academia: cuelga del PROFESOR.
   └─ inscripcion_clase   ← a qué clases viene cada niño
        └─ inscripciones  ← el niño en Recreativa o Competencia (aquí vive el COBRO)
             └─ academias ← las 4, atadas a su servicio de Siigo
```

### ⚠️⚠️ Lo que obligó el cambio: la academia es del NIÑO, no de la clase
En el planeador, el **lunes 17:30 de Graciano es UNA celda con 4 niños**: Samuel Echeverry es de
competencia y los otros tres de recreativa. Se repite el miércoles a la misma hora. O sea que
"Recreativa/Competencia" **no describe la clase, describe cómo se le cobra a cada niño**. Atar la
clase a una academia partiría en dos lo que en la cancha es una sola clase.
Se comprobó por el otro lado antes de tocar nada: las 64 franjas del modelo viejo colapsaban en
**49 clases reales**, y **14 de ellas las compartían 2 o 3 "grupos"** distintos (jue 15:00 cancha 3
con Graciano = Bambi + Dumbo + Pluto, que en la cancha son 5 niños y una clase).

### Qué se fue, y por qué
- **`academia_grupo`** (nombre Disney/tenistas + nivel + rango de edad): **no existe en el Excel**.
  Ni un "Dumbo", ni un "Federer", ni un nivel. Laura confirmó quitarlos (22-sep-2026).
- **El CUPO, entero** (`grupo_franja.cupo`, `cupo_nivel()`, `franja_cupo()`, el semáforo
  verde/ámbar/rojo y el aviso de "franjas sobre cupo"). Decisión de Laura: **sin tope, solo se
  muestra cuántos van**. El club no lleva cupo y las 64 franjas lo tenían todas en null.
- El enum **`academia_nivel`**, el trigger `grupo_nivel_valido` y los RPCs `academia_grupos_resumen`,
  `grupo_franjas`, `grupo_inscritos_por_franja` y `academia_ocupacion_franja` (el tablero aparcado).
- `inscripciones.grupo_id` y `clases.grupo_id`.

### Qué se conserva
- Las **4 academias** con su `servicio_id` → grupo de producto de Siigo. **La plata sigue saliendo de
  Siigo**, nunca de `precio`/`matricula` (que son referencia y están en $0).
- El trigger **`inscripcion_un_deporte`**: un niño va a UNA academia por deporte. Verificado contra el
  Excel — **0 niños están en recreativa y competencia a la vez**, así que el candado no estorba.
- La asistencia por niño al cerrar (`/cierre`) y toda la liquidación, que no se tocaron.

### 🔑 Retirar NO borra (`inscripciones.retirada_el`)
`quitarInscripcion` hacía `DELETE`. Con asistencia de por medio eso **borra la explicación** de lo que
se dictó y se cobró. Ahora `retirarDeAcademia` apaga `activa`, sella `retirada_el` y le quita sus
clases; la ficha de la academia lista a los retirados con su fecha. Volver a entrar **reactiva la
misma fila**, no crea otra.

### Las pantallas (rediseño del 23-sep-2026)
⚠️ **El planeador ya NO es la parrilla por hora (23-sep-2026, opción C del artifact "Planeador compacto")**: con 13 filas de horas se estiraba a ~930 px y obligaba a scroll. Ahora es **una fila por profesor × los 6 días**, cada casilla con sus horas y cuántos niños van; la fila del profesor hace de leyenda del color y de puerta a su semana (reemplazó las tarjetas de profesores). **Sin marcas "COMP"** en ninguna pantalla (pedido de Laura): la academia es del niño y se ve en la ficha de la clase.
Laura encontró el planeador "desordenado". Se hicieron 3 propuestas por pantalla (artifact "Rediseño
de Academias") y se implementaron: **Planeador = A · parrilla por hora** (cada fila es una hora de
inicio, así el martes 16:30 queda a la par del jueves 16:30 — la versión anterior apilaba las clases
sin alinearlas), **Profesor = B · calendario con horas** (el alto es la duración: se ven los huecos),
**Clase = A · acciones a la vista** (mover, quitar de este día y retirar sin un "Gestionar"; retirar
pide confirmación en la misma fila) y **Matrícula = B · reparto real (1/2/3+ veces y por edad) + tabla
con buscador**.
- **Un color por profesor, el mismo en todo el módulo** (`coloresDeProfesores` en `ui.tsx`),
  asignado por orden ALFABÉTICO, no por carga: si dependiera de cuántas clases tiene, darle una clase
  a alguien le cambiaría el color a todos. La lima no está en la paleta (es acción/estado).

| Ruta | Qué contesta |
|---|---|
| `/academias` | **El planeador**: una fila por profesor × los 6 días, cada casilla con la hora y cuántos niños vienen. Reemplaza las 5 pestañas del Excel |
| `/academias/profesor/[id]` | Su semana: clases, cupos y **horas de cancha** |
| `/academias/clase/[id]` | La clase y su roster. Aquí pasa TODA la operación: agregar niño · quitar de este día · **mover a otro horario** · cambiar de academia · retirar |
| `/academias/[id]` | La **matrícula** de Recreativa o Competencia: quién está, desde cuándo, a qué clases. El lado del dinero |
| `/academias/clase/nueva` · `.../editar` | Crear y editar una clase del planeador |

- **Agregar un niño matricula de una** si todavía no estaba: en el mostrador son un solo gesto, y
  partirlas en dos pantallas es lo que dejaba niños inscritos sin ningún día.
- **Mover de clase va en un paso** (`moverDeClase`), no retirando y volviendo a inscribir.
- Cada niño muestra **cuántos días MÁS tiene a la semana**, para no retirarlo creyendo que era el
  único. Y la ficha de la academia grita cuántos están **"sin ningún día"** (hoy: 0).
- ⚠️ **Un profesor sin clases SE MUESTRA** (Yeison Bedoya, por pedido de Laura). Esconderlo dejaría
  al profesor nuevo sin forma de recibir su primera clase — el mismo criterio que `opcionesParaDeporte`.
- ⚠️ `/academias/profesor/[id]` **no exige que siga siendo docente activo**: si le dan de baja a
  alguien, sus clases tienen que seguir siendo alcanzables para reasignarlas. Solo es 404 si el id no
  es nadie Y además no dicta nada.

### 🔁 El cierre SALE DEL PLANEADOR: no se genera nada (22-sep-2026)
La programación es la MISMA todas las semanas, así que **`/cierre` le pregunta al
planeador qué debió dictarse** en vez de esperar a que alguien registre la clase.
La fila de `clases` **NACE CUANDO EL PROFESOR CIERRA**.
- Se descartó **generar** las 52 clases cada lunes (propuesta mía; Laura la corrigió y
  tenía razón): si nadie cierra se acumulan, en festivos y vacaciones crea clases que
| `/academias/exportar` | Descarga el Excel de inscritos por profesor (botón arriba en `/academias`) |
  nunca pasaron, y un mes sin cerrar deja ~220 filas fantasma en la tabla de la que come
  la liquidación. Derivando no hay nada que generar ni nada que limpiar.
- **`clase_semanal.vigente_desde`** es el piso, si no la cola iría hacia atrás sin fin.
  Las 52 arrancan el **1-oct-2026** (decisión de Laura: empezar el mes limpio).
- RPC **`academia_pendientes(desde, hasta, profesor)`** — SECURITY INVOKER, así la RLS
  filtra sola. `/cierre` mira **30 días** hacia atrás para que la cola del día a día siga
  siendo legible; lo más viejo vive en **`/cierre/vencidas`** (solo SA), que también lo
  deriva. Nada queda escondido de quien puede arreglarlo.
- ⚠️⚠️ **Abrir la clase va por RPC SECURITY DEFINER (`clase_abrir_del_planeador`), y NO
  es opcional**: `clases_write` cubre SA/CA/coord. deportivo/recepción y **NO al
  profesor**, que es justo quien más cierra. Verificado: su `insert` directo lo rechaza
  la RLS. Si alguien lo cambiara por un insert desde la acción, **no escribiría y
### 📥 Excel de inscritos por profesor (3-nov-2026)
Lo pidió el coordinador deportivo: ver todos los alumnos de cada profesor. Laura escogió **solo el Excel**,
sin lista en pantalla. Pestaña "Resumen" + una por profesor (alumno, edad, academia, días y horas), de
tenis y pádel juntos. Se arma en `academias/exportar/excel.ts` con `academia_matricula`: no hubo migración.
- ⚠️ **Un alumno es UNA fila por profesor**, y el planeador suma por CLASE: a Graciano le muestra 72
  "niños" y el Excel dice 47 alumnos. Los dos están bien, pero cuentan cosas distintas.
- El que tiene dos profesores sale en las dos hojas: el 3-nov-2026 las hojas suman 185 y son **167
  alumnos**. Lo dice la nota del resumen; 17 alumnos tienen más de un profesor.
- Matriculado sin ningún día: sale en su propia hoja "Sin profesor", no se pierde (ese día, 0).
- **Sin teléfonos de acudientes y recepción no descarga** (`rolesForModule("academias", "edit")`): el
  archivo lleva nombres y edades de menores.
- Un fallo responde 500, nunca un Excel vacío. Incluye `mapaNombresStaff`, que no avisa si falla.

  seguiría de largo sin error** — el fallo que este proyecto ya pagó con el saldo de los
  paquetes. La función valida por dentro con el mismo criterio que cerrar (coordinación/
  recepción, o el profesor de la clase) y es **idempotente**: dos clics no crean dos
  clases.
- **Índice único `clases (clase_semanal_id, fecha)`** (parcial, porque las 3 clases de
  agosto no apuntan a ninguna celda): es lo que impide que el cierre derivado y el
  registro desde `/clases` creen la misma clase por duplicado.

### 🚫 "No se dictó este día", con motivo obligatorio (23-sep-2026, idea de Laura)
Con el cierre derivado, lo que nadie cierre queda pendiente para siempre. Hacía falta una salida
para lo que el calendario no previó: un receso sin cargar, un profesor enfermo, lluvia.
- El estado `cancelada` ya existía y ya sacaba la clase de la cola; faltaba el **POR QUÉ**. Nueva
  columna **`clases.motivo_cancelacion`**, obligatoria al cancelar (`cerrarClase` rechaza sin ella)
  y limpiada al reabrir. Sin motivo, una clase cancelada por receso y una por olvido se ven iguales y
  se arreglan distinto: una está bien, la otra hay que reponerla.
- En el formulario la opción dice **"No se dictó este día"**; al escogerla desaparecen la asistencia y
  el nº de personas y aparece el motivo. **"No-show" ya no se ofrece en academia**: es de la clase
  particular (el cliente no llegó); en academia, si no vino nadie, la clase no se dictó.
- Complementa al receso, no lo reemplaza: el receso evita marcar ~100 clases a mano; esto cubre el
  caso suelto. `academia_pendientes` no necesitó cambios: cualquier fila de `clases` para esa celda
  y fecha —cerrada o cancelada— la saca de la cola.
- **Lluvia y evento, de un clic (2-oct-2026, pedido de Laura):** en academia el select ofrece además
  **"No se dictó por lluvia"** y **"No se dictó por evento"**. No piden escribir nada: el formulario
  envía `cancelada` + motivo `Lluvia`/`Evento`, así que `cerrarClase` no cambió. Al reabrir una
  clase así, el select vuelve a esa opción (`motivoActual`). "No se dictó este día" sigue para los
  demás motivos, con texto libre.

### 🗑️ El botón "Academia" de `/clases` SE QUITÓ (23-sep-2026, pedido de Laura)
Con el cierre derivado, cafetería no tiene nada que hacer con las academias, y el botón sobre
"BLOQUEOS ACADEMIAS" solo la confundía. Ahora ese bloqueo muestra **"Bloqueo de academia · Las
clases de academia no se registran aquí: salen solas del planeador y el profesor las cierra en
Cierre de clases"** — se explica en vez de callar, porque un bloqueo sin acción y sin motivo se lee
como que algo falta. Se borraron `prepararAcademia`/`materializarAcademia` y todo el corte manual
del bloque: dejar una segunda puerta para lo mismo es lo que este proyecto ya pagó varias veces.
⚠️ Consecuencia aceptada: **ya no hay forma de registrar una clase de academia fuera del
planeador** (en festivo, o una reposición a otra hora). Laura confirmó que en festivo no dictan; si
aparece el caso de verdad, se construye con el caso a la vista.

### ⏸️ Festivos y PAUSA de academias (23-sep-2026; la pausa reemplazó al receso)
| | Qué pasa en la cola de cierre |
|---|---|
| **Festivo** | **La academia no dicta** → la clase ni se propone. Sale de la tabla `festivo`, cargada hasta 2032. El lunes 12-oct desaparece solo, con sus 10 clases |
| **Pausa** (`academia_pausa`) | **Vacaciones.** Botón **"Pausar academias"** en `/academias` el día que salen y **"Reactivar academias"** el día que vuelven. Mientras dure, la clase **ni se propone** |

- Idea de los dueños del club: más simple que cargar recesos por fechas de antemano. Reemplazó a
  `academia_receso`, que se borró (nunca tuvo una fila).
- ⚠️⚠️ **Por dentro guarda FECHAS, no un interruptor.** Con un booleano leído al vuelo, pausar
  escondería también las clases de ANTES sin cerrar, y reactivar resucitaría como pendientes todas
  las de las vacaciones (medido: **177** entre el 15-dic y el 7-ene). Pausar inserta `desde`;
  reactivar pone `hasta = ayer`, así las clases de hoy ya se piden. Pausada y reactivada el mismo día
  = la fila se borra (no tapó nada). Verificado con rollback: antes de la pausa 95 pendientes siguen,
  durante 0, al volver 42.
- **Una sola pausa abierta a la vez** (índice único parcial `where hasta is null`).
- 🔒 **Solo el SUPERADMINISTRADOR pausa y reactiva** (Laura, 23-sep-2026). A los demás no les sale el
  botón, pero **sí el aviso** mientras dure la pausa (con "Solo el superadministrador puede
  reactivarlas"). Tres capas: el botón y la acción beben de **`PUEDE_PAUSAR_ACADEMIAS`**
  (`src/lib/academias.ts`, mismo patrón que `PUEDE_REABRIR_EVENTO`), y la política
  `academia_pausa_write` (migración `20260923140000`) lo exige en la base, con sus dos mitades
  (`using` y `with check`). Leer sigue abierto a todo el staff. Verificado con rollback simulando
  sesión: el coord. deportivo queda bloqueado por RLS al insertar y el superadministrador pausa.
- La fecha de inicio se puede poner **en el pasado** (oprimieron el 16 pero salieron el 15), **no en
  el futuro**: el aviso diría "en pausa" antes de empezar.
- ⚠️ **El riesgo es olvidar reactivar**: nada falla, simplemente dejan de pedirse cierres. Por eso
  el aviso ámbar sale en `/academias` **y en `/cierre`** (`pausaActual()` en `src/lib/academias.ts`).
- Consecuencia aceptada por el club: durante la pausa, un niño que sí vaya no se puede registrar.
- `clase_abrir_del_planeador` también rechaza un día en pausa, igual que un festivo.

### 🔁 El flujo, de punta a punta (medido el 22-sep-2026)
| | Particular / paquete | **Academia** |
|---|---|---|
| Habilitar la clase | **Recepción** entra a `/clases` cada día y la registra desde la reserva de EasyCancha | **Nadie.** Sale sola del planeador |
| Cerrarla | El profesor, en `/cierre` | Igual: el profesor, en `/cierre` |

**El único paso que cambia es el primero, y desaparece.** Medido sobre `audit_log` de los últimos 30
días: **Camila Arboleda (recepción) registró 154 de 176 clases** —el 88%, la última hoy mismo— y de
academia solo hay **3 registradas en toda la historia** (Laura 2, Leo 1). Ese paso manual era
exactamente el cuello de botella.
⚠️ **`clases.registrada_por` NO es quién registró la clase: es quién registró el CIERRE.** La llena
`cerrarClase` y la borra `reabrirCierre`; el nombre engaña y me hizo leer mal la operación del club
antes de mirar el `audit_log`. Para saber quién habilita una clase hay que mirar `audit_log`
(`clase.particular` / `clase.paquete` / `clase.academia`), no esa columna.
⚠️ Consecuencia del cierre derivado que hay que vigilar: con ~10 clases de academia al día, si los
profesores no cierran a diario, a las 24 h pasan a `/cierre/vencidas` y **solo el superadministrador
puede cerrarlas**. El atraso no se pierde, pero se le acumula a una sola persona.

### El cierre dejó de adivinar
`clases.clase_semanal_id` guarda de qué celda del planeador salió la clase, así que el roster es una
lectura directa. Antes se cruzaba día + hora **±20 min** contra las franjas del grupo, y eso repartía
mal justo a los grupos que compartían cancha y hora. Las 3 clases de agosto no tienen
`clase_semanal_id` (son del modelo viejo): se caen a la lista de toda la academia y la pantalla lo
dice. Hay prueba de los dos caminos.

### 📥 El importador: `npm run import:planeador` (scripts/import-planeador.py)
Simulacro por defecto, `--apply` para escribir, idempotente. **Cargado el 23-sep-2026: 52 clases ·
109 niños · 175 enlaces · 0 niños sin día.**
- ⚠️⚠️ **Se lee "BASE DE DATOS", NO las rejillas por profesor.** Cada bloque de 30 min de la rejilla
  tiene sitio para 4 nombres y el 5º se cae a la fila de abajo, donde **parece una clase nueva**:
  medidos **13 bloques fantasma** (la "clase de Jorge martes 17:00" con Ismael, Josué y Nicolás son
  en realidad los niños 5, 6 y 7 de la de las 16:30, que en BASE DE DATOS sale con 7). Importar la
  rejilla en crudo inventaría 13 clases.
- ⚠️ **El documento se cruza JUNTO CON EL NOMBRE.** El Excel le da el mismo documento a dos hermanos
  en 3 casos (Clemente/Valentín Ramírez Arango · Elena/Matías Restrepo · Luciana Osorio/Ema Hoyos);
  cruzar solo por documento le metería la matrícula de uno al otro. Cuando el documento lo reclama un
  solo niño sí basta, aunque el nombre venga escrito distinto ("SIMON VÉLEZ" / "Simon Velez").
- ⚠️ **La llave de la clase NO incluye la duración.** El Excel pone a Krystal García en 60 min dentro
  de la clase de 90 de Graciano (lun y vie 16:00); meterla en la llave partiría esa clase en dos. Se
  toma la duración predominante y la mezcla se reporta. (En el caso de Krystal **era un error del
  Excel**: hace los 90, confirmado por Laura el 23-sep.)
- **Monte Luna y Montessori se excluyen**: son colegios, no academias (60 filas). Curiosamente son las
  ÚNICAS con la columna ASIST. llena — el club quiso llevar asistencia en el planeador y no lo logró.
  Eso es exactamente lo que hace `/cierre`.
- ✅ **109 de 109 cruzan** desde el 23-sep-2026 (0 avisos). El importador lleva tres listas
  EXPLÍCITAS, cada entrada con quién lo decidió y cuándo:
  · `ALIAS_NINO` — Ema Hoyos → "Emma Hoyos"; Valentín Ramírez Arango → "Valentin Ramirez" (m92).
  · `NO_CARGAR` — **Sara Salazar: no continúa en las academias** (Laura, 23-sep). No crearla.
  · `DURACION_CONFIRMADA` — **Krystal García hace los 90 min**; el Excel dice 60 y está mal (Laura).
  Historia de cómo se llegó ahí:
- **3 niños no cruzaban** (de 110). Revisados uno por uno el 22-sep-2026, y **son tres casos
  distintos** — no uno solo:
  · **Ema Hoyos ya estaba resuelta y no hacía falta preguntar nada.** Existe (m425, doc
    **1035002652**, nac 22-oct-2013 → 12 años, la edad que dice el Excel); lo que está mal es el
    Excel, que le puso el documento de **Luciana Osorio**. La propia rejilla del club la escribe
    "EMMA HOYOS" y la tabla "EMA HOYOS". Resuelta con `ALIAS_NINO` en el importador — lista
    EXPLÍCITA con su evidencia, no emparejamiento difuso, porque esto decide a quién se le cobra.
  · **Valentín Ramírez Arango EXISTE pero sin cédula**: es el **titular de la ficha 112**
    (`alejaro90@hotmail.com`), y Clemente es miembro de esa misma ficha. Falta cargarle documento y
    fecha de nacimiento; el Excel le puso el de su hermano.
  · **Matías Restrepo es el único que de verdad no existe**: Elena Restrepo es la ficha 430
    (acudiente Daniela Caicedo), 5 años; el Excel dice que Matías tiene 4. Hay que crearlo como
    hermano dentro de esa ficha.
  · Y **Sara Salazar** sigue sin existir. Pista para preguntarle al club: Arianna (`1125814022`) y
    Gianna Salazar (`1125814023`) sí están, con documentos **consecutivos**, y Arianna está en la
    misma clase del sábado 8:00.
- ✅ **Maximiliano Pimienta: fusionado** (22-sep-2026). Tenía DOS fichas del mismo niño (doc
  1019911784, nac 26-ago-2015): la **166** (titular **Alex Pimienta**, el papá, con 28 facturas de
  Siigo) y la **485**, que creó el importador de academias el 25-ago-2026 con el correo y el celular
  de otra persona. Sobrevive la 166, por decisión de Laura.
  ⚠️ **La 485 NO estaba vacía, y por poco se borra con algo dentro**: tenía colgada la **clase 429**
  (`clases.cliente_id = 485`), la del 12-sep que este archivo ya perseguía por otros dos motivos
  (precio en $0 contra $105.000 de EasyCancha, y sin profesor). La reserva se hizo con el correo de
  la mamá y por eso cayó en la ficha duplicada. Se movió a la 166 **antes** de borrar; `miembro_id`
  se dejó en null porque no consta cuál de los dos tomó la clase. **Moraleja: contar referencias por
  `miembro_id` no basta — hay que contar también por `cliente_id`, y sobre las 16 columnas que
  apuntan a `clientes`/`cliente_miembros`, no sobre las que uno recuerda.**
  · El correo y el celular de la 485 eran de **Luisa Quimbayo, la mamá** (dato de Laura): quedó
    creada como **acudiente 151** de la ficha 166, para no perder el contacto.
  · Rastro en `audit_log` (`cliente.fusionar`) con la ficha vieja entera. `clientes`: 501 → 500.

### 🧮 El planeador del club cuenta MAL la ocupación, y nosotros no
Su panel cuenta **una fila de niño = media hora de profesor**, así que una clase de 4 le sale como 2
horas: el martes de Graciano marcaba **175% de ocupación** sobre 6 horas disponibles. Verificado
exacto (13 filas × 0,5 + 8 de colegio × 0,5 = las 10,5 h que muestra). Encima su total global (87,5 h)
no cuadra con la suma de sus días (40,5 h). Aquí **las horas son de CLASE y los niños se cuentan
aparte**: 52 clases · 58,5 h · 170 cupos. Hay una prueba que lo fija.

### Lo que el Excel NO trae, y hay que saberlo
**Cancha** (queda opcional, solo para reconocer el bloqueo de EasyCancha) · **cupo** · **nivel** ·
**periodo/semestre** · **plata**. Si algún día el club piensa en semestres o planes de pago, hoy no
hay dónde ponerlos.

### 🏓 Pádel (cargado el 24-sep-2026 · `scripts/import-planeador-padel.py`)
**17 clases · 31 niños (27 recreativa + 4 competencia) · 57 enlaces**, vigentes desde el 1-oct.
Profesores: Leo Ruíz, Juan Cruz y Victor Acosta. El Excel es UNA rejilla (fila = hora + profesor,
celda = nombres separados por salto de línea o varios espacios), sin documentos: todo lo que no dice
o dice mal va en listas explícitas del importador, con quién lo decidió.
- **Competencia son SOLO 4 niños** (lun y mié 5–6:30 p. m. con Leo: Agustín Pérez, Matías García,
  Emilio Olarte, Pedro Correa). Esa es la única clase de 90 min; todo lo demás, 60 (Laura).
- **🏫 Clase de COLEGIO — `clase_semanal.colegio`** (migración `20260924120000`): Montessori, martes
  3 p. m. con Juan. Es academia (sale en el cierre y cuenta para el pago) pero **no lleva niños**: al
  cerrarla solo se dice si se dictó. Un trigger (`inscripcion_clase_no_colegio`) rechaza inscribir
  niños en ella, y el planeador muestra el nombre del colegio en lugar del conteo.
  ✅ En TENIS **también entraron** (24-sep-2026): 6 clases de colegio que solo están en la REJILLA de
  cada profesor, no en BASE DE DATOS — el importador de tenis ahora las lee de ahí. Jorge (mar
  14:30 Montessori, mié 14:30 Monte Luna), Cristian (mar 13:30 Montessori, mié 13:30 Monte Luna) y
  Graciano (mar 14:00 Montessori, mié 14:30 Monte Luna).
  🕐 **TODA clase de colegio dura 1 HORA**, Monte Luna y Montessori, tenis y pádel (Laura,
  24-sep-2026; ella avisa si cambia). La rejilla del Excel decía 120 min para las dos de Cristian y
  30 para la de Graciano en Monte Luna: **estaba mal**, y se corrigieron a 60 (clases 100, 101 y 103,
  con rastro en `audit_log`). Los dos importadores fijan ahora `DURACION_COLEGIO = 60` para que un
  reimporte no lo deshaga.
  💰 **Se pagan con la regla de academia de CADA profesor**, no con una tarifa de colegio como el
  Montessori de Juan en pádel (Laura). Como la clase no tiene niños, no queda atada a ninguna
  academia y casa con la regla de academia "de todas": hoy Jorge, Cristian y Graciano → $0,
  cubierta por salario. Prueba en `tests/liquidacion-academia.test.ts`.
- Isaak Salgado va el jueves 4 p. m. con **Leo** (el Excel lo ponía también con Juan). "Valentino
  Gómez (Particular)" del lunes 5 p. m. es clase particular: no entra.
- Creados como hermanos: **Ana Barbera** (ficha 58, de Armando Barbera) y **Jhonatan Dulcey** (ficha
  37, de Jhon Dulcey; el Excel dice "Jhontan", se escribe Jhonatan — Laura). Emparejados a mano: Nicole→Nicol Bustamante, Julia Vélez Jiménez→Julia Vélez,
  Pedro Gómez Laserna→Pedro Gómez (ficha 412), Sofía Moreno→**Sophie** Moreno (hija de Pierre),
  Salvador Olarte→ficha 466.
- ✅ **Simón Mejía Cadavid (ficha 571) ya tiene sus datos REALES** (Laura, 24-sep-2026): TI
  1040877829, nacido 20-mar-2010. Acudiente **Faver Mejía, el papá** (CC 15440344, 3003192800,
  faver1000@gmail.com), que es también el celular y el correo de la ficha — así que **desde ahora sí
  le llegan los correos de confirmación del cierre**.
- ⚠️ **Salomón Agudelo (ficha 572) sigue PROVISIONAL a medias**: ya tiene acudiente real, **Felipe
  Agudelo, el papá** (3112133394, también celular de la ficha), pero **faltan su documento y su fecha
  de nacimiento** (Laura los pasará). Sin correo todavía. Al llegar, **corregir esa ficha, no crear
  otra**.
- 💰 **Victor Acosta: $60.000 por clase de academia** (regla 55, `academia`/`fijo_por_clase`, dictado
  por Laura el 24-sep-2026: "cada clase de la academia de 1 hora"). Hoy todas sus clases son de 1
  hora; la regla paga por clase, no por hora — si le dan una de 90 min, revisar.
- **Salvador Olarte Peláez (ficha 324) se FUSIONÓ en la 466** (24-sep, Laura: "elimina esta ficha").
  ⚠️ No estaba vacía: tenía **3 clases particulares de pádel con Leo** (4-ago, 1-sep y 22-sep, $110.000
  c/u) y 2 asistencias; se movieron a la 466 / miembro 474 ANTES de borrar. Su correo y celular
  (`susana.pelaez.mejia@gmail.com`, +573006022850, probablemente la mamá) quedaron solo en `audit_log`
  (`cliente.fusionar`): la 466 ya tiene de acudiente a Juan Olarte.
- Valentino Gómez tiene
  nacimiento **4-oct-2026** (futuro).
- 👤 **Quién sale en el planeador**: el docente del deporte que tenga clases **o** regla de pago de
  academia activa (24-sep-2026). Así sigue saliendo Yeison sin clases (tiene su regla en $0) y deja
  de salir **Joaquín Della Mea**, que dejó las academias (sus reglas 7 y 8 están apagadas). La regla
  se lee con el cliente admin porque `profesor_regla` guarda sueldos; solo sale el id. Si entra un
  profesor nuevo de academia y no aparece, es que le falta su regla de academia.
- 💰 **Pagos de pádel (dictados por Laura el 24-sep-2026)**:
  | Profesor | Recreativa | Competencia | Montessori |
  |---|---|---|---|
  | Leo | $90.000 por clase (regla 3) | **50% de lo facturado** en Siigo (regla 4); la clase en sí $0 con nombre (regla 56) | — |
  | Juan | $70.000 por clase (regla 30) | — (su 25% se APAGÓ, regla 31) | $70.000 (regla 57) |
  | Victor | $60.000 por clase (regla 55, sin academia = todas) | — | — |
  El 50% de competencia era 25% Leo + 25% Juan; ahora es todo de Leo, que es quien la dicta.
- 🎯 **Reglas de academia ATADAS A UNA ACADEMIA** (`profesor_regla.servicio_id` con concepto
  `academia`; migración `20260924140000`). Hacía falta porque la clase de competencia de Leo cobraba
  también los $90.000 de recreativa: la regla de academia no sabía de qué academia era la clase
  (`clases.academia_id` quedaba null en todo lo del planeador). Ahora:
  · `clase_abrir_del_planeador` **congela** `clases.academia_id` al abrir la clase: la academia si
    TODOS sus niños son de la misma; null si se mezclan (lunes 17:30 de Graciano) o no hay niños
    (Montessori). Congelado a propósito: mover un niño después no cambia cómo se pagó lo pasado.
  · `liquidacion.ts`: una regla de academia con servicio solo casa si la academia de la clase apunta
    a ese servicio; sin servicio = todas (así siguen las de tenis y la de Victor).
  · En la ficha del empleado, la regla de academia tiene **"¿Qué academia?"** (Todas / una). Al
    cambiar el concepto de una regla se limpia el servicio, para que no filtre heredado.
  · ⚠️ Orden: la de Montessori de Juan NO tiene academia, así que casa con cualquier clase de academia
    de Juan que no sea recreativa pura. Va DESPUÉS de la de recreativa (orden 3 vs 2). Si Juan dicta
    algún día competencia o una clase mixta, se le pagaría como "Montessori": revisar.
  · ⚠️ Las reglas pagan POR CLASE, no por hora: Montessori ($70.000 "la hora") y Victor ("clase de 1
    hora") están bien porque sus clases son de 60 min.
  · Prueba: `tests/liquidacion-academia.test.ts` (sin el arreglo, la competencia de Leo pagaba $90.000).
- ⚠️⚠️ **El importador de TENIS retiraba a todo el que no estuviera en su Excel** — con pádel cargado
  habría retirado a los 31 niños y borrado sus clases. Se limitó a tenis (clases, matrículas y
  enlaces) el mismo día. **Cada importador toca SOLO su deporte.**

### 🔄 Segunda carga de tenis: "HORARIOS ENTRENADORES.xlsx" (30-sep-2026 · `scripts/import-horarios-tenis.py`)
El club mandó un archivo nuevo, **con otro formato**: una pestaña por entrenador (Cristian, Graciano, Jorge,
Yeison), fila = hora, columna = día, celda = niños separados por coma. **No trae** duración, documento, fecha
de nacimiento ni pestaña de Sebastián ni colegios. Cruce completo en `docs/cruce-horarios-tenis-2026-09-30.md`.
- **Decisiones de Laura (30-sep):** "la información de profesores y clases es la que hay en el archivo nuevo;
  no debe aparecer nada de información vieja" → **Sebastián Niño se apagó entero** (9 clases, 7 niños de
  competencia retirados) y toda clase con niños que no esté en el archivo se apaga (`activa=false`, no se
  borra) · **colegios intactos** (no vienen en el archivo, siguen con su lógica) · duraciones: las que existen
  conservan la suya, **las nuevas 60 min** · **"(PERSONALIZADA)" no es academia** (Evelyn Montilla, no se
  carga) · las notas "no volvió" del Excel **se ignoran, manda la rejilla** · los niños que no existen se crean
  con **datos demo** y Laura le pide al club los datos.
- Yeison viernes: la rejilla dice 17:00 y la nota "5:30 PM A 6:30 PM". Se tomó la nota: **17:30, 60 min**.
- **Resultado (verificado):** 52 clases activas (46 con niños + 6 de colegio) · 119 matrículas activas ·
  184 enlaces · **0 niños sin día**. Se apagaron 13 clases (9 de Sebastián, Graciano mar/jue 17:30 y vie
  17:30, Cristian lun 15:00), se crearon 7 (Cristian mar 16:30 y 17:30; Yeison lun 18:30, mar 18:00, mié
  15:00, jue 18:00, vie 17:30), se retiraron 15 niños y entraron 25 (10 que ya existían + 15 demo).
- ⚠️ **15 niños DEMO** (miembros 594–608, fichas 578–590): sin documento ni fecha y con un acudiente
  "POR CONFIRMAR" (un menor exige acudiente por el check de `clientes`). Lista para el club en
  `docs/ninos-por-confirmar-tenis-2026-09-30.md` (+ `.xlsx`). Si alguno resulta ser un niño que ya existía,
  se fusiona (como Pimienta), no se duplica.
- ⚠️ **3 nombres NO cargados** por venir solo con el nombre de pila y haber varias personas así: "EMMA"
  (Cristian sáb 11:00), "LUCIANA" (Jorge mié 15:30), "JULIA" (Yeison mar/jue 18:00). Se agregan desde la
  clase cuando el club diga el apellido. No adivinar.
- El importador es **idempotente** (segunda corrida: 0 cambios) y lleva las listas explícitas `ALIAS`,
  `NO_CARGAR`, `PENDIENTE`, `HORA_CORREGIDA`, `DEMO_FAMILIAS`. Las celdas "APOYO A …" y "OFERTAR" no son clases.
- No hubo historial que proteger: el planeador arranca el 1-oct y **0 clases** habían nacido de él.
- `npm test` desde este equipo: `academias-render` y `liquidacion-academia` en verde (26); `cierre-planeador`
  no conecta (Postgres directo IPv6, ver handoff §1.5), no es de los datos.

### Estado y pendientes de academias
- ⏳ **PENDIENTE (desde el 30-sep-2026): completar los niños de tenis con datos demo, ambiguos e
  incompletos.** Laura le mandó al club `docs/ninos-por-confirmar-tenis-2026-09-30.xlsx` para que lo
  diligencien. Cuando vuelva lleno, en un solo paso: (1) reemplazar los datos demo de los **15 niños**
  (miembros 594–608, fichas 578–590: documento, fecha de nacimiento, EPS, RH y el acudiente real en lugar
  del "POR CONFIRMAR"; si alguno ya existía con otro nombre, **fusionar** la ficha demo con la real, no
  duplicar); (2) agregar a sus clases a las **3 ambiguas** ("EMMA" Cristian sáb 11:00 · "LUCIANA" Jorge
  mié 15:30 · "JULIA" Yeison mar/jue 18:00) cuando digan el apellido; (3) completar a **Simón Mosquera**
  (documento y fecha), **Esteban Giraldo** (fecha) y **Valentín Ramírez** (su propio documento). Conviene
  hacerlo con un script idempotente que lea ese Excel, simulacro primero, igual que los importadores.
- **Cargado (30-sep-2026, segunda carga)**: 52 clases activas (46 con niños + 6 de colegio) · 119
  matrículas · 184 enlaces. Sebastián Niño **ya no dicta** (apagado por el archivo nuevo); Yeison tiene 5
  clases. (La primera carga del 23-sep era 52 · 109 · 175.)
- ⚠️ **Sebastián Niño Mora es `coord_admin`, no profesor**, y dicta las 9 clases de competencia. Sale
  en los selectores porque `staff_docentes` entra por REGLAS DE PAGO activas, no por el rol.
- ⚠️ **Marlon Marín NO se cargó** (decisión de Laura, 22-sep-2026): tiene pestaña en el Excel pero
  vacía, y no existe en la plataforma. Si entra, hay que crearle **perfil, alias de EasyCancha Y
  reglas de pago** — las tres fallan en silencio y cada una por su lado.
- La programación cargada es la de la **semana del 14-sep-2026**, confirmada vigente por Laura.
- 🚫 **El cruce asistencia vs facturas de Siigo NO se va a hacer** (Laura, 24-sep-2026: "sería
  demasiado enredado"). El módulo de academias sirve para la **asistencia y la composición de los
  grupos** (quién va, cuántos niños, a qué clases), no para controlar cobros. No reproponerlo. (Además
  estaba bloqueado por conciliación: de 224 líneas de Academia Recreativa Tenis solo 36 tenían
  `cliente_id`.)
- ✅ **El cuello de botella (en agosto se registraron 2 clases de ~250) está resuelto**: ya no hay que
  registrar nada antes — `/cierre` deriva del planeador y la clase nace al cerrarla.
- ✅ Vacaciones: ya no hay que cargar fechas; el club oprime **Pausar academias** el día que salen.

⚠️⚠️ **Una escritura rechazada por RLS NO lanza error: no escribe y sigue de largo.** Es el mismo veneno que "leer devuelve 0 filas sin error", pero al revés y peor, porque se pierde un dato. Mordió el 4-sep-2026: al cerrar una clase de paquete, el descuento del saldo era un `update` directo a `paquetes_cliente`, cuya política de escritura solo cubre **SA/CA/recepción** — así que cuando cerraba el **coord. deportivo o un profesor (los que más cierran)** el saldo no bajaba y nadie se enteraba. Daniela Parra mostraba **8/8 disponibles con 2 clases ya dictadas**; correlación 100% con el rol de quien cerró (el único paquete correcto lo había cerrado el SA). **Ampliar la política no era la salida**: le daría al profesor la tabla entera (num_clases, descuentos, borrar) — una política de UPDATE **no puede limitar por columna**. Se resolvió con el RPC **`paquete_consumir(p_clase, p_delta)`** (SECURITY DEFINER; valida por dentro con el mismo criterio que cerrar: coordinación/recepción o el profesor dueño; toca solo el saldo y es atómico), y `cerrarClase`/`reabrirCierre` **sí miran el error**. Mismo patrón que `evento_atar_facturas`. **Regla: toda escritura que dependa de una tabla que el rol que ejecuta no puede escribir va por RPC, y SIEMPRE se mira el `error`.** La asistencia se blindó igual (su política sí cubre al profesor dueño, pero un rechazo dejaría la clase cerrada sin asistencia, que es lo que se liquida).

⏳ **Paquete VENCIDO** (4-sep-2026): el estado `vencido` estaba en el enum pero **nadie lo ponía nunca**, así que al pasar `vence_el` el paquete se seguía ofreciendo. Ahora hay **dos capas**: (1) el job de pg_cron **`paquetes_marcar_vencidos()`** (06:15 UTC = 1:15 a. m. Bogotá) marca `activo → vencido` por fecha, para que toda consulta que filtre `estado='activo'` quede bien sola; y (2) los sitios que OFRECEN paquetes (lista de clase nueva, modal del calendario y la validación del servidor en `materializarReserva`) exigen además **`vence_el >= hoy`**, porque entre que vence y corre el job habría una ventana. En `paquete_consumir`, **`vencido` y `anulado` son terminales**: cerrar una clase vieja ya no resucita un paquete muerto. Al agregar un sitio nuevo que ofrezca paquetes, filtrar por las DOS cosas.
⚠️ **Corolario**: al marcar vencidos apareció un hueco — `editarPaqueteCliente` cambiaba `vence_el` pero no el estado, así que extenderle la fecha a un vencido no lo revivía. Ahora esa acción **recalcula el estado** desde vigencia y saldo (sin saldo → agotado · fecha pasada → vencido · si no → activo; `anulado` nunca revive). Botón **"Extender vigencia"** (solo superadministrador, solo si está vencido y le queda saldo) en la fila del paquete de la ficha. **Regla: quien cambie `vence_el` tiene que recalcular `estado`, o el paquete queda vivo en la fecha y muerto en el estado.**

💰 **El precio del paquete es de CADA CLIENTE, no del catálogo** (30-sep-2026, pedido del club). El mismo
paquete (pádel · 8 clases · 1 persona) se cobra distinto según quién lo compra, así que con el precio en el
catálogo tocaba crear un paquete por precio y la lista se llenaba de repetidos (había 12, con profesor y
precio en el nombre; 2 eran el mismo paquete dos veces). **Decisiones de Laura:** el catálogo **no lleva
precio, ni sugerido** ("es muy variable y genera más errores") · al asignar, el precio arranca **vacío y es
obligatorio y > 0** (la acción rechaza vacío y cero con mensaje) · **se quitó el "Descuento %"** de la
asignación (con precio libre sobra; 0 de 15 asignaciones lo usaban) · corregir el precio después es **solo
del superadministrador**, con aviso en pantalla si el paquete ya tiene clases cerradas, porque la nómina lee
`precio ÷ num_clases` EN VIVO y un cambio mueve lo ya liquidado (queda en `audit_log`, `paquete.editar`,
con el precio anterior).
- Migración `20260930120000_paquete_precio_por_cliente`: `paquetes_cliente.precio` (integer, NOT NULL,
  DEFAULT 0), rellenado para los 15 asignados con el valor que heredaban del catálogo (verificado uno a uno
  por API: 880.000 / 1.199.989 / 720.000 / 1.800.000 / 1.161.600) → la nómina no se movió.
- **Leen el precio de la asignación**: `liquidacion.ts` (valor por clase de paquete), `/cierre/[id]`
  (valor que ve el profesor al cerrar) y la ficha del cliente. `valorPaquete()` y `precioFinal()` se
  borraron. `paquetes_catalogo.precio`, `paquetes_catalogo.descuento_pct` y `paquetes_cliente.descuento_pct`
  quedaron obsoletas sin borrar hasta el despliegue (borrarlas antes rompía `/paquetes` y la liquidación del
  código viejo). ✅ **Borradas en `20260930150000_paquetes_limpieza_precio`** (mismo día, tras el push):
  `paquetes_cliente.precio` quedó **sin default y con `check (precio > 0)` en la base** (verificado: un
  insert en 0 lo rechaza). 💡 La ventana entre migración y despliegue existió de verdad: en ese lapso nació
  UN paquete en $0 con el código viejo (id 43, una prueba de Laura, anulado, 0 clases); la migración le puso
  el precio del catálogo antes del check (`audit_log` `paquete.corregir_precio`) y después **se borró a
  pedido de Laura** (`paquete.eliminar_prueba`, con la fila entera en `before`). Regla que queda: **al
  aplicar una migración que cambia el esquema antes del despliegue, mirar qué escribió el código viejo en
  medio.**
- **Catálogo limpiado en la misma migración** (Laura, 30-sep): nombres solo con deporte + clases + personas
  ("Pádel 8 clases · 1 persona"; "personas" = cuántos alumnos van a la clase, sí es parte del paquete y va
  en el nombre, sin campo propio por ahora). El de 5 clases estaba como tenis con nombre de pádel → **pádel**.
  Los repetidos **16** ("8 Padel 1persona Leo", 2 clientes) y **19** ("8 Padel 2 personas", 0 clientes) se
  **desactivaron, no se borraron**, para que sus clientes conserven el nombre en la ficha. Quedan 10 activos.
  El selector de la ficha ya no repite "(8 clases)" si el nombre lo trae (`etiquetaCatalogo`).
- **Segundo paso (mismo día):** como el precio ya no depende del catálogo, los 2 clientes del repetido 16 se
  **movieron al 8** (migración `20260930130000`, con rastro en `audit_log` `paquete.catalogo.mover`); los
  repetidos 16 y 19 quedaron sin clientes, listos para **eliminar desde el módulo**. Regla: un catálogo
  repetido se resuelve moviendo sus asignaciones al bueno (mismo deporte, clases y personas), nunca borrando.
- **Eliminar del catálogo es SOLO superadministrador** (Laura, 30-sep) y solo si ningún cliente lo tiene,
  ni vencido ni anulado (la ficha muestra el nombre del catálogo). Si tiene clientes → inactivo.
- **Rediseño de `/paquetes`** (Laura, 30-sep): secciones **Pádel / Tenis** (y "Ambos deportes" solo si
  hay alguno sin deporte), **inactivos al final** en gris, borde punteado y candado; tarjetas estilo
  marcador (clases y personas en grande; las personas se leen del nombre con `personasDe`); formulario
  "Nuevo paquete" en tarjeta fija a la derecha. Pruebas: `tests/paquete-precio.test.tsx` y
  `tests/paquetes-render.test.tsx`.
- ⚠️ Dato visto de paso, no tocado: las asignaciones 17, 19 y 21 tienen `num_clases = 9` sobre el catálogo
  14 (hoy 8 clases): el catálogo se editó después de asignarlas. La asignación copia `num_clases` al nacer,
  así que no las afecta.

🗑️ **Eliminar una clase PENDIENTE — solo el superadministrador** (24-sep-2026, pedido de Laura).
Botón "Eliminar esta clase" dentro de `/cierre/[id]` (`eliminar-clase.tsx` → `eliminarClasePendiente`),
para cualquier tipo (particular, paquete, academia). Sirve para limpiar la cola de lo que nunca debió
estar ahí (las 3 academias de agosto del modelo viejo, una particular registrada por error).
- Solo si sigue **`programada`**: cerrada ya marcó asistencia, movió saldo y cuenta para la
  liquidación — eso se REABRE, no se borra. El paquete no pierde nada: el saldo baja al cerrar.
- ⚠️ Una clase del **planeador** (`clase_semanal_id`) NO se borra: la cola es derivada y el planeador
  la volvería a pedir al instante. Queda `cancelada` con motivo "Eliminada por el superadministrador".
- Rastro en `audit_log` (`clase.eliminar_pendiente`) con la fila entera. Si venía de una reserva de
  EasyCancha, esa reserva vuelve a salir sin registrar en `/clases`.
- Las opciones de asistencia dicen ahora **Asistió / No asistió / No asistió con excusa médica**
  (Laura); los valores guardados (`presente`/`ausente`/`excusa_medica`) no cambiaron.

**Cierre — dos puertas** (`cierre/actions.ts`, validadas en el SERVIDOR, no solo en la pantalla):
- **Piso**: no se puede cerrar una clase ANTES de que empiece (`fecha + hora_inicio`; las clases sin
  hora quedan disponibles todo su día). Sin esto se marcaba asistencia por la mañana de una clase de
  la tarde — asistencia inventada que además cuenta para la liquidación. La cola de `/cierre` también
  las esconde y la pantalla de detalle muestra un aviso en vez del formulario.
- **Techo**: pasadas **48 h** desde el inicio, solo el **superadministrador** puede registrar
  (`/cierre/vencidas` las lista).
  ⏱️ **Eran 24 h; pasó a 48 el 10-nov-2026** (pedido del club por Laura: a los profesores se les
  quedaba corto). Todo lo que en este archivo diga "24 h" sobre el cierre es de antes de esa fecha.
  · El plazo vive en UN sitio: **`PLAZO_CIERRE_HORAS`** de `src/lib/fecha.ts`, con `venceCierre()` y
    `cierreVencido()`. Antes el cálculo `+ 24 * 3600 * 1000` estaba copiado en **doce** sitios
    (acciones, cola de cierre, vencidas, liquidación y los dos dashboards) y cada pantalla traía su
    "24 h" escrito a mano; ahora los textos se arman con la constante.
  · ⚠️ **Es el MISMO plazo para tres cosas**, como ya estaba decidido: cerrar la clase, corregir valor
    y personas de una particular (`editarValorClase`) y cambiar el cobro (`cambiarCobroClase`). Las
    tres pasaron a 48 h juntas; Laura pidió solo el cierre y se le informó.
  · Se sigue contando desde que la clase EMPIEZA. Laura dijo "48 horas después de que se edite la
    clase"; se entendió "se dicte" y **ella lo confirmó el mismo día**: es desde que se dicta.
  · No hay candado en la base: el plazo solo lo hace cumplir la aplicación.
  · Consecuencia: una clase pasa a "vencida" (y a la bandeja del superadministrador) un día más tarde,
    así que las alertas de "clases sin cerrar" del dashboard y de la liquidación tardan 24 h más en salir.
  · Pruebas: `tests/instante-clase.test.ts` (+5, el cálculo) y `tests/academias-render.test.tsx`
    (+1: la acción con una clase de 30 h y otra de 50 h).

👤 **La ficha del cliente se busca por correo Y por CÉDULA** (15-sep-2026,
`src/lib/clientes-match.ts`). EasyCancha tenía a **Karent Coronado** como
`karentcoronadop@gmail.com` y su ficha del club como `karentcoronado@gmail.com` — **UNA LETRA**.
Como `materializarReserva` buscaba **solo por correo**, no la encontró, **creó una ficha nueva**
(550) y esa ficha no tenía paquetes: el modal dijo *"este cliente no tiene paquete activo"* y a
cafetería solo le quedó **"Particular"**. Resultado: una clase de PAQUETE cobrada como particular a
$150.000, y una Karent fantasma.
- **El dato para acertar ya venía en la reserva**: `userFoidNumber: "1128424694"`, la misma cédula
  de su ficha buena (554). Se miraba el correo y se ignoraba la cédula.
- `buscarClienteDeReserva()` la usan **los dos sitios** que buscaban por su cuenta:
  `prepararAsignacion` (lo que llena el selector de paquetes) y `materializarReserva` (lo que crea
  la clase). Una sola copia — el problema de las segundas copias ya mordió dos veces aquí.
- ⚠️ **El correo va PRIMERO a propósito.** Es lo que se usaba hasta ahora, así que mirarlo antes
  deja intacto todo lo que ya funcionaba; la cédula solo entra **cuando el correo no encuentra a
  nadie**, que es exactamente el caso que fallaba. Al revés se cambiaría el emparejamiento de casos
  hoy correctos, y esto decide **a quién se le cobra**.
- La ficha que sí se crea nace ya **con su cédula**, para que la próxima reserva de esa persona
  encuentre ESA ficha aunque el correo venga distinto otra vez.
- ⚠️ Se compara la cédula en crudo (solo dígitos). Si en la ficha quedó escrita con puntos no casa —
  pero ahí no se pierde nada: es el mismo resultado que antes.
- 🔧 **Arreglado a mano**: la clase 424 se movió a la ficha 554, atada al paquete #23 (saldo 8 → 7)
  y se fusionó la 550 (solo tenía esa clase y su titular). Con rastro en `audit_log`
  (`clase.mover_a_paquete`, `cliente.fusionar`).
- 🧹 **Limpieza de duplicados (15-sep-2026)**: había 17 nombres repetidos. Se fusionaron **8**, se
  dejaron **9** a la espera del club, y `clientes` pasó de 504 a **496**.
  ⚠️ **El nombre repetido NO basta para fusionar** — dos personas pueden llamarse igual. La
  evidencia que se usó es el **TELÉFONO normalizado** (últimos 10 dígitos) y/o el **correo idéntico**:
  · **8 con misma persona confirmada** — david de greiff (327→302), elias sotelo (54→423, además
    mismo correo), isabel duque (356→226), laura restrepo (352→387), lucas piedrahita (257→208),
    maximiliano velásquez (344→370), sofía serrano (276→411, mismo correo), tomás roldán (264→263).
    En cada par sobrevive la que tiene historia (cédula, facturas, inscripciones) y muere la vacía.
    **Las 8 que murieron estaban en CERO** (0 clases, 0 facturas, 0 inscripciones, 0 paquetes; solo
    su titular): se verificó una por una antes de borrar, incluidas las referencias por `miembro_id`.
    El correo y el teléfono de cada una quedaron en `audit_log` (`cliente.fusionar`) por si hacen falta.
  · **9 DUDOSOS, sin tocar**: andres zapata, daniel uribe, diego chalarca, enrique mateus, isaak
    ruiz, jorge moreno, laura restrepo (la 3ª ficha), manuel mejía y santiago correa. **Nada en
    común**: teléfonos y correos distintos. Dos señales de que pueden ser personas DISTINTAS —
    jorge moreno tiene un teléfono de **Chile** (+56) en una ficha y de Colombia en la otra, y
    andrés zapata tiene un correo que dice "agudelo". Hay que preguntarle al club, no adivinar.
  · 💡 Hallazgo suelto: la ficha 356 de isabel duque tenía **el teléfono metido en el campo cédula**
    (3116190917). Murió en la fusión, pero conviene saber que ese error existe.
- 🔁 **Los DOS sync de clientes hacen doble validación: correo Y cédula** (15-sep-2026, pedido de
  Laura). Antes los dos emparejaban **solo por correo**, así que quien ya estaba con otro correo
  entraba como ficha nueva — la fábrica de duplicados.
  ⚠️ **El botón de dentro de la app era el peor**: además de emparejar solo por correo, **NO GUARDABA
  LA CÉDULA** aunque EasyCancha la manda. O sea que cada ficha que creaba nacía sin la llave que
  ahora evita el duplicado, y sin la que atribuye las facturas de Siigo. Ya guarda
  `documento`, `tipo_documento` y `fecha_nacimiento`, como el script de consola.
  ⚠️ En el script (`sync-clientes-easycancha.mjs`) el `docsBD` YA existía, pero solo se usaba para no
  robarle el documento a otra ficha (`libre`): si la cédula estaba repetida, creaba la ficha igual y
  **sin documento**. Ahora se salta la creación. Los dos avisan cuántos omitieron por cédula, para
  que "no se agregó nadie" no se confunda con un fallo.
- ⚠️ **157 de 496 clientes (32%) no tenían cédula**, y son justo los que se pueden volver a duplicar:
  el emparejamiento se apoya en ella. Los nuevos ya nacen con la suya; para los viejos está
  **`npm run sync:documentos`** (simulacro por defecto, `-- --apply` para escribir).
  ✅ **APLICADO el 15-sep-2026**: 123 fichas actualizadas (105 documentos + 67 fechas de nacimiento),
  **106 facturas de Siigo enganchadas a su cliente por $17.164.032**, y los sin cédula bajaron de
  **157 (32%) a 52 (10,5%)**. Respaldo del estado anterior en `/tmp/cdaf-documentos-antes-*.json`.
  💡 **Los 27 "conflictos" NO son 27 problemas: 19 son NIÑOS.** La ficha tiene la cédula del niño
  (correcta) y EasyCancha devuelve la del **padre**, porque la cuenta de EasyCancha es de los papás.
  En esos NUESTRO dato es el bueno y no hay nada que corregir — medido por `fecha_nacimiento`: los 19
  tienen entre 3 y 17 años. Solo **8 son adultos** y necesitan revisión: 2 con el **teléfono metido en
  el campo cédula** (#115 Alex Ortiz, #129 Juan Trelles — ahí EasyCancha tiene razón), 4 dedazos de un
  dígito (#331, #353, #87, #116) y 2 con números sin parecido (#121, #122). Lista con el detalle en
  **`docs/cedulas-en-conflicto.md`**.
  ⚠️ Al leer el reporte del script, **no tomar "conflicto" como "error"**: en un club con academias de
  niños, el choque ficha-vs-EasyCancha es lo NORMAL y esperado.
- ✅ **RESUELTO (16-sep-2026): se puede cambiar una clase YA registrada de particular a paquete**
  (y al revés, y de un paquete a otro). Fila **"Cobro"** en el modal de `/clases`
  (`cobro-clase-form.tsx` → `prepararCobro` / `cambiarCobroClase`). Antes solo se arreglaba
  borrando la clase y volviéndola a crear.
  ⚠️⚠️ **Pero lo que de verdad falló fue la PANTALLA, no el dato.** Laura reportó que la clase de
  Karent del 12-sep "seguía apareciendo como clase individual": **ya estaba bien atada a su
  paquete #23** desde el arreglo del día anterior. El subtítulo decía `"Clase individual"` para
  TODAS las de `tipo = individual`, y dentro de ese tipo lo que separa paquete de particular es
  `paquete_cliente_id` — que no se pintaba en ningún sitio. O sea: **el dato correcto y la pantalla
  mintiendo**, que es peor que un dato malo, porque invita a "arreglar" lo que ya está bien. Ahora
  el subtítulo dice **"Clase de paquete" / "Clase particular" / "Clase de academia"**, el chip de la
  celda dice `Paq.`/`Part.`/`Acad.` (antes `Ind.` para las dos primeras) y el modal muestra **de qué
  paquete sale y cuánto le queda**.
  💡 Mismo veneno que este archivo ya documenta cuatro veces ("leer devuelve 0 filas sin error",
  "una escritura rechazada por RLS no lanza error", "un fallo del sistema y una clave mala se ven
  igual"): **dos situaciones que se arreglan distinto no pueden verse iguales.**
- 🩹 **Doble descuento en el paquete de Karent — error del arreglo manual, corregido el 16-sep-2026.**
  Al mover la clase 424 a su paquete se le bajó el saldo a mano (8 → 7), pero **la clase seguía
  `programada`**: el descuento lo hace `cerrarClase` → `paquete_consumir`, así que al cerrarla se le
  habría cobrado **DOS veces**. Se devolvió a `clases_consumidas = 0` (rastro en `audit_log`,
  `paquete.corregir_saldo`). Se comprobó contra los 11 paquetes reales que la invariante es
  `clases_consumidas == clases cerradas`: el 23 era el ÚNICO desviado. Hay una prueba que la fija
  para todos.
  ⚠️ **Regla: el saldo se mueve al CERRAR, nunca al registrar.** `cambiarCobroClase` solo lo toca si
  la clase está `realizada`; si está `programada` no toca nada y lo dice en pantalla
  ("se le descontará al paquete cuando se cierre la clase").
  ⚠️ **El ORDEN de los tres pasos no es intercambiable**: devolver al paquete viejo → mover la clase
  → descontar del nuevo. `paquete_consumir` lee el `paquete_cliente_id` que la clase tiene EN ESE
  MOMENTO, así que devolver DESPUÉS del update se lo devolvería al paquete equivocado. Mismo cuidado
  que en `corregirTurno`. Si el paso 3 falla, se revierte todo y se avisa.
  ⚠️ **Al pasar a paquete se limpia `valor_facturado`**: la liquidación lee
  `valor_facturado ?? valorDelPaquete` (liquidacion.ts), así que dejar el override puesto seguiría
  pagándole al profesor sobre el precio de particular.
  · Mismo techo de **24 h** que `editarValorClase`, con el mismo helper y a propósito: una sola regla
    que recordar. Pasado el plazo, solo el superadministrador.
  · Dato tranquilizador del caso Karent: el paquete vale **$149.999 por clase** y se había cobrado
    $150.000 como particular, así que el pago del profesor no cambió con la corrección.
  · Pruebas: `tests/cobro-clase.test.tsx` (10) — 6 de pantalla y 4 contra Postgres (las tres de
    movimiento de saldo se revierten; la cuarta audita los paquetes reales).
- ✅ **"Juan Cruz" ya existe** (16-sep-2026): perfil, alias de EasyCancha y sus 4 reglas de pago.
  Antes no estaba en ninguna de las dos tablas aunque la cancha dijera "Profesor Juan Cruz -
  Cancha 1", y por eso su clase salió sin profesor. **Al entrar un profesor nuevo hay que crearle
  perfil, alias Y reglas** — las tres cosas fallan en silencio y cada una por su lado.
  ⚠️ Le queda el **correo `test@gmail.com`**: no puede entrar a la plataforma hasta que Laura le
  cargue el real desde `/empleados/[id]/editar`.
  ✅ La clase 400 (7-sep, 9 a.m.) ya quedó asignada a Juan Cruz, por el selector del modal.
  ✅ **Su precio de $50.000 ES CORRECTO** aunque EasyCancha diga $130.000: fue un precio especial
  (Laura, 24-sep-2026). No "corregirlo". Y **las particulares anteriores al 15-sep ya las revisó el
  club y están bien**: no hace falta barrerlas.
- Pruebas: `tests/cliente-match.test.ts` (8), con el correo y la cédula reales del caso.

🏟️ **Un ALQUILER de cancha no se registra como clase** (15-sep-2026). En cafetería pulsaron
"Particular" sobre el alquiler de **Iván Darío Botero** (14-sep, 8 a. m.) y quedó de clase. Se
consultó esa reserva en la API y **EasyCancha la manda como alquiler sin ninguna ambigüedad**
(`courtName: "Cancha 2"`, `comments: null`, $70.000): **el error no fue de EasyCancha ni del selector
de profesor** —que solo se pinta en clases YA registradas— sino que el modal ofrecía
"A un paquete / Particular" sobre CUALQUIER reserva. **Se encontraron 5 alquileres convertidos en
clase** (420, 422, 427, 438, 443) y se borraron con rastro en `audit_log`.
- La regla vive en **`pareceClase()` de `easycancha/client.ts`**, con DOS señales en orden:
  (1) la cancha lleva profesor en el nombre — 670 de 1.354 reservas de ago–sep; (2) si viene pelada
  ("Cancha 2"), manda la **NOTA** de la reserva (`comments`) contra una lista de palabras medida
  sobre las notas reales: *clase · entrenador · profesor · profe · personalizada*.
- ⚠️⚠️ **La cancha pelada NO basta, y esto es lo que casi arruina el arreglo.** Se midió que las
  clases REALES también se reservan en cancha normal **y por el mismo monto** ($70.000, idéntico al
  alquiler): 331 Esteban, 392/436/444 Sebastián y 441 Victor. **Ni el nombre de la cancha ni el
  precio distinguen**; lo único que distingue es la nota. Filtrar por cancha habría bloqueado trabajo
  legítimo del club.
- ⚠️ **Se ESCONDE, no se bloquea.** Hay clases reales **sin nota** (la del 23-ago de Esteban venía en
  blanco), así que el modal muestra "Esto es un alquiler de cancha…" + el enlace **"Me consta que sí
  fue una clase, registrarla"**, que destapa los botones. Bloquear habría creado el fallo de siempre:
  trabajo real imposible y nadie entiende por qué.
- ⚠️ **La nota se USA para decidir pero NUNCA se muestra** en una reserva de cliente: ahí el club
  escribe datos privados ("PAGA LA PRIMERA SEMANA DE MAYO"). Se resuelve en el SERVIDOR y a la
  pantalla solo viaja el booleano `ec.pareceClase`. Sigue mostrándose el texto solo en los bloqueos.
- 💡 **La misma regla salvó dos clases de ser borradas**: de las 7 candidatas, **429** ("Clase
  personalizada con Mauricio o Salamanca") y **426** ("clase victor") SÍ eran clases. Verificado
  contra los 6 casos que la dueña confirmó a mano: **6 de 6**. Pruebas en
  `tests/reserva-vs-clase.test.ts` (24), con las reservas y notas reales.
- ✅ **La clase 429 se ELIMINÓ el 23-sep-2026**: Laura confirmó que **era un alquiler**, pese a la
  nota "Clase personalizada con Mauricio o Salamanca". Lo borró ella con el botón nuevo de
  `/cierre/[id]` (motivo "Es un alquiler de cancha"). Con eso se cierran su precio en $0 y su falta de
  profesor. La reserva vuelve a salir sin registrar en `/clases` y, por la nota, el modal la sigue
  ofreciendo como clase: **no volver a registrarla**. Ese día también borró las 3 academias viejas
  de agosto (338, 339, 357).

🎾 **Asignar el profesor a una clase que llegó SIN profesor** (15-sep-2026, migración 0089).
El club crea reservas en EasyCancha sin profesor —el profe es nuevo y allá todavía no existe, o
simplemente se les olvida— y al materializarlas la clase entra con `profesor_id = null`. **El daño
es invisible**: `liquidacion.ts` salta esas clases (`if (!c.profesor_id) continue`), así que la
clase se dictó, se cobró y no se le pagó a nadie, sin un solo error por ningún lado. Medido al
construirlo: **12 clases así, del 7 al 14 de septiembre**, ninguna cerrada todavía.
- La fila "Profesor" del modal de `/clases` cambia el guión por un **select**
  (`profesor-clase-form.tsx` → `asignarProfesorClase`), mismo patrón que `ValorClaseForm`.
  **No hubo que tocar `/cierre` ni `liquidacion.ts`**: los dos ya leen `clases.profesor_id`, así que
  con el profesor puesto la clase le entra sola a su liquidación.
- ⚠️ **Solo aparece si la clase NO tiene profesor.** Esto REPARA una omisión, no reasigna: poner a
  alguien donde no había nadie solo puede SUMARLE una clase a su liquidación, nunca quitársela a
  otro. Cambiar un profesor ya puesto movería plata de una persona a otra y es una decisión distinta
  que hoy no existe. La acción lo revalida en el servidor y el `update` lleva `.is("profesor_id",
  null)` por si dos personas lo asignan a la vez.
- ⚠️ **NO lleva el techo de 24 h de `editarValorClase`, a propósito.** Estas clases se descubren
  justamente tarde (la del 12-sep apareció el 15): un plazo de 24 h dejaría sin arreglo exactamente
  los casos que motivaron esto. El rastro queda en `audit_log` (`clase.asignar_profesor`).
- 🆕 **`profiles.deportes`** (`deporte[]`, migración 0089) — no existía NADA que dijera si un
  profesor es de tenis o de pádel, y sin eso no se puede ofrecer "los de pádel para una clase de
  pádel". Se marca en `/empleados/[id]/editar` y lo blinda el trigger `profiles_blindar_rol` (junto
  con `role`/`activo`/`marca_turno`): si no, un profesor podría quitárselo desde "Mi perfil" y
  desaparecer del selector de su propia cancha. Verificado con prueba revertida: el profesor queda
  bloqueado al cambiarse el deporte y sigue pudiendo editar sus otros datos.
- ⚠️ **El que no tiene deporte marcado SE MUESTRA, en un grupo "Sin deporte asignado"** — no se
  esconde. Filtrar estricto habría dejado fuera del selector justo al **profesor nuevo**, que es uno
  de los dos casos que se querían resolver. Medido: de los 8 docentes activos, **Victor Acosta y
  Yeison Bedoya no tienen ni una clase dictada**. Por eso también se descartó *deducir el deporte
  del historial*: a ellos dos los habría dejado invisibles.
- Los otros 6 sí se pre-llenaron desde su historial real, que salió **inequívoco** (ninguno ha
  dictado los dos deportes): Cristian 34 tenis · Esteban 42 tenis · Jorge 2 tenis · Sebastián 4
  tenis · Leo 65 pádel · Joaquín 4 pádel. Fue un `update` de datos, no migración, porque el campo se
  edita desde la ficha del empleado.
- ⚠️ Las casillas van con **`formData.getAll("deportes")`** y NO por el esquema de zod:
  `Object.fromEntries(formData)` se queda solo con la última marcada. Mismo patrón que los arreglos
  paralelos de los horarios de academia.
- ⚠️ Agregar `deportes` a la salida de `staff_docentes` obligó a **DROP + CREATE** (cambia el tipo de
  retorno). `StaffDocente` va aparte de `StaffMiembro` porque `staff_directorio` NO trae deportes.
- Pruebas: `tests/profesor-clase.test.tsx` (13). ⚠️ Montan **`ProfesorClaseForm` suelto y no
  `EventoDetalle`**: el modal usa `DialogTitle` de Base UI, que exige el contexto del diálogo y
  revienta con `renderToStaticMarkup` — ya documentado arriba con la foto de turno.

⚠️ **Una prueba no puede depender de un estado que el club mueve por su cuenta** (15-sep-2026,
tercera vez que muerde lo mismo). `tests/turnos-marcar.test.ts` usaba a **Dairon** porque "nunca
marca turno"… y el club lo dio de baja. Como `turno_marcar` exige `activo and marca_turno` y la
prueba solo prendía `marca_turno`, **cayeron 13 pruebas de golpe** con "Tu cuenta no registra
turnos", un mensaje que no tiene nada que ver con lo que se probaba. `habilitar()` ahora fuerza
también `activo` dentro de la transacción que se revierte. Ojo al diagnosticar: se confirmó que era
previo guardando los cambios propios con `git stash` y volviendo a correr — fallaban igual.

👥 **Personas y valor de la clase particular, desde el calendario** (15-sep-2026, pedido de la DUEÑA
en video). El club **cobra por persona**: 1 persona $130.000, 2 personas $150.000. Cafetería
(**Camila Arboleda, rol `recepcion`**) es quien registra la clase desde `/clases`, pero **no tiene
acceso a `/cierre`** (`cierre_clase` = N para recepción), que era el ÚNICO sitio donde existía
"¿cuántas personas tomaron la clase?" → le tocaba a la dueña al cerrar, una por una. Sus palabras:
*"no les da para poner que son 2 personas… al que le toca poner que son 2 personas es a mí cuando yo
cierro la clase"*.
- Al **registrar** la reserva (`asignar-paquete.tsx` → `materializarReserva`) hay ahora **Personas**
  junto a **Precio**, y al **corregir** después (`ValorClaseForm` → `editarValorClase`) se editan
  **los dos juntos**. Juntos y no en dos botones a propósito: en el club son la MISMA corrección
  ("vinieron 2, entonces son $150.000"), y separarlos invita a cambiar uno y olvidar el otro.
- **No hubo que tocar `/cierre` ni `liquidacion.ts`**: `/cierre` ya pre-llenaba con
  `clase.num_asistentes ?? 1` y la liquidación ya lee `num_asistentes` para el escalón
  (`nPersonas` → `valorEscalon`, método `escalonado_asistentes`) y `valor_facturado ?? precio` para
  los porcentajes. Lo que faltaba era **quién podía escribirlo**, no el cálculo.
- ⚠️ **El precio ya NO arranca en "0"**: se pre-llena con el `totalAmount` de EasyCancha (el "Monto"
  que el modal ya mostraba de solo lectura). Arrancando en cero, registrar sin escribir nada dejaba
  la clase en **$0** y, con una regla `pct_facturado`, el profesor cobraba $0 — en silencio. Ahora la
  cifra está a la vista para CORREGIRLA de 130.000 a 150.000, que es literalmente lo que pidió.
  ⚠️ Ojo: el monto de EasyCancha es la tarifa de la RESERVA, no la verdad del cobro. Es un punto de
  partida, no un dato firme.
- `num_asistentes` se recorta a **[1, 20]** en el servidor; fuera de rango se guarda null y todo cae
  a 1, que es el comportamiento que ya había.
- ⚠️ El pre-llenado del precio **no tiene prueba de render**: el formulario de `MaterializarReserva`
  solo se pinta tras pulsar "Particular", así que el estado inicial nunca llega al HTML de
  `renderToStaticMarkup`. Lo cubierto es el guardia del servidor. Pruebas en
  `tests/profesor-clase.test.tsx`.
- 👥 **Acompañantes obligatorios (3-oct-2026, pedido de Laura):** la clase de Simón Mosquera del
  2-oct estaba para 1 y la tomaron 3. Ahora, con más de 1 persona, aparecen casillas con el nombre
  de cada acompañante en el cierre (`CierreForm`, **obligatorias**) y en `ValorClaseForm` del
  calendario, donde son **opcionales mientras la clase está pendiente** (recepción ve que llegaron
  3 pero no sabe quiénes; el profesor los completa al cerrar) y **obligatorias si ya está cerrada**
  (no queda otro cierre que los pida). Lo escrito en el calendario sale pre-llenado en el cierre.
  Se guardan en
  `clases.asistentes_no_registrados` (un nombre por línea; la columna de los "no inscritos" de
  academia, sin uso en la particular) → **sin migración**. Lógica en `src/lib/acompanantes.ts`,
  casillas en `src/components/acompanantes-campos.tsx`, se ven en el modal de `/clases`
  ("Acompañantes"). Texto libre y no buscador: el profesor no lee `clientes`. **No cambian** el
  cobro (todo al titular), la liquidación ni el correo. ⚠️ Los acompañantes **no tienen ficha ni
  consentimiento**: el nombre deja constancia, no los cubre. Al **registrar** la reserva no se
  piden (la clase aún no pasa); si ya trae 2+ personas, el cierre los exige. En "no se dictó" y
  no-show no se tocan. Pruebas en `tests/acompanantes.test.tsx`.

💰 **Corregir el valor de una clase particular** (ago-2026, `editarValorClase` en clases/actions.ts +
`valor-clase-form.tsx`). Se edita desde el **modal de `/clases`**, NO desde `/cierre`: recepción es
quien teclea el precio al registrar la clase y **no tiene acceso a `/cierre`** (`cierre_clase` = N),
así que ponerlo allá habría dejado a quien comete el error sin forma de arreglarlo.
- Escribe **`clases.valor_facturado`**, que ya existía (migración 0015) como **override** y que
  **nadie escribía nunca**: `/cierre` y `liquidacion.ts` ya leen `valor_facturado ?? precio`, así que
  no hubo que tocarlos. `precio` se conserva con lo tecleado al crear → queda el rastro de la
  corrección (y el `audit_log` guarda before/after).
- **Solo particulares** (`tipo = individual` y sin `paquete_cliente_id`): las de paquete derivan su
  valor del paquete y la academia no tiene valor por clase (ver `LineaLiq.valorFacturado = null`).
- **Mismo techo de 24 h que el cierre**, con el mismo helper `instanteClase()`, a propósito: una sola
  regla que recordar ("24 h desde que empezó") en vez de dos parecidas. ⚠️ La primera versión ató el
  permiso al estado `programada`, y **medido sobre las 13 particulares reales eso no servía**: se
  registran y cierran en **10–60 segundos** (13 de 13 ya cerradas), o sea que recepción nunca habría
  alcanzado a corregir nada y todo habría caído en el SA.
- ⚠️ **No hay tabla de liquidación** (se calcula al vuelo), así que NO se puede saber por código si
  una quincena ya se pagó. El plazo de 24 h es el sustituto de ese candado: si algún día se persiste
  la liquidación, el guardia correcto pasa a ser "¿el periodo ya se liquidó?".

## 👤 Perfil y acceso a la plataforma (migración 0060, jul-2026)
**Dos sitios distintos a propósito**: `/perfil` = "mis datos" (cualquier rol) · `/empleados/[id]` =
"administrar al equipo" (solo SA). Mezclarlos habría hecho imposible darle perfil a la coordinadora
administrativa sin darle también la creación de usuarios.
- **`/perfil`**: nombre, teléfono, foto, correo y contraseña propios. Se entra por el avatar del
  encabezado (antes no era clickeable). El rol se muestra pero NO se edita.
- **Crear usuarios ya existía** en `/empleados/nuevo` (Admin API: correo + clave + rol + contrato).
  Lo que faltaba era administrarlos después.
- ⚠️ **`activo = false` NO bloqueaba el ingreso.** Solo escondía a la persona de los selectores; el
  middleware únicamente preguntaba "¿tiene sesión?". Un empleado despedido seguía entrando con su
  clave. Ahora `requireProfile` (que corre en toda pantalla vía `(app)/layout.tsx`) le cierra la
  sesión y lo manda a `/login?bloqueado=1`, y `cambiarAccesoEmpleado` **toca dos sitios**:
  `profiles.activo` (lo que consulta la app) **y** `ban_duration` en Auth (invalida el token de
  refresco, para que la sesión ya abierta tampoco se renueve). Con solo lo primero seguiría navegando
  hasta cerrar el navegador; con solo lo segundo la app no sabría por qué no entra.
- **Trigger `profiles_blindar_rol`**: la política nueva `profiles_update_self` era imprescindible
  (antes solo el SA escribía en `profiles`, así que un profesor no habría podido ni guardar su nombre)
  pero abrirla sin candado dejaba que cualquiera se ascendiera a `superadmin` editando su perfil. El
  trigger prohíbe cambiar `role`/`activo` salvo al SA. Va en trigger y no en la política porque
  comparar contra el valor viejo obligaría a leer `profiles` dentro de su propia RLS (recursión).
  `auth.uid() is null` (service_role) pasa: ese camino ya validó el rol en la server action.
  Verificado con prueba revertida: bloquea ascenso, autobaja y autoreadmisión; deja pasar el nombre.
- **Guardas de "no te dispares al pie"**: el SA no puede cambiarse el rol ni quitarse el acceso a sí
  mismo (hoy es el único, se quedaría fuera para siempre).
- **Foto**: `profiles.avatar_path` (la RUTA, no la URL) + bucket **`avatares` PÚBLICO**, único público
  del proyecto. Es a propósito: el avatar se pinta en el encabezado de todas las pantallas y una URL
  firmada habría que renovarla en cada carga. Escritura restringida a la carpeta propia
  (`<uid>/…`). `next.config.ts` declara el dominio de Supabase para `next/image`. Ojo: al borrar una
  foto el CDN puede seguir sirviéndola unos minutos (comprobado), pero da igual porque la app deja de
  referenciarla y cada foto nueva estrena ruta con timestamp.
- **El correo propio se cambia pidiendo la contraseña actual y aplica de una vez**, sin enlace de
  confirmación al correo nuevo (lo estándar), porque los correos de Auth los manda Supabase y su
  remitente por defecto tiene tope de ~2/hora. Cuando se apunte el SMTP de Supabase a Resend
  (dominio ya verificado), el punto a cambiar es `cambiarMiCorreo` en `perfil/actions.ts`.
- **Recuperar contraseña = el SA la asigna** desde la ficha del empleado. No hay "olvidé mi
  contraseña" en el login por lo mismo del correo.
- ⚠️⚠️ **El login decía "Correo o contraseña incorrectos" ante CUALQUIER fallo** — incluido "la base
  de datos no responde". El **14-sep-2026** Supabase **pausó el proyecto por facturas sin pagar**
  (`status: INACTIVE`, y el host ni siquiera resuelve en DNS: `getaddrinfo ENOTFOUND
  rxkfgbxdxhrirsscvfwe.supabase.co`), y la pantalla acusó a Laura de escribir mal la clave: estuvo
  reintentando y dudando de su contraseña mientras el problema era una factura. **La web de Vercel
  respondía 200** — se cae la base, no el sitio, y desde fuera las dos cosas se ven igual.
  Ahora el mensaje sale de **`mensajeLogin()` en `src/lib/auth/mensajes.ts`**, que separa cuatro
  casos por el `status`/`code` del `AuthError`: sin `status` (nunca hubo respuesta) o 5xx = **problema
  del sistema**, 429 = demasiados intentos, `user_banned` = **cuenta dada de baja** (¡`cambiarAccesoEmpleado`
  banea en Auth, y el baneo se rechaza ANTES de mirar el perfil — al despedido le decía que su clave
  estaba mal!), y solo el resto = clave mala. La lectura de `profiles` que sigue **también mira su
  `error`**: sin eso, con la base caída `perfil` salía null y respondía "esta cuenta ya no tiene
  acceso", que es inventar. Pruebas en `tests/login-mensajes.test.ts`.
  💡 **Regla**: un fallo del sistema y una clave mala se arreglan de formas distintas, así que no
  pueden verse igual. Mismo veneno que ya documenta este archivo tres veces ("leer devuelve 0 filas
  sin error", "una escritura rechazada por RLS no lanza error"), pero de cara al usuario.
  ⚠️ **La causa fue el plan `free` + facturas sin pagar**: restaurar estaba BLOQUEADO hasta saldarlas
  (`PaymentRequiredException`). Laura pagó y **subió Supabase y Vercel a Pro el 14-sep-2026**, así que
  el proyecto ya no se pausa por inactividad. Verificado tras reactivar: `plan: "pro"`,
  `ACTIVE_HEALTHY`, y **9 respaldos diarios** con 7 días de retención (antes la lista salía vacía).
  ⚠️ **`pitr_enabled` sigue en `false`**: Pro trae respaldo DIARIO, no recuperación al minuto — si un
  día se borra algo por error, se puede perder hasta un día de trabajo. El PITR es un añadido que se
  paga aparte; decisión pendiente, no un olvido.
  💡 **Restaurar da un susto que conviene conocer**: el proyecto pasa por `COMING_UP` con la base
  **VACÍA** (0 tablas, 0 usuarios, 9,5 MB) antes de entrar en `RESTORING` y reponer los datos. Vacío
  NO es pérdida: hay que esperar a `ACTIVE_HEALTHY`. **No correr migraciones ni escribir nada durante
  la ventana.** Tardó ~10 min y volvió todo (501 clientes, 5.348 facturas, 100 niños, 42 turnos, y
  las 4 tareas de pg_cron activas).
- ✅ **Los profesores YA ENTRAN y ya cierran sus clases** (medido el 22-sep-2026). Todos tienen su
  correo real; no queda ni un placeholder `vena.digital.2207+profe.…` ni el `test@gmail.com` de Juan
  Cruz. Últimos ingresos: Graciano 22-sep · Jorge 16-sep · Juan Cruz 16-sep · Yeison 15-sep ·
  Sebastián 11-ago · Cristian 4-ago. **Los 4 que dictan academia pueden cerrar**, que es lo que
  sostiene el cierre derivado del planeador.

## ⏱️ Turnos del personal (en construcción · bloque 1 hecho el 26-ago-2026)
Registro de entrada y salida por horas para quien se paga así: **Camila Arboleda** (cafetería, figura
como recepción), **Juan Fernando Gaviria** (coord. admin), **Santiago Montoya** (recepción) y
**Carlos Florez** (vigilante, empleado directo del club). **Los profesores NO marcan** (decisión de Laura).

**Reglas del cálculo** (acordadas con Laura el 25-ago-2026, verificadas contra la norma vigente):
- Semana **lunes a domingo**; máximo **42 h** (Ley 2101 de 2021, desde el 15-jul-2026). Jornada de
  **7 h trabajadas + 1 de almuerzo**, que NO es tiempo trabajado y se marca aparte.
- **Diurna 6:00–18:59 · nocturna 19:00–5:59** (Ley 2466 de 2025 corrió la noche de las 9 a las 7 p.m.).
  ⚠️ Arranca a las **6**, no a las 7 que dictó Laura: el club abre a las 7, pero la ley dice 6 y el día
  que alguien abra a las 6:30 esa media hora tiene que salir bien.
- Una hora es **extra** si pasa de 7 h en el día, de 42 en la semana, **o** cae fuera de la ventana de
  operación (después de las 9 p.m. o antes de las 6 a.m.).
  💡 La regla de las 9 p.m. la pidió Laura y **casi nunca cambia nada**: con jornada de 7 h, el turno
  de la tarde (1–9 p.m.) llega a las 9 p.m. con sus 7 horas justas, así que las dos reglas dicen lo
  mismo. Solo agrega plata cuando alguien entra tarde por un evento y se queda pasadas las 9 habiendo
  trabajado menos de 7 h. Se propuso quitarla y Laura dijo que no; **queda**.
  ⚠️ La objeción que se le hizo (que arruinaría a un vigilante nocturno) **no aplica**: Carlos no es
  nocturno, entra a las 9 a.m. y cierra el club a las 9 p.m. El día que entre alguien con turno de
  noche de verdad, la hora de corte es un parámetro en un solo sitio del SQL.
- **Domingos y los 18 festivos** llevan recargo dominical (90% desde jul-2026) y los recargos se
  acumulan si además es de noche.
- ⚠️ **Carlos hace 12 h diarias** = 11 trabajadas = 4 extras al día. Seis días son ~66 h contra un tope
  de 42, y 24 h extra semanales contra un tope legal de 12. **El reporte lo va a marcar en rojo todas
  las semanas y está bien que lo haga.**
  ✅ **Carlos (Carlos Florez, rol `seguridad`) es EMPLEADO DIRECTO del club, no de una empresa de
  vigilancia** (Laura, 24-sep-2026). O sea que **las horas extra y los recargos los debe el club** y el
  reporte de `/horas` es la base para pagárselos. Medido del 24-ago al 24-sep (22 turnos): la semana del
  31-ago hizo 56,9 h con **24,8 h extra** (más del doble del tope legal de 12 semanales); las demás,
  entre 4,8 y 8,6 h extra. Aún no ha marcado ningún domingo.
- 🧮 **Hacia las 42 h solo suman las horas ORDINARIAS** (10-nov-2026, migración
  `20261110100000_turnos_horas_semana_ordinarias`; decisión de Laura al documentar el módulo para otro
  cliente). Hasta ese día el contador de la semana numeraba TODOS los minutos, también los que ya eran
  extra por el día: la misma hora se pagaba como extra y además gastaba cupo de las 42. Con 8 h diarias
  de lunes a sábado daba 37 ordinarias + 11 extra (ahora 42 + 6); con las 11 h del vigilante, 28 + 38
  (ahora 42 + 24, que es lo que este mismo archivo decía que debía dar: las cifras de arriba —"24,8 h
  extra" la semana del 31-ago— son del conteo viejo y hoy esa semana da 14,9).
  · Ahora son dos pasos: extra por el DÍA (más de 7 h, después de las 9 p.m. o antes de las 6 a.m.) y,
    de lo que quedó ordinario, extra por la SEMANA al pasar del minuto 2.520. `n_semana_ord` es una suma
    acumulada, no un `row_number()`.
  · ⚠️ **Aplica HACIA ATRÁS** (Laura escogió "todo" frente a empezar el 2 o el 16-nov): la función calcula
    al vuelo, así que agosto–octubre muestran menos extras que cuando se consultaron. Medido antes de
    aplicar sobre 219 turnos: **142 h extra menos entre 5 personas** (Camila 44,1 · Carlos 45,6 ·
    Santiago 30,0 · Juan Fernando 14,0 · María Paulina 8,2); de la semana del 28-sep en adelante, unas
    87 h. Los totales trabajados no cambian. Un Excel descargado antes del 10-nov no cuadra con la pantalla.
  · No se contó "solo al final de la semana": un lunes de 10 h en una semana de 42 daría 0 extras, y la
    ley pone los dos topes (8 h día y 42 semana, art. 161 CST).
  · La prueba "pedir medio periodo no reinicia el contador" cambió de ejemplo: el viejo (viernes "con
    44 h encima") solo era cierto con el doble conteo. Tres pruebas nuevas en `turnos-horas.test.ts` (19).
  · 📄 La documentación del módulo para replicarlo está FUERA del repo, en la carpeta padre:
    `Documentacion - Marcacion de turnos y reporte de horas.md`.
- 🔒 **Un turno olvidado YA NO se cierra al día siguiente** (10-nov-2026, migración
  `20261110110000_turno_no_cerrar_otro_dia`; decisión de Laura). "Un turno abierto aporta cero" solo
  protegía mientras siguiera abierto: quien olvidaba cerrar encontraba al otro día "Estás en turno" y
  "Cerrar turno", y dejaba un turno de 24 h o más que entraba COMPLETO al reporte (medido: 11 de 219
  turnos pasaban de 14 h; el más largo, 480 h).
  · **Cada turno pertenece a la JORNADA en que se abrió, y la jornada se corta a las 4 a. m.**, no a
    medianoche, para que un evento que se pase de las 12 sí se pueda cerrar (Santiago cerró a las 12:10
    a. m. el 17-oct). El corte lo escogió el agente como valor seguro y se le informó a Laura: no lo
    dictó ella. Si el club pide otro, es un número en tres sitios (abajo).
  · Solo se cierra (o se le marca almuerzo a) el turno de la jornada de HOY. El viejo queda abierto, en
    cero y en rojo en `/horas`, y lo corrige el superadministrador. La base responde "Tu turno del
    DD/MM/AAAA quedó sin cerrar…" en vez de "No tienes un turno abierto": se arreglan distinto.
  · **La persona no queda trancada**: inicia el de hoy aunque tenga uno viejo abierto. Por eso
    `turno_abierto_uidx` pasó de "uno abierto por persona" a **"uno por persona y jornada"**.
  · ⚠️ **Ya puede haber DOS turnos abiertos de la misma persona.** `/turnos` dejó de usar
    `maybeSingle()` (con dos filas da error y la pantalla diría "sin turno") y `quiosco_estado` filtra
    por la jornada de hoy (si no, la persona saldría dos veces en la lista). Cualquier consulta nueva
    que busque "el turno abierto" tiene que filtrar por jornada.
  · «Mi turno» avisa: "Tu turno del lunes 9 de noviembre quedó sin cerrar… avísale al administrador a
    qué hora saliste". El quiósco NO avisa (muestra "Sin turno" y deja entrar): no se le agregó columna
    a `quiosco_estado` para no hacer DROP + CREATE.
  · ⚠️ El corte está en TRES sitios: `private.turno_jornada`, la expresión del índice (misma migración)
    y `CORTE_JORNADA_HORAS` de `src/lib/turnos.ts` (de ahí salen `jornadaDe` y `hoyTurnos`, que ahora es
    la jornada y no el día calendario: "en curso" dura hasta las 3:59 a. m.). Una prueba compara base y
    app. El índice NO usa la función a propósito: se ejecutaría con los permisos de quien inserta, y
    las pruebas de render siembran turnos con service_role.
  · No se tocaron los turnos que ya quedaron cerrados con horas de más (pendiente 20).
  · Pruebas: 5 nuevas en `turnos-marcar.test.ts` (43) y 1 en `turnos-render.test.tsx` (12).

**Cómo se marca**: dos puertas, **una sola implementación** (`private.turno_marcar`) — el celular de
cada quien (`turno_marcar`) y el PC de recepción (`quiosco_marcar`, con PIN de 4 dígitos). Foto de la
cara al entrar **y** al salir; sin foto no se marca. Cuatro marcaciones al día: entrada, salida a
almorzar, regreso y salida.
- 🔒 **La hora la pone el servidor, SIEMPRE.** Las tablas no tienen permiso de escritura para nadie;
  se escribe solo por funciones SECURITY DEFINER que estampan `now()`. Si la hora viniera del
  formulario, bastaría con atrasarle el reloj al celular. Todo se guarda en **minutos redondos**, que
  normaliza un trigger (no un CHECK: `date_trunc` sobre timestamptz es STABLE y Postgres no lo acepta
  en un CHECK).
- ⚠️ **Cerrar el turno con el almuerzo abierto está BLOQUEADO a propósito.** Las dos salidas posibles
  están mal: contar la pausa en cero le paga el almuerzo, y estirarla hasta el final del turno le quita
  horas trabajadas. Mejor exigir el dato con la persona ahí parada.
- ⚠️ **`quiosco_marcar` devuelve un ESTADO, no lanza excepción con el PIN malo**, y no es capricho: una
  excepción revierte la transacción y con ella el `update` que suma el intento fallido, así que el
  bloqueo a los 5 intentos nunca se activaría.
- Un turno **abierto aporta CERO horas**: no se inventa la hora de salida. Sale en rojo y lo corrige el
  superadministrador (`turno_ajustar`, `turno_crear_manual`, `turno_eliminar`, `turno_pausa_fijar`),
  siempre con motivo obligatorio y rastro en `audit_log`.

👀 **El coordinador administrativo VE el reporte, pero no corrige** (9-sep-2026, migración 0088).
`turnos_reporte` pasa a **L** para `coord_admin` y las políticas `turno_select`, `turno_pausa_select` y
`turnos_obj_select` (las fotos, que Laura decidió que también viera) admiten ahora superadmin **o**
coord. administrativo. Corregir no se movió: las cinco funciones de corrección siguen pasando por
`private.turno_exige_sa()`.
- **Quién corrige vive en `PUEDE_CORREGIR_TURNO` (src/lib/turnos.ts)**, no en la matriz: es regla de
  DENTRO del módulo, como `PUEDE_REABRIR_EVENTO`. De ahí beben la server action y el gateo de los
  botones — una sola lista para las dos capas, que es lo que evita esconder el botón y olvidar la
  acción (o al revés).
- ⚠️ **Consecuencia conocida y aceptada: Juan Fernando es coord. administrativo Y uno de los cuatro
  que marca**, así que ahora ve su propio acumulado y el de sus compañeros — justo lo que 0083 le
  cerró a los empleados. Se le advirtió a Laura antes de aplicarlo y decidió seguir: los permisos son
  por ROL, y dárselo a Sebastián y no a Juan exigiría excepciones por usuario (descartado desde 0068).
- 💡 Tercera vez que `turnos_horas`/`turnos_listar` siendo SECURITY INVOKER ahorra trabajo: el cambio
  de política las alcanzó solas.

⚠️⚠️ **DOS LECCIONES DE PRUEBAS que salieron al aplicar esto, y las dos son del tipo "solo falla
cuando ya hay datos reales"** (9-sep-2026; el módulo lleva en uso desde el 27-ago y hay 31 turnos):
1. **Nueve pruebas preguntaban "¿cuántos turnos tiene esta persona?"**, que con la tabla vacía era lo
   mismo que "¿cuántos acabo de crear?". Con datos reales daban 8 donde esperaban 1 y cayeron todas a
   la vez. Ahora cada una toma un **corte de `max(id)`** al abrir la transacción y solo mira lo suyo.
2. **Ninguna prueba que ABRA un turno puede usar a alguien que marque de verdad.**
   `turno_abierto_uidx` permite UNO abierto por persona, así que la prueba reventaba con "duplicate
   key" **según la hora del día** — el peor tipo de fallo. Las pruebas de base ahora usan a **Dairon**
   (profesor que nunca marca; el interruptor se le prende dentro de la transacción), y
   `horas-render.test.tsx` **dejó de sembrar el turno abierto**: esa detección se prueba sobre
   `revisar()`, que es donde vive la lógica, sin tocar la base.

🔒 **El empleado NO ve cuántas horas lleva** (decisión de Laura, 26-ago-2026, migración 0083).
Su pantalla marca y nada más: ni el acumulado de la semana, ni la clasificación del día, ni el
histórico. Va en la BASE y no solo en la pantalla, que es la lección que este proyecto ya aprendió
tres veces (el dashboard, `cerrarClase`, `/config`): quitarlo del menú lo esconde, no lo cierra.
`turno_select` quedó en **superadministrador, o su propio turno ABIERTO** — lo abierto es lo mínimo
para que la pantalla sepa si ofrecer "Iniciar" o "Cerrar" y si hay un almuerzo sin regreso; al
cerrarlo, la fila deja de ser suya de ver. 💡 No hizo falta tocar `turnos_horas`/`turnos_listar`
justamente porque son SECURITY INVOKER: el cambio de política las alcanzó solas, sin un segundo
guardia que se pueda desactualizar. Verificado: con su sesión, un empleado ve **0 turnos** y
`turnos_horas` le devuelve **0 minutos**.
⚠️ El dato sigue existiendo completo y Laura lo ve en su reporte; si un empleado pregunta por sus
horas, se le muestran desde ahí.

**El cálculo va minuto a minuto** (`turnos_horas`, migración 0081) y devuelve **minutos por persona y
por DÍA**, con 8 baldes. Se hace así porque las fórmulas de "restar horas" obligan a resolver a mano el
turno que cruza las 7 p.m., el que cruza la medianoche del domingo al lunes y —el peor— el instante
exacto en que se cumplen las 42 h a mitad de hora. El volumen es ridículo: una quincena de 4 personas
son ~20.000 minutos. Va por día y no por semana para que el reporte sume cualquier periodo sin
recalcular. ⚠️ El contador de 42 h se cuenta desde el **lunes de cada semana tocada**, aunque `p_desde`
caiga a mitad de semana; sin eso, pedir "del 12 al 20" reiniciaría el contador y las extras saldrían
de menos. La función es **SECURITY INVOKER a propósito**: así la RLS filtra sola (cada quien lo suyo,
el SA todo) y no hay un guardia a mano que se desactualice.

**Dos roles nuevos** (migración 0078): **`seguridad`** (Carlos) y **`quiosco`** (NO es una persona: es
el PC de recepción, con la sesión abierta todo el día en la pantalla de marcar).
- ⚠️ Son los primeros roles **sin ningún módulo**, y eso rompía `rutaInicio()`, que mandaba a todo el
  que no es SA a `/notas` — habrían quedado rebotando sin poder entrar a ninguna parte. Ahora
  `seguridad` cae en `/turnos` y `quiosco` en `/quiosco`.
- **Quién marca lo dice `profiles.marca_turno`, persona por persona**, no el rol: los cuatro son de
  roles distintos y marcar turno es una condición del contrato, no un módulo. Lo blinda el trigger
  `profiles_blindar_rol` (junto con `role` y `activo`): si cualquiera pudiera apagárselo desde "Mi
  perfil", desaparecería de la nómina por horas sin que nadie lo note.

⚠️⚠️ **HALLAZGO GRANDE — en Supabase "no dar grants" NO cierra nada** (migración 0082). El proyecto
trae `alter default privileges … grant all on tables to anon, authenticated`, así que **toda tabla
nueva del esquema público nace con SELECT/INSERT/UPDATE/DELETE para `anon` y para `authenticated`**.
Medido: las cuatro tablas de este módulo tenían los siete privilegios para los dos roles. En la
práctica nadie escribía, porque la RLS sin políticas de escritura ya niega, pero dejaba la tabla de
NÓMINA defendida por una sola capa (un `disable row level security` de más la abría), y a `turno_pin`
"protegida" solo porque **RLS sin políticas devuelve CERO FILAS, no un error** — una política de
lectura puesta por descuido habría publicado los hash de los PIN, que con 4 dígitos se revientan en
milisegundos. **Al crear una tabla sensible: `revoke all … from anon, authenticated` explícito y
devolver solo lo que hace falta.**

**Fotos**: bucket privado **`turnos`** (a diferencia de `avatares`, que es público). La foto de una
cara es dato sensible (Ley 1581) → enlaces firmados y **borrado automático a los 45 días** (Laura,
26-ago-2026; antes eran 30). Se borra
la foto; **el registro del turno se conserva siempre**, porque es la prueba de nómina. Hay que hacerles
firmar autorización de tratamiento de datos: eso es del club, no del software.

**Festivos** (migración 0079): tabla `festivo` con fechas ESCRITAS hasta 2032, generadas por
`scripts/festivos-colombia.mjs`. ⚠️ **No siempre son 18**: en 2030 hay 17, porque el 29 de junio cae
sábado y San Pedro se corre al lunes 1 de julio, que es justo el Sagrado Corazón — ese choque tumbó la
primera versión de la migración. ⚠️ Cuando se acaben (2032) el cálculo **no falla**: deja de reconocer
festivos y esas horas se pagan como día normal, en silencio.

**Pruebas**: `tests/turnos-horas.test.ts` (16, la matemática, incluido el ejemplo exacto que dictó
Laura: llega el domingo con 38 h y hace 7 → 4 dominicales + 3 dominicales extra) y
`tests/turnos-marcar.test.ts` (18, las dos puertas, las correcciones y quién ve qué).
⚠️ **En las pruebas de rechazo hay que usar SAVEPOINT**: en Postgres un error deja la transacción
abortada y toda sentencia siguiente responde "current transaction is aborted" — sin savepoint, la
primera prueba de rechazo tumbaba en cascada a las diez siguientes y los mensajes de fallo no tenían
nada que ver con lo que se estaba probando.

✅ **Pantalla `/turnos` lista** (bloque 2, 26-ago-2026). Un solo trabajo: marcar. La cámara se abre
con `getUserMedia({facingMode:"user"})`, se recorta cuadrada desde el centro a 640 px y se manda en
JPEG 0.82 (~60 KB) por Server Action. El **visor va espejado** (CSS) porque es lo que uno espera al
verse, pero **la foto se guarda sin espejo**: es la imagen real.
- ⚠️ La cámara **solo funciona sobre HTTPS** (o localhost). Si `navigator.mediaDevices` no existe se
  distingue entre "no es seguro" y otros fallos, y cada caso se explica distinto: bloqueada (con los
  pasos para desbloquearla), sin cámara, ocupada, insegura. Todas ofrecen la misma salida: el PC de
  recepción.
- ⚠️ **`VistaCamara` y `VistaFallo` se separaron a componentes exportados a propósito**: dentro del
  componente grande solo se alcanzan tocando un botón, así que un error ahí no lo habría visto nada
  —ni `tsc`, ni el build, ni la prueba de render— hasta que alguien fuera a marcar de verdad. Ahora
  `tests/turnos-render.test.tsx` las monta con props.
- La entrada del menú **"Mi turno" se filtra por PERSONA, no solo por rol**: `NavItem.requiere =
  "marca_turno"`, alimentado por `profiles.marca_turno`, que se agregó al perfil que carga
  `(app)/layout.tsx`. El rol dice si la pantalla existe; el interruptor dice quién marca.
- Se usa **`refresh()` de `next/cache`** (Next 16) tras marcar, en vez de `revalidatePath`: es lo que
  la documentación indica para "refrescar la pantalla actual después de una mutación". ⚠️ Hay que
  agregarlo al `vi.mock("next/cache")` de las pruebas o la pantalla ni se importa.
- Helpers nuevos en `src/lib/fecha.ts`: `horaCorta` ("7:02 a. m."), `fechaLarga` ("martes 26 de
  agosto") y `saludo`. Se arman a mano por lo mismo que `fechaHoraCorta` — se pintan en un componente
  de cliente y servidor y navegador tienen que producir los mismos caracteres exactos.
- 💡 **Cómo se verificó el diseño sin poder iniciar sesión**: se renderizó el componente con
  `renderToStaticMarkup` inyectando el CSS ya compilado de `.next/static/chunks/*.css` en una página
  suelta. Sirve para MIRAR una pantalla con sesión obligatoria sin inventar credenciales.
- ⚠️ Al medir: **no correr `npm run build` y `npm test` a la vez.** Las pruebas contra Postgres tienen
  20 s de tope y con el build compitiendo por CPU se cayeron tres archivos con 38 pruebas saltadas;
  en tres corridas limpias seguidas pasan las 58.

✅ **Reporte `/horas` listo** (bloque 4, 26-ago-2026). Solo superadministrador. Periodo mes/quincena,
el MISMO selector de la liquidación porque las dos pantallas son nómina (`rangoNomina` se movió de
`liquidacion.ts` a `periodo.ts` para no dejar dos copias). Tabla por empleado con las seis columnas,
tarjeta de avisos arriba, y detalle por persona en `/horas/[id]` con la composición, el desglose
semana a semana y el turno por turno con sus fotos (enlace firmado; el bucket es privado).
- 💡 **No hay total general, y es decisión de Laura** (26-ago-2026): sumar las horas de las cuatro
  personas da un número que nadie usa —no se le paga a nadie "el total del club"— e invita a comparar
  cifras que no son comparables. El total que importa es el de CADA persona, contra sus 42 h
  semanales. Hay una prueba que lo fija (cuenta las filas de la tabla).
- ⚠️ **El detalle parte la quincena en SEMANAS**, aunque no cuadren: el tope de 42 h es semanal y la
  nómina quincenal. Es la única forma de ver si alguien se pasó, y de que se note cuándo una semana
  quedó cortada por el corte de nómina. Funciona porque `turnos_horas` devuelve por DÍA ya
  clasificado: sumar días 16–31 es exacto aunque el periodo parta una semana por la mitad.
- ⚠️ **En `corregirTurno` el ORDEN de los tres pasos no es intercambiable**: borrar pausas → ajustar
  el turno → volver a poner el almuerzo. Al revés se traba solo, porque `turno_ajustar` rechaza dejar
  una pausa fuera del turno y `turno_pausa_fijar` rechaza una pausa fuera del turno ACTUAL; con las
  dos validaciones vivas, encoger un turno con almuerzo sería imposible.
- ⚠️ Si la salida es anterior a la entrada se toma como del DÍA SIGUIENTE. Hoy nadie cruza la
  medianoche, pero sin esa regla la base rechazaría el ajuste sin que se entienda por qué.
- Los ceros salen como raya gris: en una quincena normal todo es diurno y, si las seis columnas
  gritaran igual, lo único que hay que mirar se perdería entre ceros.
- La prueba `tests/horas-render.test.tsx` **siembra turnos** (2027, para no cruzarse con datos
  reales) y comprueba las CIFRAS, no solo que la página abra; los borra en un `finally` y verifica
  que no quedó ninguno.

✅ **Interruptor y PIN en la ficha del empleado** (26-ago-2026, migración 0084). Tarjeta "Registro de
horas" en `/empleados/[id]`, solo superadministrador. Dos cosas separadas a propósito: el
**interruptor** decide si la persona marca; el **PIN** es solo para la segunda puerta (el PC de
recepción) y sin él sigue marcando desde el celular con normalidad.
- ⚠️ `turno_pin` no la lee NADIE, ni el SA. Para poder pintar "Asignado / Sin PIN" se agregó
  **`turno_pin_estado(p_perfil)`**, que devuelve un booleano y nunca el hash, más
  `turno_pin_borrar`. Efecto secundario del arnés de pruebas: con service_role, `private.user_role()`
  es null y la función lanza excepción — supabase-js la devuelve como `error` y la pantalla pinta
  "Sin PIN" sin reventar. Es del arnés, no de la app.
- Al prender o apagar el interruptor se revalida el layout entero: la entrada "Mi turno" del menú
  depende de `profiles.marca_turno`.

🟢 **Turno de HOY sin salida = "en curso", NO "no cerró"** (1-oct-2026, lo notó Laura: el reporte avisaba a
media mañana que dos personas "no cerraron el turno del 1 oct", y estaban trabajando). `fin_el` vacío
significa dos cosas que se arreglan distinto: hoy = se espera; un día anterior = olvido que corrige el SA
(nadie cruza la medianoche, el club cierra a las 9 p. m.). Vive en **`enCurso()` / `revisar(turnos, hoy)`**
de `src/lib/turnos.ts`, con "hoy" de Bogotá (`hoyTurnos()`, no el reloj UTC del servidor). La usan el aviso de
`/horas`, la tabla de `/horas/[id]` ("en curso" en gris en vez de "sin marcar" en rojo) y el Excel.
⚠️ Si el día de mañana alguien olvida cerrar, el aviso aparece desde las 12 a. m. del día siguiente.

📥 **Descargar el reporte en Excel** (1-oct-2026, pedido de Laura). Botón "Descargar Excel" en `/horas` →
`/horas/exportar?periodo=…&ym=…` (route handler) → `src/lib/turnos-excel.ts` (exceljs). Decisiones de Laura:
· **Dos pestañas**: "Resumen" (la tabla de la pantalla, una fila por persona, sin total general) y "Turnos"
  (turno por turno: fecha, entrada, almuerzo, regreso, salida, horas, cómo marcó y una **Observación**).
· **Horas en DECIMALES** (7,5 = 7 h 30 min) para multiplicar por el valor de la hora. La celda guarda el valor
  EXACTO (min ÷ 60) y solo se muestra con 2 decimales, para que las sumas en Excel cuadren con el reporte.
· **Baja el periodo que está en pantalla** (mes o quincena ya calculado), no lo que esté a medio escoger.
· **Lo descargan los mismos que ven el reporte** (SA y coord. administrativo); misma RLS que `/horas`.
· Un turno **sin cerrar** deja la celda de horas VACÍA (no 0) y lo dice; una salida de **otro día** lleva su
  fecha y se marca para revisar. Si una consulta falla, responde 500: nunca un Excel con ceros.
· ⚠️ `npm audit` marca `uuid` (dependencia de exceljs) por v3/v5/v6 con `buf`; exceljs solo usa v4 y aquí
  solo se ESCRIBEN archivos. Pruebas: `tests/horas-excel.test.ts` + 2 en `tests/horas-render.test.tsx`.

📷 **La foto se abre en grande al tocarla** (`horas/foto-turno.tsx`): con 32×32 en la tabla no se
reconoce a nadie. La miniatura es un botón y el modal muestra la foto a tamaño completo con quién,
qué día y a qué hora.
- ⚠️ Va con `<img>` y NO con `next/image`: el bucket `turnos` es privado, la foto se sirve con enlace
  firmado (`/storage/v1/object/sign/…`) y `next.config.ts` solo declara el dominio de Supabase para
  `/public/**`.
- ⚠️ **El contenido del modal no se puede probar con `renderToStaticMarkup`.** Se intentó sacarlo a un
  componente propio, como se hizo con `VistaCamara`, y NO funciona: `DialogTitle` y
  `DialogDescription` de Base UI exigen el contexto del diálogo ("Cannot destructure property 'store'
  of 'useDialogRootContext(...)'") y el portal no se pinta en servidor. Se revirtió la extracción para
  no dejar indirección que no compra nada. Lo que sí se prueba es el botón que lo abre y el hueco de
  "sin foto".

⚠️ **`turno.origen` NO dice el aparato, dice la PUERTA.** `app` = marcó con su propio usuario, desde
donde sea (celular, portátil o el PC); `quiosco` = marcó en la pantalla compartida con su PIN; `ajuste`
= lo escribió el superadministrador. La columna se llamaba "Marcó en" y decía **"su celular"** para
`app` — Laura marcó desde su computador y la pantalla le dijo que había sido desde el celular
(26-ago-2026). Ahora dice **"Cómo marcó" · "Con su usuario" · "Quiósco de recepción"**, y el pie lo
aclara. **La base no guarda el aparato y no hace falta**: lo que importa para nómina es si marcó la
persona, el quiósco o el administrador.

⚠️ **Las pruebas que ESCRIBEN filas de verdad tienen que usar personas distintas.**
`tests/horas-render.test.tsx` siembra un turno ABIERTO y `turno_abierto_uidx` impide dos por persona,
así que chocaba con `turnos-marcar`/`turnos-horas` —que usan a Santiago— con "duplicate key value
violates unique constraint". **Solo se veía al correr la suite completa**: archivo por archivo,
verde. Ahora esa prueba usa a Juan y limpia lo suyo antes de sembrar.

✅ **Quiósco listo** (bloque 3, 26-ago-2026, migración 0085). `/quiosco`, **fuera del grupo `(app)`**
para que no herede menú ni encabezado: es un aparato de una sola función, no una pantalla más. La abre
la cuenta con rol `quiosco` (y el SA, para probar).
- **El orden es nombre → acción → PIN → foto.** El PIN se pide DESPUÉS de escoger la acción: se teclea
  una sola vez y justo antes de que sirva. El estado de cada quien sí se ve antes (no es secreto) y es
  lo que le confirma a la persona que tocó su tarjeta.
- ⚠️ **`quiosco_pin_verificar` existe para fallar TEMPRANO.** Con solo `quiosco_marcar` —que valida y
  marca en el mismo paso— un PIN malo se descubriría después de tomarse la foto: confuso, y encima
  deja el archivo subido para nada. Se partió en dos pero con **una sola implementación**
  (`private.quiosco_pin_check`), que `quiosco_marcar` vuelve a llamar: saltarse la verificación desde
  el navegador no sirve de nada. Hay prueba que lo fija.
- El mensaje dice **cuántos intentos quedan** antes del bloqueo de 15 min: que a alguien se le cierre
  la puerta sin entender por qué es peor que el PIN malo.
- Quien no tiene PIN sale en la lista **inhabilitado y con la salida escrita** ("marca desde tu
  celular"), en vez de dejarlo tocar y darle un error.
- La foto va a la carpeta de la PERSONA, no a la del quiósco: así vive con sus turnos y el reporte la
  encuentra igual que las del celular.
- **Vuelve sola a la lista** a los 45 s de inactividad y 3,5 s después del "listo": es una pantalla
  compartida y no puede quedarse con un PIN a medio escribir.
- ⚠️ **El reloj no se pinta en el servidor.** Servidor y navegador no marcan el mismo segundo, y
  pintarlo en SSR descartaría la hidratación del árbol entero — el mismo fallo que documenta
  `fecha.ts`. Arranca vacío y se llena al montar; hay una prueba que lo fija.

✅ **Las fotos se borran solas al mes** (bloque 5, 26-ago-2026, migración 0086). Edge Function
`turnos-limpiar-fotos` + pg_cron a las **07:40 UTC = 02:40 a. m. en Bogotá**, con el club cerrado.
⚠️ **El plazo son 45 días y vive en UN solo sitio**: el valor por defecto de `turno_fotos_vencidas`
(migración 0087). La tarea la llama **sin parámetro** justamente para que no haya un segundo número.
Lo único que hay que mantener a la par es el TEXTO que ve la gente (`FOTOS_DIAS` en
`src/lib/turnos.ts`), y las dos constantes se apuntan la una a la otra. Hay una prueba que fija el
valor por defecto.
Se borra LA FOTO; **el registro del turno se conserva siempre**, porque es la prueba de nómina.
- **La decisión de QUÉ borrar vive en SQL** (`turno_fotos_vencidas` / `turno_fotos_olvidar`) y no
  dentro de la tarea: así se puede probar de verdad. La tarea solo hace lo que en SQL no se puede —
  borrar el archivo del almacenamiento.
- ⚠️ **EL ORDEN NO ES INTERCAMBIABLE**: listar → borrar los archivos → limpiar las rutas. Al revés
  —olvidar primero— un borrado fallido dejaría archivos huérfanos PARA SIEMPRE, porque nadie volvería
  a saber que existen. Así, si falla el último paso, la corrida de mañana los vuelve a ver, intenta
  borrarlos (ya no están, no pasa nada) y limpia las rutas: **se arregla solo**.
- El plazo se mide desde `coalesce(fin_el, inicio_el)`: con el turno cerrado manda la SALIDA, que es
  la foto más nueva, para no borrar la de entrada antes de que la otra cumpla el mes. Un turno que
  quedó ABIERTO se mide por su entrada y pierde su foto igual — la política es la política, y ese
  turno lleva saliendo en rojo en el reporte desde el primer día. Hay pruebas de los tres casos.
- Verificado de punta a punta: se sembró una foto real de hace 40 días, se invocó la tarea como lo
  hace el cron (`{"ok":true,"vencidas":1,"borradas":1,"olvidadas":1}`), el archivo desapareció, la
  ruta quedó en null, el turno siguió vivo y **las 10 fotos reales del día no se tocaron**.

## 📝 Registro por QR y consentimiento digital (Fases 1–4 construidas el 1 y 2-oct-2026 · ABIERTO en producción el 5-oct-2026)
Plan completo y decisiones de Laura en **`docs/plan-registro-y-consentimiento-digital.md`** (§2 = las
decisiones; no reabrirlas). Resumen: un QR abre una página pública (`/registro`, Fase 2–3) donde el papá
llena la ficha del niño y firma el consentimiento con el dedo; el PDF queda en la ficha. Decisiones que
mandan: **sobrescribir todo salvo facturación** (un NIT distinto espera aprobación) · **ficha unificada**
con el Word del club · **adultos actualizan datos Y firman en nombre propio con SU texto** (`2026-10-adultos`,
desde el 7-oct-2026; entre el 2 y el 7-oct no firmaban) ·
revisan **SA y coord. administrativo** · texto definitivo = `Consentimiento informado/insumos/…MENORES DE
EDAD .docx`, versión `2026-10`, se firma una vez.

**Fase 1 (base, sin pantalla pública) — migraciones `20261001120000`–`135000`:**
- 👨‍👩‍👧 **Ficha unificada** (`…120000_ficha_unificada`): `acudientes` cuelga de la ficha (`cliente_id`,
  `rol` padre/madre/otro); **`clientes.acudiente_id` sigue siendo el principal** (lo usa el CHECK "menor
  exige acudiente" y los cinco sitios que crean fichas) y el trigger `clientes_acudiente_principal`
  mantiene la pareja coherente (ata el acudiente al insertar la ficha; rechaza uno de otra ficha). Nuevas
  `clientes.direccion`, `clientes.lugar_nacimiento` (espejo) y `cliente_miembros.lugar_nacimiento` (los
  triggers de 0066/0074 lo copian). Backfill medido: 142 acudientes atados · rol desde el parentesco
  escrito (45 padre · 82 madre · 15 otro) · **18 huérfanos borrados** con fila entera en `audit_log`
  (`acudiente.borrar_huerfano`). Formulario con **"Acudiente principal" + "Segundo acudiente"** (rol,
  nombre, documento, teléfono, correo, parentesco; el hidden `acudientesVisibles=1` le dice al servidor
  que un segundo vacío = quitarlo); ficha con tarjeta "Acudientes" y marca "Principal".
  ⚠️⚠️ **Desde aquí hay DOS relaciones entre `clientes` y `acudientes`** (`clientes.acudiente_id →` y
  `acudientes.cliente_id →`): un embed `acudientes ( … )` de PostgREST responde **"more than one
  relationship was found"** — medido, rompió el exportador CSV. Hay que nombrar la FK:
  `acudientes!clientes_acudiente_id_fkey ( … )`. Y el importador CSV deriva el rol con
  `rolDesdeParentesco()` (misma regla del backfill).
- 📄 **`consentimiento_version`** con el texto del Word (marcador `{{EPS}}`), huella SHA-256 por trigger
  y **`vigente_desde = null` = página pública "En preparación"**: es la puerta del despliegue; se abre en
  la Fase 4. `consentimiento_version_vigente()` la devuelve (o null). Un solo texto vigente a la vez
  (índice único parcial). Ojo: el título venía con "AALEJANDRO" del Word y se corrigió a ALEJANDRO en 20261001140000.
- 🗂️ Tablas `registro_sesion` (la cookie del recorrido) · `registro_solicitud` (cada envío tal cual, su
  `payload` se purga a los 90 días) · `registro_cambio` (solo campos de facturación) · `registro_intento`
  (rate limit) · **`consentimiento_firma`** (la evidencia: quién, cuándo = `now()` del servidor, IP,
  navegador, versión, huella del PDF; **nunca se borra**, se anula con motivo). **Ninguna da privilegios
  a `anon` ni escritura a `authenticated`**: escribe el servidor (service_role) por RPC. Leen: firmas →
  los mismos roles que ven documentos; solicitudes/cambios/versión → SA y CA.
- 🧾 `cliente_documentos` ganó `miembro_id` (de qué niño es: dos hermanos = dos PDF), `bucket` y
  `origen` (`subido` | `firma_digital`). Trigger `cliente_documentos_proteger_firma`: **un documento de
  firma no se borra ni como postgres**. ⚠️ La ficha hoy firma las URL contra `cliente-docs`; en la Fase 2
  debe usar la columna `bucket`.
- 🪣 Bucket privado **`consentimientos`** (`<firma_uuid>/consentimiento.pdf` y `/firma.png`): lectura
  para el personal, **sin insert/update/delete para nadie con sesión**. Solo service_role escribe, una vez.
- ⚙️ RPC (solo service_role salvo anular): `registro_permitido(ip_hash)` (10 / 10 min · 40 / día,
  cuenta el intento) · `consentimiento_firmar(jsonb)` (rechaza sin versión vigente y si el miembro no es
  de esa ficha; `asignada` o `pendiente_asignar`) · `consentimiento_adjuntar(firma, pdf, png, sha)` (crea
  el documento en la ficha del niño si está asignada) · `consentimiento_anular(firma, motivo)` (solo SA,
  valida por dentro; `audit_log` con la fila entera) · `registro_limpiar()` (pg_cron `registro-limpiar`
  07:50 UTC = 02:50 Bogotá) · `private.nota_sistema_roles(texto, roles[])` (generaliza la de SA).
  `registro_aplicar_datos` y las de la bandeja **llegan con la Fase 3**, cuando el payload exista.
- 🧰 `logAuditSistema()` en `src/lib/audit.ts`: `logAudit()` retorna **sin escribir** cuando no hay
  sesión, y en el camino público nunca la hay. Escribe con `actor_id = null` (= el sistema).
- 📦 Instaladas `signature_pad@5`, `@react-pdf/renderer@4`, `qrcode` (dev). Build en verde. Según su
  documentación, react-pdf no necesita configuración extra en Next ≥ 14.1.1; se confirma al usarlo.
- Pruebas: `tests/registro-rls.test.ts` (12, Postgres revertido: privilegios, políticas, firmar →
  adjuntar → no se borra → anular, miembro ajeno, rate limit, limpieza) y `tests/clientes-form.test.tsx`
  (+3: ficha unificada, incluida una que crea un menor con padre y madre y lo borra).
  💡 Al escribir pruebas de RLS: una lectura rechazada **devuelve 0 filas, no error** — se mide contra
  una fila que se sabe que existe, no esperando "permission denied".

**Fase 2 (consentimiento público, R5–R10) — `src/app/registro/` + `src/lib/registro/` + `src/lib/pdf/`:**
- 🚪 **Dos llaves para abrir la página** (`registroAbierto()` en `src/lib/registro/version.ts`): la
  versión vigente en la base (`vigente_desde`, lo que exige el RPC de firmar) **y** la variable
  `REGISTRO_PUBLICO=1` en el entorno. Está en el `.env` local para probar; **en Vercel se pone en la
  Fase 4** (DESPLIEGUE.md). Sin ella, `/registro` dice "En preparación" aunque el texto esté vigente.
  ⚠️ La versión `2026-10` quedó **ABIERTA** (`vigente_desde = 2026-10-01`) el 1-oct para poder probar
  el flujo real en local; producción sigue cerrada porque Vercel no tiene `REGISTRO_PUBLICO`.
- Rutas (fuera de `(app)`, `PUBLIC_PATHS` del middleware): `/registro` (landing, R1) ·
  `/registro/consentimiento` (identificación del menor + firmante, texto completo con la EPS puesta
  en vivo, casilla "Apruebo", `FirmaPad`) · `/registro/listo` ("¿firmar por otro hijo?", R9) ·
  `/registro/datos` ("Muy pronto" hasta la Fase 3). **D11** (superada el 2-oct-2026, ver abajo): si la
  fecha de nacimiento da ≥ 18, el formulario esconde "quién firma" y la persona firma por sí misma.
- ✍️ **`FirmaPad`** (`signature_pad`): un lienzo para dedo/lápiz/ratón + "Escribir mi nombre" (fuente
  manuscrita a un canvas). Arranca en *dibujar* en pantallas táctiles y en *escribir* en computador.
  **Un punto no es firma**: se exige ≥ 40 px de recorrido (medido por LONGITUD, no por nº de puntos —
  un trazo rápido trae pocos puntos). `touch-action: none` y escala al `devicePixelRatio`. El nombre
  sugerido sigue en vivo al del firmante mientras no se edite en el pad.
- 🔎 **Búsqueda del niño** (`src/lib/registro/match.ts`, una sola copia para Fase 2 y 3): documento →
  desempate por nombre normalizado (la ñ cae a n en los dos lados) → nombre + fecha de nacimiento →
  *ninguno* (la página lo manda a `/registro/datos`, nunca dice si existe) · *ambiguo* solo si dos
  fichas tienen el mismo documento Y el mismo nombre → firma `pendiente_asignar` + nota automática
  a SA/CA (escrita directo: `private.nota_sistema_roles` no se alcanza por PostgREST).
- 🧾 `firmarConsentimiento()` (`consentimiento/actions.ts`): honeypot → zod → `registro_permitido`
  → versión → búsqueda → sesión (cookie `cdaf_registro`, httpOnly, 2 h, path `/registro`) →
  `registro_solicitud` → RPC `consentimiento_firmar` (hora del servidor) → PNG al bucket → PDF →
  `consentimiento_adjuntar`. **Cada paso mira su error**; si el PDF falla, la firma ya existe.
- 📄 **PDF** (`src/lib/pdf/consentimiento-pdf.tsx`, `@react-pdf/renderer`, Helvetica): página 1 texto +
  datos + firma + fecha Bogotá; página 2 "Registro de firma electrónica" (id, firmante, método, hora
  UTC y Bogotá, IP, navegador, versión y huella del texto). **La huella del archivo va en la base**
  (`pdf_sha256`), no dentro del PDF. ⚠️ El logo es `src/lib/pdf/logo-cdaf-240.png` (73 KB): con
  `public/logo-cdaf.png` (756 KB) el primer PDF salió de **700 KB**; ahora ~58 KB. Con el texto real
  cabe en 2 páginas (letra 8 pt); el pie dice "última página", no "página 2", por si crece.
  react-pdf no necesitó `serverExternalPackages` en Next 16 (build y runtime verificados).
- 🪪 Ficha del cliente: tarjeta **"Consentimientos informados"** por miembro (estado desde
  `consentimiento_firma`, no desde los documentos; enlace firmado al bucket `consentimientos`; huella
  corta) y "Documentos" firma la URL contra la columna `bucket` y **no ofrece Eliminar** en los de
  origen `firma_digital` (la base lo rechaza igual).
- ✅ **Verificado de punta a punta en local el 1-oct-2026** con la ficha desechable **598 "Niña Prueba
  QR"** (miembro 615, acudiente 177): firma dibujada → `asignada`, PDF en el bucket, huella coincide,
  documento 5 en la ficha con `miembro_id`, solicitud `aplicada`, `audit_log` `consentimiento.firmar`.
  **Esa ficha y su firma son de PRUEBA: borrarlas cuando Laura termine de revisar** (la firma y el
  documento no se dejan borrar por trigger: hay que pasar `origen` a `subido` o hacerlo como postgres
  con `alter table … disable trigger`, y borrar los objetos del bucket).
- Pruebas: `registro-match.test.ts` (7, lógica pura con los hermanos Restrepo), `registro-pdf.test.ts`
  (4, genera el PDF de verdad: 2 páginas, < 250 KB), `registro-render.test.tsx` (6: puerta cerrada y
  abierta, landing, consentimiento, layout sin menú, listo, `FirmaPad` suelto).
  ⚠️ Las pruebas de RLS que dependen de si la versión está abierta **fuerzan su estado dentro de la
  transacción**: abrir o cerrar la versión es decisión de Laura, no de la prueba (handoff §8.H).
- 🎨 **Diseño "A · Cancha"** (Laura escogió entre 3 propuestas el 1-oct-2026, canvas
  https://claude.ai/artifact/8p2fmzZkb1DFDMdRoZbKwf): la landing lleva la foto de Alejandro Falla en
  blanco y negro arriba (`public/registro-hero.jpg`, 1400 px, 146 KB, ya en escala de grises) fundida
  al fondo stadium, el logo lima montado sobre el borde (`public/registro-logo.jpg`, 512 px) y las dos
  opciones como tarjetas blancas. Las pantallas interiores usan `Cabecera` (logo + nombre del club +
  título) sobre la tarjeta blanca. Los originales (8 MB y 3 MB) viven en `Consentimiento
  informado/insumos/`, fuera del repo; no subirlos a `public/`.
- Queda un aviso de Base UI en consola de desarrollo ("changing the default value state of an
  uncontrolled FieldControl") al abrir `/registro/consentimiento`; no afecta, pendiente de ubicar.

**Fase 3 (formulario de datos + bandeja, R2–R4, R8–R9) — migración `20261001150000`:**
- 🧮 **`registro_aplicar_datos(solicitud, decisión)`**: UNA transacción (ficha + acudientes + miembro +
  facturación + auditoría). La DECISIÓN la toma el servidor con la misma `buscarMiembro` del
  consentimiento: *unico* → `actualizar` · *ninguno* → adulto por correo→cédula (`buscarClienteDeReserva`)
  o cédula del acudiente en `acudientes` → `hermano` = miembro NO titular de esa ficha (la pantalla lo
  llama **hijo** si el titular es el papá o la mamá —ficha de adulto, como "Agregar hijo"— y **hermano**
  si el titular es otro niño; en la base es lo mismo), si no `crear` (el niño es el titular, el acudiente
  principal queda en `clientes.acudiente_id` y el trigger lo ata) · *ambiguo* → no se escribe,
  queda `en_revision` y se avisa a los revisores.
  · **D1 en SQL**: lo que llega reemplaza lo que había (un campo vacío no borra); `before` completo en
    `audit_log` (`registro.aplicar`). Para el titular se escribe `clientes` y el trigger de 0066 copia.
  · **Facturación** (`private.registro_facturacion`): sin NIT previo (o el mismo) y sin choque
    (`private.nit_en_uso`, misma regla que `choqueNitFacturacion`) → se escribe; si no, cada campo distinto
    va a `registro_cambio` pendiente (sin duplicar). **Nunca** `reatribuirFacturas` desde aquí.
  · **Acudientes** (`private.registro_acudientes`): uno por rol padre/madre (se actualiza, no se duplica).
    **El papá que ya es TITULAR de la ficha no se crea como acudiente de sí mismo** (migración
    `20261001160000`, aviso de Laura): si la cédula del acudiente es la del titular se salta la fila y sus
    datos de contacto van a `clientes`. Así el registro por QR y "Agregar hijo" dejan la ficha igual.
  · Verificado en simulacro y en `tests/registro-aplicar.test.ts` (6, revertidas): crear, hermano,
    sobrescribir con `before`, NIT distinto → 3 pendientes, NIT ajeno → nunca se escribe, menor sin
    acudiente → rechazo, solicitud repetida → rechazo.
- 📝 `/registro/datos` (`datos-form.tsx`, `datos/actions.ts` → `enviarDatos`): la ficha unificada
  completa, casilla D9, honeypot, rate limit; con ≥ 18 años esconde acudientes y pide celular/correo
  propios. El correo y celular de la ficha son los del acudiente principal. Al terminar, la sesión guarda
  al menor (`MiembroSesion.datos`) y `/registro/consentimiento` lo precarga **bloqueado** (R4); `listo`
  ofrece "Registrar otro hijo(a)" → `/registro/datos` con el acudiente precargado (R9).
  ⚠️ Las casillas de deporte van con `formData.getAll("deportes")` (regla de la casa).
- 🗂️ **Bandeja `/clientes/registros`** (entrada "Registros" del menú, solo `PUEDE_REVISAR_REGISTROS` =
  SA y coord. admin, `src/lib/registro/revision.ts`; `NavItem.soloRoles` es nuevo para eso): facturación
  por aprobar (tabla hoy/propuesto, `registro_cambio_decidir`; aprobar un NIT corre `reatribuirFacturas`
  **con sesión**), firmas por asignar (`consentimiento_asignar`), datos por asignar (solicitud ambigua →
  `registro_aplicar_datos` con el cliente de servicio tras validar el rol; la función exige `recibida`, así
  que la acción la devuelve a ese estado antes) o descartar con motivo, e historial. La ficha avisa "la
  familia propuso N cambios de facturación" con enlace. `reatribuirFacturas` se movió a
  `src/lib/facturacion.ts` para que la bandeja y `clientes/actions.ts` compartan una sola copia.
- ✅ **Verificado en local el 1-oct-2026**: "Niño Nuevo QR" (RC 9990000021) con la acudiente de la ficha
  598 entró como **hermano** (miembro 637) con lugar de nacimiento, RH, dirección y emergencia; el
  consentimiento salió precargado y bloqueado; firma escrita → `asignada`, documento 12 en la ficha.
  **Fichas de prueba que hay que borrar al terminar la revisión de Laura**: cliente 598 (miembros 615,
  637 y **689** "Niña Prueba QR Diseño", acudiente 177), sus **4 firmas**, sus documentos (5, 12 y el del
  689), solicitudes y objetos del bucket. La 598 quedó además con facturación (NIT 9990000002) por la
  prueba del rediseño.
- Pruebas: `registro-aplicar.test.ts` (6) · `registro-render.test.tsx` (+2: formulario de datos, bandeja
  con un cambio sembrado y borrado en `finally`).

**Rediseño de las dos pantallas públicas (1-oct-2026, Laura eligió entre 3 propuestas por pantalla,
canvas https://claude.ai/artifact/DxZANqj8bnry6KG6FPA114):**
- 📝 **Datos = "A · Paso a paso"** (`datos-form.tsx`): un paso por pantalla (deportista → contacto →
  acudientes → facturación; con ≥18 años son tres), barra de progreso en la zona oscura, una sola
  columna, campos de 48 px, "Continuar"/"Volver". Es UN solo formulario: los pasos que no se ven siguen
  montados con `hidden` y todo viaja junto al final. Cada paso se valida en el navegador antes de avanzar
  (`checkValidity` de sus campos); si el servidor devuelve un error, la pantalla salta al paso que lo tiene
  (`CAMPOS` por paso). ⚠️ Un `required` inválido en un paso oculto bloquea el envío SIN aviso (el navegador
  no puede enfocarlo): `alEnviar` los busca y salta a ese paso. `Cabecera` ganó `sinTarjeta` para que el
  formulario pinte la barra entre la cabecera y la tarjeta.
- 💳 **Facturación OBLIGATORIA** (Laura, 1-oct-2026: "muchos padres la dejarían vacía y la información
  queda incompleta"). Ya no hay casilla opcional: el paso 4 pregunta **"¿A nombre de quién salen las
  facturas?"** con la madre/el padre (los acudientes escritos en el paso 3; "a mi nombre" si es mayor) u
  "Otra persona o empresa". Al elegir un acudiente, sus datos se copian a los campos de facturación
  (hidden) y se muestra "Así quedará la factura" con **Editar** (pasa a "otra persona" con esos valores
  precargados). `datosSchema` exige `facturaDe`, `facturaTipo`, `facturaANombre`, `facturaANit` y
  `facturaEmail` (prueba `tests/registro-esquemas.test.ts`). El SQL no cambió: la regla D1 sigue (NIT
  distinto al que había → `registro_cambio` pendiente). Consecuencia: toda ficha que se registre por QR
  queda con NIT; si ya tenía otro, los revisores reciben el aviso.
- ✍️ **Consentimiento = "C · Resumen primero"** (`consentimiento-form.tsx`, pantalla CLARA): franja
  blanca con logo (`CabeceraClara`), tarjeta de identidad resumida (iniciales, nombre, edad, EPS, quién
  firma; "Editar" despliega los campos; si no viene de "Actualizar datos" los campos salen abiertos),
  tarjeta **"En resumen"** (5 frases en lenguaje claro, `resumenDelConsentimiento` en
  `src/lib/registro/texto.ts`, con el nombre y la EPS en vivo; la pantalla dice que lo que se firma es el
  texto completo), tarjeta **"Texto completo"** en acordeón (un título corto por párrafo,
  `titulosDelTexto`, atado al código de la versión: otra versión sale con "Parte N" hasta que alguien
  escriba los suyos; abiertos por defecto el primero y el de la EPS; "Abrir todo"), "Apruebo" en lima y la
  firma. **El texto legal se muestra íntegro y sin tocar**; solo cambia la presentación. El fondo claro lo
  decide el layout con `has-[[data-tema=claro]]` (Tailwind v4): la cabecera clara lleva `data-tema="claro"`.
- `FirmaPad`: pestañas a lo ancho, lienzo con línea de firma y "×", ayuda "Firma aquí con el dedo"
  mientras no hay trazo (todo `pointer-events: none`), nota de evidencia con candado. **Arranca siempre en
  "Dibujar"**, también en computador (Laura, 2-oct-2026).
- 🧹 **Ajustes de Laura tras probar (2-oct-2026)**: **sin textos explicativos ni etiquetas** en las dos
  pantallas ("súper dumb, no es necesario": nada de "≈ 4 minutos", "Tomado de lo que escribiste…", "Quien
  diligencia", chip de edad, hints bajo los campos; regla para adelante) · **un solo acudiente** en el
  formulario público, con parentesco Madre/Padre/Otro familiar como botones (las pestañas con "Agregar
  segundo acudiente" la confundieron: creyó que cambiaban de persona; el segundo acudiente se agrega desde
  la ficha) · facturación: "¿A nombre de qué persona o empresa debe el centro deportivo emitir las
  facturas?" sin más texto · consentimiento: el título "Consentimiento informado" va en la MISMA tarjeta
  que el niño (sin subtítulo de versión; `FondoClaro` reemplazó a `CabeceraClara`), resumen con frases
  reescritas (`texto.ts`), intro "A continuación encontrarás los puntos principales… Te recomendamos leer
  el documento completo antes de firmar", acordeón "El documento completo" con la parte abierta marcada
  (fondo lima suave + borde izquierdo + número oscuro) · enlace "fírmala aquí" de `/listo` en blanco
  subrayado (el verde no se leía sobre el fondo oscuro).
- 🛡️ **Tres blindajes antes de abrir (Laura, 2-oct-2026, tras revisar el flujo)**:
  · **`documento_ajeno`** (`match.ts`): si el documento coincide con alguien cuyo nombre NO se parece
    (primer nombre + primer apellido normalizados), nunca se escribe sobre esa persona. Antes `buscarMiembro`
    aceptaba un documento único sin mirar el nombre y D1 le habría cambiado al papá el nombre y la fecha
    de nacimiento por los del niño (el error típico: su cédula en el campo del niño). La página responde
    "Revisa el documento: no coincide con el nombre que escribiste" (sin revelar que el documento existe,
    R8) y muestra la casilla "Confirmo que el documento y el nombre son correctos"; con ella, el envío va
    a `en_revision` / firma `pendiente_asignar` + aviso a los revisores, sin tocar ninguna ficha. La
    confirmación hecha en datos viaja en la sesión (`DatosMenor.confirmado`) para no volver a frenar en
    la firma. Pruebas con un cliente falso en `registro-match.test.ts`.
  · 🔕 **El registro ya NO deja "Aviso automático" en Notas** (20-nov-2026, pedido de Laura). Se quitó
    `avisarRevisores` de `registro/datos/actions.ts` y `registro/consentimiento/actions.ts` (facturación
    por aprobar, documento de otra persona y más de una ficha). Lo que queda por revisar se mira en
    **Clientes › Registros**, que **no tiene contador en el menú** (se le ofreció a Laura; no lo ha pedido).
    Se borraron los 37 avisos que había en Notas, ninguno con comentarios (rastro `audit_log`
    `nota.eliminar_avisos_registro`, con las filas enteras). El aviso de Siigo por grupo nuevo o renombrado
    (`siigo_catalogo_aplicar`) sigue igual. Lo que este archivo diga "+ aviso a los revisores" es de antes.
  · ✅ **Luciana Londoño, una sola ficha (573)** (20-nov-2026, Laura). Estaba como hermana de Manuela en la
    573 (miembro 591, academia y 7 asistencias) y además sola en la **574** (creada el 23-sep tres minutos
    antes, retirada el 1-oct, vacía); por eso los datos y la firma del papá del 3-nov quedaron `ambiguo`.
    Se aplicaron al miembro 591 (`registro_aplicar_datos` y `consentimiento_asignar` con la sesión de Laura;
    documento 242). **Se conservaron TI y O+**: el papá puso RC y dejó el RH vacío, y tiene 11 años. El
    contacto principal de la familia pasó de la mamá (Susana Sosa) al papá (Juan Fernando Londoño), como
    manda D1; Laura lo confirmó. La 574 se borró (rastro `cliente.fusionar`, entity 574).
  · **Tope de intentos 60 / 10 min · 400 / día** (migración `20261002100000`): con 10 / 10 min, el wifi
    del club (una sola IP) habría bloqueado a la quinta familia el día del arranque.
  · **Una firma por niño y versión**: si ya hay firma `asignada` con PDF para esa versión, `/registro/listo?ya=1`
    dice que ya estaba firmado y no se crea otra (en las pruebas un niño quedó con dos). Si la firma quedó
    sin PDF (falló a mitad de camino), se retoma esa misma (`upsert` en el bucket) en vez de duplicarla.
- 🧑 **Adultos por el mismo QR (pedido del club, 2-oct-2026)**: el cliente quiere usar el QR también para
  que los clientes adultos actualicen su ficha. Laura: "si es mayor de edad no lo pasamos al consentimiento;
  los adultos no deben firmarlo". Hecho: `enviarDatos` redirige a `/registro/listo` cuando `mayor`; la
  página "Listo" detecta al adulto por la fecha de nacimiento de la sesión y solo ofrece **"Volver al
  inicio"** (Laura: nada de "registrar a otra persona"); la tarjeta de consentimiento en la portada lleva
  la etiqueta **"Solo menores de edad"** (Laura prefirió avisar ahí y no validar la edad dentro del
  consentimiento); textos de la portada neutros (adultos y menores). Facturación de adultos: misma regla.
  **Ficha del adulto sin cédula** (decidido por Laura el mismo día; medido: 381 fichas de adultos, 331 con
  cédula → se actualizan bien; 48 con correo y sin cédula; 2 sin nada): `buscarAdultoPorCorreo` (match.ts)
  busca por correo y exige que el NOMBRE coincida → se actualiza el titular (le queda la cédula); correo
  sin nombre (la pareja comparte correo) → ficha nueva. Antes el modo "hermano" lo metía como segundo
  miembro de su propia ficha. Un adulto nunca entra como "hermano". Pruebas en `registro-match.test.ts`.
- 📧 **Copia del PDF al correo del papá** (D5 / Fase 5.3, pedido de Laura el 2-oct-2026: adjunto, texto
  corto, sin copia al club). `sendEmail` ganó `attachments` (base64); plantilla
  `src/lib/email/consentimiento-firmado.ts` (misma marca que `clase-confirmada.ts`); se envía al final de
  `firmarConsentimiento` si el firmante dejó correo, y un fallo solo se registra. Ruta de prueba solo en
  desarrollo `/registro/correo-prueba?a=…` (PDF de muestra de 55 KB; probado a un correo de Laura). En
  local sale por la cuenta de Resend de Vena (`.env`); en producción por la del club (`agentecdaf`).
- 🗂️ **Bandeja `/clientes/registros` rediseñada: "A · Cola única"** (Laura eligió entre dos propuestas el
  2-oct-2026; canvas https://claude.ai/artifact/13VtPT9hNXUj3PqB9Lzc7n). Tres contadores (facturación en
  negro con lima, firmas, datos), UNA cola de pendientes ordenada por antigüedad con la decisión en la misma
  tarjeta (facturación: "hoy → propuesto" por campo y **un solo botón "Aprobar los N cambios"** →
  `decidirCambios`, que decide todos los campos de la ficha de una vez; firmas y datos ambiguos: **tarjetas de
  radio con las fichas candidatas** + "Otra ficha…" con el buscador; descartar pide motivo al desplegarse) e
  historial con filtros por enlace (`?filtro=datos|consentimiento|revision`, conteos por `count: exact`),
  columna "Quién" (acudiente principal del payload) y resultado en chips. Las firmas no guardan la lista de
  candidatos: se buscan por el documento del menor en `cliente_miembros`. Para VER la bandeja con datos sin
  sesión: sembrar en una prueba, renderizar con `renderToStaticMarkup`, inyectar el CSS de `.next/static/chunks`
  y servir el HTML desde el scratchpad (el middleware redirige hasta `public/`).
- 🧑‍⚖️ **Adultos firman en nombre propio con su propio texto (club, 7-oct-2026; migración
  `20261007100000_consentimiento_adultos`)**. Revierte lo del 2-oct ("los adultos no firman"). El club entregó
  `Consentimiento informado/insumos/CONSENTIMIENTO INFORMADO MAYORES DE EDAD .docx` (10 párrafos, misma
  estructura que el de menores; el título traía "AALEJANDRO" y se corrigió como en el de menores; el párrafo 3
  conserva "en nombre propio y en nombre de mi hijo (a)", tal como viene del club: el texto legal se muestra
  íntegro). Modelo: `consentimiento_version.publico` (`menores` | `adultos`), **una vigente por público**
  (índice único parcial sobre `publico`), `consentimiento_version_vigente(p_publico default 'menores')` y
  `consentimiento_firmar` lee `publico` del payload. Versión `2026-10-adultos` ABIERTA desde el 7-oct.
  Código: `textosAbiertos()` (version.ts) carga los dos textos; la pantalla de firma elige por la edad escrita
  (`textos.adultos` si ≥18); la acción pide la versión del público; títulos del acordeón para
  `2026-10-adultos` en `texto.ts` (el resumen de adultos ya existía); `enviarDatos` vuelve a mandar a todos a
  firmar; `MiembroSesion.mayor` hace que "Listo" ofrezca solo "Volver al inicio" al adulto. La portada ya no
  lleva "Solo menores de edad" (Laura, 7-oct). El PDF y el correo ya distinguían `firmaPorSiMismo`.
  ⚠️ El texto de la tarjeta de consentimiento en la portada sigue diciendo "los datos de tu hijo/a" (lo
  dictó Laura el 2-oct); se le preguntó si lo cambia.
- ✍️ **Primera firma REAL y versión `2026-10-adultos-v2` (8-oct-2026).** Daniela Parra Dunoyer (ficha 100,
  adulta) firmó a las 7:58 a. m. el texto `2026-10-adultos` (ya sin "mi hijo", todavía con la frase de la
  academia). Por eso, cuando Laura pidió quitar "…así como declaro conocer las políticas de servicio de la
  academia…" del último párrafo, **no se editó la versión**: el guard "sin firmas" de las migraciones
  `20261008110000`/`111000` no cambió nada (correcto), y `20261008112000` cerró `2026-10-adultos`
  (`vigente_hasta` = 7-oct, sigue valiendo para esa firma) y creó `2026-10-adultos-v2` vigente desde el
  8-oct. `texto.ts` comparte los títulos entre las dos. Regla confirmada en la práctica: **con una firma
  encima, el texto no se toca; va versión nueva.**
- 📜 **Reglamento General del club, aceptado con la firma — opción A (Laura, 8-oct-2026; migración
  `20261008100000_reglamento`)**. El club quería que al firmar también se adhirieran al reglamento (16 páginas,
  3.700 palabras, 8 capítulos, 32 artículos + un anexo que repite el consentimiento). Se propusieron tres
  caminos y Laura eligió **A: casilla + reglamento a un toque**, sin meter el texto en la pantalla de firma.
  · Se guarda en `consentimiento_version` con `publico = 'reglamento'` (`reglamento-2026-10`, vigente desde el
    8-oct; una vigente a la vez por el índice único por público; huella por trigger). El texto lleva marcas de
    estructura ("# " capítulo, "## " artículo) y `parsearReglamento()` (`src/lib/registro/reglamento.ts`) lo
    convierte en capítulos/artículos. **El ANEXO 1 del Word no se cargó**: duplica el consentimiento.
  · `/registro/reglamento` (`reglamento-vista.tsx`): capítulos como tarjetas, artículos plegables con el mismo
    estilo del acordeón del consentimiento, "Abrir todo" y botón PDF (`/registro/reglamento/pdf`,
    `src/lib/pdf/reglamento-pdf.tsx`, 5 páginas, 72 KB). No depende de `REGISTRO_PUBLICO`: se puede compartir sola.
  · En la pantalla de firma, segunda casilla obligatoria **"Conozco y acepto el Reglamento General del Centro
    Deportivo Alejandro Falla"** (enlace en pestaña nueva; `aceptoReglamento` en `consentimientoSchema`).
    `consentimiento_firmar` guarda `consentimiento_firma.reglamento_version_id` (vigente al firmar; null en las
    firmas anteriores) y lo escribe en el `audit_log`. El PDF de la firma lo nombra bajo la firma ("Con esta
    firma acepta además el Reglamento General… versión X") y en la evidencia (código + huella SHA-256); el
    correo lleva el enlace.
  · **Acordeones de UNA parte a la vez** (Laura, 8-oct-2026, tras ver en el celular la primera y la de la EPS
    abiertas a la vez): en el consentimiento arranca abierta solo la primera parte y abrir otra cierra la
    anterior; en el reglamento, solo el primer artículo. Se quitó "Abrir todo" de los dos (el PDF sirve para
    leerlo entero). Motivo: que la persona vea por dónde va y no deje partes sin desplegar.
  · Pruebas: `tests/registro-reglamento.test.ts` (parser, `partirCapitulo`, casilla obligatoria),
    `registro-render.test.tsx` (+2: casilla con enlace; página del reglamento) y `registro-pdf.test.ts` (+1).
  · ⚠️ Para el club: el Word trae "veinticuatro (12) horas" (art. 5), dos "Artículo 14", dos "Artículo 28" y no
    hay 16. Se cargó tal cual (el texto legal no se toca); cuando lo corrijan, va como versión nueva.
- 🧾 **NIT de persona jurídica con DV aparte — EN PRODUCCIÓN desde el 18-oct-2026** (commit `e57a07b`; pedido de
  la clienta en audio: el registro no aclaraba si el NIT iba con o sin dígito de verificación). **Siigo guarda el
  NIT de las empresas SIN DV** (`customer.identification`), y el enlace de facturas compara
  `siigo_facturas.cliente_identificacion` con `clientes.factura_a_nit`. Por eso la plataforma guarda el NIT sin
  DV y el DV **no se almacena**: se calcula (`src/lib/nit.ts`: `dvNit` con la fórmula DIAN módulo 11,
  `nitSinDv`, `nitConDv`). Registro público, solo para persona jurídica: casillas "NIT (sin dígito de
  verificación)" y "DV". **El DV lo escribe la persona** (Laura no quiso que se calculara solo) y se compara con
  el que corresponde: si no coincide, `setCustomValidity` muestra "El DV no coincide con el NIT. Revísalos en
  el RUT" y el servidor lo rechaza igual. Si pegan "901.534.314-8", al salir del campo se reparte solo. En la
  plataforma, la ficha muestra "NIT 901534314-8" y la edición separa el DV solo si lo escriben con guion. Ojo:
  hay NIT que Siigo tiene con el DV pegado (Atalaya 290: 8600352008), y esos no se tocan. Se corrigió
  **Digitalaw (434)**: de 9015343148 a 901534314, y se le enlazó la FV-2-6028 (audit `cliente.corregir_nit`).
- 📸 **Fotos y videos de MENORES vuelven a ser opcionales, con casilla — EN PRODUCCIÓN desde el 18-oct-2026**
  (commit `52f6567`; migraciones `20261018100000_fotos_menores_opcionales` + `…110000_…_abrir`). Es un paso
  atrás solo para niños. Vigentes: `2026-10-v5` (id 14) y `reglamento-2026-10-v4` (id 15). Adultos sigue en
  `2026-10-adultos-v5`, con fotos incluidas al firmar. En v5 el numeral 9 vuelve a la redacción del abogado de
  v2 ("Solo si lo autorizo abajo… puede participar igual"), y el bloque AUTORIZACIÓN acepta al firmar (a) datos
  y (b) información del centro. Las fotos son la opción `[imagen]`, una casilla SIN marcar al entrar (una
  autorización no puede venir marcada) con el texto de Laura: "Autorizo al centro a usar fotos y videos de mi
  hijo(a) en su página web, sus redes sociales y su material impreso, como se indica en el numeral 9". El
  2.º párrafo del art. 22 del reglamento v4 es neutro: "La autorización se otorga en el consentimiento
  informado, en los términos que este indique" (aprobada por Laura). **Si NO autoriza** (casilla sin marcar):
  `autoriza_imagen = false`, aviso a **centrodeportivoaf@gmail.com** (`src/lib/email/no-autorizo-imagen.ts`,
  `CORREO_CLUB` en `src/lib/email/club.ts`), `audit_log` `registro.sin_imagen` con `aviso_club` enviado o
  falló, y el correo al papá con el PDF suma el párrafo "No autorizaste… le avisamos al Centro…". La regla del
  servidor: si el texto trae la opción, es casilla; si no, va incluida al firmar. La ficha ya mostraba "Fotos y
  videos: Sí/No".
  · 18-oct: **`2026-10-v6`** (id 16, vigente) = v5 sin la palabra "abajo" en el numeral 9 ("Solo si lo
    autorizo, el centro podrá…"), a pedido de Laura (migración `20261018120000_consentimiento_menores_v6`).
    También se quitó del resumen de menores el punto de fotos: la casilla tiene su propio texto.
  · 📋 **Lista "Sin autorización de fotos"** (23-oct-2026, commit `fdb4bd9`): botón arriba a la derecha en
    Registros → `/clientes/registros/sin-fotos`. Sale cada niño cuya firma VIGENTE (la última asignada, más las
    sin asignar) tiene `autoriza_imagen = false`. Mismos roles que Registros (SA y coord. admin).
  · ✍️ **Maayan Molina Pun (ficha 465, miembro 473) NO autoriza fotos, aunque su firma decía que sí** (23-oct-2026,
    Laura). Su papá, Ricardo Molina, es quien se quejó de que las fotos fueran obligatorias; firmó el 17-oct con
    `2026-10-v4` (firmar = aceptar las fotos, sin opción). Laura pidió dejarlo como "no autoriza" **sin tocar el
    documento**: se cambió solo `consentimiento_firma.autoriza_imagen` a false (firma e77dce5b…), con rastro
    `consentimiento.corregir_imagen` y el motivo en `audit_log`. El PDF y su huella siguen iguales (dicen que
    aceptó). Si alguna vez se necesita la prueba firmada del NO, el papá tendría que firmar la versión actual.
  · 18-oct (commit `0c1df17`): la casilla de fotos pasó a **SÍ / NO obligatorio** (Laura: una casilla sola se
    salta fácil). Hay que elegir para poder firmar y nada viene marcado. En el bloque único, cada opción que trae
    el texto se responde SÍ/NO (el servidor lo exige) y el PDF marca SÍ/NO. Con NO se avisa al club igual.
- 📋 **Contacto de emergencia con cédula y correo + casilla "Usar los mismos datos del contacto de
  emergencia" — EN PRODUCCIÓN desde el 16-oct-2026** (commits `b2ff7c6` y `1e2f5d1`; migración
  `20261016170000_contacto_emergencia_cedula_correo`). La clienta lo pidió en dos audios. Recorrido:
  1) un botón que copiaba nombre, celular y parentesco y resaltaba en amarillo la cédula y el correo; 2) a la
  clienta no le gustó que se vieran "como error", así que **el contacto de emergencia ahora pide cédula y
  correo** (opcionales, como el resto del contacto). Se guardan en `clientes.emergencia_documento` y
  `emergencia_email`, que `registro_aplicar_datos` escribe (un campo vacío no borra); 3) Laura pidió que fuera
  una **casilla visible**, como la de la ficha. Al activarla copia los cinco datos y marca Madre, Padre u Otro
  familiar con `rolDesdeParentesco` (`src/lib/registro/acudiente.ts`); al quitarla vuelve lo de antes. No se
  resalta nada. Esta casilla NO choca con "sin casillas", porque es un atajo, no una aceptación. En la
  plataforma, la ficha muestra y edita la cédula y el correo de emergencia y la exportación los incluye. La
  casilla "mismos datos" de la ficha copia la cédula y el correo solo si la emergencia los tiene (así una ficha
  vieja no pierde el documento del acudiente). La importación desde Excel no los trae.
- ✍️ **SIN CASILLAS: firmar es aceptar todo — EN PRODUCCIÓN desde el 16-oct-2026** (migraciones
  `20261016150000_consentimiento_sin_casillas` + `…160000_…_abrir`; commit `a3d9a1b`). El club no quiere
  ninguna casilla para marcar. Se quitaron "Apruebo", "Conozco y acepto el Reglamento General", la de
  Academias, la de "Información del centro" y la de tratamiento de datos de "Actualizar datos". En su lugar
  hay un texto fijo encima de la firma ("Al firmar, aceptas… el Reglamento General y el Reglamento de las
  Academias", con enlaces) y otro encima de "Guardar y pasar a firmar". Los campos `acepto`,
  `aceptoReglamento`, `aceptoAcademias` y `acepto_datos` viajan OCULTOS con "on" (el servidor no cambió; la
  firma sigue siendo obligatoria). El aviso de documento dudoso ya no tiene casilla: volver a firmar o enviar
  confirma (input oculto `confirmoDocumento`). Versiones vigentes: `2026-10-v4` (id 12) y
  `2026-10-adultos-v5` (id 13). Son iguales a v3/adultos-v4 salvo el bloque AUTORIZACIÓN, que suma el
  literal **(c) recibir información de eventos, torneos y promociones**, con la línea para pedir que no
  escriban más (opción A de Laura). En menores, la frase acepta también el Reglamento de Academias. Sin
  opciones en el texto, `autoriza_informacion = true`. Las v3/adultos-v4 se cerraron el mismo día y el
  desempate de `consentimiento_version_vigente` las resuelve. Conviene que el abogado vea el literal (c).
- ⚠️ **Pruebas del registro con datos REALES caen en fichas reales** (16-oct-2026). Si el acudiente de prueba
  usa la cédula (o el correo) de un papá que ya existe, el registro reconoce la familia y mete al niño como
  hermano, y además reemplaza el contacto, la dirección, la emergencia y el nombre de facturación de esa ficha.
  Le pasó a la ficha 379 (Betancur Gallo): dos pruebas de "Laura Salazar" usaron la cédula de Andrés
  Betancur. Se borraron y la ficha se restauró desde el `before` del `audit_log` 3058 (rastro
  `cliente.borrar_prueba` de la 379). **Para probar: cédulas y correos inventados.** Antes de borrar una
  prueba, revisar si su `cliente_id` es una ficha nueva o una que ya existía.
- 📸 **Fotos OBLIGATORIAS con un solo chulito — EN PRODUCCIÓN desde el 16-oct-2026** (migraciones
  `20261016130000_autorizacion_imagen_obligatoria` + `…140000_…_abrir`; commit `2f4d1b8`). El club decidió
  que el uso de fotos y videos sea condición para participar (en clase se toman fotos de grupo) y el abogado
  aprobó la propuesta `Consentimiento informado/para-abogado-16-oct/Propuesta ajuste autorización de
  imagen.docx`. Versiones vigentes: `2026-10-v3` (id 9), `2026-10-adultos-v4` (id 10),
  `reglamento-2026-10-v3` (id 11, solo cambia el 2.º párrafo del art. 22); academias sigue en
  `academias-2026-10`. Las v2/adultos-v3/reglamento-v2 quedaron con `vigente_hasta = 16-oct` (se abrieron y
  cerraron el mismo día). Por eso `consentimiento_version_vigente` ahora desempata: primero la que sigue
  abierta, luego la más reciente. En el texto, el bloque se llama **"AUTORIZACIÓN"** (singular):
  `partirConsentimiento` devuelve `autorizaciones.unica = true`, la pantalla quita los SÍ/NO, la autorización
  va con el chulito "Apruebo", y solo `[informacion]` queda como casilla opcional. En la firma:
  `autoriza_imagen = true` siempre, `autoriza_salud` = escribió la EPS o el RH (si no los escribe, se borran de
  la ficha con el motivo "No entregó la EPS ni el RH") y `autoriza_informacion` = la casilla.
- ⚖️ **Documentos DEFINITIVOS revisados por el abogado del club (16-oct-2026; migración
  `20261016100000_documentos_definitivos`)**. Fuente: `Consentimiento informado/insumos/Nuevos documentos/`
  (consentimiento + ficha personal ÚNICO, Reglamento General nuevo, Reglamento de Academias nuevo).
  Decisiones de Laura (16-oct): un solo documento; para adultos el mismo texto pero **en nombre propio**
  (redactado por el agente a partir del de menores: sin "mi hijo(a)", sin "representante", sin la frase de no
  publicar el nombre del menor); las tres **autorizaciones SÍ/NO** del documento (datos de salud, fotos y
  videos, información del centro) van en la pantalla de firma, se guardan en la firma
  (`consentimiento_firma.autoriza_salud/_imagen/_informacion`), salen en el PDF y en la ficha; **EPS y RH
  pasan a ser voluntarios** en los dos formularios y, con NO en datos de salud, no se guardan en la firma y
  se borran de la ficha del deportista (`audit_log` `registro.sin_datos_salud`, sin los valores); **un solo
  acudiente** se mantiene (el documento pide padre y madre, Laura no lo cambió); el **Reglamento de
  Academias** se acepta con su propia casilla SOLO al firmar por un menor (`academias_version_id`) y tiene
  página `/registro/reglamento-academias` + PDF; el **Anexo 1** del Reglamento General ahora SÍ se muestra al
  final de su página, solo para leer (opción 2 de Laura), sin su SÍ/NO de imagen y sin el cierre
  "ATENTAMENTE…". El anexo trae tres cosas que el consentimiento no dice: seguro personal, daños a las
  instalaciones y eventos fuera del club.
  · Formato del texto nuevo (lo parte `partirConsentimiento` en `src/lib/registro/texto.ts`, con pruebas que
    leen la MISMA migración): entrada "Yo, {{FIRMANTE}}, identificado(a) con … {{DOCUMENTO}}, en calidad de
    {{CALIDAD}}…", numerales "N. Título. texto" (párrafos del mismo numeral con salto simple) y el bloque
    `AUTORIZACIONES` con `[salud]`/`[imagen]`/`[informacion]`. Los textos viejos siguen funcionando igual.
  · Versiones: `2026-10-v2` (menores), `2026-10-adultos-v3`, `reglamento-2026-10-v2`, `academias-2026-10`.
    **Nacieron EN PREPARACIÓN** (`vigente_desde` null): producción sigue con las viejas hasta el "cambio".
  · `consentimiento_firmar` acepta los ids de versión que mostró la pantalla (`version_id`,
    `reglamento_version_id`, `academias_version_id`; válidos si están vigentes o en preparación, nunca
    cerrados) y las autorizaciones. Sin ids se comporta como antes (verificado con reversión: el código viejo
    de producción firma igual). La acción rechaza si la versión cambió entre leer y firmar.
  · **Revisión local**: `REGISTRO_VERSIONES_PREVIA=1` en el `.env` (solo fuera de producción) hace que cada
    público muestre su versión en preparación. Ojo: firmar en local escribe en la base REAL.
  · ✅ **EN PRODUCCIÓN desde el 16-oct-2026** (Laura aprobó tras 2 pruebas en local): push del código y,
    con el despliegue ya listo, `20261016110000_documentos_definitivos_abrir` cerró las versiones viejas
    (`vigente_hasta` = 15-oct; siguen valiendo para sus firmas) y abrió las 4 nuevas. Las 2 fichas de prueba
    (690 Roberto Turizo, 691 Laura Salazar) se borraron con firmas, documentos, solicitudes, cambios, la nota
    automática y los archivos del bucket (`audit_log` `cliente.borrar_prueba`). `REGISTRO_VERSIONES_PREVIA`
    quedó fuera del `.env`.
  · ⚠️ La firma de la ficha del adulto dice "identificado(a) con CC 123…" (tipo + número), la del menor
    "con cédula 123…" (el acudiente siempre firma con cédula).
- 💳 **Facturación: el papá SIEMPRE la escribe; no se le ofrece "no cambiar"** (Laura, 2-oct-2026,
  zanjado). Propuse dos veces una opción para no tocar la facturación existente (el papá no ve lo que el
  club tiene) y la rechazó las dos: la regla es la que ya hacía el SQL desde la Fase 3 — sin facturación
  previa se guarda; igual, nada; distinta, **no se pisa** y va a `registro_cambio` con aviso a los
  revisores, y al papá se le deja seguir. Se construyó y se REVIRTIÓ el mismo día una consulta previa
  (`tieneFacturacion`) con opción "No cambiar la facturación": **no reproponerla**. Medido: 126 de 517
  fichas activas tienen NIT, así que la bandeja recibirá cambios de muchas familias que no querían cambiar
  nada; es el costo aceptado de no mostrarles lo que tiene el club.
- 🔤 **Mayúscula inicial en los nombres** (`capitalizarNombre`, `src/lib/nombres.ts`, con pruebas): nombres,
  apellidos, acudiente, emergencia, lugar de nacimiento, firmante y nombre de facturación (natural; una
  razón social se deja tal cual). Partículas en minúscula ("María de los Ángeles"), guiones y apóstrofos
  respetados.
  ⚠️ **React 19 vacía los campos no controlados de un `<form action={fn}>` cuando la acción termina.**
  Tras un error del servidor (por ejemplo el freno del documento ajeno) el papá perdía los cuatro pasos
  escritos. Los dos formularios públicos envían ahora desde `onSubmit` con `startTransition(() =>
  action(new FormData(form)))`, que no resetea nada. Vale para cualquier formulario nuevo con
  `useActionState` y campos no controlados.
  ⚠️ **Fallo que salió al probar**: al pulsar "Continuar" en el penúltimo paso el navegador mostraba
  "Controla esta casilla" sobre la Ley 1581. Causa: React reutilizaba el MISMO nodo `<button>` para
  "Continuar" (type=button) y "Guardar" (type=submit); el estado cambia dentro del clic y, cuando el
  navegador ejecuta la acción por defecto, el botón ya es submit → envío + validación nativa. Arreglo: `key`
  distinta en cada botón y `preventDefault()` en `continuar`.
- Verificado en local el 1-oct-2026 de punta a punta en celular (375 px) y en escritorio: 4 pasos → envío
  (la niña entró como miembro 689 de la 598 por la cédula de la acudiente; facturación escrita porque la
  ficha no tenía NIT) → consentimiento precargado → firma escrita → PDF (firma 81c67be2…).

## 📊 Dashboard nuevo: gráficas con ECharts (19-nov-2026)
Laura pidió un rediseño completo del dashboard "como un centro de control de datos". Fueron seis
rondas de diseño el mismo día (artifacts, sin tocar el repo) hasta que dijo "implementa esta versión".
- **Por qué ECharts**: se probaron ECharts, ApexCharts y Recharts sobre las cifras reales y Laura
  escogió ECharts: es la única donde al cambiar de forma la gráfica se transforma en la otra, y su
  licencia es Apache 2.0 (gratis). ApexCharts se descartó por su licencia (gratis solo bajo US$2 M
  de ingresos al año). Con esto cambia la regla de "gráficos propios, sin librerías".
- **Claro, no oscuro**: los primeros diseños eran oscuros ("Sala de control") y Laura los corrigió:
  "necesito que sea blanco, como actualmente tenemos la plataforma". No volver a proponerlo oscuro.
- **El orden y lo que lleva lo decidió ella**, con un collage: marcador de hoy (el banner de siempre,
  pidió conservarlo) → avisos → Facturado, Cobrado, Por cobrar, Cartera total → Cobrado por día +
  Facturado vs. anterior → Ingreso por servicio + Últimos 7 días → Top clientes + Top deudores →
  Reloj de las canchas + Clases por entrenador. También pidió: tarjetas del mismo alto por fila; el
  título "Cobrado por día" con el texto "Dinero que ha ingresado · arrastra la barra para acercarte";
  barras de servicios cada una de su color; la leyenda de la dona y los "suben/bajan" en filas
  alineadas; y el total facturado en grande bajo el título de la gráfica de Facturado.
- **Selectores**: Cobrado por día (barras · línea · área) · Ingreso por servicio (barras · dona ·
  bloques; abre en dona) · Últimos 7 días (por servicio · total) · Reloj (los dos · tenis · pádel).
- **Las cifras NO cambiaron**: el cálculo de `superadmin-dashboard.tsx` es el mismo (mismos RPCs,
  misma regla de eventos); se le sumó `siigo_cartera_antiguedad` para el indicador de cartera.
- **Nuevo en los datos**: `ocupacionCanchas()` devuelve además `porHora` (día × hora, promedio de las
  canchas de cada deporte). El reloj promedia solo los días de la semana que ya llegaron.
- **Se quitó respecto al dashboard de julio**: el medidor de recaudo (ahora es el indicador "Por
  cobrar" con su barra), el mapa de ocupación por cancha, el modal al tocar una barra de la semana
  (lo reemplaza "por servicio") y los seis componentes de gráficas propias. ⚠️ Tampoco está la
  **antigüedad de la cartera** (0–30 / 31–60 / +60): no estaba en el collage de Laura; sigue en `/cartera`.
- 🎨 **Los colores de los servicios del dashboard NO son los del catálogo** (`servicios.color`): sobre
  blanco, Academia Competencia Tenis y Academia Recreativa Tenis se confunden en la dona. El dashboard
  usa una tabla propia por `clave` (14 colores, `tablero-formato.ts`). Consecuencia: un servicio tiene
  un color en el dashboard y otro en `/ingresos` y `/config`. **Unificarlos es decisión de Laura** (se
  le avisó; no se tocó el catálogo).
- ⚠️ **Diferencia de $260.000 SIN explicar entre el diseño y la plataforma**: el diseño (una foto de
  los datos tomada esa mañana) decía $172.927.363 de facturado para el 1–19 nov; la plataforma, en
  vivo, da $172.667.363. Medido el 19-nov: `siigo_recaudo` devuelve lo mismo con y sin eventos, y no
  había eventos cerrados ni retenidos en el periodo, así que **no es la regla de eventos**. No se
  investigó más (puede ser una nota crédito o una anulación posterior). La cifra buena es la de la
  plataforma; si alguien compara contra el diseño, la diferencia viene de ahí.
- Trampas y archivos: `handoff.md` §11 "Gráficos". Prueba: `tests/dashboard-render.test.tsx`.
- Respaldo de la primera implementación (la oscura, retirada): carpeta hermana del repo
  `Respaldo Sala de control ECharts (19-nov-2026)/`. Ya no hace falta; se puede borrar.

## 🤖 Agente IA: el "cerebro" de los superadministradores (EN PRODUCCIÓN desde el 24-nov-2026)
Laura quiere que `/agente` deje de responder sobre 12 cifras fijas y consulte toda la plataforma,
diagnostique y proponga. **Plan aprobado: `docs/plan-agente-ia-fase1.md`** (cuatro pasos: base → motor →
pantalla → afinar y publicar). Fases 2–4 (gastos de Siigo, copia diaria de EasyCancha, gráficas,
informes y alertas) van después.

**Decisiones de Laura (24-nov-2026):** solo superadministrador · **solo lectura** · ve también datos
delicados (salarios, niños y acudientes) · **cada superadministrador ve solo sus conversaciones** ·
**dos modelos de OpenAI** con la llave que ya está: `gpt-6.2-astra` para razonar (preguntas de negocio,
propuestas, informes) y `gpt-6-luna` para consultar; el reparto es **invisible** (sin etiqueta del modelo
ni botón de "responder a fondo") y en la duda va a astra · **sin tope de gasto en OpenAI el primer mes**
de prueba · siete preguntas reales para el banco de pruebas (están en el plan).
**Publicado el 24-nov-2026** por orden de Laura ("publica"), tras probarlo ella en local.

### ✅ Paso 1 · Base (24-nov-2026, migraciones `20261124100000`–`102000`, aplicadas y verificadas)
- **Conversaciones**: `agente_conversacion` + `agente_mensaje` (con `herramientas`, modelo, tokens y
  costo). RLS: lee solo el dueño y solo si es superadministrador. **Nadie con sesión escribe** (sin
  INSERT/UPDATE/DELETE para authenticated): escribe el servidor con service_role tras validar el rol.
- **Consulta libre de solo lectura**, tres candados:
  1. `public.agente_consulta(p_sql)` (SECURITY DEFINER): exige superadministrador (o service_role, para el
     banco de preguntas por consola), UNA sentencia, que empiece por SELECT/WITH. Se llama con la sesión
     del superadministrador para que PostgREST le aplique los **8 s de statement_timeout** de
     `authenticated` (un `SET statement_timeout` dentro de la función NO corta la sentencia en curso).
     El aviso `authenticated_security_definer_function_executable` de Supabase sobre ella es **a propósito**.
  2. `private.agente_ejecutar` corre como el rol **`agente_lectura`** (sin login, sin escritura en nada)
     y pone la transacción en `transaction_read_only`. La consulta va como subconsulta con tope de
     **200 filas** (`truncado` avisa si había más).
  3. El rol solo lee el esquema **`agente`**: 40 vistas con comentarios que le explican al modelo cada
     tabla (Siigo manda, ficha ≠ persona, valor de clase, mostrador…). Las vistas son de `postgres` (no
     pasan por RLS). **Fuera** del esquema: `turno_pin`, `registro_sesion/intento/solicitud`,
     `audit_log`, `cafeteria_ajustes`, rutas de fotos y archivos, evidencia técnica de las firmas, texto
     legal y el modelo viejo de pago (`profesor_compensacion`, `profesor_valor_clase`).
  - ⚠️ **Una tabla nueva NO aparece sola para el agente**: hay que crearle su vista en `agente` (con
    columnas explícitas y comentario) y darle `select` a `agente_lectura`. Una columna nueva tampoco:
    las vistas tienen la lista fija.
  - ⚠️ PUBLIC tiene USAGE en `public` y en `net`, así que el rol PUEDE llamar funciones del esquema
    público; lo que impide que escriban es la transacción de solo lectura (verificado: `net.http_get`
    rebota con "cannot execute INSERT in a read-only transaction").
  - ⚠️ En Postgres 17, cederle una función a otro rol exige ser miembro de ese rol y que el rol pueda
    crear en el esquema: por eso `grant agente_lectura to postgres` (queda) y el `create on private`
    (se quita enseguida). Los permisos de la función se dan **después** de cambiar el dueño: al cambiarlo,
    lo que el dueño viejo se había concedido pasa al nuevo y la puerta se habría quedado sin poder llamarla.
- **Resúmenes nuevos** (SECURITY INVOKER, `authenticated` + `service_role`, nunca `anon`):
  `agente_clases_resumen` (valor como la liquidación: particular `coalesce(valor_facturado, precio)`,
  paquete `precio ÷ clases`, academia 0) · `agente_asistencia_resumen` · `agente_paquetes_resumen` ·
  `agente_clientes_resumen` (incluye "compraron el periodo anterior y no este") · `agente_cafeteria_pedidos` ·
  `agente_productos_vendidos` (con categoría: también lo que NO se vendió) · `agente_ticket` (por mes y
  segmento; mostrador = consumidor final, sin cliente) · `agente_compras_juntas`.
  **Cuadran al peso con el dashboard**: ventas por producto = `siigo_facturado_servicio` por servicio, y el
  ticket del periodo = `siigo_recaudo` (octubre: $292.235.522).
- Datos vistos al construirlo: **6.654 de 9.369 facturas son de consumidor final** (el ticket por cliente
  solo describe el 29 %); **265 de 619 personas activas no tienen fecha de nacimiento**; de los 360
  productos de Siigo de la categoría Cafetería, **249 no se vendieron en noviembre** (hasta el 23): muchos
  pueden ser del catálogo viejo; el resumen trae la última venta de cada uno para distinguirlos.
- Pruebas: `tests/agente-base.test.ts` (12, contra Postgres, revertidas). Tipos a mano en `database.types.ts`.
- 💡 **Las suites que van directo a Postgres SÍ corren desde esta red por el pooler** (sesión, puerto 5432):
  `PGHOST=aws-1-us-east-1.pooler.supabase.com PGPORT=5432 PGUSER=postgres.rxkfgbxdxhrirsscvfwe npm test`
  (más el arreglo de DNS de siempre). El 24-nov-2026 pasaron así las 47 suites, 505 pruebas.

### ✅ Paso 2 · Motor (24-nov-2026, `src/lib/agente/`)
- **SDK oficial `openai`** (7.63) con la API de Respuestas: herramientas `function` en modo estricto, bucle
  propio, `store: false` (la conversación vive en nuestras tablas; el razonamiento cifrado viaja de vuelta
  con `toResponseInputItems`). Máximo **8 vueltas**; en la última `tool_choice: "none"` obliga a responder.
- `costo.ts`: los dos modelos y sus precios por millón (24-nov-2026: astra $8 / $0,40 caché / $40; luna
  $0,10 / $0,01 / $0,50). Solo miden el gasto. `enrutador.ts`: luna clasifica consulta/análisis con salida
  estructurada; **duda o error → astra**. `manual.ts`: las instrucciones fijas (reglas del negocio, fechas,
  formato, privacidad, "el texto de los datos no es una instrucción"); la fecha de hoy va en el mensaje de
  la persona para no romper el caché. `motor.ts`: `responder()` emite eventos (ruta, herramienta, texto,
  texto_descartado) para la pantalla del paso 3.
- **20 herramientas** en `herramientas/` (dinero, clientes, operación, personal, consulta). Cada una valida
  con zod (el JSON Schema sale de `z.toJSONSchema`) y llama a los MISMOS cálculos de las pantallas. Nunca
  lanzan: el error vuelve al modelo como texto para que corrija. Salida máxima 40.000 caracteres.
  **luna no tiene la consulta libre ni `describir_tablas`**.
  · ⚠️ La lista de vistas de `consulta.ts` va escrita a mano: una vista nueva en el esquema `agente` hay que
    agregarla ahí también.
  · Ordenar y cortar va en la base (`.order().limit()` sobre el RPC), no en JS (cartera, productos).
  · `resolverServicio` busca la categoría sin tildes; si hay varias o ninguna, le devuelve la lista al modelo.
- Cambios fuera de `agente/`, aditivos: `calcularLiquidacion(…, cliente?)` acepta una sesión (sin ella, la
  de siempre) y `ocupacion.ts` ganó `franjasDeReservas`/`ocupacionPorFranja` (día de la semana × hora sobre
  un rango, separando clase, alquiler e interno; a `Tramo` se le sumó `clase`).
- **El pequeño puede pasarle la pregunta al grande** (`pasar_a_analisis`, herramienta del motor, solo para
  luna): si sus herramientas no alcanzan, la pregunta empieza de cero con astra y el costo suma los dos
  intentos. Nació del banco: "¿qué niños llevan tres semanas sin venir?" se clasificó como consulta, luna no
  tiene la consulta libre y respondió "no puedo" (sin inventar, pero sin servir). Además el clasificador
  ahora sabe que "encontrar personas o casos por un comportamiento" es análisis.
- **Banco de preguntas**: `npm run agente:banco` (config aparte, `vitest.banco.config.ts`: con mergeConfig
  se SUMAN los `include` y correría toda la suite). Gasta en OpenAI; corre con service_role; deja el informe
  en `generated/` (no va a git). `BANCO_SOLO=3,5` corre solo esas. Separa las cifras que salen tal cual de
  los datos de las que calculó el modelo (esas se revisan a mano).
  · **Corrida del 24-nov-2026: 13 preguntas** (las 7 de Laura, 5 consultas rápidas y la de los niños que
    dejaron de venir). Ruta acertada 13/13 (tras el arreglo). **Todas las cifras verificadas contra la base**,
    también las que calculó el modelo (diferencias, porcentajes, sumas de luna por profesor). Costo: las 7 de
    Laura ≈ US$0,72 en total (US$0,05–0,19 cada una, 12–29 s); las consultas, menos de un centavo (4–7 s).
  · Cazó dos fallos míos: `describir_tablas` usaba `'; '` de separador y la puerta rechaza CUALQUIER punto y
    coma, también dentro de una cadena; y el de la ruta de arriba.
  · Hallazgos de negocio que salieron (para Laura, no se tocaron): en octubre hay **$88.489.000 en 3 facturas
    con el "Producto genérico" de Siigo (POS/WhatsApp)**, que caen en la categoría "Otro" y distorsionan
    cualquier comparación por servicio; **122 clases del planeador sin cerrar** del 3 al 24-nov (la
    asistencia de academia queda incompleta); y una persona inactiva (Ana Barbera) con matrícula activa.
- Pruebas: `tests/agente-motor.test.ts` (12, sin OpenAI ni base: definiciones estrictas, errores de las
  herramientas, costo, ruta, el bucle con un OpenAI de mentiras, el paso al grande y la ocupación por franja).

### ✅ Paso 3 · Pantalla (24-nov-2026)
- **`/agente`** (`page.tsx`): a la izquierda "Nueva conversación" y la lista de las suyas (en celular,
  plegada); a la derecha el chat (`chat.tsx`). `?c=<id>` abre una; si no existe o es ajena se abre como
  nueva, sin avisar que existe. **Sin preguntas sugeridas**: las hubo (las de Laura) y ella las quitó el
  24-nov-2026 porque "ensucian la interfaz"; queda solo el saludo de la mascota. No volver a ponerlas.
- **`POST /agente/chat`** (`chat/route.ts`, `maxDuration` 300): valida el rol OTRA vez (403), valida el
  cuerpo con zod (400) y responde por partes en NDJSON (`src/lib/agente/protocolo.ts`): `inicio`,
  `consultando` (la etiqueta humana de la herramienta), `texto`, `texto_descartado`, `fin`, `error`.
  **No viajan** el modelo, los nombres internos ni el costo (el reparto es invisible).
- `servicio.ts` (`atenderPregunta`) orquesta todo con piezas inyectadas: conversación (nueva o suya),
  historial (12 mensajes), guarda la pregunta, corre el motor, guarda la respuesta con herramientas,
  modelo, tokens y costo, y deja `agente.consulta` en `audit_log`. Si el agente falla, queda escrito en la
  conversación ("No pude responder…") para que no quede una pregunta huérfana. `conversaciones.ts`: lee con
  la sesión (y filtra por su id) y escribe con service_role.
- Si la persona cierra la pantalla, el agente termina igual y la respuesta queda guardada (no se le pasa
  la señal de cancelar al motor a propósito).
- La respuesta se pinta con **react-markdown + remark-gfm** (`respuesta.tsx`, `skipHtml`: el modelo no
  puede meter HTML); las tablas usan `.cdaf-table`. Debajo, plegado, **"Cómo lo calculé"**: fuente y periodo
  de cada consulta que salió bien.
- Al empezar una conversación nueva la URL pasa a `?c=<id>` con `history.replaceState` (sin navegar, para
  no cortar la respuesta) y al terminar `router.refresh()` pone al día la lista. El chat lleva
  `key={id ?? "nueva"}`, así que en ese momento se vuelve a montar con los mensajes guardados.
- Se borraron `src/lib/openai/agent.ts` y `agente/actions.ts` (con ellos, los dos fallos del agente viejo).
- Pruebas: `tests/agente-servicio.test.ts` (servicio con piezas de mentira, protocolo, 403/400 de la ruta)
  y `tests/agente-render.test.tsx` (la pantalla y una respuesta con tabla).
- ✅ **Verificado en el navegador con la sesión de Laura (24-nov-2026)**, en local contra la base real: una
  consulta ($45.051.666 de cartera), un seguimiento que usa la anterior ($500.000 con más de 30 días) y un
  análisis con tabla (servicios más exitosos); la dirección pasa a `?c=`, la lista se pone al día y en la
  base quedan modelo, consultas, tokens, costo y la bitácora. Costó US$0,076 y la conversación de prueba se
  borró (la bitácora se dejó). Arreglado en esa prueba:
  · `.cdaf-table` no le da espaciado a los `<th>` (las pantallas se lo ponen a mano): `respuesta.tsx` mapea `th`.
  · Al abrir una conversación no bajaba al final: un `scrollIntoView` suave se corta mientras se pinta el
    markdown. Ahora salta con `scrollTop` y deja de seguir si la persona sube a leer (`seguir`).
  · En celular una tabla ancha desbordaba TODA la página: un item de grid tiene `min-width: auto`; va
    `grid-cols-[minmax(0,1fr)]` también en una columna.

### ✅ La mascota "Agente CDAF" (24-nov-2026, pedido de Laura)
Laura quiso el agente como mascota tipo chat de página web, presente en toda la plataforma, sin tener que
ir al módulo. Nombre decidido por ella: **"Agente CDAF"**. Imagen: una pelota de tenis con gorra, visor y
diadema (la mandó ella; `public/agente/mascota.png`, 384 px con fondo transparente; `next/image` la sirve
optimizada).
- **`agente/mascota.tsx`**: botón flotante abajo a la derecha en todas las pantallas de `(app)`; lo pinta
  `(app)/layout.tsx` SOLO si el rol tiene `agente_ia`. Al tocarlo abre una ventana de chat (computador: 25rem
  × hasta 40rem, `rounded-2xl shadow-xl`, cabecera `bg-stadium` con la mascota). Botones: nueva
  conversación, ver en pantalla completa (`/agente?c=<id>`), cerrar (también con Esc). En `/agente` no se
  pinta (ahí está el chat en grande).
- **Celular = ventana flotante** (opción A que escogió Laura el 24-nov-2026, al verla en su iPhone ocupando
  toda la pantalla): 12 px a los lados, desde debajo del encabezado (`top-16`) hasta encima de la mascota
  (`bottom-24`), que queda visible para cerrarla. **El teclado**: en iPhone la página no se encoge, solo la
  parte visible, y la ventana quedaba detrás del teclado. `useAreaConTeclado` lee `window.visualViewport` y,
  con el teclado abierto, pone `top`/`bottom` en línea para que la ventana quepa en lo visible y esconde la
  mascota. Probado con un `visualViewport` simulado y **confirmado por Laura en su iPhone el 24-nov-2026**
  ("se ve bien"). Ojo al medir en la vista oculta del navegador: el estilo se refresca tarde y la primera
  medición sale vieja.
- **Vive en el layout: cambiar de pantalla no la desmonta**, así que la conversación y una respuesta que
  siga llegando se conservan (verificado: se preguntó en Cartera, se pasó a Clientes y la respuesta llegó).
  Tras recargar, retoma la conversación de la pestaña (`sessionStorage` `agente-cdaf:conversacion` +
  `GET /agente/chat?c=<id>`, mismo guardia que el POST). Al volver de `/agente` se pone al día con el GET.
- Aviso: con la ventana cerrada, un punto lima en la mascota que **parpadea mientras responde** y queda fijo
  cuando llega la respuesta; abrir o cerrar la ventana lo apaga.
- Las dos caras comparten `use-chat-agente.ts` (estado y envío) y `piezas.tsx` (lista con su desplazamiento,
  caja de pregunta, bienvenida, `MensajeAgente`, la mascota como avatar). `compacta` = la ventana.
- z-index 30: por debajo del menú lateral en celular (40), de los diálogos y de la campanita (50/40).
- ⚠️ La regla de React del proyecto (`react-hooks`) marca como error escribir un ref durante el render y
  llamar `setState` dentro de un efecto: retomar la conversación va en el clic, no en un efecto.
- Probado en el navegador con la sesión de Laura (computador y celular); las 2 conversaciones de prueba se
  borraron. Prueba de render de la mascota en `tests/agente-render.test.tsx`; del GET en `agente-servicio`.

### Pendiente: medir el mes de prueba
Sin tope de gasto en OpenAI durante el primer mes (Laura). Al cerrarlo, sumar `agente_mensaje.costo_usd`
(el costo de cada respuesta, clasificación incluida) y revisarlo con ella. Fases 2–4 del plan, después.

## 🟢 Preinscripciones en academias (13-dic-2026, pedido del club · PUBLICADO ese día, commit `aa735ad`)
El club pregunta por un Google Forms («RENOVACION DE CUPO 2027») quién sigue el próximo semestre. Laura pidió
verlo en la plataforma: la etiqueta **«Preinscrito»** por niño. Diseñado el 11-dic, construido el 13-dic
(«Sí, construye») y **publicado el mismo día** («Sí, publícalas»). **Falta conectar la lectura de la hoja** (abajo).

| Dónde | Qué |
|---|---|
| `/academias` | Franja «Preinscripciones de tenis/pádel»: cuántos van, barra, cuándo se revisó la hoja y cuántas respuestas hay por revisar |
| `/academias/[id]` | Columna **Preinscripción** en la matrícula (un clic marca o quita), contador con barra y filtro Todos / Preinscritos / Sin preinscribir |
| `/academias/clase/[id]` | La misma etiqueta junto a cada niño de la lista |
| `/academias/preinscripciones` | Avance por academia, la bandeja **«Por revisar»** y, solo para el superadministrador, «Abrir una temporada nueva» |
| Excel de inscritos | Columna «Preinscrito · <temporada>»: Sí / No / No continúa |
| `/api/preinscripciones/hoja` | Por donde LLEGA la hoja del formulario (sin sesión, con secreto) |

**Decisiones de Laura:** la marca es **por niño y por deporte** (el formulario solo dice TENIS o PADEL) · marcan
SA, coord. administrativo y coord. deportivo; **recepción solo ve** · va por **temporada** («Primer semestre
2027», id 1): la siguiente la abre el superadministrador **con un botón, no por fecha**, arranca de cero y la
anterior queda de historial · la hoja se revisa **sola cada 4 horas, sin botón «Actualizar ahora»**, y la
pantalla dice cuándo fue la última revisión · **nunca se marca adivinando**: lo dudoso va a «Por revisar» ·
si el formulario dice NO, la etiqueta es roja **«No continúa»** · el nombre de la etiqueta es «Preinscrito».

- **Tablas** (migración `20261213100000`, aplicada y verificada): `preinscripcion_temporada` (una abierta a la
  vez), `preinscripcion_respuesta` (una fila por deportista del formulario; estado `aplicada | por_revisar |
  descartada`) y `preinscripcion` (la marca: temporada + inscripción, estado `preinscrito | no_continua | sin`,
  origen `formulario | manual`). Sin marca = sin preinscribir.
- 🔒 **Nadie escribe las tablas directo** (solo SELECT para SA, coordinaciones y recepción). Todo va por
  funciones que validan el rol por dentro: `preinscripcion_marcar`, `preinscripcion_resolver`,
  `preinscripcion_temporada_abrir` (solo SA), `preinscripcion_por_revisar`, `preinscripcion_resumen`.
  Verificado simulando sesiones y revirtiendo: recepción lee y no marca; las dos coordinaciones marcan; nadie
  inserta directo; profesor y Gestión de Eventos ven 0 filas; solo el SA abre temporada.
- **La regla de cruce vive en la base, en UN sitio: `preinscripcion_procesar(p_valores, p_simulacro)`** (solo
  service_role). Recibe la hoja tal cual (primera fila = títulos) y **busca las columnas por su TÍTULO**
  (deportista, acudiente, academia, continuar); si falta una, falla diciéndolo. Una respuesta por deportista,
  idempotente (misma marca temporal + nombre + deporte = la misma). Cruce por palabras del nombre, sin tildes
  ni mayúsculas, **solo contra niños con inscripción activa en ese deporte**: nombre idéntico → marca; uno
  contiene al otro con 2 palabras o más y hay UN solo candidato → marca; lo demás → «Por revisar» con su
  motivo (`sin_cruce`, `varios`, `deporte`). Un nombre de una sola palabra no cruza con nadie.
- **La marca puesta a mano manda**: el formulario nunca pisa una de origen `manual`.
- **Mientras una respuesta esté en «Por revisar» se reintenta en cada revisión**: si inscriben al niño, cruza sola.
- **Cómo llega la hoja (la hoja es de Sebastián Niño; Laura la ve como lectora):** no se publica ni se comparte
  con una cuenta del sistema (tiene datos de menores). Un **script de Google** (`scripts/preinscripciones-apps-script.gs`)
  que corre con la cuenta de Laura la lee cada 4 horas y la envía a `/api/preinscripciones/hoja` con el
  encabezado `x-sync-secret` (= `PREINSCRIPCIONES_SECRET`). La ruta comprueba el secreto y que la hoja sea la
  de la temporada abierta, y llama a `preinscripcion_procesar`; si falla, guarda el error
  (`preinscripcion_fallo`) y la pantalla lo muestra en rojo. Sin revisión en más de 8 horas → aviso ámbar.
  ⚠️ `/api/preinscripciones` está en `PUBLIC_PATHS` del middleware: es la única ruta de `/api` y entra sin sesión.
- **Carga a mano** (mientras no esté el script): `npm run preinscripciones:cargar -- <hoja.csv>` (simulacro;
  `-- --apply` escribe). Usa la misma función.
- **Cargado el 13-dic-2026 con la hoja real**: 29 respuestas, **36 deportistas → 34 marcados solos, 2 por
  revisar**: «Pero Moreno Gómez» (parece Pedro Moreno, niño demo m606 de la Recreativa Tenis) y «Agustín Santa
  Bonilla» (hermano de Alicia, ficha 428; no está en academias). Ese día: Recreativa Tenis 28 de 130 ·
  Competencia Tenis 1 de 14 · Recreativa Pádel 5 de 29 · Competencia Pádel 0 de 4.
- ✅ **Las 2 por revisar, decididas por Laura el 13-dic-2026** (hechas en SQL a su nombre):
  · «Pero Moreno Gómez» **es Pedro Moreno** (m606, inscripción 238): resuelta con `preinscripcion_resolver(72, 238)`;
    Recreativa Tenis quedó en **29 de 130**. El formulario trae su apellido completo (Moreno Gómez) y su acudiente
    real, Jorge Alberto Moreno Angel; la ficha demo (588) no se tocó.
  · **Agustín Santa Bonilla sí es hermano de Alicia**: creado como miembro **1931** de la ficha 428, solo con el
    nombre (sin documento ni fecha) y **SIN academia a propósito**: Laura pidió no matricularlo hasta que el club
    confirme en cuál. Su respuesta (50) **se queda en «Por revisar»**: cuando lo inscriban en una academia de
    tenis cruza sola en la siguiente revisión. No descartarla.
- Pruebas: `tests/preinscripciones.test.tsx` (23: la regla en simulacro, las pantallas, los permisos y la ruta)
  y `tests/academias-exportar.test.ts` (+2). Permisos por rol con `roles.mjs` (sesiones simuladas, revertido).
- ✅ **Conectado el 13-dic-2026**: Laura puso la clave en Vercel e instaló el script en su Google; su ejecución de
  las 12:52 p. m. llegó a producción (36 respuestas, 35 marcadas, 1 por revisar) y `revisada_el` cambió. Desde ahí
  corre sola cada 4 horas. Tropiezos de ese día, por si se repiten: (a) una variable nueva en Vercel no sirve
  hasta redesplegar (la ruta respondía 503); (b) la clave pegada a mano no coincidía (401) — se resolvió copiándola
  al portapapeles con `grep '^PREINSCRIPCIONES_SECRET=' .env | cut -d= -f2 | tr -d '\n' | pbcopy`; (c) un
  redespliegue sin cambios de código falló en Vercel y el reintento pasó.
  ⚠️ **Al abrir la temporada siguiente** hay que cambiar `HOJA_ID` en el script de Laura por la hoja nueva: la ruta
  rechaza (409) una hoja que no sea la de la temporada abierta. Si la hoja deja de llegar, Google le avisa a Laura
  por correo y la pantalla lo muestra en ámbar a las 8 horas. Nadie ha visto las pantallas con sesión real aún.

## Pendientes conocidos

### 📌 Lista vigente (revisada con Laura el 30-sep-2026 — ESTA es la lista; lo de abajo es historia)
Se revisa y se evacúa punto por punto a medida que avancemos (Laura, 30-sep-2026). Al cerrar uno,
tacharlo aquí con la fecha; al abrir uno nuevo, agregarlo aquí y no en otro sitio.

**Datos que tiene que entregar el club**
📎 **Los puntos 1–5 van en UN solo Excel para el club:** `docs/CDAF-datos-pendientes-ninos-academias-2026-09-30.xlsx`
(3 hojas: datos por completar · confirmar quién es · corregir datos; celdas amarillas = las llena el club; una fila
de ejemplo en gris por hoja; sin ids internos salvo una columna "Ref. interna"). Reemplaza al
`ninos-por-confirmar-tenis-2026-09-30.xlsx` del mismo día. Cuando vuelva lleno, se carga con script en simulacro.
1. **15 niños de tenis con datos demo** (miembros 594–608, fichas 578–590): documento, nacimiento, EPS, RH
   y acudiente real en vez de "POR CONFIRMAR". Laura les mandó `docs/ninos-por-confirmar-tenis-2026-09-30.xlsx`
   el 30-sep. Al volver: script idempotente, simulacro primero; si alguno ya existía, fusionar, no duplicar.
2. **3 niños ambiguos** sin cargar por venir solo con nombre de pila: "EMMA" (Cristian sáb 11:00), "LUCIANA"
   (Jorge mié 15:30), "JULIA" (Yeison mar/jue 18:00). Se agregan desde la clase cuando digan el apellido.
3. **3 niños incompletos**: Simón Mosquera (documento y fecha) · Esteban Giraldo (fecha) · Valentín Ramírez
   (m92: su propio documento; hoy tiene la TI 1037607268 de su hermano Clemente).
4. **Matías y Elena Restrepo** comparten el documento 1017204187 (m584 / m428, ficha 430): de quién es y el
   real del otro. Matías (4 años) debería ser RC, no TI.
5. ~~Salomón Agudelo (ficha 572): documento y fecha~~ → **ya cargados** (TI 1035002915, 05-dic-2012; visto el
   30-sep al armar el consolidado).
6. **9 fichas con nombre repetido** sin nada en común (Andrés Zapata, Daniel Uribe, Diego Chalarca, Enrique
   Mateus, Isaak Ruiz, Jorge Moreno, Laura Restrepo, Manuel Mejía, Santiago Correa). No fusionar sin preguntar.
7. **8 cédulas de adultos en conflicto** con EasyCancha (`docs/cedulas-en-conflicto.md`).
8. **Juan Cruz sigue con `test@gmail.com`**: no puede entrar hasta que Laura le cargue el correo real desde
   `/empleados/[id]/editar`.

**Decisiones / tareas de Laura**
9. **Rotar las claves** de Supabase (PAT) y Siigo (access_key) compartidas en el chat. Al rotarlas: `.env` y
   los secretos de la Edge Function `siigo-sync`.
10. **Respaldo al minuto (PITR)** de Supabase: hoy es diario (un borrado por error cuesta hasta un día). Se
    paga aparte.
11. ~~Cuenta de Resend del club~~ → **YA EXISTE y funciona en producción** (visto el 2-oct-2026: cuenta
    `agentecdaf` en Resend, dominio `alejandrofallacd.com` verificado hace 2 meses, correos "Tu clase fue
    confirmada" entregados a clientes reales). O sea que Vercel SÍ tiene `RESEND_API_KEY`/`RESEND_FROM`;
    la nota de DESPLIEGUE.md estaba vieja. Lo único que sigue con la cuenta de Vena Digital es el `.env`
    LOCAL: un correo enviado desde el Mac sale por la cuenta de Vena, no por la del club.
12. ✅ **Registro y consentimiento digital por QR: ABIERTO EN PRODUCCIÓN el lunes 5-oct-2026.** Laura puso
    `REGISTRO_PUBLICO=1` en Vercel y redesplegó; verificado que `/registro`, `/registro/datos` y
    `/registro/consentimiento` abren y que `/registro/correo-prueba` da 404. Su prueba real (ficha 663
    "Laura Salazar", acudiente Marta Leon, firma 0a5715aa…) funcionó de punta a punta y se borró el mismo
    día con rastro (`audit_log` `cliente.borrar_prueba`, entity_id 663); bandeja, firmas y bucket en cero.
    Desde aquí TODO lo que llegue es real: no borrar nada sin medir. Lo de abajo es la historia.
    Antes: EN CONSTRUCCIÓN. Fases 0–3 hechas el 1-oct-2026 y esa
    misma noche el rediseño de las dos pantallas públicas (datos "A · Paso a paso", consentimiento "C ·
    Resumen primero", facturación obligatoria; commit `40e92fc`). La página pública completa existe pero
    está cerrada en producción: falta `REGISTRO_PUBLICO` en Vercel.
    **2-oct-2026**: Laura revisó y pidió ajustes (aplicados: sin textos explicativos, un solo acudiente,
    consentimiento unificado, versión de escritorio) y se construyó la **Fase 4**: `npm run qr:registro`
    (QR limpio, con logo y SVG, verificados con lector), handoff.md actualizado (§2, 4, 5, 6, 13, 14, 16)
    y la guía para el club `docs/registro-qr-arranque.md`. **Queda la APERTURA**, que depende del club:
    (1) imprimir el QR y fijar el día, (2) ese día poner `REGISTRO_PUBLICO=1` en Vercel, (3) prueba real
    de Laura con el QR impreso (registrar, firmar, ver el PDF, anular con motivo), (4) borrar la ficha
    de prueba 598 (miembros 615/637/689, acudiente 177, 4 firmas, documentos, objetos del bucket).

**Construir / revisar (agente), sin prisa**
13. **"Olvidé mi contraseña"**: apuntar el SMTP de Supabase a Resend (depende del punto 11). Hoy la clave la
    asigna el SA.
14. **`www` → raíz en Vercel**: verificado el 30-sep que `www.alejandrofallacd.com` sigue sirviendo la app
    aparte (200, sin redirect). Sesión distinta por host → parece que "lo sacó". Se arregla en el panel de
    Vercel, sin código.
15. **Facturas de torneo fuera de la ventana −5/+10**: revisar con los torneos ya corridos si hace falta un
    buscador por número de factura en la ficha del evento.
16. (Limpieza técnica) retirar `profesor_valor_clase` / `profesor_compensacion`: todos los entrenadores están
    en el modelo de reglas.
17. **Campo propio de "personas"** en `paquetes_catalogo`, solo si algún día quieren filtrar o reportar por
    eso. Hoy va en el nombre y `personasDe()` lo lee de ahí.
18. **Otras pantallas que sacan "hoy" del reloj del servidor (UTC)** — el dashboard e `/ingresos` ya se
    arreglaron (1-oct-2026, `hoyBogota()`); quedan por revisar las de servidor en `/cartera`, `/clases`,
    `/cierre`, `/liquidacion`, `/horas`, `/clientes` y `/agente` (`grep -rn "getDate()\|toISOString().slice"`).
    De 7 p. m. a medianoche pueden creer que ya es mañana.
19. ✅ **RESUELTO el 23-oct-2026: `npm test` en verde (383/383, seis corridas seguidas).** Se arreglaron 10
    pruebas que dependían de datos reales, sin tocar código de la app: las de fotos miran solo las rutas que
    siembran (la tarea nocturna SÍ borra; las fotos reales de 30–45 días eran las que estorbaban); el coord.
    administrativo se busca por rol; el paquete clonado lleva `precio` (obligatorio desde el 30-sep);
    `cierre-planeador` toma su clase de `academia_pendientes` la semana que viene (la semana fija de octubre
    ya tenía clases cerradas) y arranca cada transacción bloqueando y vaciando `academia_pausa`, porque
    `academias-render` guarda una pausa REAL unos segundos y, si coincidían, fallaba al azar; `registro-rls`
    ya no espera "ninguna versión vigente" (la v6 está abierta). Melissa Hurtado ya no aparece. Historia:
    **6 pruebas en rojo que dependen de datos reales** (ya fallaban el 1-oct-2026, antes del arreglo de
    fechas): 3 de "borrar las fotos al mes" en `turnos-marcar.test.ts` (cuentan TODAS las fotos vencidas y ya
    hay reales de más de 45 días) y 1 de `cobro-clase.test.tsx` (mover una clase cerrada entre paquetes).
    **+2 desde el 1-oct** en `turnos-marcar.test.ts` › "el coordinador administrativo ve el reporte": usan a
    **Sebastián Niño** (`snino777@gmail.com`) como coord. administrativo y **el club lo pasó a coord.
    deportivo**, así que ve 0 turnos (correcto para su rol nuevo). Hoy el único coord. admin es Juan
    Fernando, que marca turno: hay que rehacer la prueba sin depender de quién tenga el rol.
    **+1 desde el 1-oct (noche)** en `academias-render.test.tsx` › "nadie queda matriculado sin ninguna
    clase": **Melissa Hurtado** (miembro 604, una de las 15 niñas demo del 30-sep) está matriculada en
    Recreativa Tenis (inscripción 235) **sin ningún día**. Es un dato, no código: hay que ponerla en su
    clase o retirarla desde `/academias`; con eso la prueba vuelve a verde.
20. **El reporte de horas se usa para pagar DESDE OCTUBRE de 2026** (Laura, 1-oct-2026): el club apenas se
    está adaptando a marcar y desde octubre lo usará "más juiciosamente". **Septiembre NO se paga con el
    reporte**, así que sus turnos con la salida en otro día (Juan Fernando 1→21-sep ≈ 480 h; Camila 1 y
    4-sep; Santiago 1 y 2-sep) **no hace falta corregirlos** para la nómina. Lo que sí hay que vigilar es
    octubre en adelante: el aviso de "no cerró" y la marca "La salida es de otro día" del Excel son las
    señales. Se corrigen desde `/horas/[id]` → Corregir (solo SA).
    ⚠️ **Medido el 10-nov-2026: de octubre para acá hay SEIS turnos así, sin corregir**, y sus horas están
    entrando al reporte con el que se paga: Camila 4→5-oct (24,7 h), 16→19-oct (63,3 h), 20→21-oct (25,1 h),
    2→3-nov (24,2 h) y 6→10-nov (99,6 h); Santiago 16→17-oct (15,1 h). Pasa porque, si alguien olvida
    cerrar, al día siguiente su pantalla le sigue ofreciendo "Cerrar turno" y el turno queda cerrado con
    todas esas horas. ✅ **Bloqueado ese mismo día** (migración `20261110110000`): un turno de una jornada
    anterior ya no se puede cerrar desde la pantalla. **Los seis de arriba siguen sin corregir**: los
    arregla el superadministrador, uno por uno, preguntando la hora real de salida.
21. **Preinscripciones (13-dic-2026): publicadas y conectadas.** Queda 1 respuesta en «Por revisar»: Agustín
    Santa Bonilla (m1931, ficha 428), creado sin academia: falta que el club diga en cuál se matricula, y sus
    datos (documento, nacimiento). Y que Laura revise las pantallas con su sesión.
22. **Dos niños matriculados sin ningún día** (visto el 13-dic-2026, Academia Recreativa Tenis): Gabriela Cardona
    (inscripción 275, del 26-nov) y Tomás Salazar (279, del 11-dic). Ponerlos en su clase o retirarlos; mientras
    tanto falla la prueba "nadie queda matriculado sin ninguna clase".
23. **Paquete 63 (Carolina Alvares) descuadrado** (visto el 13-dic-2026): dice 9 clases consumidas y tiene 8
    realizadas. Falla la prueba de `cobro-clase`. Revisar cuál descuento sobra.
**Cerrados (no reabrir ni reproponer):** reglas de Yeison, Graciano, Cristian, Mauricio y Sebastián (todas
aplicadas) · correos de los profesores (solo falta Juan Cruz, punto 8) · quién es Mauricio · importador de
academias (tenis y pádel cargados) · academias de pádel · catálogo estándar de paquetes (30-sep) · Carlos es
empleado directo · colegios de 1 hora · clase 400 a $50.000 es correcta · particulares anteriores al 15-sep
revisadas · aviso de profesor sin reglas (lo hace Laura) · cruce academia–Siigo (descartado) · vigencia de
las reglas · formulario de cliente · datos de Simón Mejía Cadavid · el agente ya lee Siigo · regla de
paquetes para Victor Acosta ("de momento dejémoslo así") · centro de costos de Siigo (descartado dos veces)
· partir la factura de torneo por línea · excepciones de permisos por usuario.

### Historia de los pendientes
- 📅 **Semana del 10-ago-2026 — revisar la ventana de candidatas con el torneo del 7-8 de agosto ya
  corrido.** Se aplazó a propósito para medir el comportamiento real en vez de construir a ciegas.
  Dos preguntas: (a) ¿la ventana −5/+10 capturó todas las facturas del torneo?, (b) ¿hace falta el
  buscador por número de factura para atar las que caigan fuera? El club dice que los pagos entran el
  día del torneo, así que lo esperable es que sí alcance.
- Rotar tokens expuestos en chat: PAT de Supabase y access_key de Siigo (Laura debe regenerarlos).
- **Apuntar el SMTP de Supabase a Resend** → habilita enlace de "olvidé mi contraseña" y confirmación
  al cambiar de correo. Hoy ambos flujos van por el SA.
- ✅ **Correos de los profesores: LISTO** (verificado 22-sep-2026). Todos tienen el suyo y todos han
  iniciado sesión al menos una vez, Juan Cruz incluido.
- ✅ **Reglas de pago de Yeison Bedoya — APLICADAS** el 16-sep-2026 (ver su tabla de franjas arriba).
  Con esto **los 9 entrenadores activos tienen reglas**; ya no queda nadie liquidándose en $0 por no
  estar configurado.
  ✅ **Después de las 9 p. m. no dicta: el club cierra a las 9** (Laura, 24-sep-2026). No hace falta
  banda; si algo cae ahí, la regla 54 lo muestra con nombre. **Los domingos tampoco dicta después de
  la 1 p. m.** (Laura, 24-sep-2026): mismo criterio, sin banda; la 54 es la red.
- ✅ **RESUELTO el 24-sep-2026 con la VIGENCIA de las reglas** (ver "📅 Vigencia de las reglas"):
  desde ese día, un cambio solo mueve la liquidación desde el mes elegido. Lo de abajo sigue siendo
  cierto para los cambios ANTERIORES a esa fecha, que ya estaban aplicados:
- ⚠️⚠️ **Cambiar una regla REESCRIBÍA el pasado en pantalla.** La
  liquidación se calcula al vuelo y **no se persiste** (ya está dicho más arriba a propósito de las
  24 h), así que tocar `profesor_regla` hoy cambia también lo que la pantalla muestra para meses ya
  pagados. Pasó el 16-sep-2026 con los tres cambios de nómina: a Graciano agosto le subió de
  $2.164.996 a $2.219.996, y a Cristian agosto y septiembre le pasaron de $485.000 y $710.000 a
  $3.500.000. **Laura revisó y confirmó que los pagos ya hechos estaban correctos y NO se ajustan**
  (16-sep-2026) — o sea que para esos meses la pantalla y lo que de verdad se pagó **no cuadran, y
  está bien**. No "arreglar" esa diferencia ni proponer un backfill.
  💡 Es el argumento más fuerte a favor de **persistir la liquidación** el día que se retome: hoy no
  existe forma de saber por código qué se pagó de verdad, solo qué se pagaría con las reglas de hoy.
- 📅 **Vigencia de las reglas de pago** (migraciones `20260924160000_reglas_vigencia` y
  `20260924161000_reglas_orden_contiguo`, 24-sep-2026, pedido de Laura: *"si cambian las reglas,
  que cuente desde el mes en que se aplicó el cambio"*).
  · `profesor_regla.vigente_desde` / `vigente_hasta`. **Cada clase se paga con la regla vigente EL
    DÍA de la clase**; salario y % de Siigo, con la vigente el primer día del periodo (los cambios
    arrancan siempre un día 1 y el periodo nunca cruza de mes, así que da lo mismo).
  · Qué significa cada fila: `activo` = juego ACTUAL (lo que se ve y edita; puede arrancar en un mes
    futuro) · `activo=false` + `vigente_hasta` = versión VIEJA que sigue pagando los meses que cubrió
    · `activo=false` sin `vigente_hasta` = apagada antes de existir la vigencia (Joaquín 7 y 8,
    Cristian 11 y 12, Juan 31): **no cuenta en ningún mes**, igual que antes. Por eso "está activa"
    ya NO es lo mismo que "paga": la liquidación filtra con `cuentaEnLiquidacion` + `vigenteEl`
    (`src/lib/reglas-vigencia.ts`), y los demás lectores (`staff_docentes`, planeador, ficha) siguen
    con `activo`, que es lo correcto para "¿qué reglas tiene hoy?".
  · **Guardar desde la ficha ya no borra y reescribe.** Pide "¿Desde qué mes aplican los cambios?"
    (por defecto el mes actual) y `planGuardarReglas` decide: lo idéntico se queda quieto (mismo id);
    lo que cambia se CIERRA el último día del mes anterior y entra de nuevo desde el día 1; lo que
    arrancaba ese mes o después se BORRA (nunca pagó antes). Se aplica en UNA transacción con el RPC
    `profesor_reglas_aplicar` (SECURITY INVOKER: la RLS SA/CA decide) — antes eran dos llamadas y si
    la segunda fallaba el profesor quedaba sin reglas.
  · ⚠️ **El ORDEN cuenta como cambio**: reordenar cierra y vuelve a crear, porque el orden decide
    cuál gana (el sábado de Graciano). Por eso la migración 20260924161000 dejó el `orden` sin
    empates (0..n-1 por profesor; había empates en Graciano, Jorge y Sebastián, entre reglas que no
    se pisan, así que no movió plata). La liquidación ordena por `orden, id`.
  · **Mes pasado = corrección**: se puede elegir, la pantalla avisa en ámbar, y recorta también las
    versiones viejas que se crucen para que nunca paguen dos reglas la misma clase.
  · Las existentes arrancan el **1-jun-2026** (inicio de la historia), así **ninguna cifra ya mostrada
    se movió** — verificado comparando la liquidación jun–oct (mes, q1 y q2) antes y después, línea
    por línea. La única diferencia fue a propósito: **Mauricio Calderón** arranca el **1-sep-2026**
    (entró en septiembre), así que ya no sale cobrando $5.000.000 en junio–agosto.
  · La ficha muestra "Paga desde el 1 de …" en las reglas que no arrancan en junio, y un plegable
    **"Reglas anteriores"** con las versiones cerradas y su rango de fechas (solo lectura).
  · 🐛 **De paso, un error que ya existía**: `guardarReglas` solo guardaba `servicio_id` en las
    reglas de % de Siigo, así que **guardar desde la ficha borraba el "¿Qué academia?"** (agregado
    ese mismo día): la regla de Recreativa de Leo habría vuelto a pagar $90.000 también en sus clases
    de Competencia. Ahora se guarda también en las reglas de academia.
  · Prueba: `tests/reglas-vigencia.test.ts` — la lógica sola y un recorrido de punta a punta sobre
    Dairon (profesor inactivo, sin clases): $1M desde agosto → $2M desde octubre → corrección a $3M
    desde septiembre; agosto nunca se mueve y octubre nunca queda con dos salarios. Deja sus reglas
    como estaban y lo comprueba.
- ✅ **Sebastián Niño Mora: la academia va dentro de su salario** (Laura, 24-sep-2026) → regla
  "Academia · cubierta por salario fijo" en $0. Y **SÍ cuentan para su tope de 140** (Laura,
  24-sep-2026): es justo lo que ya hace `comision_umbral`, que cuenta todas las clases realizadas del
  mes sin mirar el tipo. No cambiar ese conteo. Tiene salario fijo + "Comisión desde la clase 141"
  (`comision_umbral`, concepto `clase` = comodín), y el comodín **sí casa con academia**
  (`liquidacion.ts`, `r.concepto !== "clase"`). Pagan $0 igual —la academia no tiene valor
  facturado—, pero `comision_umbral` cuenta **TODAS** las clases realizadas del mes sin mirar el tipo,
  así que sus ~38 de academia al mes le acercan el umbral a las particulares. **Hoy no mueve plata**:
  38 de academia + ~7 particulares = ~45, lejos de 140. Decisión pendiente para cuando se retome
  nómina: (a) darle la regla "Academia · cubierta por salario fijo" en $0 como a los otros tres, y
  (b) decidir si la academia debe contar para el tope. La (a) sola NO arregla la (b).
- ⚠️ **Dos niños quedaron con el DOCUMENTO DE SU HERMANO** (23-sep-2026), que es el error que traía
  el Excel: **Valentín Ramírez (m92) tiene la TI `1037607268` de Clemente (m371)**, y **Matías
  Restrepo (m584) la `1017204187` de Elena (m428)**. Un documento es de una sola persona: así, una
  factura de Siigo o una reserva que llegue con ese número no sabe de cuál de los dos es. Hay que
  pedir los documentos REALES. Además a Valentín le falta la fecha de nacimiento, y Matías (nacido
  en 2022, 4 años) figura como TI cuando a esa edad en Colombia es RC — otra señal de que se copió.
  Ya están matriculados igual: el importador cruza documento Y nombre.
- ✅ **"Mauricio" es Mauricio Calderón, profesor de tenis** (perfil creado por el club el 23-sep).
  Se le marcó tenis y se le creó el alias de EasyCancha `mauricio` (ya son 11).
  💼 **Reglas de pago: SALARIO FIJO PURO de $5.000.000 mensuales, todo incluido** (Laura,
  24-sep-2026): ninguna comisión, ni por clase ni por academia. Mismo esquema que Cristian Castro:
  "Salario fijo" (id 62) + "Academia · cubierta por salario fijo" $0 (id 63) + "Clases · cubiertas
  por salario fijo" $0 (id 64, comodín `clase`), para tapar los dos frentes. Insertadas por SQL con
  rastro en `audit_log` (id 1769). Al cargarlas no tenía ninguna clase registrada.
- ~~D3 · catálogo estándar de paquetes~~ → hecho el 30-sep-2026 (precio por cliente + catálogo limpio, ver Paquetes).
- Retirar `profesor_valor_clase` / `profesor_compensacion` cuando se confirme que nadie vuelve al
  modelo viejo de pagos a profesores (hoy TODOS los entrenadores están migrados a reglas).
