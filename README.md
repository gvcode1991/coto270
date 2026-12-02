# Pulso de Ventas

Aplicación web para analizar ventas, consultar inventario y preparar balances de un comercio desde planillas Excel/ODS. Incluye un backend opcional con Express y MongoDB y un modo local sin persistencia.

La adaptación comercial añade `Tu negocio` (admin y jefe), con nombre y rubro guardados en MongoDB. Los datos existentes se conservan; sin configuración se mantiene la identidad `Elaborados`. **Esta etapa admite un negocio por instalación/base de datos**, no varios negocios aislados dentro de la misma base.

El alcance, las reglas heredadas, las funciones aún pendientes y la propuesta de migración multicomercio están documentados en [Adaptación comercial](docs/adaptacion-comercios.md).

## Licencia

Pulso de Ventas es software privado y propietario. Todos los derechos estan reservados por Gabriel Villamayor. No esta permitido copiar, modificar, distribuir, publicar, alojar, vender ni reutilizar este proyecto sin autorizacion previa y por escrito.

## Como usarla

1. Abrir la app desde un servidor local, Express, Render o GitHub Pages.
2. Seleccionar una planilla `.xlsx`, `.xls` u `.ods`.
3. Presionar `Cargar reporte`.

Desde 5.31.0, `Historial de ventas` reemplaza la sección de ranking de productos. Permite seleccionar un reporte guardado y consultar importes por departamento, abrir sus productos y filtrar por fecha. Utiliza las cantidades, importes y ventas diarias del snapshot sin necesitar la planilla original, consultar inventario, recalcular precios, sumar otra carga ni volver a guardarlo. `#/ranking` sigue siendo un alias compatible de `#/historial`. `Cargar ventas`, disponible desde referente, conserva el análisis de archivos locales y la apertura de reportes guardados.

### Roles y administrador único (5.31.0)

Desde 5.33.0, el registro requiere empresa, sucursal, sector y legajo, además de nombre, apellido y correo. Las contraseñas nuevas, tanto en registro como en recuperación, deben tener al menos ocho caracteres, una mayúscula y un número; los requisitos se muestran junto al campo y se validan también en servidor. El inicio de sesión sigue admitiendo las contraseñas válidas anteriores, sin exigir cambiarlas por esta actualización.

Tras crear la cuenta se abre `Mi cuenta`. Si necesita aprobación, muestra un resumen de los datos enviados y su código de recuperación, sin crear sesión ni consultar información protegida. La primera cuenta administradora conserva su sesión inicial y también abre Mi cuenta. Las cuentas aprobadas pueden editar empresa, sucursal, sector y legajo desde `Editar mis datos`. Los datos antiguos no se inventan ni se completan mediante una migración; los campos faltantes no impiden iniciar sesión.

Empresa, sucursal y sector personalizados aparecen en el encabezado, menú lateral, título de la pestaña y descripción de carga. La identidad de una cuenta pendiente solo se mantiene en memoria para su confirmación, sin otorgar permisos. Al cerrar sesión se vuelve a la identidad general. Estos campos son datos del perfil: no modifican el negocio compartido, los roles ni el aislamiento de reportes. La aplicación sigue admitiendo un único negocio/base por instalación; poner otra empresa en un perfil no crea un negocio independiente ni habilita acceso adicional.

| Rol | Acceso |
| --- | --- |
| Personal de línea | Vencimientos, historial de ventas y ventas por departamento; solo el reporte guardado con período más cercano a hoy. |
| Referente | Lo anterior, gráficos, reportes guardados y carga de reportes de cualquier período. |
| Postulante | Lo anterior, balance e inventario. |
| Jefe | Acceso operativo completo, incluida configuración del negocio e importación de vencimientos; sin administración de usuarios ni actividad global. |
| Admin | Todo; solo puede existir uno. |

