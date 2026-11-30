# Pruebas de Registration

Pruebas funcionales con DOM, autenticación y API simulada. No renderizan páginas,
generan previews ni toman capturas; la revisión visual corresponde al usuario.

Requieren Node.js 20 o posterior. Las pruebas DOM utilizan `jsdom` 26, instalado
fuera del repositorio, sin añadir dependencias ni un proceso de build:

```powershell
$registrationTests = Join-Path $env:TEMP 'lumora-extras-validation'
npm install --prefix $registrationTests --no-package-lock --no-audit --no-fund jsdom@26
$env:NODE_PATH = Join-Path $registrationTests 'node_modules'
node --test tests/registration-view-loading.test.cjs tests/registration-payments-loading.test.cjs tests/registration-dashboard-api.test.cjs tests/registration-dashboard-rankings.test.cjs tests/registration-extras.test.cjs tests/registration-fees.test.cjs tests/registration-category-confirmation.test.cjs
```

## Carga por subvista

La página general carga únicamente los metadatos comunes del evento
(`GET /api/events/:id/info`) y abre la subvista solicitada por el hash, o Dashboard.
Cada controlador se inicializa una vez, conserva su propio contexto y vuelve a
consultar sus recursos al entrar. Las respuestas de otra entrada, evento o sesión
se descartan. Las notificaciones de otras pantallas no disparan cargas de listas
en pestañas ocultas.

| Subvista | Consultas al entrar |
| --- | --- |
| Dashboard | `/api/registrations/dashboard`: tarjetas, ambos top 5 y las dos series temporales de organización. `/api/schools?event_id=…` solo al abrir el buscador de escuelas |
| Datos de escuela | `/api/schools/:id` |
| Participantes | `/api/participants` con ámbito de evento/escuela; organización también carga escuelas para su filtro |
| Inscripciones, escuela | Categorías, estilos e inscripciones propias; disponibilidad si el evento usa cupos |
| Inscripciones, organización | Categorías, estilos, escuelas e inscripciones; disponibilidad si el evento usa cupos |
| Escuelas | `/api/schools` |
| Categorías | `/api/registrations/categories` |
| Estilos | `/api/registrations/styles` |
| Cupos | Cupos, categorías y estilos de su propio contexto |
| Sincronización | Categorías, estilos, escuelas e inscripciones de su propio contexto |
| Pagos | `/api/registrations/payments?event_id=…`; organización también carga escuelas para filtros y altas; school consulta `/api/extras/account/discount` si están habilitados los descuentos |
| Extras | Catálogo o listado correspondiente; reservas, participantes o productos necesarios para esa vista |

Los formularios piden sus dependencias adicionales al abrirse: participantes para
crear/editar una inscripción, datos de escuela para la inscripción individual,
categorías/estilos/suplementos para el modal de suplementos, etc. Packs carga su
propio listado de workshops para comprobar la composición completa del evento.

Pagos conserva sus tablas, facturas, filtros, archivos y operaciones originales.
Se ha retirado su bloque económico y su cálculo en frontend. Dashboard utiliza
la economía de `/api/registrations/dashboard`. Ninguna de las dos pantallas consulta
`/api/extras/admin/finance-summary` ni `/api/extras/account/summary`.
Las escuelas pueden aplicar y retirar códigos desde Pagos cuando `hasDiscounts`
está activo, mediante `/api/extras/account/discount` (GET/POST/DELETE).
El resumen y los descuentos del detalle de una escuela siguen usando sus rutas
`/api/extras/admin/accounts/:accountId/summary` y `/discount`, al abrir su subpestaña.

Cambiar idioma o filtros locales no recarga resúmenes ni catálogos. Los filtros de
reservas sí consultan su listado filtrado. Las escrituras recargan únicamente la
vista correspondiente si sigue activa; las demás se actualizan al entrar.
No hay polling ni reintentos automáticos ante errores o respuestas 429.

