# La Rabia — larabia-magazine

[English](README.md) · **Español**

**La Rabia** es la revista comunitaria digital del distrito 02 de Bilbao (Uribarri). En marcha en **https://larabiamag.com** (API: **https://api.larabiamag.com**).

> **¿No conoces La Rabia?** [El modelo La Rabia](MODEL.es.md) explica, sin lenguaje técnico, qué es la revista, para qué puede servir y cómo empezar una como ella en otro lugar. Este README es la documentación técnica.

Nació dentro de [uribarri.online](https://github.com/Gandino1984/uribarri.online) y se separó para crecer como producto propio, con su back-end, su base de datos y sus cuentas.

## Índice

- [Qué hace](#qué-hace)
- [Tecnología](#tecnología)
- [Estructura del repositorio](#estructura-del-repositorio)
- [Roles y permisos](#roles-y-permisos)
- [Seguridad: sesiones y acceso](#seguridad-sesiones-y-acceso)
- [Seguridad: refuerzos](#seguridad-refuerzos-revisión-de-seguridad-2026-12-19)
- [Seguridad: subidas de archivos](#seguridad-subidas-de-archivos-revisión-de-seguridad-2026-12-20)
- [Imágenes](#imágenes)
- [Traductor](#traductor)
- [Cómo funcionan las piezas principales](#cómo-funcionan-las-piezas-principales)
- [Idiomas (i18n)](#idiomas-i18n)
- [Desarrollo en local](#desarrollo-en-local)
- [Tests](#tests)
- [Despliegue](#despliegue)
- [Base de datos y migraciones](#base-de-datos-y-migraciones)
- [Convenciones](#convenciones)
- [Créditos](#créditos)

## Qué hace

**Lectura**

- **Portada:** un hero con las historias destacadas (su título, entradilla y proyecto siguen el idioma elegido en la cabecera; sobre su imagen van sus etiquetas y, si está en esa sección, «Internacional») y las exposiciones destacadas de la Galería (primera ilustración, título, texto recortado, fecha de publicación —cuándo se hizo pública por primera vez, `published_at_exhibition`—, número de obras, la etiqueta «Galería» y su artista; «Entrar» abre la exposición) y, debajo, avances de las secciones. En la fila Distrito 02, que reúne varias secciones, cada tarjeta dice además en una etiqueta gris clara de dónde viene: Espacio abierto, Micro-perfiles, Galería, Talleres o Convocatorias, con el nombre del menú (los talleres y convocatorias llevan solo esa).
- **Secciones:** los botones de la barra superior (Artículos, Proyectos, Talleres, Más › Ficción, Internacional…). Cualquier artículo o proyecto puede aparecer también en otras secciones si un super admin lo aprueba.
- **Página de proyectos:** «Proyectos» en la barra superior abre la página con todos los proyectos publicados, del más nuevo al más antiguo, con buscador (título, descripción o autora/or, sin importar mayúsculas ni tildes); cada tarjeta muestra sus autoras/es y cuántas publicaciones tiene.
- **Las publicaciones** pueden pertenecer a un **proyecto** (una serie, un fanzine, un libro…) o ir sueltas. Los artículos y los proyectos pueden llevar un **subtítulo** (opcional, hasta 100 caracteres, traducible): una línea bajo el título en su página, en la portada y en las tarjetas. Cada una es de uno de estos tipos:
  - un **artículo** (texto, imágenes e incrustados, por bloques);
  - un **cómic** (lector horizontal con paneles que pueden ser imagen, enlace, audio, incrustado o paisaje sonoro; navegación panel a panel, progreso de lectura guardado y pantalla completa). Los paneles simples son solo una imagen; uno interactivo es un enlace o un audio. Los paneles con sonido —audio o paisaje sonoro— llevan un botón de play abajo a la izquierda: cuando el lector llega al panel, aparece grande en el centro de la pantalla, late y se desliza a su esquina (`ComicAudioPlay.jsx`, la misma entrada que `PaisajePiece`), y una tarjeta avisa de que tiene sonido. Un panel de paisaje sonoro se desliza al centro de la pantalla cuando el lector se detiene en él, también desde la barra inferior y al volver a abrir el cómic ahí (una vez por visita; si es el primero o el último, se deja espacio a ese lado; si es más ancho que el visor —un móvil en vertical—, se ve primero su lado izquierdo, donde está el play). Un audio puede seguir sonando en los paneles siguientes (una vez, en bucle o hasta un panel dado), con el reproductor flotante arriba; en el creador, cada panel muestra el porcentaje de su imagen mientras se sube (hasta 20 MB; se guarda optimizada —ver **Imágenes** más abajo—: WebP de hasta 2560 px por el lado corto, una tira de cómic más larga de lo que admite WebP como JPEG mozjpeg a su tamaño, un PNG de dibujo como WebP sin pérdida si pesa menos, un GIF tal cual);
  - un **micro-perfil** (un retrato con su pie de foto, un audio opcional con su propio pie — qué se escucha — y la web y el Instagram de la persona, ambos opcionales; el servidor comprueba la dirección y guarda el usuario de Instagram sin @). En el lector el retrato se ve siempre entero en pantalla, nunca más alto que la ventana y con sus proporciones;
  - un **paisaje sonoro** (un dibujo que se mueve con un sonido).
- **Autoras/es:** el directorio de perfiles, en orden alfabético y con buscador (por nombre o especialidad, sin importar mayúsculas ni tildes), y las publicaciones de cada persona. Los botones de web / Twitter / Instagram van junto al nombre (`AuthorSocialLinks`); en los campos de usuario vale «usuario», «@usuario» o el enlace al perfil pegado, y el servidor guarda solo el nombre de usuario, y solo una web http(s) (`back-end/utils/socialLinks.js`). Las y los artistas visuales también pueden tener perfil (desde «Autoras/es» o con «Mi perfil de autor/a» en «Mi galería»): lleva a su exposición («Ver su exposición») en lugar de a sus publicaciones; en la exposición, su nombre lleva al perfil. **Una foto por persona, la misma en todas partes**: la cabecera, la tarjeta de perfil, el directorio, el avatar junto a su nombre, los comentarios y las charlas (`image_user`, que mantiene el servidor: `back-end/utils/userPhoto.js`). Es su foto de Google (se guarda en cada inicio de sesión con Google; antes solo al crear la cuenta con Google, así que una cuenta preparada para una autora invitada no tenía), la de su perfil de autora/or o una subida en su tarjeta: **la elige cada persona** en «Tu foto» (`PhotoChooser`: «Cambiar foto» en la tarjeta de perfil y «Elegir qué foto usar» en el editor del perfil), donde también puede subir una nueva, que pasa a ser la de su perfil de autora/or si lo tiene (si no, la de su cuenta) y la que se usa. Mientras no elija: la de su perfil, después la subida y después la de Google.
- **Talleres y convocatorias** (el botón «Talleres», cuyo texto se alterna cada 3 s con «Convocatorias» — `CycleText`, `cycle` en el menú; se cambia en Admin › Menú):
  - Dos pestañas, dibujadas como las de una carpeta —en grises, sin contorno—: **Talleres** y **Convocatorias** (la elegida pasa al frente, unida a la carpeta que contiene los filtros y las tarjetas; la otra queda detrás). Los talleres infantiles están en Talleres: el filtro «Público» muestra todos, los generales o los infantiles. **Todos los filtros están en un desplegable** con el aspecto del «Más» de la cabecera: el botón «Filtros» (con cuántos hay puestos) abre el buscador, Tallerista / Organiza, Público, Plazas, Acceso, Ordenar y Calendario como acordeones, Vista (cuadrícula / carrusel; no en el móvil), los finalizados (un interruptor) y «Mis talleres y convocatorias»; «Crear taller» va a la derecha del título de la página. Cada tarjeta dice lo que es («Taller», «Taller infantil», «Convocatoria», «Convocatoria con premios»). Las convocatorias son filas de `magazine_workshops` con `kind_workshop = 'contest'` (`utils/contests.js`; el nombre interno se mantiene) y se hacen en el mismo editor (se elige en el paso 1 al crearla; después no cambia). En el paso 1 la convocatoria recibe además **la sección de la revista donde se publican sus trabajos** (obligatoria: las secciones del menú, como en las publicaciones — `section_workshop`) y si es **también un concurso**, con premios y jurado (`with_prizes_workshop`; si no, no hay premios).
  - **Destacados** (`WorkshopSpotlight.jsx`, `utils/workshopSpotlight.js`): arriba de la página, a todo lo ancho sobre la carpeta, dos tarjetas que se alternan cada 13 segundos con un fundido y, a su izquierda, escrito de abajo arriba, qué son («Próximo taller», «Convocatoria abierta» / «Próxima convocatoria»), que aparece medio segundo después que la tarjeta; el «Gratis» / «Gratis para socios/as» del taller va sobre su imagen, y no salen sus talleristas (están en su propia tarjeta): **el próximo taller** del calendario (con fecha, sin terminar, el primero que aún no ha empezado: cartel, día y hora, lugar, talleristas, «Gratis» / «Gratis para socios/as», cuántas plazas quedan con una barra de las ocupadas y **«Reservar plaza»**, que reserva ahí mismo —sin sesión pide iniciarla; un taller para socios/as abre la ventana de hacerse socio/a—; completo: «Solicitar plaza» para quien puede pedirla, o el estado «Plaza solicitada» / «Ya tienes plaza») y **la próxima convocatoria** (abierta y la que cierra antes; si no, la próxima en abrirse: cartel, días de inscripción, día de resolución, la sección donde se publican las obras, el primer premio, cuántas personas participan, los días que quedan y **«Enviar mi propuesta»**, que abre la página de la convocatoria en su recuadro «Participar»). El tiempo que le queda a cada tarjeta es su contorno, que se va dibujando en su color; unos puntos pequeños cambian de tarjeta y, en el móvil, también se pasa deslizando; el ratón encima o el teclado dentro la detienen. «Ver taller» (a la derecha de su fila) y «Enviar mi propuesta» son los botones grises de la web, con el texto que rueda como en los botones de la cabecera. Si solo hay una, no se alterna; si no hay ninguna, no se muestra.
  - **Calendario** (`WorkshopCalendar.jsx`, `utils/workshopCalendar.js`), dentro de los filtros (sustituye al desplegable «Mes»): un mes con los días que tienen algo —un punto por taller, del color de su tarjeta (con plazas, completo, finalizado)—; en la pestaña Convocatorias, una franja sobre los días con la inscripción abierta y puntos en su último día y en su día de resolución. Se eligen uno o varios días para ver qué hay, o «Todo el mes»; muestra lo que coincide con los demás filtros. Es el acordeón «Calendario» del desplegable «Filtros»: se abre deslizándose dentro de él.
  - Una **convocatoria** no tiene fecha, lugar ni aforo: las inscripciones se abren un día y se cierran al acabar otro, y un tercero es el de resolución — el fallo del jurado, si es un concurso, y el fin de la votación del público (días, hora de Madrid). Participar es **enviar la obra** mientras las inscripciones están abiertas («Participar: enviar mi obra»; cualquiera con cuenta, sin ser socio/a): su título, una nota opcional y la obra pegada y/o como archivo (PDF, Word, ODT, TXT, RTF o una imagen, hasta 10 MB). Una por persona, que puede cambiar o retirar hasta que se cierren las inscripciones (`contest_entries`, `/magazine-workshop/contests/:id/entry`). Los archivos son privados (uploads/contest-entries, nunca se sirven): los descargan su autor/a y quien gestiona la convocatoria, que ve las «Obras recibidas» en su página. Su tarjeta y su página muestran los días y la fase: inscripciones próximamente (azul), abiertas (verde), cerradas (naranja), resuelta (dorado) y, después, finalizada (gris). Un concurso puede dar un 1.er, 2.º y 3.er premio y una mención honorífica: el premio de cada puesto se ve desde el principio y quién lo gana, solo desde el día del fallo (el servidor no se lo manda a nadie más antes; lo rellena quien la gestiona). En las convocatorias no hay invitaciones ni plazas extra; quien la gestiona ve las inscripciones y puede quitar o bloquear a alguien (su obra se va con él o ella).
  - **Un super admin revisa cada obra** antes de publicarla (`contest_entries.status_entry`: enviada → aceptada / rechazada, `call_works.js`): «Aceptar y crear borrador» hace con ella un **borrador de artículo** — con la persona participante como autora, en la sección de la convocatoria y enlazado a ella (`call_id_article`), con el título, la nota como entradilla, el texto pegado como bloque de texto y, si es una imagen, un bloque de imagen y la portada (WebP); un PDF / Word se descarga y su texto se copia en el borrador —, que el super admin termina y publica en el editor de siempre («Abrir el borrador»). «Rechazar» admite un motivo opcional. La persona participante ve en la página de la convocatoria cómo va su obra (en revisión, aceptada, publicada — con enlace —, no seleccionada y por qué); una obra aceptada ya no se cambia ni se retira, y una rechazada que se reenvía vuelve a revisión.
  - **Votación pública** de las obras publicadas (`call_votes`, `call_vote_api_controller.js`, `CallVoting.jsx`): cualquiera con cuenta da **un voto por convocatoria** (puede retirarlo o pasarlo a otra obra); **los super admins votan hasta tres obras por convocatoria, y se cuentan aparte**; nadie vota su propia obra. Se vota hasta el día de resolución. El botón «Votar» está junto al título de la obra y al final (con la convocatoria a la que pertenece), y en la página de la convocatoria, que lista sus obras publicadas. «Resultados de la votación» abre un modal con cada recuento en su pestaña — el del público y el de los super admins —: los super admins lo ven siempre; el resto, desde el día de resolución. Al borrar una convocatoria sus obras siguen en la revista (sin enlace) y se borran sus votos.
  - **Los talleres y las convocatorias pasan por la revisión** (los aprueban todos los super admins —ver **Revisión** más abajo—; solo los de la presidencia se publican al momento): salen en Admin › Pendientes («Talleres y convocatorias») con quién los ha aprobado, y se publican o se devuelven con un motivo (quien lo creó se entera por la campana y ve el motivo en el editor; al guardarlo se envía de nuevo). Hasta entonces solo lo ven quienes lo gestionan y las super admins, con la etiqueta «En revisión» / «Devuelto»; nadie puede reservar, pagar ni pedir plaza (`in_review`). **Editar uno publicado lo devuelve a revisión** (deja de verse hasta que todos los super admins lo aprueben de nuevo) — pero quien ya tiene plaza lo sigue viendo, y conserva su plaza.
  - En la vista de carrusel, las pantallas anchas (desde 1200 px) muestran dos tarjetas anchas por vista, en horizontal (el cartel en una columna a la izquierda); las más estrechas mantienen la tarjeta estrecha y vertical.
  - Las tarjetas son públicas. Su color dice cómo está cada una (`statusOf`, `WorkshopsList.jsx`): **verde** si quedan plazas, **naranja** si está completo (con «Solicitar plaza» para quien puede pedirla), **gris** cuando ha terminado: con aspecto desactivado, pero legible. Un taller termina cuando acaba su día (los que no tienen fecha, nunca: su tarjeta y su página dicen «Fecha por definir»). La portada va en un marco 4:3, entera (los carteles llevan texto), sobre una copia desenfocada de sí misma, así que todas las tarjetas miden lo mismo sea cual sea la forma de la imagen.
  - **Talleres finalizados:** se ven por defecto, en gris, después de los próximos (el más reciente primero); «Ocultar talleres finalizados», bajo las pestañas, los quita y «Mostrar talleres finalizados (N)» los devuelve (el botón solo aparece en una pestaña que tenga alguno). En un taller terminado no se puede reservar ni pedir plaza (el servidor responde «Este taller ya ha terminado», `isPastWorkshop`), y su página lo dice. Los talleres y convocatorias finalizados (una convocatoria, cuando ha pasado su día de resolución) llevan la etiqueta «Finalizado» en su tarjeta, su página (con la portada en gris), «Mis talleres y convocatorias» y Admin › Talleres, y no salen en la fila Distrito 02 de la portada.
  - **Compartir:** cualquiera, con cuenta o sin ella, copia el enlace de un taller con «Recomienda el taller» («Recomienda la convocatoria» en una convocatoria; `WorkshopShareButton.jsx`), siempre a la vista —no dentro de un menú— en las tarjetas destacadas, en las tarjetas de taller y en la página del taller (el ⋯ de al lado es solo para quien lo gestiona: editar y eliminar). El enlace abre la página del taller a quien tiene la sesión iniciada; sin sesión, muestra la tarjeta de ese taller en Talleres (con un borde dorado, en su pestaña, aunque ya haya pasado) y una nota para iniciar sesión, y la página se abre en cuanto la inicia.
  - Para abrir uno hay que iniciar sesión. Reservar plaza depende del taller, y se decide al crearlo o editarlo: los **gratuitos** están abiertos a cualquier persona con cuenta (entrando con Google); los demás son **para socios/as** —de pago o de cortesía— y super admins, que reservan sin pagar (las editoras y admins también tienen que ser socias). Un taller para socios/as tiene, desde su creación, **un precio para quien no es socio/a** (`price_workshop`, de 0,50 a 999 €, obligatorio en el editor): quien no es socio/a lo paga **online con Stripe** («Reservar plaza · 15 €» en su página; en los destacados solo «Reservar plaza», con un icono de tarjeta —el importe sale en la página de Stripe—; `workshop_payment_api_controller.js`). La plaza queda guardada mientras paga (un Checkout abierto, 30 minutos — `workshop_payments` 'pending') y se reserva cuando Stripe lo confirma (el webhook, o la vuelta desde Stripe: `/magazine-workshop/checkout/:id/confirm`). **Las plazas pagadas siguen las condiciones de los talleres** (`?legal=talleres`, decisiones de la asociación; `workshop_refunds.js`): si la persona no puede venir, no hay devolución (una actividad de ocio con fecha fija no tiene derecho de desistimiento, art. 103.l TRLGDCU), pero puede liberar su plaza para otra persona («Liberar mi plaza», tras confirmarlo; pago 'released'; un correo lo deja por escrito); si cancela La Rabia, Stripe devuelve todo el importe por sí solo y la persona recibe un correo en el idioma en que pagó: el taller borrado antes de empezar (si falla alguna devolución, no se borra), la persona quitada o bloqueada por quienes lo gestionan (se devuelve antes de quitarle la plaza), un pago que llega para un taller que ya no existe. Una **fecha nueva** (cualquier cambio del inicio, comparado tal como está guardado) avisa por correo a quienes pagaron: mantienen la plaza, o la cancelan desde su página hasta que empiece y recuperan el dinero (`refund_offer_at`). Bajo el botón de pagar, en la página y en la de Stripe, la regla en una línea. Las super admins (que reservan todos los talleres gratis) ven además «Probar el pago · 12 €» en un taller con precio: paga la plaza de verdad (cuerpo `{ test: true }`, marcado «PRUEBA» en Stripe) para probar los pagos de principio a fin; borrar el taller lo devuelve. **A quienes reservaron sin pagar** (socios/as, talleres gratuitos, invitaciones) también se les avisa por correo si se cancela o cambia de fecha, en el idioma de su interfaz (`user.lang_user`, que se guarda al entrar y en cada renovación de la sesión — `utils/userLang.js`). Los correos salen después de responder. Uno de cada, para verlos: `docker exec -w /app larabia_back-end node back-end/scripts/workshop-email-samples.js <email> [es|en|eu] [id del taller]`. Las tarjetas —las de taller y las de los destacados («Próximo taller»)— solo dicen «Gratis» (gratis para todo el mundo) o «Gratis para socios/as», sin precio desde el 2026-12-23 (decisión de la asociación): «15 € sin ser socio/a» sale solo en la página del taller, mientras los pagos estén abiertos para esa persona. Hay un filtro «Acceso». Bajo el título de la página, «Cómo funcionan» (`WorkshopsIntro.jsx`) explica todo esto y las convocatorias; está plegado y el botón (i), a la derecha del título, lo despliega deslizándose.
  - **Plazas extra:** cuando un taller está completo, un socio/a (de pago o de cortesía) puede pedir una plaza más, con un mensaje si quiere; también cualquiera con cuenta si el taller es gratuito, y quien no es socio/a pero pagará el precio de un taller para socios/as (sin cuenta, nunca). **Una sola vez por persona y taller**: retirar la solicitud la gasta (estado 'withdrawn'). El botón «Solicitar plaza» está en la tarjeta del taller y en su página (nunca para quien lleva ese taller). **Solo los super admins** ven las solicitudes —cuántas y quién, en la tarjeta, en la página del taller y en la campana (`answersSpotRequests`)— para decidir si añaden plazas o abren otro taller; solo ellos responden. Aceptar abre una plaza (aforo + 1) y se la da a esa persona —o, si tiene que pagarla, se la guarda hasta que pague (`awaiting_payment`; «Pagar 15 € y reservar» en su tarjeta y su página)—; rechazar no. La persona recibe la respuesta en la campana (`workshop_spot_requests`).
  - Quien lo gestiona — los super admins y, como con las autoras/es de un artículo, quien lo creó o lo imparte desde el equipo (sus talleristas) — lo edita, invita (la invitación reserva plaza), quita participantes o los bloquea. Las talleristas se eligen entre el equipo **y las artistas de la Galería** (los super admins ven también a las autoras/es y artistas invitadas que aún no han respondido; `GET /magazine-workshop/hosts`). Las invitaciones son para socias/os (o para cualquiera, en un taller gratuito) — pero **un super admin invita a cualquier persona, sea o no socia, aunque el taller sea solo para socios/as**: desde el buscador (personas con cuenta; el panel indica «No es socio/a» junto al nombre) o **por email** («Invitar por email»: un email y, si aún no hay ninguna cuenta con él, un nombre — se crea una cuenta para ese email, que pasa a ser suya la primera vez que entra con Google, como con una autora invitada; `POST /magazine-workshop/manage/:id/invitations/email`). **La invitación guarda una plaza, pero no la regala** (la asociación, 2026-12-25): en un taller para socios/as, quien no es socia/o la acepta **pagando su plaza** («Pagar mi plaza · 12 €» en el recuadro de la invitación — pagarla acepta la invitación) o **haciéndose socia/o** («Hazte socio/a») y aceptándola después; las socias y socios la aceptan tal cual; en un taller gratuito basta con tener cuenta. Reciben un email (en español y en inglés) que les dice cuál de estos casos es el suyo: siempre que se invita por email, y desde el buscador cuando no son socias/os y el taller es para socios/as (el resto tiene la campana). Una plaza guardada por persona: alguien invitado que paga su plaza no ocupa dos.
  - Cada taller tiene su ubicación en un mapa (Leaflet/OpenStreetMap). No hay enlace a Google Maps: la gente se ubica en el propio mapa.
- **Espacio abierto:** las propuestas literarias que publica la revista. Cualquier persona con cuenta (no hace falta ser socio/a) puede enviar la suya con un formulario y seguir allí su estado.
- **Propón una actividad** (Más › Distrito 02): una página pública donde cualquiera propone un taller o una convocatoria / concurso. Para enviarla basta entrar con Google ahí mismo (sin cuenta, al entrar se crea); **dos en curso como mucho por persona** (enviadas o en consideración: una descartada o retirada libera su sitio), y cada cual ve cómo van las suyas. **Las y los admins y super admins** las revisan en la misma página (las super admins, también en Admin › Propuestas) y se enteran de cada nueva por la campana (y el equipo, por correo): «Aprobar y avisar» le escribe a la persona —en el idioma desde el que la envió— que la hemos recibido y la estamos considerando; «Descartar» no le escribe (`activity_proposals`, `/activity-proposals`, `components/activityProposals/`).
- **Galería** (Más › Distrito 02 › Galería): las exposiciones de las y los artistas visuales del barrio, abiertas a todo el mundo. Cada una tiene un título, un texto breve y hasta 5 obras —cada una con un título y hasta 10 ilustraciones (una imagen, que se guarda en WebP; un título —«Sin título» si no lo tiene—, una descripción de hasta 300 caracteres y su tamaño en píxeles)—, y sale también en la fila Distrito 02 de la portada. Las super admins no tienen límites. En las páginas públicas (tarjetas de la galería, exposición, visor) las imágenes de las y los artistas no tienen menú de clic derecho, no se pueden arrastrar fuera ni tienen menú de pulsación larga en el móvil (`protectedImage`, `galleryUtils.js`) — es un freno: una captura de pantalla o las herramientas de desarrollo del navegador siguen llegando a ellas.
  - **Compartir y buscar:** cada exposición, obra e ilustración se puede compartir, y lo puede hacer todo el mundo: «Compartir» en la exposición y un icono de compartir en cada obra y cada ilustración (también en el visor grande). El enlace (`/?exhibition=<id>`, más `&piece=<id>` —la página baja hasta esa obra y la marca— o `&work=<id>` —esa ilustración se abre en grande—; `App.jsx` lo abre incluso sin sesión) va al menú de compartir del móvil en pantallas táctiles y al portapapeles en el resto (`shareLink`, `galleryUtils.js`). La Galería tiene una barra de búsqueda (el nombre de una artista o el título de una exposición; sin mayúsculas ni tildes).
  - **Me gusta y comentarios:** quien tiene cuenta da «me gusta» a obras e ilustraciones (uno por persona, que se quita igual; sin sesión se le pide entrar) y comenta las ilustraciones (hasta 2000 caracteres, 30 por hora). Todo el mundo ve los contadores y lee los comentarios. Los borran la artista o el artista de la exposición y las super admins. Están bajo cada ilustración, al final del título de cada obra y en el visor (`GalleryActions`); la ventana de comentarios es la de los artículos (`CommentsModal` con un `source`). Solo en lo que ve el público (ilustraciones aprobadas); todo se va con su ilustración, obra o cuenta (`gallery_engagement_controller.js`, migración 032).
  - **La campana de la artista:** los comentarios y «me gusta» nuevos de otras personas en su exposición le llegan a la campana, un aviso por ilustración u obra («Leo ha comentado «Puente»» con el comentario, «A Leo le gusta «Puente»» o «3 «me gusta» nuevos en…»). El aviso de un comentario abre esa ilustración en grande con sus comentarios; el de un «me gusta», la ilustración o la obra. Se marcan como vistos, uno a uno, al abrir la campana (`artist_seen`, migración 033; `artistActivity` en `GET /gallery/feed`, `POST /gallery/feed/activity-seen`); lo que hace la propia artista no es noticia.
  - **Artistas visuales:** un rol que un super admin concede por invitación, como a las autoras/es; se suma a lo que la persona ya sea. En «Mi galería» montan su exposición: crean obras, suben ilustraciones a cada una, ordenan unas y otras, y pueden mover una ilustración a otra obra. **Se revisa la exposición entera** (desde el 2026-12-25; ver **Revisión** más abajo): «Enviar a revisión» la envía, la aprueban todos los super admins (o la presidencia la publica al momento), y al aprobarla se aprueban sus ilustraciones; **cualquier cambio en una exposición aprobada o en revisión —una ilustración, un título, el orden— la devuelve entera a revisión** (deja de verse hasta que todos aprueben la nueva versión). Un panel arriba de «Mi galería» dice cómo está: sin enviar, en revisión (cuántos la han aprobado), publicada o devuelta (por qué) — y la artista se entera de la decisión por la campana. **Las super admins editan también la galería de cualquier artista**, como un artículo («Editar su galería» en la página de la exposición o en Admin › Galería — `/gallery/for/:userId`); sus cambios pasan por la misma revisión.
  - **Charla:** «Charlar» en una exposición le pide a su artista una charla (ver **Charlas** más abajo).
  - **Galerías preparadas en nombre de una o un artista:** un super admin puede «Crear una galería» (en la página de la Galería o en Admin › Galería: un nombre y un email, o «Crear su galería» en una artista o alguien invitado que no gestione una galería propia) y montarla entera por ella o él: las obras y sus imágenes (la exposición pasa por la revisión de todos los super admins cuando se publica). Mientras se prepara no se avisa a nadie. Un panel encima dice cómo está: **«Publicar» / «Ocultar»** (las super admins deciden cuándo se enseña, incluso antes de que la artista la acepte, con su nombre; publicar una aún no aprobada la envía a revisión) y **«Enviar la invitación»** cuando está lista (email, y una ventana y la campana al iniciar sesión), además de «Ver cómo queda» (una vista previa, también si está oculta). La artista solo tiene que aceptarla: entonces pasa a gestionarla, publicada u oculta tal como estaba. Hasta entonces no puede cambiarla («Mi galería» le dice que se está preparando, o le enseña la invitación). Si la rechaza, se borra con sus obras. En Admin › Galería cada artista muestra si su galería está publicada y si se le envió la invitación, y las super admins pueden ocultar o publicar cualquier galería.
- **Editorial** (Más › Editorial; `EditorialPage.jsx`): las editoriales de la revista, para todo el mundo —con cuenta o sin ella, socia/o o no—. La última abre la página, en grande (portada, fecha, título, subtítulo, extracto, quién la firma, «Leer la editorial»); las anteriores siguen en tarjetas; cada una se abre en el lector de artículos, cuyo «Volver» regresa aquí — allí una editorial muestra la fecha debajo del título (y del subtítulo) y no muestra el extracto (2026-12-26: el extracto solo sirve para enganchar en las tarjetas; la fecha arriba quedaba escondida tras los botones ⋯ y cerrar). Una editorial es un artículo con la categoría `editorial`, escrito en el creador de publicaciones (el tipo «Editorial» en el paso 3 —también desde «Publica», en ordenador o en móvil—, o «Escribir una editorial» en su página; otro tipo la vuelve a convertir en artículo, sin perder los bloques): solo bloques de texto, imagen y multimedia, sin proyecto ni secciones. La escribe todo el equipo; como todo en la revista, una editorial se publica cuando la han aprobado TODOS los super admins —o la presidencia— (ver **Revisión** más abajo; `utils/review.js`). Las editoriales no salen en Artículos, ni en secciones ni en perfiles: salen en Editorial, en la fila Distrito 02 de la portada y en el hero cuando una super admin la destaca (Admin › Portada › Editoriales).
- **Charlas** («Charlar», con un icono de diálogo — en la tarjeta de una autora/or en Autoras/es, en la que se abre al pulsar su nombre, en su página de perfil y en la exposición de una o un artista): las socias/os (de pago, también las de cortesía; y las super admins) piden charlar a una autora/or o artista. La petición le llega por la campana y la acepta o la rechaza; aceptada, escriben las dos partes, y la autora/or puede terminarla cuando quiera. Para volver a escribir hay que pedirlo otra vez (la misma conversación, con su historial). Todo llega a ambas partes por la campana; «Mis charlas» (en la tarjeta de perfil propia y en «Mi galería») las reúne en un panel lateral. Sin ser socia/o, la ventana «Hazte socio/a» explica que es para socios/as.
- **Interacción:** me gusta, favoritos, comentarios y seguir proyectos.
- **Avisos** en la campana de la cabecera: contenido nuevo, invitaciones, respuestas y hacerse socio/a. **Se quedan hasta que la persona los borra** («×» en cada uno, «Borrar todas»): cada aviso informativo se guarda en el servidor la primera vez que se ve (`/notifications`, `user_notifications`, con sus textos como claves de traducción — se ven en el idioma de quien lee — y lo que abre), así que están en todos sus dispositivos; abrir la campana los marca como leídos (en gris; el número cuenta solo los no leídos). Los que esperan respuesta (invitaciones, peticiones) se van al responderlos.
- **Barra superior:** la campana va justo después de la foto de perfil; «Publica» (editoras/es en adelante) es lo último de la barra (en el móvil, un icono a la izquierda del menú). El idioma se elige al final de «Más» (una fila ES · EN · EU, bajo «Reportar un error» — para quien tiene cuenta; en el móvil, al final del menú): hasta el 2026-12-22 los dos eran píldoras fuera de la barra que le quitaban sitio a «Hazte socio/a». Ese botón y su ventana de pago son **naranjas** (`--member-accent`, SubscribeButton.css) — el rojo parecía una página de error — y el botón va a la izquierda de la barra (debajo en el móvil; no en Admin).
- **Reportar un error** (quien tiene cuenta; en Más, bajo «Sobre La Rabia», y el botón rojo pálido con el icono de un bicho bajo el selector de idioma, que despliega su nombre al pasar el ratón): un formulario corto («¿Qué ha pasado?»); con él van la dirección, la vista y lo que estaba abierto (un artículo…), el idioma, el tamaño de la pantalla y el navegador; la nota del formulario les pide que cuenten también dónde estaban y con qué dispositivo (`bug_reports`, `/bug-reports`, 10 por hora y persona). Se avisa a las super admins: cada uno nuevo en la campana y en los contadores de Admin; los gestionan en Admin › Errores (al abrir uno queda visto; arreglado; responder por email; eliminar).
- **Formulario de contacto** y **newsletter** («Recomendaciones»):
  - **Todas las cuentas nuevas la reciben**: al entrar con Google por primera vez, y la autora/or o artista invitada al entrar por primera vez (su cuenta se prepara sin ella). La página de inicio de sesión lo avisa. Cualquiera la activa o la quita desde «Recomendaciones». Las cuentas anteriores no cambian.
  - Cada newsletter lleva un enlace «Darme de baja» de un clic que funciona sin iniciar sesión, y una cabecera `List-Unsubscribe` para el botón propio del programa de correo (un token aleatorio por persona, `user.newsletter_token`, que nunca llega al front-end).

**Tres idiomas:** castellano, inglés y euskera.

- Toda la interfaz, los mensajes del servidor y las fechas siguen el idioma de la cabecera.
- Los artículos y proyectos pueden llevar versión en inglés y en euskera de sus textos, y el lector del artículo tiene su propio selector ES · EN · EU.

Ver [Idiomas (i18n)](#idiomas-i18n).

**Publicar**

- **El creador** es un asistente de cinco pasos: idioma en que se escribe y proyecto (ninguno por defecto, nuevo o existente) → portada, título y entradilla → tipo de contenido, etiquetas, secciones y autoras/es → contenido → revisar y publicar.
- **El aspecto del creador** (2026-12-28) sigue el del landing: grises casi negros, títulos en Alfa Slab, líneas finas en vez de cajas, naranja solo para dónde estás y la acción principal, y cada paso entra subiendo; lo largo se escribe en una hoja blanca. Todo cuelga de `.is-cine` (`components/admin/CreatorCine.css`), porque el editor de talleres comparte `ArticleEditorBlocks.css` y conserva el estilo claro. En el paso de contenido, las herramientas de un bloque (subir, bajar, eliminar, barra de formato: `components/admin/blocks/`) solo salen en el que se toca, y un único «+» añade texto, imagen o vídeo. Al publicar o enviar a revisión, la pantalla funde a negro con el logo, salvo con `prefers-reduced-motion`.
- **Etiquetas** (2026-12-28; `components/common/TagPicker.jsx`, lista en `utils/articleFilters.js`): cada publicación lleva 2 o 3 (`tags_article`; el servidor rechaza más de 3, `utils/tags.js`), que salen en las tarjetas, el hero, el lector y los correos, y sirven para filtrar y buscar. Solo informan: dónde se publica algo depende de sus secciones y de su tipo. Sustituyen a la categoría única; `category_article` guarda lo que no es una etiqueta (`editorial`, `micro-perfiles`, piezas antiguas de Espacio abierto) y los artículos anteriores muestran su categoría hasta que se editan. Las editoriales y los micro-perfiles no llevan etiquetas: ya los nombra su tipo. Hay 47 etiquetas en tres pestañas (temas, arte y cultura, formato). En el paso 3 los tipos son tarjetas pequeñas, y las secciones y las autoras/es van plegadas, con lo que contienen en el encabezado.
- **Revisión — la aprueban todos los super admins** (decisión de la asociación, 2026-12-25; `back-end/utils/review.js`): todo lo que se publica en la revista —artículos de todos los tipos y editoriales, proyectos, talleres y convocatorias, y las exposiciones de la Galería (la exposición entera de una vez)— se publica solo cuando lo han aprobado **TODOS los super admins que existen**. La única excepción es la **presidencia** (`user.is_president`, un super admin — German Andino): lo que publica sale al momento, y en Admin › Pendientes puede «Publicar ya» lo de otras personas sin esperar al resto. **La presidencia elige** cada vez: «Publicar» (al momento) o «Enviar a revisión» (lo aprueban antes los demás; su aprobación ya cuenta) — en el creador y su formulario de proyecto, el editor de talleres y la Galería; y en algo ya publicado, «Guardar cambios» (sigue publicado) o «Guardar y volver a revisión» / «Pedir la revisión de los demás» (vuelve a revisión y se avisa a los demás). API: `{ review: true }` al enviar, `send_to_review: true` al crear / guardar. Un super admin que envía algo a revisión lo aprueba al hacerlo; cualquier super admin puede devolverlo con un motivo (vuelve a borrador y se borran las aprobaciones); sus autoras/es pueden pasarlo a borrador. **Editar algo en revisión o publicado** —el artículo o proyecto, un bloque, su portada— **lo devuelve a revisión**: deja de verse hasta que todos aprueben la nueva versión (cuenta la aprobación de quien edita si es super admin; lo que cambia la presidencia sigue publicado). En Admin › Pendientes cada tarjeta dice quién ha aprobado y quién no; el contador de Admin cuenta solo lo que aún espera tu aprobación. **La campana avisa a los demás super admins** cuando algo entra en revisión —enviado, o publicado y cambiado (un aviso por ronda, no por cada bloque guardado)—: «Para revisar: «título»», quién lo envió, y abre Admin › Pendientes (Admin › Galería si es una exposición); el servidor lo deja en su bandeja (`user_notifications`, tipo `review-pending`) y la campana la mira cada minuto. Si alguien deja de ser super admin, se resuelve lo pendiente que dependía de esa persona. Aprobaciones: tabla `content_approvals` (tipo, elemento, super admin; migración 050).
- **El editor de talleres** funciona como el creador: una página completa con cuatro pasos (el taller → cuándo y dónde → portada y talleristas → revisar y guardar) y «Mis talleres», los que gestionas. Los crean admins y super admins; los editan también sus talleristas del equipo.
- **Editor de paisajes sonoros:** asistente de tres pasos (imagen y estilo → sonido y reproductor → encuadre y resumen), para artículos y para paneles de cómic. El paso 2 tiene un título opcional para el audio (hasta 120 caracteres; si se deja vacío, se usa el del artículo): en una viñeta del cómic se despliega a la derecha del botón de play mientras suena.
- **Autoras invitadas:** un super admin puede dar de alta a una autora o autor que aún no tiene cuenta y publicar en su nombre. La persona acepta o rechaza al iniciar sesión por primera vez (ver más abajo).

**Administración** (*Admin*, super admins) — sus pestañas son píldoras que bajan de línea, así que se ven todas también en el móvil:

- usuarios y roles;
- la cola de revisión (artículos, proyectos, convocatorias y cambios de sección);
- la **portada**: el orden de las historias y exposiciones de la Galería destacadas del hero, en una sola lista (flechas o arrastrando), quitar una, añadir cualquier historia publicada o exposición pública (`magazine_articles.featured_order` y `gallery_exhibitions.featured_order`, una sola numeración; `GET /magazine-article/featured?gallery=1`, `PATCH /hero/order { items }`, `PATCH /hero/exhibition/:id`). El hero muestra solo lo destacado (10 como mucho), y una exposición solo mientras es pública; las historias más gustadas y las exposiciones de la Galería que no están destacadas aparecen como sugerencias, para destacarlas con un clic;
- las propuestas enviadas desde Espacio abierto (leerlas, aceptarlas o descartarlas, descargar el archivo, responder por email);
- los errores que reporta la gente («Errores»: qué ha pasado y dónde, visto / arreglado, responder por email);
- datos de la revista (nombre, eslogan, logos);
- talleres;
- apariencia (temas, colores, animaciones);
- el **constructor del menú** de la barra superior (etiquetas en ES / EN / EU, quién ve cada botón, qué abre y, si se quiere, un segundo texto con el que el botón se alterna cada 3 s).

**Hazte socio/a:** La Rabia es una asociación cultural (*Asociación Cultural La Rabia*); las lectoras y lectores se hacen socias/os de pago con **Stripe**, con una cuota mensual de **tres niveles** (cobrada de verdad desde el 2026-12-22 — Stripe en modo real, con una clave restringida): **3 €** — 2 talleres al mes, **5 €** — 5, **10 €** — todos los talleres (`back-end/utils/membershipTiers.js`; niveles desde el 2026-12-22). La interfaz dice «socio/a» («Hazte socio/a», la insignia «Socio/a»); el código y las tablas lo siguen llamando *subscription*.

- **Talleres al mes** (`controllers/magazine_workshop/workshop_allowance.js`, decisiones de la asociación): se cuentan por el mes en que se celebra el taller (Europe/Madrid), no por cuándo se reserva; cuentan todas las reservas, también las de los gratuitos — pero un gratuito nunca se rechaza; no cuentan las plazas pagadas y cancelar una reserva libera su hueco; pasado el límite, un taller para socios/as se puede pagar como cualquiera (la página dice «Ya has reservado los 2 talleres de tu cuota en enero…» y ofrece «Reservar plaza · 12 €» y «Subir de cuota») o se sube de nivel en «Gestionar mi cuota» (el portal de Stripe; la diferencia se prorratea en el siguiente cobro). Antes del límite la página dice cuántos quedan. Quien no es socia/o ve las dos opciones en un taller para socios/as: «Reservar plaza · 12 €» y, tras una «o», «Hazte socio/a» con los tres niveles en una línea (abre la elección de nivel); «Cómo funcionan» explica también los niveles. Socias/os de cortesía y super admins: todos los talleres. Una invitación aceptada cuenta pero no se rechaza; una plaza extra aceptada pasado el límite hay que pagarla. El nivel sale en la tarjeta de perfil («Cuota de 5 € al mes · 5 talleres al mes») y en Admin › Usuarios.
- Las socias/os reciben una insignia, reservan plaza en los talleres para socios/as y pueden pedir charlar con autoras/es y artistas. La página de Stripe se abre en el idioma de cada persona (euskera → castellano) y dice qué se paga; «Gestionar mi cuota» abre el portal de Stripe (tarjeta, recibos, baja al terminar el mes pagado).
- **Configurar Stripe** (real o de prueba), sin que las claves salgan del servidor:
  1. En el panel de Stripe: activar la cuenta como la asociación (sin ánimo de lucro, su NIF, una persona representante, la cuenta bancaria de la asociación para recibir los pagos), sus datos públicos (nombre, texto del extracto bancario, email de atención, los enlaces a las páginas legales) y los recibos por email.
  2. Poner la clave secreta en el `.env` del servidor (`STRIPE_SECRET_KEY`) y reiniciar el back-end.
  3. `docker exec larabia_back-end node back-end/scripts/stripe-setup.js` crea, o pone al día, los precios mensuales de los tres niveles, el webhook (`<API>/subscription/webhook`, cinco eventos) y el portal de clientes (permite cambiar de nivel); imprime las líneas del `.env` (`STRIPE_PRICE_M3`, `_M5`, `_M10`, `STRIPE_PORTAL_CONFIGURATION` y, cuando crea el webhook, `STRIPE_WEBHOOK_SECRET`). Se añaden y se reinicia el back-end (`docker-compose.yml` pasa cada una).
- **Páginas legales** (`components/legal/LegalPage.jsx`, `?legal=aviso|privacidad|cuota|talleres`): aviso legal, política de privacidad, condiciones de la cuota y condiciones de los talleres en ES/EN/EU (`src/legal/legalTexts.js`), con los datos de la asociación en un solo sitio (`src/legal/legalEntity.js`). Sus enlaces (pie de página, «Hazte socio/a», página de entrada, el pago de un taller) aparecen cuando allí están la dirección y el email; lo están desde el 2026-12-22.
- La función queda apagada hasta configurar las variables `STRIPE_*`.
- **Pública desde el 2026-12-22** (`MEMBERSHIP_PUBLIC=true` en el `.env` del servidor): cualquiera puede hacerse socia/o y pagar plazas de taller. Sin ella, solo admins y super admins ven «Hazte socio/a» y pueden pagar —la cuota o una plaza de taller—, para probarlo. El resto no ve el botón, los talleres para socios/as solo avisan de que lo son (sin precio), y el servidor no deja iniciar un pago (`not_open`). Para abrirlo, ponla a `true` y reinicia el back-end.
- **Las plazas de taller** que pagan quienes no son socios/as usan la misma cuenta de Stripe y el mismo webhook (`checkout.session.completed` con `metadata.kind = 'workshop'`; `checkout.session.expired` libera al momento la plaza guardada — `stripe-setup.js` suscribe el endpoint a ese evento). Un solo cliente para todo: `utils/stripeClient.js`.
- Un super admin puede hacer a alguien **socio/a de cortesía** en Admin › Usuarios: cuenta como socio/a (misma insignia, talleres) sin pasar por Stripe. Es la columna `complimentary` de `reader_subscriptions`, que la sincronización con Stripe nunca escribe.

## Tecnología

- **Back-end:** Node.js 22+ · Express 4 · Sequelize 6 · MySQL 8 · Sharp (imágenes → WebP optimizado, `utils/imageOptimize.js`) · ffmpeg (audio → AAC con volumen normalizado) · Nodemailer · google-auth-library · Stripe
- **Front-end:** React 18 · Vite 6 · i18next (es / en / eu) · react-quill · Leaflet · @react-spring/web · Vitest
- **Infraestructura:** Docker Compose (db, back-end, front-end) · nginx-proxy externo + compañero de Let's Encrypt

## Estructura del repositorio

```
back-end/
  index.js        App de Express: estáticos, CORS, middleware de idioma, rutas, columnas que se añaden al arrancar
  config/         Sequelize + entorno (los orígenes CORS salen de FRONTEND_URL)
  models/         Modelos de Sequelize (21 tablas)
  controllers/    Una carpeta por área: user (incluye author_invitation_controller y google_oauth_controller),
                  magazine_article, magazine_project, article_blocks, author_profile, magazine_workshop,
                  engagement, subscription, paisaje, magazine_metadata, magazine_theme, magazine_nav, contact
  routers/        Rutas de Express (api_router las monta todas)
  middleware/     Subidas (portadas, bloques, perfiles, logos, fondos)
  services/       emailService.js (verificación, restablecer, bienvenida, contacto, newsletter, invitación de autoría)
  utils/          authHelper (roles), sections, translations, conversión/validación de imágenes, limpieza
  i18n/           messages.js (los mensajes del servidor en en/eu) + translateResponses.js (middleware)
  migrations/     Migraciones SQL numeradas (ver su README)
  uploads/        Subidas en tiempo de ejecución (fuera de git, volumen en producción)

front-end/
  src/app_context/  Contextos de React: Auth, UI, Magazine, Author, AuthorInvitation, Workshop, Engagement,
                    Subscription, Notification, PendingReview, Metadata, Theme, Nav (+ navConfig, themePresets)
  src/components/   layout, magazine (portada, listas, lector, visor de cómic), admin (creador, bloques, editor de cómic,
                    pestañas de Admin), authors, workshops, maps, google-auth, notifications, user, common
  src/paisaje/      El motor de paisajes sonoros (traído tal cual, no se toca) + integration/ (código de la revista); ver su README
  src/utils/        contentLang (versiones del contenido), locale (fechas), sections, articleFilters, projectKinds…
  src/i18n/         Configuración de i18next + locales/{es,en,eu}.json (claves planas con puntos)
  nginx/            Configuración de nginx de producción + keep-assets.sh (conserva los trozos JS de versiones anteriores)

Dockerfile            Imagen del back-end (incluye ffmpeg)
front-end/Dockerfile  Dos etapas: vite build → nginx
docker-compose.yml    db, back-end, front-end
.env.example          Cópialo a .env y rellénalo
```

## Roles y permisos

Los roles son marcas independientes en `user`; una cuenta puede tener varias.

| Rol | Puede |
|---|---|
| Lector/a (por defecto) | Leer, dar me gusta, comentar, seguir proyectos, hacerse socio/a, reservar talleres (siendo socio/a) |
| Lector/a premium (`is_premium_reader`) | Además, leer los artículos marcados como premium |
| Editor/a (`is_editor`) | Crear publicaciones y perfiles de autoría; todo pasa por revisión. Editar los talleres que imparte |
| Admin (`is_admin`) | Como editor/a, más crear talleres y convocatorias (los dos pasan por la revisión de todos los super admins) y las recomendaciones de la newsletter |
| Super admin (`is_super_admin`) | Todo; aprueba lo de los demás (todo necesita la aprobación de todos los super admins); panel de Admin; invita autoras/es y artistas |
| Artista visual (`is_artist`, combinable con cualquier rol) | Su exposición en la Galería, su perfil de autoría y las charlas que le piden las socias/os — nada más |

- `canCreateContent` = editor/a, admin o super admin. `canPublishDirectly` = solo la presidencia (`is_president`, que solo cuenta en un super admin). La presidencia es de una persona: quien la tiene la pasa desde Admin › Usuarios («Pasarle la presidencia», `role: 'is_president'` en `/user/grant-role`) y deja de tenerla; la presidencia no puede dejar de ser super admin sin pasarla antes. La primera se pone a mano: `UPDATE user SET is_president = 1 WHERE id_user = <id>;`. Los super admins siguen colocando las publicaciones en secciones directamente.
- **Solo lo propio:** fuera de las super admins, cada persona cambia solo lo suyo: los artículos y proyectos que firma (y sus bloques, portadas…), su perfil de autora/or y su foto, su cuenta y su exposición. Crear exige ser del equipo de la revista y firmarlo (las super admins publican en nombre de otras personas). Lo comprueba el servidor (`requireOwnerOrSuperAdmin` / `requireCreator` en `utils/authHelper.js`, la autoría en `utils/ownership.js`); los roles solo cambian con `/user/grant-role`. La web envía `x-user-id` en cada escritura (`utils/axiosConfig.js`) y solo muestra «Editar» donde se puede; por ejemplo, «Editar proyecto» en el menú ⋯ de la página de un proyecto, que abre su formulario en el creador y vuelve.
- El servidor comprueba el rol en cada petición: lee la cabecera `x-user-id` —que solo cree con una sesión firmada válida de esa misma persona (ver [Seguridad](#seguridad-sesiones-y-acceso))— y busca al usuario (`back-end/utils/authHelper.js`). Los roles salen siempre de la base de datos, nunca del navegador.
- Cuando se niega el acceso, el servidor responde 403 con un `code`. Un 401 significa solo que la sesión no es válida (`session_required` / `session_expired` / `session_mismatch`): la web cierra la sesión y pide volver a entrar.
- Los emails de `SUPER_ADMIN_EMAILS` pasan a ser super admins al entrar con Google; solo cuenta el email que verifica Google.

## Seguridad: sesiones y acceso

- **Sesiones firmadas (JWT).** Entrar con Google, la única forma de entrar, verifica en el servidor el token de identidad de Google (`controllers/user/google_oauth_controller.js`) y responde con un **JWT (HS256)** firmado con `SESSION_SECRET`: `{ sub: <id de usuario>, iat, exp }`, válido 30 días (`back-end/utils/session.js`). La web lo guarda con la cuenta (`currentUser.token` en localStorage) y lo envía en cada petición como `Authorization: Bearer …` (`front-end/src/utils/axiosConfig.js`). Cada refresco de la sesión (`POST /user/byId`, al cargar y al volver a la pestaña) entrega uno nuevo, así que una sesión en uso no caduca.
- **Quién actúa.** `middleware/sessionAuth.js` va antes de todas las rutas: una petición con `x-user-id` (o `x-profile-user-id`) sin un token válido de esa misma persona se rechaza con 401. Así nadie puede actuar como otra persona, ni como super admin, escribiendo una cabecera. Las peticiones sin `x-user-id` siguen como las de una visitante (lecturas públicas). Solo se acepta la cabecera exacta `{"alg":"HS256","typ":"JWT"}`.
- **Revocar.** Los roles no van en el token (quitar un rol se aplica al momento). Cada token lleva además la **versión de sesión** de la persona (`v`, `user.session_version_user`, migración `046`, `utils/sessionVersion.js`); `sessionAuth` solo lo acepta mientras coincida (si no, 401 `session_revoked`; la versión se lee de la base de datos y se guarda 20 s). Subirla cierra todas las sesiones de esa persona, en todos sus dispositivos: «Cerrar sesión en los demás dispositivos» en la tarjeta propia (`POST /user/sessions/end-others`; este dispositivo recibe un token nuevo) o «Cerrar sus sesiones» en Admin › Usuarios (`POST /user/sessions/end/:id_user`, super admins). Las sesiones de una cuenta borrada se cierran con ella. Cambiar `SESSION_SECRET` cierra la sesión de todo el mundo a la vez. Sin `SESSION_SECRET` se usa una clave temporal y cada reinicio cierra todas las sesiones.
- **Las sesiones guardadas antes de las sesiones firmadas** (sin token) no se restauran: la persona vuelve a entrar una vez y la web le explica por qué.
- **Rutas cerradas:** contraseñas, verificación de email y recuperación de contraseña, vincular una cuenta de Google a mano y las cuentas con contraseña responden `410 google_only`. Leer cuentas (`GET /user`, `/user/by-email`, `/user/search-by-name`, `/user/details`), cambiar una a mano (`PATCH /user/update`) y todos los perfiles de autora/or con borradores (`/author-profile/all`) son para super admins; `/user/byId` da solo tu propia cuenta (las super admins, cualquiera). Newsletter y foto de la cuenta: solo las tuyas; la foto se comprueba antes de escribir nada. Los archivos privados (propuestas del Espacio abierto, trabajos enviados a convocatorias) no se sirven nunca, tampoco por la ruta de descarga de archivos de proyecto.
- **Probar la API a mano** (sin Postman): en el servidor, `docker exec larabia_back-end node back-end/scripts/session-token.js <id_user> [minutos]` imprime un token para esa cuenta con su versión de sesión actual (10 minutos por defecto, 60 como mucho; `SESSION_SECRET` no sale del servidor). Después, por ejemplo, `curl -H "Authorization: Bearer <token>" -H "x-user-id: <id_user>" …`. Actúa como esa persona, con sus roles: úsalo para pruebas y deja que caduque.

## Seguridad: refuerzos (revisión de seguridad, 2026-12-19)

- **Lo escrito se limpia antes de mostrarse.** Los artículos y los bloques de texto son HTML (Quill): `front-end/src/utils/safeHtml.js` los pasa por DOMPurify — sin scripts, sin atributos de evento (`onerror`…), sin enlaces `javascript:`, sin formularios; el formato de Quill se mantiene y los enlaces que abren otra pestaña llevan `rel="noopener noreferrer"`. El contenido incrustado (el bloque «Incrustado», los iframes del texto, los iframes y enlaces de las viñetas del cómic) solo se acepta desde una dirección `http(s)`: el back-end rechaza lo demás al guardar un bloque (`validateBlockData`) y la web lo vuelve a comprobar (`safeUrl`).
- **Content-Security-Policy** (`front-end/nginx/nginx.conf`): scripts solo de la propia web y del inicio de sesión de Google (`script-src 'self' https://accounts.google.com/gsi/`), sin plugins, sin cambiar `<base>`, y otras webs no pueden meter la revista en un marco. No hay scripts en línea en `index.html` (los diagnósticos de arranque están en `public/boot-errors.js`). Para añadir un script de terceros hay que añadir su origen ahí.
- **Cabeceras de la API:** `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: strict-origin-when-cross-origin`.
- **Los errores no enseñan detalles internos.** En producción (`NODE_ENV=production`) `middleware/safeErrors.js` quita `details` y `stack` de las respuestas de error, y el último manejador de errores responde solo «Petición no válida» / «Error del servidor» (JSON mal formado, archivos demasiado grandes…); el error real va al log del servidor.
- **Límites de peticiones** (`middleware/rateLimit.js`, por persona si ha iniciado sesión y por IP si no; 429 `rate_limited` con `Retry-After`): entrar con Google 30 / 15 min, pago de la cuota 10 / 15 min y portal 20 / 15 min, pago de talleres 10 / 15 min, formulario de contacto 5 / hora, propuestas de actividad 10 / hora, alta/baja de la newsletter y baja con un clic 20 / 15 min, comentarios 20 / 10 min. La API solo se fía de `X-Forwarded-For` cuando viene del proxy que tiene delante (`trust proxy`: loopback y redes privadas). Los límites viven en memoria: un reinicio los pone a cero.
- **Borrar una cuenta cancela antes su cuota en Stripe** (`cancelMembershipOf`, subscription_api_controller.js); si Stripe no lo confirma, la cuenta no se borra (502 `stripe_cancel_failed`).
- **Las imágenes subidas** se reconocen por su contenido con sharp (JPEG, PNG, WebP, AVIF), no por su nombre ni por el tipo que manda el navegador (`utils/imageValidationUtilities.js`).
- **Dependencias** actualizadas (Express 4.22, Sequelize 6.37.8, mysql2 3.27, multer 2, sharp 0.35, nodemailer 10, bcrypt 6; i18next 27, vitest 5; se quitó react-router-dom, que no se usaba). Lo que `npm audit` sigue señalando: `uuid` dentro de Sequelize (solo con un argumento `buf` que Sequelize no usa), `minimatch` dentro de nodemon (solo en desarrollo) y el aviso de XSS de Quill (cubierto por la limpieza de arriba). mysql2 3.24+ ya no pide la clave RSA de MySQL 8 sin TLS por defecto; la base de datos solo es accesible dentro de la red de Docker, así que `config/sequelize.js` lo permite (`allowPublicKeyRetrieval`).

## Seguridad: subidas de archivos (revisión de seguridad, 2026-12-20)

- **Quién puede subir se comprueba antes de recibir el archivo** (`before()` en `utils/authHelper.js`, delante de multer en los routers): portadas de artículos, proyectos y talleres (sus autores/as o quienes los gestionan, o super admins), el logo y el fondo de la portada (super admins), imágenes y audio de los bloques de artículo (el equipo de la revista), la foto de la cuenta (quien ha entrado) y la del perfil de autor/a (su dueño/a). Hasta ahora el archivo se recibía, se convertía y se colocaba primero, y el permiso se miraba después: cualquiera, sin cuenta, podía cambiar las portadas, el logo o el fondo.
- **Los nombres de archivo nunca salen de quien sube.** Los ids de las cabeceras de subida (`x-article-id`, `x-project-id`, `x-workshop-id`, `x-profile-user-id`) tienen que ser un número a secas (`positiveId`), así que no pueden nombrar una ruta; la limpieza de los archivos anteriores de un id lo compara exacto (antes valía cualquier nombre que lo contuviera: el artículo «2» borraba también las portadas del 20 al 29, y la foto de autor/a de la persona 1 las de la 10 a la 19). Los temporales acaban en `.tmp`; las imágenes de los bloques llevan la extensión de lo que sharp lee en ellas (GIF, WebP y AVIF se guardan tal cual; JPEG y PNG pasan a WebP), y el audio una extensión de audio.
- **Las fotos de cuenta** van en una carpeta por id de cuenta: `uploads/user-photos/<id>/profile-<hora>.webp`, siempre un WebP hecho por sharp (el perfil `portrait`: 800 px como mucho; se admiten hasta 10 MB); la anterior se borra, y todas se borran con la cuenta (`utils/userPhotoFiles.js`). Antes la carpeta era el nombre de la persona y el archivo se guardaba tal como llegaba: una cuenta renombrada perdía su foto y quien cogiera luego ese nombre se la quedaba. `back-end/scripts/migrate-user-photos.js` movió las que había (primero en prueba, luego con `--apply`); `/user/image/<nombre>` sigue sirviendo una que no se haya movido. La web ya no manda el nombre en una cabecera (con letras fuera de Latin-1 no se podía subir foto).
- **Un archivo subido nunca es una página:** imágenes, sonidos, vídeos y JSON se sirven como lo que son (con `nosniff`); cualquier otra cosa de `/uploads` se descarga (`Content-Disposition: attachment`) y va aislada (`Content-Security-Policy: default-src 'none'; sandbox`).
- **Tamaño de las subidas:** 60 MB por petición a la API, puesto en el proxy (ver [Tamaño de las subidas](#tamaño-de-las-subidas)); solo las del paisaje sonoro siguen sin límite, y pasan directas a la API en vez de quedarse en el disco del proxy. Antes la API entera no tenía límite: una sola petición podía llenar el disco del servidor.
- **Correo:** se comprueba el certificado del servidor SMTP y se exige STARTTLS (`services/emailService.js`; estaba `rejectUnauthorized: false`, así que cualquiera en medio podía hacerse pasar por Gmail y leer la contraseña).

## Imágenes

Todas las imágenes que se suben se guardan con una sola función, `back-end/utils/imageOptimize.js` (2026-12-26): la mayor calidad con el menor peso. Cada tipo tiene un perfil —su tamaño según lo que muestra la web y su calidad WebP—:

| Perfil | Para | Tamaño máximo | Calidad WebP |
|---|---|---|---|
| `cover` | portadas de artículos, proyectos y talleres (el hero ocupa la pantalla) | 2048 px | 82 |
| `block` | imágenes de artículos, viñetas de cómic, micro-perfiles | 2560 px por el lado **corto** (una tira conserva su largo; una página A4 a 300 ppp queda tal cual) | 88 |
| `gallery` | las obras de la Galería (visor a pantalla completa) | 4096 px | 88 |
| `portrait` | fotos de autoras/es y de perfil | 800 px | 84 |
| `logo` | el logo de la revista | 1024 px | 90, transparencia nítida |
| `background` | el fondo de la portada | 2560 px | 80 |

Siempre: se aplica el giro EXIF del móvil, se quitan los metadatos (no se guardan GPS ni datos de cámara), submuestreo de color inteligente, esfuerzo 4. Un PNG (un dibujo, un logo) se prueba también como WebP sin pérdida y se queda así si pesa menos. Un WebP, AVIF o PNG que no hay que reducir, sin metadatos y que solo crecería se guarda tal cual. WebP no admite más de 16.383 px por lado: una tira de cómic más larga se guarda como JPEG mozjpeg (calidad 85) a su tamaño — 8 MB → 2,4 MB en las tiras ya subidas. Los GIF animados quedan tal cual. Las portadas, las fotos de autor/a, el logo y el fondo reciben **un nombre de archivo nuevo en cada subida** (`article_<id>_<hora>.webp`, `logo-light-<hora>.webp`…) y el archivo anterior se borra: con un nombre fijo el navegador seguía mostrando la imagen vieja hasta recargar. Los archivos que se envían para leerlos, no para mostrarlos (propuestas de Espacio abierto, obras de convocatorias), y los dibujos de los paisajes sonoros se guardan tal como llegan.

## Traductor

El traductor propio de La Rabia (2026-12-27): **castellano ↔ inglés y castellano ↔ euskera** (inglés ↔ euskera pasando por el castellano) en nuestro propio servidor, sin servicios externos y sin coste por uso. Hace un borrador de las versiones de una publicación para que el editor lo revise; nunca publica nada.

- **El servicio** (`translator/`, contenedor `larabia_translator`): un servidor pequeño en Python con modelos abiertos Marian dentro de la imagen — Opus-MT (Universidad de Helsinki) para castellano ↔ inglés y HiTZ (UPV/EHU) para castellano ↔ euskera, todos Apache-2.0, en revisiones fijas. Sin puerto publicado ni acceso desde el proxy: solo lo alcanza el back-end. Dos núcleos y 2,5 GB como máximo (usa ~1,6 GB con los cuatro modelos). Funciona sin internet. Detalles en `translator/README.es.md`.
- **La API**: `POST /translate { source, target, segments }` — solo el equipo de la revista (editoras/es en adelante), como mucho 3.000 caracteres por petición (cada una tarda unos segundos, lejos de los 60 s del proxy), 300 peticiones cada 15 minutos. No guarda nada ni escribe textos en los registros.
- **Quién**: editoras/es, admins y super admins (quien puede crear publicaciones) y las artistas de la Galería (escriben su exposición y pueden impartir talleres); lectores, socios/as y visitantes reciben un 403.
- **En el creador** — todo tipo de publicación: artículos, editoriales, micro-perfiles (sus pies de imagen y de audio; la imagen, el audio, la web e Instagram valen para todos los idiomas), cómics y paisajes sonoros (título, subtítulo y extracto), proyectos. Y fuera del creador (2026-12-28, migración 052), con la misma barra (`components/common/TranslateBar.jsx`): **talleres y convocatorias** —título y descripción, en el paso 1 de su editor— y **la Galería** —«Mi galería» tiene ES · EN · EU: en EN / EU salen todos los textos de la exposición (título, texto de presentación, título de cada obra, título y descripción de cada ilustración) con el original debajo, «Traducir del castellano» y «Guardar la traducción» (`components/gallery/GalleryTranslations.jsx`; como cualquier cambio, vuelve a revisión); en ES, «Traducir al castellano desde …» rellena los originales vacíos. Quien lee ve cada texto en el idioma de la cabecera (`workshopTitle`, `workshopDescription` en `utils/contentLang.js`; `exhibitionTitle`, `exhibitionStatement`, `pieceTitle`, `workTitle`, `workDescription` en `components/gallery/galleryUtils.js`). La barra de idioma (pasos 1, 3 y 5, y la ventana de proyecto) tiene **«Traducir del castellano»** en las pestañas EN / EU, y **«Traducir al castellano desde …»** en la pestaña ES cuando hay una versión. Traduce la publicación entera de una vez —título, subtítulo, extracto, bloques de texto (mantiene títulos, listas y alineación; negritas o cursivas solo si envuelven el párrafo entero), pies de foto y textos alternativos— o el título, subtítulo y descripción del proyecto. **Solo rellena los campos vacíos**: no sustituye nada de lo que haya escrito el editor. Después avisa: «Traducción automática: léela y corrígela antes de publicar». Front: `front-end/src/utils/machineTranslate.js`.
- **«La Rabia» nunca se traduce** (salía «Rabies»): el nombre con mayúsculas se cambia por un marcador que los modelos copian y se restaura después (`TRANSLATOR_PROTECT`, por defecto `La Rabia|LA RABIA`); «la rabia», la palabra, sí se traduce. Cada petición puede tardar hasta 58 s (el cliente compartido las cortaba a los 10 s); el creador envía ~1.000 caracteres cada vez.
- **Calidad** (prueba en local con textos de la revista): buen borrador para reportaje y ensayo; los textos literarios y las frases hechas salen muy literales; el euskera es más pobre que el inglés pero se lee con naturalidad. Siempre se revisa.

## Cómo funcionan las piezas principales

**Inicio de sesión:** solo con Google (Google Identity Services). El servidor verifica el token de identidad de Google y responde con la sesión firmada ([Seguridad](#seguridad-sesiones-y-acceso)). Si se entra con un email cuya cuenta aún no está vinculada a Google (una que un super admin preparó para una autora/or o artista invitada), se vincula: Google ha verificado el email. Si el email ya está vinculado a otra cuenta de Google, se rechaza.

**Revisión:**

- Lo de todo el mundo menos la presidencia pasa de `draft` a `pending_approval` (enviar a revisión, `POST /…/submit-for-approval/:id`); cada super admin lo aprueba (`PATCH /…/approve/:id`; `{ now: true }` = el «Publicar ya» de la presidencia) y se publica (`published`) cuando lo han aprobado todos; o vuelve a `draft` con un motivo (`PATCH /…/reject/:id`).
- Los super admins lo gestionan en Admin › Pendientes. El contador de la cabecera muestra lo que espera, también las propuestas de Espacio abierto sin leer.

**Secciones** (`back-end/utils/sections.js`, `front-end/src/utils/sections.js`):

- La lista de secciones sale del menú: los botones de tipo «categoría de artículos», más Espacio abierto y Micro-perfiles.
- Se eligen con un desplegable (`components/common/SectionPicker.jsx` — paso 3 del creador, proyecto nuevo, ventana de proyecto, Admin › Pendientes): «+ Añadir una sección…» muestra todas las secciones que faltan, con su sitio en el menú («Más › Distrito 02 › Micro-perfiles»); las elegidas quedan debajo como etiquetas con ✕ (2026-12-27; antes eran botones que se marcaban).
- Cada publicación guarda sus secciones *aprobadas* y las *pedidas* (columnas JSON). Un super admin resuelve las peticiones.

**Autoras invitadas** (`back-end/controllers/user/author_invitation_controller.js`):

1. En «Autoras/es», un super admin pone nombre y email. El servidor crea una cuenta de Google sin contraseña (o invita a la cuenta de lectora que ya exista) y manda la invitación por email.
2. Mientras la persona no responde, los super admins pueden escribir su perfil y acreditarla. Si un super admin es el único autor y la añade, publica en su nombre.
3. Al iniciar sesión por primera vez, la persona ve la invitación (un modal y un aviso en la campana):
   - **Aceptar** → pasa a editora.
   - **Rechazar** → sigue como lectora, su perfil se oculta y lo que nadie más firma pasa a firmarse «La Rabia».
   - Si un super admin ya la hizo editora → no tiene nada que responder: al entrar la invitación cuenta como aceptada (su email dice «inicia sesión», no «acepta»).
4. El email de invitación (en español y en inglés, uno detrás del otro; HTML + texto plano; las respuestas van a `CONTACT_EMAIL`) guarda cuándo salió (`user.author_invite_email_sent_at`). El editor del perfil dice cuándo se envió, o que no consta como enviado, con «Enviar email». En «Autoras/es», los super admins ven las invitaciones pendientes que no constan como enviadas — también de quien ya hicieron editora y aún no ha entrado — y las envían todas con un botón (`GET /user/invite-author/unsent`, `POST /user/invite-author/send-unsent`).

**Galería** (`back-end/controllers/gallery/`, `front-end/src/components/gallery/`, migraciones `027`, `028`, `030`):

- Tablas: `gallery_exhibitions` (una por artista: título, texto), `gallery_pieces` (sus obras: título, posición; ≤ `PIECES_MAX` = 5), `gallery_works` (las ilustraciones —un "work" en el código y la API—: `piece_id`, imagen en `uploads/gallery/` en WebP de hasta 4096 px de lado (el perfil `gallery`; `width_px` × `height_px` guardan el tamaño del original), título, `description_work` ≤ 300, `width_px` × `height_px` leídos del archivo tras aplicar su giro EXIF, posición dentro de su obra, `status_work` pending → approved / rejected con motivo; ≤ `PIECE_WORKS_MAX` = 10 por obra). Las super admins no tienen límites (`pieces_max` / `piece_works_max` vuelven a null). En su primer arranque, cada ilustración de antes de las obras pasó a ser una obra propia (las antiguas `gallery_conversations` / `gallery_messages` pasaron a las charlas, migración `029`).
- Público: `GET /gallery` (exposiciones con al menos una obra aprobada) y `GET /gallery/exhibition/:id` (solo obras aprobadas).
- Artistas: `GET|PATCH /gallery/mine` (la exposición con sus obras y todas sus ilustraciones), obras en `POST /gallery/mine/pieces`, `PATCH /gallery/mine/pieces/order`, `PATCH|DELETE /gallery/mine/pieces/:id` (quitarla se lleva sus ilustraciones) y `PATCH /gallery/mine/pieces/:id/order` (sus ilustraciones); ilustraciones en `POST /gallery/mine/works` (multipart: imagen ≤ 20 MB, `piece_id`, título, descripción), `PATCH /gallery/mine/works/:id` (título, descripción o imagen → vuelve a revisión; `piece_id` la mueve, sin revisión) y `DELETE /gallery/mine/works/:id`.
- Super admins: `GET /gallery/review` (las exposiciones que esperan revisión, cada una con todas sus ilustraciones y quién la ha aprobado), `POST /gallery/review/exhibitions/:id` {approve | reject, motivo, now (la presidencia)}, `GET /gallery/review/count` (las que aún esperan tu aprobación — el aviso de Admin); enviar a revisión: `POST /gallery/mine/submit` / `POST /gallery/for/:userId/submit` (`gallery_exhibitions.review_status_exhibition`: draft → pending → approved / rejected, `rejection_reason_exhibition`, `review_seen_exhibition` — migración 051); invitaciones en `POST /gallery/invite`, `GET /gallery/invitations`, `POST /gallery/invitations/:id/resend`, `POST /gallery/invitations/send-unsent` (email bilingüe, envío guardado en `user.artist_invite_email_sent_at`). La persona invitada responde con `GET /gallery/invitation` + `POST /gallery/invitation/respond`.
- Galerías preparadas en nombre de alguien (migraciones `028`, `042`; `gallery_exhibitions.prepared_by`, `published_exhibition`, `offered_at`): `POST /gallery/invite` con `gallery: true`, o `POST /gallery/for/:userId` para una artista o alguien invitado, la crea oculta y no envía nada; las mismas rutas bajo `/gallery/for/:userId` (`…/pieces…`, `…/works…`) usan los controladores de la artista, para esa persona (solo super admins — una galería preparada o la propia de cualquier artista; sus cambios pasan por la revisión; `offer` solo para una preparada). `POST /gallery/for/:userId/publish { published }` la publica u oculta; `POST /gallery/for/:userId/offer` (pide al menos una ilustración) guarda `offered_at`, deja la invitación pendiente y envía el email. `POST /gallery/exhibitions/:id/publish` publica u oculta cualquier exposición. Pública (`isPublicExhibition`, models/gallery_models.js): aprobada en la revisión, publicada, con una ilustración aprobada, y de la artista o preparada. Mientras `prepared_by` tenga valor, `/gallery/mine…` de la artista responde 409 `gallery_preparing` / `gallery_offered`. Al aceptar una ya enviada, `prepared_by` pasa a NULL (es suya); al rechazar, se borra con sus imágenes. Las super admins ven también una exposición oculta o aún sin aprobar (`published: false`, vista previa con todas sus ilustraciones).
- `GET /gallery/feed` alimenta la campana (la decisión sobre la exposición de la o el artista; a las super admins, las exposiciones que esperan su aprobación).

**Charlas** (`back-end/controllers/chat/`, `models/chat_models.js`, `front-end/src/components/chat/` + `app_context/ChatContext.jsx`, migración `029`):

- Tablas: `chat_conversations` — una por pareja socia/o ↔ autora/or (`requester_id`, `host_id`), `origin` authors | gallery, `status` requested → active | declined, active → ended (pedirla otra vez la reabre), `changed_at` / `requester_seen_at` (la campana de quien pide), la última lectura de cada parte; horas al milisegundo — y `chat_messages`. En su primer arranque se copiaron dentro las conversaciones de la Galería, como abiertas.
- Quién: piden las socias/os con una cuota en vigor (también de cortesía) y las super admins; reciben las y los artistas visuales y quien tiene un perfil de autora/or publicado.
- `GET /chat/mine` (sus conversaciones con lo que necesita la campana: solicitudes por responder, `unseen_change`, `unread`), `POST /chat/seen {ids?}`, `POST /chat/request {host_id, origin}` (≤ 20 por hora), `POST /chat/conversations/:id/respond {accept|decline}` y `/end` (solo quien recibe), `GET /chat/conversations/:id` (la marca leída y vista), `POST /chat/conversations/:id/messages` (mientras está abierta; ≤ 2.000 caracteres, ≤ 60 por hora).

**Propuestas de Espacio abierto** (`back-end/controllers/open_space/`, `front-end/src/components/openmic/`):

- `POST /open-space/proposals` (multipart), para cualquier persona que haya iniciado sesión. Lleva un título, el tipo de texto, una explicación breve (≤ 600 caracteres) y el texto: pegado (≤ 50.000 caracteres), en un archivo (PDF, DOC, DOCX, ODT, TXT o RTF, ≤ 5 MB) o las dos cosas.
- Como mucho 5 propuestas por persona en 24 horas. Cada una manda un email al equipo (`CONTACT_EMAIL`).
- Los archivos se guardan en `uploads/proposals/` con nombres aleatorios y **no son públicos**. `index.js` responde 404 a esa carpeta antes de la ruta de estáticos. Quien la envió y los super admins descargan el archivo con `GET /open-space/proposals/:id/file`.
- Estado: `new` → `read` (cuando un super admin la abre en Admin › Propuestas) → `accepted` / `declined`. Quien la envió lo ve en la sección y puede retirar la propuesta.

**Contenido en otros idiomas** (`back-end/utils/translations.js`, `front-end/src/utils/contentLang.js`):

- El primer paso del creador empieza con «¿En qué idioma escribes?» (2026-12-28, migración 053): castellano (por defecto), inglés o euskera es el idioma del **original** —`lang_article` (sus bloques lo siguen), `lang_project`—, que va en las columnas de siempre. Cambiarlo después no pierde nada (`changeOriginal`, `utils/contentLang.js`): si hay versión en el idioma nuevo, pasa a ser el original y el anterior queda como versión; si no la hay, lo escrito cuenta como escrito en ese idioma. Las versiones en los otros dos idiomas van en columnas JSON: `translations_article` (título, subtítulo, entradilla), `translations_block` (texto, pie de foto, texto alternativo) y `translations_project` (título, subtítulo, descripción).
- En el creador, el selector «Idioma en el que escribes» elige qué versión se escribe.
- Cada lectora ve la versión de su idioma, o el original si no la hay.

**Paisajes sonoros** (`front-end/src/paisaje/`):

- El motor es de Cristian Vergara y **no se modifica**; el código de la revista va en `integration/`.
- La imagen se procesa en el navegador. El servidor solo guarda el dibujo y normaliza el audio con ffmpeg.
- Todo el audio de la revista, cómics incluidos, pasa por esta cadena (cualquier tamaño, se guarda en AAC).

**Trozos JS antiguos:** cada versión del front-end cambia el nombre de sus trozos. nginx sirve `/assets/` de la versión actual y, si no lo encuentra, de un volumen que guarda las versiones anteriores 30 días, para que las pestañas abiertas antes de un despliegue sigan funcionando.

## Idiomas (i18n)

La interfaz está traducida entera al **castellano, inglés y euskera**, en tres capas:

1. **Interfaz:**
   - Todo texto visible pasa por `t('clave', 'texto por defecto en castellano')`. Las claves están en `front-end/src/i18n/locales/{es,en,eu}.json` (claves planas con puntos; los plurales con `_one` / `_other`).
   - Contextos y utilidades usan `i18n.t` de `src/i18n/config`.
   - Las etiquetas del menú se guardan con `es` / `en` / `eu` y se editan en Admin › Menú.
   - El `lang` de la página y el título de la pestaña (`app.title`) siguen al idioma (`src/i18n/config.js`).
2. **Mensajes del servidor:**
   - La web manda el idioma de la cabecera como `Accept-Language`.
   - `back-end/i18n/translateResponses.js` traduce los textos `error`, `success` y `message` de cada respuesta JSON con `back-end/i18n/messages.js`.
   - El código sigue escribiendo los mensajes en castellano. Un mensaje nuevo necesita su entrada ahí (texto exacto, o patrón si lleva valores).
   - Hay que mandar un solo mensaje, no varios unidos por comas (no coincidiría), y nunca comparar en la web el texto de un mensaje (llega traducido). Un mensaje dentro de `data` no lo traduce el middleware: se traduce donde se construye (`translateMessage(texto, requestLang(req))`, como el estado del audio). Las etiquetas que el servidor arma para la interfaz van como clave más valores para que las diga la web (`label_key` + `title` en los archivos de un proyecto).
3. **Contenido:** las versiones de artículos y proyectos descritas arriba.

**Las fechas** pasan por `front-end/src/utils/locale.js` (`localDate`). Chrome no trae fechas en euskera (su `Intl` recurre al castellano), así que ahí el euskera se escribe a mano («2026ko urriaren 19a»).

**Sin traducir:** los textos de la propia interfaz del motor de paisajes sonoros —los controles de sus conversores de imagen, que solo ve quien crea— (el motor se mantiene como se entregó), el contenido propio de la revista en la base de datos (nombre, eslogan, biografías) y los correos (en castellano; las invitaciones, en castellano e inglés).

## Desarrollo en local

```bash
# 1. Dependencias (una vez)
npm install                      # raíz del repositorio: mueve el back-end
cd front-end && npm install

# 2. MySQL (lo más fácil, con Docker)
docker compose up -d db

# 3. Back-end (desde la raíz): nodemon sobre back-end/index.js
npm run dev

# 4. Front-end: Vite en localhost:5174, con proxy a VITE_API_URL (por defecto localhost:3000)
cd front-end && npm run dev
```

- El back-end necesita `ffmpeg` instalado para procesar audio.
- Sin las variables `EMAIL_*` no se envían emails; el resto funciona.

## Tests

- `cd front-end && npm test` ejecuta la suite del motor de paisajes sonoros (Vitest, 277 tests). Tienen que quedar en verde.
- El resto de funciones se probaron de punta a punta con Puppeteer contra un MySQL desechable. Esos scripts no forman parte del repositorio.

## Despliegue

Producción está en un VPS: **https://larabiamag.com** (+ `www.`) y **https://api.larabiamag.com**.

- La web está detrás de un nginx-proxy externo con su compañero de Let's Encrypt, en la red Docker compartida `nginx-proxy`.
- El enrutado y los certificados salen de `VIRTUAL_HOST` / `LETSENCRYPT_HOST` de cada servicio (desde `.env`).

### Primera puesta en marcha

1. Clona el repositorio en el VPS (por ejemplo, `~/larabia`).
2. Copia `.env.example` a `.env` y rellénalo. Los valores por defecto apuntan a `larabiamag.com` / `api.larabiamag.com`. Pon `SESSION_SECRET` (`openssl rand -hex 32`).
3. Arranca: `docker compose up -d --build`. El primer arranque de la base de datos ejecuta `back-end/migrations/001_init_schema.sql`.
4. Mira cómo se emiten los certificados: `docker logs -f nginx-proxy-le | grep larabiamag`.
5. Comprueba `https://larabiamag.com` y `https://api.larabiamag.com/health`.

### Despliegue habitual

```bash
cd ~/larabia && git pull origin main \
  && docker compose build --no-cache back-end front-end \
  && docker compose up -d back-end front-end \
  && docker image prune -f && docker builder prune -f
```

- **Reconstruye solo lo que cambió.** `VITE_API_URL` y `VITE_GOOGLE_CLIENT_ID` se fijan en el front-end al compilar.
- **Limpia tras cada compilación:** cada `--no-cache` deja la imagen vieja (~1,4 GB la del back-end).
- **Haz backup de la base de datos antes de un despliegue que cambie el esquema:**
  ```bash
  docker exec larabia_db sh -c 'mysqldump --single-transaction -uroot -p"$MYSQL_ROOT_PASSWORD" "$MYSQL_DATABASE"' \
    | gzip > ~/larabia-backups/db-$(date +%F).sql.gz
  ```

### Tamaño de las subidas

Los límites de subida de la API están en el proxy, fuera del repositorio: `deploy/nginx-proxy/api.larabiamag.com` es la copia que va en el `vhost.d` de nginx-proxy (se incluye en el bloque `server` de la API). 60 MB por petición (lo más grande que se sube son imágenes de 50 MB; nginx guarda la petición en su disco hasta tenerla entera, así que sin tope cualquiera podría llenarlo); `/paisaje/` sin límite y con `proxy_request_buffering off`, para que un audio de horas pase directo a la API, que rechaza a quien no sea del equipo antes de leer nada. Para esas, Node permite 4 horas por petición (`server.requestTimeout` en `back-end/index.js`). Las demás webs del proxy siguen con los 20 MB generales (`conf.d/upload_size.conf`).

```bash
docker cp deploy/nginx-proxy/api.larabiamag.com nginx-proxy:/etc/nginx/vhost.d/api.larabiamag.com
docker exec nginx-proxy nginx -t && docker exec nginx-proxy nginx -s reload
```

### Seguridad del servidor

Puesta en la revisión de seguridad (2026-12-20); vive en el VPS, no en el repositorio.

- **SSH solo con llave:** `/etc/ssh/sshd_config.d/00-larabia-hardening.conf` — `PasswordAuthentication no`, `KbdInteractiveAuthentication no`, `PermitRootLogin no` (el `00-` importa: `50-cloud-init.conf` vuelve a activar las contraseñas y sshd se queda con el primer valor que lee). Había unos 35.000 intentos fallidos de contraseña a la semana. Para dar acceso a alguien, se añade su llave pública a `~ubuntu/.ssh/authorized_keys`.
- **Cortafuegos (ufw):** entrada cerrada salvo 22, 80 y 443. Los puertos que publica Docker se saltan ufw (Docker escribe sus propias reglas), así que ningún contenedor debe publicar un puerto que no deba ser público; hoy solo nginx-proxy publica el 80 y el 443. Antes de cambiarlo, deja programada la vuelta atrás: `sudo systemd-run --on-active=300 --unit=ufw-revert ufw disable` (y `sudo systemctl stop ufw-revert.timer` cuando una conexión SSH nueva funcione).
- **fail2ban** (jaula sshd, `/etc/fail2ban/jail.d/larabia.local`): 5 fallos en 10 minutos → 1 hora fuera, el doble cada vez que la misma dirección vuelve (una semana como mucho). `sudo fail2ban-client status sshd`; para dejar entrar a una dirección, `sudo fail2ban-client set sshd unbanip <ip>`.

### Copias de seguridad

- **En el VPS, cada noche** (cron de `ubuntu`, 03:30 UTC): `deploy/backup/larabia-backup.sh` vuelca la base de datos en `~/larabia-backups/daily/db-<fecha>.sql.gz` (se guardan 14 días; un volcado que no terminó se descarta y se anota en `~/larabia-backups/backup.log`).
  ```
  30 3 * * * $HOME/larabia/deploy/backup/larabia-backup.sh >> $HOME/larabia-backups/backup.log 2>&1
  ```
- **Fuera del VPS, una vez al día:** un ordenador del equipo ejecuta `deploy/backup/pull-backups.sh` (un temporizador de systemd del usuario; si el ordenador estaba apagado, en cuanto se enciende; sin conexión, otra vez cada 30 minutos). Por SSH trae los volcados (se guardan 90 días) y un espejo de `back-end/uploads` y `back-end/assets`, guardando por día lo que cambió o se borró (90 días); solo viaja lo nuevo. Si el volcado más reciente tiene más de 2 días, avisa en el escritorio. Contiene datos personales y archivos privados: solo en un ordenador que use esa persona y nadie más. Instalación:
  ```bash
  install -Dm755 deploy/backup/pull-backups.sh ~/.local/bin/larabia-pull-backups
  install -Dm644 deploy/backup/larabia-pull-backups.{service,timer} -t ~/.config/systemd/user/
  systemctl --user daemon-reload && systemctl --user enable --now larabia-pull-backups.timer
  ```
  Registro: `journalctl --user -u larabia-pull-backups`. Las copias quedan en `~/larabia-backups` (`LARABIA_LOCAL_BACKUPS`).
- **No se copia:** `.env` (secretos); guárdalo en un gestor de contraseñas.
- **Restaurar la base de datos:** `gunzip -c db-<fecha>.sql.gz | docker exec -i larabia_db sh -c 'mysql --default-character-set=utf8mb4 -uroot -p"$MYSQL_ROOT_PASSWORD" "$MYSQL_DATABASE"'`; los archivos: `rsync -a files/uploads files/assets ubuntu@<vps>:larabia/back-end/`.

### Primer super admin

Pon tu email en `SUPER_ADMIN_EMAILS` antes de iniciar sesión por primera vez. Se promociona solo en cada inicio de sesión.

### Cambiar de dominio

1. Apunta los registros DNS **A** (`nuevodominio.com`, `www.nuevodominio.com`, `api.nuevodominio.com`) al VPS.
2. Cambia `FRONT_VIRTUAL_HOST`, `API_VIRTUAL_HOST`, `FRONTEND_URL` y `VITE_API_URL` en `.env`.
3. Reconstruye con `docker compose build --no-cache front-end && docker compose up -d`.
4. Añade los nuevos orígenes al cliente OAuth de Google («Authorized JavaScript origins»).

Los orígenes CORS salen de `FRONTEND_URL`, que añade la variante `www.`.

## Base de datos y migraciones

El esquema está en `back-end/migrations/` ([README](back-end/migrations/README.md) · [ES](back-end/migrations/README.es.md)).

- `001` lo crea todo en una base vacía; los archivos numerados siguientes son incrementales.
- Desde la `012`, el back-end también añade al arrancar las columnas nuevas que falten (`back-end/index.js`), así que un despliegue no depende de aplicarlas a mano.
- Varias tablas se crean al arrancar con `sync()` si no existen (interacción, suscripciones, bloqueos e invitaciones de talleres).

## Convenciones

- **Todo texto visible en los tres idiomas, en el mismo cambio** (claves de la interfaz; `messages.js` para los mensajes del servidor).
- **Mayúsculas solo en botones de verdad.** Insignias, avisos y textos pulsables mantienen su caja (`text-transform: none`).
- **Un solo grosor de borde:** todo borde usa `var(--border-w)` (1px, el del header bar; `index.css`). Solo los spinners de carga, una flecha hecha con CSS y los botones de reproducir de cómics y paisajes (copias del motor) tienen el suyo.
- **Primero el móvil:** comprueba cada pantalla a 390 px de ancho además de en escritorio.
- **Motor de paisajes sonoros:** no se tocan `src/paisaje/converter`, `styles`, `wizard` ni la lógica del reproductor; el código de la revista va en `integration/`.
- **Peticiones autenticadas:** pasan `headers: { 'x-user-id': currentUser.id_user }` explícitamente (axios la añade solo en las escrituras, y el token de sesión en todas las peticiones).

## Créditos

- **Paisaje sonoro** (el motor de paisajes sonoros): **Cristian Vergara**, 2026. Integrado con su permiso ([origen](https://github.com/zuriai-org/paisaje-sonoro-public)).
- Mapas © colaboradores de OpenStreetMap.
- **Modelos del traductor** (Apache-2.0): Opus-MT, del Language Technology Research Group de la Universidad de Helsinki (castellano ↔ inglés), y el centro HiTZ y el grupo IXA de la Universidad del País Vasco UPV/EHU (castellano ↔ euskera).

## Licencia

ISC — ver [LICENSE](LICENSE) (pendiente de añadir).