Desde 5.32.0, para personal de línea tiene prioridad el período de ventas más cercano al día actual de Buenos Aires, no el archivo subido último. Primero un período que contenga hoy; si ninguno lo contiene, la menor distancia entre hoy y el inicio/fin del período. Ante distancias iguales se prefiere un período no futuro y luego el fin más cercano, el inicio más reciente, la fecha de guardado y el identificador. Si una semana y un mes incluyen hoy, se prefiere el que cierre más cerca de hoy. Se excluyen fechas ausentes, imposibles o invertidas, sin inventar un período a partir de la carga. Solo se leen metadatos para elegir; no se cargan ni se suman productos de otros reportes.

El listado de personal de línea se limita en servidor antes de aplicar filtros y el detalle rechaza cualquier otro identificador. No puede cargar archivos locales, guardar reportes, comparar períodos ni usar gráficos mediante rutas directas. Los demás roles conservan sus permisos y acceso a los períodos anteriores. Cada rol mantiene el acceso a su propia cuenta. El modo local anónimo sin MongoDB sigue sin acceso al historial persistente.

La migración de inicio conserva IDs, contraseñas, correos, ventas, balances e inventario: `operador` pasa a `personal_linea`, `gerente` a `jefe` y `referente` mantiene su nombre con los permisos nuevos. Si existen varios admins, conserva el activo/aprobado más antiguo (o el más antiguo si ninguno está activo/aprobado) y convierte los demás en jefe. No reactiva un administrador que ya estaba desactivado. Si no existe admin, recupera uno desde las cuentas existentes siguiendo ese orden. Se cierran las sesiones de cuentas cuyo rol cambia. No se eliminan usuarios.

La clave interna única `administradorUnico` y su índice único `sparse` protegen los registros iniciales simultáneos. La API impide crear otro admin o degradar, rechazar, desactivar o eliminar el único existente. Si la conexión, migración o preparación de índices falla, el servidor desconecta MongoDB y no deja APIs persistentes operando con roles a medio migrar.

Antes de desplegar, respaldar la base y probar la migración con una copia independiente en desarrollo. No conectar una instancia vieja y una nueva a la misma base durante la promoción. La versión anterior no reconoce todos los roles nuevos: un rollback de código requiere planificar también la restauración o reversión de roles, no solo volver al commit anterior.

La pagina lee la primera hoja del archivo, detecta departamentos, separa `PLU` y `Producto`, suma `UNI/KG` y `Venta Total`, y muestra rankings con filtros, ordenamiento y paginacion. Cuando la planilla incluye fechas diarias, permite consultar la semana completa o elegir un dia especifico.

Desde 5.26.0 el lector usa SheetJS 0.20.3 de su distribución oficial, fijada con integridad en `pnpm-lock.yaml`, para conservar correctamente las posiciones de celdas ODS vacías repetidas. La carga usa las columnas de unidades y Venta PVP identificadas; si hay detalle diario no vuelve a sumar el Total semanal. Se preservan ceros, importes negativos y precisión original sin deducir precios del nombre del producto. Las reglas vigentes de clasificación UNI/KG no se modifican.

Cada generación reemplaza el resultado anterior y descarta respuestas de lecturas antiguas que terminen tarde; no suma datos del historial. Los reportes guardados previamente no se recalculan automáticamente. Un reporte incorrecto requiere revisión administrativa antes de usarlo en comparaciones; renombrarlo ya no permite guardar otra versión del mismo período.

`scripts/excel-parser-test.js` verifica celdas repetidas, totales diarios/semanales, encabezados PVP y aislamiento entre cargas con datos ficticios. La prueba de interfaz del ODS privado de referencia solo se activa al proporcionar explícitamente `PULSO_ODS_FIXTURE`; no incluye ni publica la planilla del negocio en el repositorio.

Tambien genera un ranking por DTO. Cada tabla agrupa productos por departamento, muestra un resumen de unidades y kilos vendidos, y permite filtrar por texto, por tipo (`UNI` o `KG`) y ordenar por venta o producto.