Los dos top 5 toman directamente `count` y el orden de
`counts.top_schools_by_participants` y `counts.top_schools_by_registrations`.
Los cálculos del dashboard no usan listas de participantes, escuelas ni inscripciones.
El selector de organización/admin es la única excepción para escuelas: carga sus
opciones al enfocarlo, con buscador Tom Select y reintento manual si falla.
Elegir una escuela vuelve a consultar `/api/registrations/dashboard?school_id=…`;
«Todas las escuelas» y el botón de restablecer omiten el parámetro y recargan el
resumen global. La selección solo pertenece al Dashboard, se conserva al volver
a la pestaña y se limpia al cambiar de evento o sesión. El rol school conserva
su ámbito autenticado. La respuesta debe coincidir con el evento y la escuela
seleccionados; las respuestas antiguas se descartan.
El top de participantes devuelve solo `school_id`, `school_name` y `count`.
El top de inscripciones conserva `by_status`: CRE/PEN/VAL/REJ se pintan como
segmentos de una barra apilada, con colores y leyenda de estados y el total al
final. Se comprueba que los cuatro estados sumen exactamente `count`.

`timeline.registrations` y `timeline.schools` contienen puntos `{ date, count }`;
la API agrupa por fecha de creación, excluye DEL de inscripciones y aplica el
filtro de participación de escuelas en los cuatro eventos especiales. Rellena
los ceros entre registration_start/end inclusive (también futuros); sin rango
válido devuelve solo las fechas observadas, ordenadas por serie. El frontend
formatea las fechas y mantiene el marcador de hoy, sin recalcular ni acumular.
School no recibe ni solicita las series temporales.

## Cobertura

- `registration-view-loading`: arranque real y acceso directo por hash para school,
  organizer y admin; dependencias, contextos independientes, recargas al volver,
  navegación rápida, respuestas antiguas, formularios, suplementos y cupos.
- `registration-payments-loading`: cargas exclusivas de Pagos, filtros y permisos;
  pagos/facturas; alta, edición, validación, rechazo y borrado; errores,
  cancelaciones y escrituras completadas después de abandonar la pantalla.
- `registration-dashboard-api`: contadores, estados, importes y pagos API;
  unidades en céntimos, FEE NON/PAR/REG/SCH, reservas por estado, permisos,
  traducciones, errores y respuestas de otro evento o escuela; carga diferida
  del selector, filtro por escuela, restablecer todas y cambios rápidos de filtro.
- `registration-dashboard-rankings`: valores y orden API de ambos top 5, barras
  apiladas cuya suma debe coincidir con count, totales, series diarias, marcador de
  hoy, ceros, vacíos, errores, cargas, idioma y respuestas antiguas.
  ApexCharts se sustituye por un registrador de opciones, sin renderizar gráficos.
- `registration-extras`: catálogos, CRUD, tarifas por fechas, FIXED/FLEX, reservas,
  participantes propios, filtros, estados, descuentos y resúmenes por cuenta;
  resumen de extras validados y tarifas masivas. Los antiguos tests del bloque
  económico de Pagos se han retirado con ese bloque; se cubre por separado la
  aplicación y retirada de descuentos en Pagos, condicionada a `hasDiscounts`.
- `registration-fees`: reglas compartidas de FEE que siguen utilizando las
  inscripciones, exenciones por categoría y participantes/escuelas únicos.
- `registration-category-confirmation`: comprobaciones y confirmación de cambios
  de categoría/precios, errores, cancelaciones y bloqueo de envíos duplicados.

Los endpoints y las agregaciones del Dashboard se implementan en el repositorio
vecino `lumoraevents-api`; su contrato está en
`docs/registration-dashboard-frontend-contract.md`. El filtro por escuela requiere
el cambio de ese endpoint en ambos repositorios; desplegar primero la API.

Las pruebas usan respuestas simuladas. La validación con datos reales requiere un
entorno y credenciales de prueba.