Desde 5.27.0, `Gráficos por departamento` muestra únicamente ventas en pesos. `Semanas guardadas` permite seleccionar un reporte del historial y compararlo con otro período anterior sin solapamiento; muestra importes por departamento, totales y diferencia. No requiere cargar un archivo primero. `Archivo cargado` conserva el análisis local con su filtro de fecha, sin consultar ventas guardadas.

La vista `Mes` permite consultar el total registrado del mes por semana (lunes a domingo) o por día y filtrar por departamento. Solo suma fechas dentro del mes, aunque una semana cruce sus límites. Los días ausentes se muestran como `Sin datos`, no como cero. Si varias revisiones cubren el mismo día y departamento, bloquea los totales hasta elegir una sola fuente en `Reportes del mes`. Reportes de departamentos distintos pueden coexistir en las mismas fechas.

Los totales mensuales requieren detalle diario completo y conciliado con la venta semanal; los reportes antiguos incompatibles se excluyen y explican el motivo, sin modificarlos. Los códigos de departamento se vinculan ignorando ceros iniciales; sin código se usa el nombre normalizado y se advierte. Los gráficos guardados requieren `graficos:ver` (referente, postulante, jefe y admin). No generan ni guardan informes nuevos en esta etapa.

El menu utiliza vistas separadas para carga, ranking, graficos y cada departamento. La navegacion funciona con los botones atras y adelante del navegador y es compatible con GitHub Pages.

La vista `Balance` permite preparar los dos parciales y el cierre mensual. Cada producto queda identificado por PLU, departamento y tipo de conteo (`UNI` o `KG`), con una cantidad contada opcional y persistencia en MongoDB.

La vista `Inventario` guarda productos finales y materias primas con PLU, departamento, tipo de conteo y categoria. Balance usa este inventario para autocompletar datos y reducir errores de carga.

El alta de un producto rechaza un PLU existente. La edicion envia su identificador interno (`id`) para actualizar el mismo registro, incluso al corregir su PLU. Un PLU ocupado responde con 409 y un registro eliminado responde con 404, sin crearlo nuevamente. Los balances historicos conservan los PLU registrados originalmente. `npm run test:catalog` verifica estas reglas con persistencia simulada.

La importacion del 270 agrega solamente PLU nuevos. Los productos existentes conservan nombre, departamento, medida, categoria, estado activo/inactivo y fechas de registro. Para modificar esos datos se utiliza el ABM. Las filas repetidas se agrupan por PLU y el resultado informa los productos nuevos, existentes conservados y duplicados. Reimportar el mismo reporte no modifica el inventario existente.
La vista `Balance` toma los productos activos desde Inventario, permite cargar cantidades contadas por producto, guardar el balance y volver a abrirlo para consultar o modificar el conteo.

Al abrir un balance guardado se conservan sus productos, nombres, medidas, departamentos, categorias y cantidades originales. La accion `Agregar productos del inventario` incorpora solo los PLU nuevos, sin reemplazar ni quitar filas existentes. Los cambios se registran al guardar el balance. Los balances nuevos toman los datos actuales del inventario.

La prueba `npm run test:balances` verifica la conservacion del historico, la incorporacion de productos y la edicion de cantidades con persistencia simulada, sin conectarse a MongoDB.

Las cantidades de balance aceptan coma o punto como separador decimal, sin separadores de miles. Los productos por unidad requieren numeros enteros y los productos por kg permiten decimales. Un campo vacio representa un conteo pendiente; cero representa un conteo realizado sin existencias. Tanto la pantalla como la API rechazan cantidades negativas, invalidas o fuera de rango antes de guardar.

La vista `Cuenta` permite registrar usuarios, iniciar sesion y cerrarla. Las contrasenas nuevas se protegen con `bcrypt`; los hashes antiguos con `scrypt` se migran al iniciar sesion. Las sesiones se almacenan en MongoDB mediante una cookie privada `httpOnly`. El analisis local sigue disponible sin cuenta, pero guardar reportes o balances requiere una sesion activa. Si Resend esta configurado, el usuario puede pedir que el codigo de recuperacion llegue a su correo registrado.

## Backend e historial

### Control de vencimientos (5.30.0)

La ruta `#/vencimientos` controla exclusivamente productos del departamento 25, Panadería terceros. Un administrador o jefe importa una lista Excel/ODS desde esa pantalla, elige la hoja y confirma la vista previa. Se detectan PLU y Descripción/Producto, incluso en reportes de stock con descripciones repetidas. No se usan las fechas de última venta o recepción como vencimientos. Las hojas sin departamento explícito se interpretan dentro del contexto 25 de esta pantalla; si traen departamento, se rechazan los distintos de 25. Los datos del archivo privado no están incluidos en el repositorio ni se importan automáticamente al iniciar.

Cada PLU tiene una fecha de vencimiento vigente opcional, guardada en la colección independiente `expiryproducts`. Esta primera etapa no registra lotes, cantidades ni múltiples vencimientos por producto. Reimportar solo incorpora PLU nuevos y conserva nombres y fechas existentes, sin cambiar inventario, ventas o balances. La tabla muestra diez productos por página, permite buscar por PLU/nombre y filtrar por estado. Un campo vacío significa `Sin fecha`; se pueden registrar fechas pasadas y quitar una fecha errónea. Los estados se calculan con el día de Buenos Aires: vencido, vence hoy, próximo en siete días o vigente.

Todos los roles nuevos consultan y editan fechas; solo admin y jefe importan listas. Las modificaciones guardan usuario y fecha de actualización y verifican la revisión del producto para impedir que una edición antigua sobrescriba otra. No se informa éxito si falla el guardado. Sin MongoDB no se simula persistencia ni se almacenan estas fechas en el navegador. Validar importación, índice único, guardado y reapertura en MongoDB de desarrollo antes de promover.

El backend es opcional. Sin MongoDB, la carga de archivos, los rankings, los filtros y los graficos continuan funcionando normalmente.

1. Crear un archivo privado `.env` en la carpeta principal.
2. Agregar las variables `PORT`, `MONGODB_URI`, `MONGODB_DB_NAME` y `CLIENT_ORIGIN`.
3. Para sesiones, agregar `SESSION_COOKIE_NAME`, `SESSION_COOKIE_SECURE` y `SESSION_COOKIE_SAME_SITE`.
4. Para recuperacion por email con Resend, agregar `RESEND_API_KEY` y `RESEND_FROM_EMAIL`.
5. Activar Corepack con `corepack enable` e instalar con `pnpm install --frozen-lockfile`.
6. Ejecutar `pnpm start`.
7. Abrir `http://localhost:3000`.

Los archivos `.env*` estan excluidos de Git y nunca deben subirse al repositorio.

## Publicacion en Render

El archivo `render.yaml` prepara un Web Service que publica React y Express bajo el mismo dominio. Render utiliza la rama `prod`, instala las dependencias de produccion con el archivo de versiones de pnpm, inicia con `npm start` y comprueba el servicio mediante `/api/health`.

1. Trabajar los cambios nuevos en `dev`.
2. Cuando el cambio este probado, mergear `dev` hacia `prod`.
3. Render despliega automaticamente desde `prod`.
4. Cuando `prod` funcione bien, mergear `prod` hacia `main` para dejar el historial estable actualizado.
5. En Render seleccionar `New > Blueprint`.
6. Conectar el repositorio `gvcode1991/coto270`.
7. Confirmar el Blueprint detectado desde `render.yaml`.
8. Cargar `MONGODB_URI` como variable privada cuando Render la solicite.
9. Crear el servicio y esperar que el estado indique `Live`.
10. En MongoDB Atlas autorizar las direcciones de salida indicadas por Render en la configuracion de red del servicio.

Las cookies se configuran como seguras en Render y las credenciales de MongoDB no se guardan en Git.

Cuando MongoDB está conectado aparece el botón `Guardar reporte`. Desde 5.28.0 solo se permite un reporte por período de fechas (inicio y fin), sea semanal o mensual, independientemente del nombre del archivo. Una carga idéntica devuelve el original; el mismo período con datos diferentes responde 409 sin guardar otra copia ni sobrescribir. Otro período puede guardarse normalmente. No se bloquean todas las semanas de un mismo mes: cada semana tiene su propio rango de fechas.

Una clave de período generada por el servidor y un índice único protegen también las cargas simultáneas. Los documentos antiguos sin esa clave se consultan antes de insertar, pero no se migran ni se borran duplicados preexistentes. La creación del índice debe validarse en MongoDB de desarrollo antes de promover. Las nuevas cargas sin fechas de venta se pueden analizar localmente, pero no guardar: no se inventa su semana ni mes a partir del nombre o la fecha de carga.

Los nuevos reportes conservan autor, fecha de guardado, período, medida UNI/KG por producto y cantidades/ventas originales. El historial permite buscar por nombre y rango de fechas y consultar el detalle con unidades y kilos separados. Los registros anteriores siguen siendo consultables sin migración; los archivos sin fechas se muestran sin período. Ver [guardado de reportes, etapa 1](docs/reportes-etapa-1.md).

Desde 5.25.0 se pueden seleccionar dos reportes del historial como base y comparado, incluso entre páginas distintas. La comparación de solo lectura muestra cantidades y pesos por producto, departamento y total, con variaciones absolutas y porcentuales y advertencias de comparabilidad. No guarda informes todavía. Ver [comparación de semanas, etapa 2](docs/reportes-etapa-2.md).

## Endpoints

Administracion permite eliminar usuarios excepto cuentas con rol admin (tambien protege la cuenta propia), revocando sus sesiones y conservando reportes y balances. La actividad global se consulta en paginas de 10 registros. Solo un administrador puede eliminar cuentas o limpiar todos los registros; ambas acciones solicitan confirmacion. La limpieza afecta tambien al historial de actividad de las cuentas, sin modificar usuarios, sesiones ni datos comerciales.

Los listados de inventario, balances y reportes aceptan `pagina` y `limite` (10 por defecto, maximo 100). La respuesta incluye la lista correspondiente y `paginacion: { pagina, limite, total, totalPaginas }`. Inventario admite ademas `busqueda`, `categoria` y `activo`. La pantalla de Balance recorre todas las paginas del inventario al preparar un conteo.

- `GET /api/health`: estado del servidor y MongoDB.
- `GET /api/expiries?pagina=1&busqueda=&estado=`: vencimientos del departamento 25, diez productos por página; requiere sesión y permiso `vencimientos:ver`.
- `POST /api/expiries/import`: importa `{productos:[{PLU,Producto,DTO}]}` sin sobrescribir fechas; admin y jefe.
- `PATCH /api/expiries/:id`: guarda `{fechaVencimiento:"AAAA-MM-DD",revision:0}` (o fecha vacía para quitarla); requiere `vencimientos:gestionar`; devuelve 409 si cambió la revisión.
- `PATCH /api/auth/me`: edita nombre, apellido, empresa, sucursal, sector, legajo y correo de la cuenta autenticada. Cambiar el correo exige contraseña actual; no modifica rol ni aprobación. Los clientes anteriores que omiten los nuevos campos no los borran.
- `GET /api/business`: identidad del negocio o valores predeterminados compatibles (lectura pública).
- `PUT /api/business`: guarda nombre y rubro (admin y jefe autenticados).
- `GET /api/reports`: listado paginado con `historial:ver`; personal de línea solo recibe el período más cercano a hoy, incluso al modificar filtros o página. Admite `busqueda`, `desde` y `hasta`.
- `GET /api/reports/compare?base=ID&comparado=ID`: compara dos snapshots guardados; exige sesión y permiso `reportes:ver`, sin escribir datos.
- `GET /api/reports/weekly-sales?reporte=ID&base=ID`: ventas en pesos por departamento; base anterior opcional, solo lectura con permiso `graficos:ver`.
- `GET /api/reports/monthly-sales?mes=AAAA-MM&reportes=ID,ID`: ventas diarias y semanales del mes; omitir `reportes` incluye las fuentes válidas, enviarlo vacío no incluye ninguna. Informa superposiciones sin sumarlas; solo lectura con permiso `graficos:ver`.
- `GET /api/reports/:id`: detalle de un reporte.
- `POST /api/reports`: guarda un reporte procesado (201), devuelve el original si es idéntico (200, `duplicado: true`) o rechaza una sobrescritura (409).
- `POST /api/auth/register`: crea una cuenta.
- `POST /api/auth/login`: inicia una sesion.
- `POST /api/auth/recovery-code/email`: envia un codigo de recuperacion por Resend.
- `GET /api/auth/me`: devuelve el usuario de la sesion.
- `POST /api/auth/logout`: cierra y revoca la sesion.
- `GET /api/balances`: listado de balances mensuales.
- `POST /api/balances`: crea o actualiza un balance.
- `DELETE /api/balances/:id`: elimina un balance.
- `GET /api/catalog`: listado del inventario.
- `POST /api/catalog`: crea o actualiza un producto del inventario.
- `POST /api/catalog/import`: importa productos desde un reporte cargado.
- `DELETE /api/catalog/:plu`: elimina un producto del inventario.
- `DELETE /api/admin/users/:id`: elimina una cuenta que no sea admin y sus sesiones.
- `GET /api/admin/activity?pagina=1&limite=10`: actividad global paginada (solo admin).
- `DELETE /api/admin/activity`: limpia todos los registros de actividad (solo admin).

## Estructura

Express publica unicamente el inicio (`/` e `/index.html`), los recursos de `/src` y `/assets`, y las tres librerias declaradas en `/vendor`. Los archivos internos y las rutas desconocidas responden con 404. La navegacion de la app utiliza el fragmento `#/` y no necesita una ruta de respaldo en el servidor.

- `index.html`: pantalla principal de la aplicacion.
- `src/main.js`: punto de entrada de React.
- `src/PulsoApp.js`: estado principal de la aplicacion.
- `src/components/`: componentes visuales de menu, carga, tablas, resumen y paginacion.
- `src/lib/`: lectura de planillas, reglas de producto, formatos y utilidades.
- `src/constants.js`: version, paginacion y columnas base.
- `src/styles.css`: estilos de layout, tablas, menu lateral y mobile.
- `assets/images/`: logos e iconos de Pulso de Ventas.
- `server/`: API Express, conexion con MongoDB y persistencia de reportes.
- `server/lib/pagination.js`: paginacion comun de los listados.
- `src/lib/roles.js`: permisos compartidos por la interfaz y la API.
- `tests/`: pruebas de navegador con respuestas de API simuladas.
- `scripts/`: verificaciones, pruebas de logica y generacion del sitio estatico.

## GitHub Pages

`pnpm run build:pages` genera `dist/` con el inicio, `src`, `assets` y las librerias de React y SheetJS. No copia codigo del servidor, archivos de configuracion ni dependencias privadas. Las rutas relativas permiten publicar en `/coto270/`.

El workflow de Pages publica solamente desde `prod`. La version estatica permite analizar archivos en el dispositivo mediante `Analizar archivo local`; las cuentas, el inventario y el historial persistente se utilizan en Render. Los archivos analizados localmente no se envian al servidor hasta una accion explicita de guardado con sesion y permisos.

## Verificacion

- `pnpm run check`: sintaxis de aplicacion, servidor, scripts y pruebas.
- `pnpm test`: logica de balances, cantidades, inventario, importacion, paginacion y permisos, sin MongoDB.
- `pnpm run test:server`: API sin base de datos, recursos publicos y bloqueo de archivos internos.
- `pnpm exec playwright install chromium webkit`: prepara los navegadores de prueba.
- `pnpm run build:pages` y `pnpm run test:ui`: pruebas en escritorio y emulacion movil Android/iPhone con Chromium/WebKit, incluyendo la version estatica en subcarpeta. Usan datos simulados y no cargan `.env`.
- `pnpm run test:security`: prueba opcional con MongoDB, en una base temporal independiente. No forma parte de `pnpm test`.

El workflow `Verificar aplicacion` ejecuta las comprobaciones automaticas al recibir cambios y propuestas hacia `dev`, `prod` o `main`. Un resultado aprobado no reemplaza la validacion con datos reales en el servicio de desarrollo antes del merge a produccion.

Antes de pasar a `prod`, validar en el servicio de desarrollo: inicio y cierre de sesion con cada rol; carga de un 270 conocido comparando sus totales con la planilla; alta, edicion e importacion del inventario; guardado y reapertura de un balance de prueba; consulta de las ultimas paginas del historial; navegacion desde dispositivos iOS y Android reales. La recuperacion de cuenta con correo se prueba alli con una cuenta de prueba. Luego repetir las comprobaciones en `prod` antes de actualizar `main`.

## Flujo de ramas

- `dev`: desarrollo diario y pruebas iniciales.
- `prod`: codigo estable que se publica en Render y GitHub Pages.
- `main`: version final/historica. Se actualiza solamente despues de validar que `prod` funciona correctamente.

Flujo recomendado:

1. Crear cambios en `dev`.
2. Probar localmente y revisar que no haya errores en mobile.
3. Mergear `dev` hacia `prod`.
4. Esperar el deploy de Render y validar la app publicada.
5. Mergear `prod` hacia `main` solo cuando la version publicada este estable.

## Formato esperado

La planilla debe tener datos de departamento, producto, unidades/kilos vendidos y venta. El `PLU` puede venir en una columna propia o al inicio del texto de producto.

Si existen encabezados `DTO`, `Departamento`, `Producto`, `UNI/KG` y `Venta Total`, la app los detecta automaticamente. Si no los encuentra, usa el formato historico:

- DTO: columna A
- Departamento: columna B
- Producto: columna C, con el PLU al inicio del texto
- UNI/KG: columnas D, F, H, J, L, N y P
- Venta Total: columnas E, G, I, K, M, O y Q

Los importes pueden venir como numero, con signo `$`, con separadores argentinos como `1.234,56`, o con separadores internacionales como `1,234.56`.

## Notas

### PWA inicial (5.35.0)

- `manifest.webmanifest`: nombre Pulso de Ventas, modo standalone e inicio `./#/cuenta`. Las rutas relativas admiten Render en la raiz y GitHub Pages bajo `/coto270/`.
- `assets/pwa/`: iconos PNG de 192 y 512 px, variante maskable opaca de 512 px y apple-touch-icon de 180 px. Se generan desde el nuevo logo `assets/images/pulso-de-ventas-mark.svg` con `npm run icons:pwa` (requiere las dependencias de desarrollo y Chromium de Playwright; no se ejecuta en Render).
- `sw.js`: almacena exclusivamente nueve archivos publicos del aviso sin conexion, solicitados sin credenciales. No guarda el HTML principal, modulos React, datos, respuestas API, sesiones ni operaciones pendientes. API, escrituras, autorizacion, otros dominios y rutas desconocidas no se interceptan.
- El primer acceso debe ser en linea y completar la instalacion del worker. Despues, recargar o abrir la app sin red muestra `offline.html`. Si la app ya esta abierta se muestra un aviso de conectividad; el backend sigue siendo necesario. Una respuesta HTTP de error no se disfraza como falta de conexion.
- `src/lib/pwa.js` registra el worker solo en un contexto seguro (HTTPS o localhost), despues de cargar la pagina. Si falla el registro la web sigue funcionando. El worker se revisa al abrir y volver a la app, sin recargar formularios automaticamente.
- En cada version se debe actualizar tambien `VERSION` de `sw.js`; `npm test` verifica la coincidencia. El worker nuevo se activa y limpia solo sus caches anteriores. `sw.js` se sirve con revalidacion; el HTML y los modulos de la app siempre vienen de la red, por lo que no quedan fijados por esta cache.
- Express sirve explicitamente `/manifest.webmanifest`, `/sw.js` y `/offline.html`; `build:pages` copia esos mismos archivos a `dist/`. No se modifican Render, MongoDB ni las reglas de negocio.

Pruebas locales: `npm test`, `npm run test:server`, `npm run check`, `npm run build:pages` y `npm run test:ui`. `npm run test:pwa` ejecuta solo las verificaciones de seguridad y configuracion de la PWA. Las pruebas de navegador verifican raiz/subcarpeta, criterios de instalabilidad Chromium, aviso en pagina, carga sin red, API sin interceptar y recuperacion al reconectar. Los tests no conectan a MongoDB ni envian escrituras reales a produccion.

Las pantallas con respuestas API simuladas (`tests/app.spec.js`) bloquean workers para que WebKit no omita los mocks. Las verificaciones PWA (`tests/pwa.spec.js`) los habilitan explicitamente y usan la red del servidor local real, sin mocks de API.

Instalacion manual, una vez aprobado y publicado en un entorno HTTPS de pruebas:

1. Android: abrir `/#/cuenta` en Chrome, menu de tres puntos, **Agregar a la pantalla principal / Instalar aplicacion** y confirmar. Abrir desde el icono y comprobar que no aparece la barra habitual del navegador.
2. iPhone: abrir esa misma direccion en Safari, **Compartir > Agregar a la pantalla de inicio** y confirmar; activar **Abrir como app web** si esa version de iOS ofrece la opcion.
3. Con la app visitada en linea, cerrarla, activar modo avion y volver a abrirla: debe mostrar **Sin conexion**. Reconectar y pulsar **Volver a intentar** para recuperar el acceso.

Pendiente en dispositivos reales: instalacion del icono y recorte maskable, modo standalone y barra de estado, persistencia de sesion en la app instalada, funcionamiento de registro/recuperacion con una cuenta de prueba, conservacion/eviccion de cache por el sistema y actualizacion entre dos despliegues del entorno dev. Chromium automatizado valida criterios tecnicos, no instala una app en un telefono real; WebKit automatizado no sustituye a Safari instalado en iPhone.

### Identidad visual (5.34.1)

El acceso usa el diseno visual de referencia adaptado a los formularios reales, sin incorporar el script de demostracion. El logo vectorial se sirve localmente desde `assets/images/pulso-de-ventas-mark.svg`. La paleta admite tema claro y oscuro, conserva la preferencia guardada y la animacion respeta la opcion de movimiento reducido del dispositivo.

### Novedades (5.34.0)

La primera opcion del menu y el logo llevan a `#/novedades`. El historial de versiones se mantiene en `src/data/releases.js`; cada cambio de version debe incluir su lista de novedades. Es publico y no requiere una sesion.

Los usuarios con permiso de lectura de vencimientos ven ademas los productos guardados del departamento 25 que vencen entre hoy y dentro de 14 dias, ambos extremos incluidos, segun el calendario de Buenos Aires. Los vencidos, sin fecha o posteriores quedan fuera. La consulta protegida `GET /api/expiries/upcoming` muestra diez productos por pagina, ordenados por fecha. El filtro de siete dias de Control de vencimientos no cambia.

"Pedir oferta" es una sugerencia: no envia solicitudes, no modifica precios ni productos. Se puede actualizar la consulta desde la seccion. Si falta conexion se informa el problema, sin presentar un listado vacio como si fuera un resultado real.

La lectura de planillas usa SheetJS servido por la propia app desde `/vendor`, para evitar dependencias externas durante la carga inicial. Si la libreria no esta disponible, se mostrara un mensaje indicando que no pudo cargarse.
