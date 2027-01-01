# Migraciones

[English](README.md) · **Español**

`001_init_schema.sql` crea todo el esquema de larabia-magazine de una sola vez en una base de datos vacía. Es la consolidación de las migraciones de la revista 027–049 de uribarri.online.

Los archivos numerados siguientes (`002_…`, `003_…`, `004_…`) son cambios **incrementales** sobre `001`.

## Cómo aplicarlas

**Docker, solo base de datos nueva:**

- El contenedor de MySQL ejecuta los archivos de `db/scripts/` mediante `docker-entrypoint-initdb.d`, pero **solo en el primer arranque, con el volumen de datos vacío**.
- Una vez existe el volumen, MySQL no vuelve a ejecutarlos: añadir un `00x_*.sql` nuevo **no** lo aplica a una base ya en marcha.
- En una base existente, las migraciones nuevas se aplican a mano (ver abajo).

**A mano / en local (base nueva):**
```bash
mysql -u root -p larabia_db < back-end/migrations/001_init_schema.sql
```

### Aplicar una migración incremental a una base existente

Ejecuta cada migración nueva **una sola vez**, en orden.

- **No son idempotentes:** un `ALTER TABLE … ADD COLUMN/INDEX` falla con «Duplicate column/key» si se ejecuta dos veces, así que compruébalo antes.
- El archivo `.sql` puede no estar en el servidor de despliegue: puedes pasarlo por la entrada estándar o pegar las sentencias directamente.

```bash
# desde una copia que tenga el archivo:
docker exec -i larabia_db mysql -u root -p"$ROOT_PW" larabia_db \
  < back-end/migrations/004_add_is_admin_role.sql

# o directamente, si el archivo no está en esta máquina:
docker exec -i larabia_db mysql -u root -p"$ROOT_PW" larabia_db <<'SQL'
ALTER TABLE user ADD COLUMN is_admin TINYINT(1) NOT NULL DEFAULT 0 AFTER is_editor;
ALTER TABLE user ADD INDEX idx_is_admin (is_admin);
SQL
```

Comprueba antes si una migración ya está aplicada, por ejemplo:
```bash
docker exec -i larabia_db mysql -u root -p"$ROOT_PW" \
  -e "SHOW COLUMNS FROM user LIKE 'is_admin';" larabia_db
```
Si sale una fila, ya está aplicada: **no** la repitas.

## Columnas que se añaden al arrancar

Desde la `012`, el back-end comprueba al arrancar (`back-end/index.js`) las columnas que añaden sus migraciones más nuevas y crea las que falten, así que un despliegue ya no depende de aplicarlas a mano:

| Migración | Añade |
|---|---|
| `012` | `magazine_workshops.audience_workshop` |
| `013` | `magazine_workshops.lat_workshop`, `lng_workshop` |
| `016` | `'paisaje'` en `article_blocks.block_type`; `article_blocks.soundscape_data` |
| `017` | `sections_article` / `sections_requested_article`, `sections_project` / `sections_requested_project` |
| `018` | `user.author_invite_status`, `author_invited_by`, `author_invited_at` |
| `019` | `translations_article`, `translations_block`, `translations_project` |
| `021` | `reader_subscriptions.complimentary`, `complimentary_at` |
| `022` | `magazine_workshops.free_workshop` |
| `024` | `magazine_articles.featured_order` |
| `025` | `user.newsletter_token` (único) |
| `026` | `user.author_invite_email_sent_at` |
| `027` | `user.is_artist`, `artist_invite_status`, `artist_invited_by`, `artist_invited_at`, `artist_invite_email_sent_at` |
| `028` | `gallery_exhibitions.prepared_by` (se añade en `syncGalleryTables`, `models/gallery_models.js`, justo después de que exista esa tabla) |
| `029` | Las tablas de las charlas, que se crean al arrancar (`syncChatTables`, `models/chat_models.js`), que la primera vez copia dentro las conversaciones de la Galería |
| `030` | `gallery_pieces` (obras) y `gallery_works.piece_id`, `description_work` — en `syncGalleryTables`, que además convierte cada ilustración de antes en una obra propia |
| `031` | `magazine_articles.subtitle_article`, `magazine_projects.subtitle_project` (hasta 100 caracteres) |
| `032` | `gallery_work_comments`, `gallery_work_likes`, `gallery_piece_likes`: comentarios de lectoras/es en las ilustraciones y «me gusta» en ilustraciones y obras (en `syncGalleryTables`) |
| `033` | `artist_seen` en `gallery_work_comments`, `gallery_work_likes`, `gallery_piece_likes`: la campana de la o el artista (en `syncGalleryTables`) |
| `034` | Concursos en `magazine_workshops`: `kind_workshop`, `registration_start_workshop`, `registration_end_workshop`, `resolution_date_workshop`, `awards_workshop` (JSON), `review_status_workshop`, `rejection_reason_workshop`, `review_seen_workshop` (también al arrancar); `user.receives_newsletter` pasa a valer 1 por defecto |
| `035` | `bug_reports`: «Reportar un error» — qué ha pasado, dónde (dirección, vista, lo que estaba abierto), el dispositivo y el estado nuevo / visto / arreglado (también al arrancar) |
| `036` | `contest_entries`: las obras de quien concursa (título, nota, texto, archivo privado en uploads/contest-entries), una por persona y concurso (también al arrancar) |
| `037` | `article_blocks.profile_website`, `profile_instagram`, `audio_caption`: micro-perfiles — la web y el Instagram de la persona, el pie del audio (también al arrancar) |
| `038` | Convocatorias (los concursos, con otro nombre): `magazine_workshops.with_prizes_workshop` (es también un concurso; los que ya había, sí) y `section_workshop` (dónde se publican sus obras); `contest_entries.status_entry`, `decline_reason_entry`, `article_id_entry` (la revisión de un super admin: el borrador de artículo hecho con la obra); `magazine_articles.call_id_article`; tabla `call_votes` (el voto del público, uno por cuenta y convocatoria, y el de los super admins, tres cada uno, aparte) — también al arrancar |
| `039` | `user.google_picture_user` (la foto de Google, aparte y renovada en cada inicio de sesión con Google) y `photo_choice_user` ('google' \| 'magazine' \| 'own'): una foto por persona, la misma en todas partes — `image_user` guarda la elegida (`utils/userPhoto.js`; al arrancar se ajusta la de todo el mundo una vez) |
| `040` | Tabla `user_notifications`: los avisos informativos de la campana, guardados hasta que su persona los borra (`notif_key`, el contenido con título / texto como claves de traducción y lo que abre, `read_at`, `dismissed_at` — se olvidan 120 días después) — también al arrancar |
| `041` | Tabla `activity_proposals` («Propón una actividad»): propuestas de talleres y convocatorias — tipo, título, descripción, detalles, el idioma de quien la envía (para el correo), `status_proposal` nueva / en consideración / descartada, quién decidió y cuándo salió el correo — también al arrancar |
| `042` | `gallery_exhibitions.published_exhibition` (las super admins deciden si una exposición se ve; las que ya había siguen publicadas, una preparada empieza oculta) y `offered_at` (cuándo se envió una galería preparada a su artista para que la acepte) — también al arrancar |
| `043` | `gallery_exhibitions.featured_exhibition` + `featured_order`: exposiciones en la portada, ordenadas junto a las historias destacadas (una sola numeración, compartida con `magazine_articles.featured_order`; Admin › Portada) — también al arrancar |
| `044` | Talleres para socios/as: `magazine_workshops.price_workshop` (lo que paga quien no es socio/a; se pone al crear el taller), `workshop_spot_requests.awaiting_payment` (una plaza extra guardada hasta que se paga) y la tabla `workshop_payments` (una fila por sesión de Stripe Checkout: pending / paid / expired; sin claves foráneas, para que el registro se conserve) — también al arrancar |
| `045` | `gallery_exhibitions.published_at_exhibition`: cuándo se hizo pública una exposición por primera vez — la portada la muestra como la fecha de una historia; la pone el back-end una sola vez (al aprobarse una ilustración, publicarse la galería o aceptarla su artista), y para las ya públicas se rellena con el día de su primera aprobación (o de su creación) — también al arrancar |
| `046` | `user.session_version_user`: cerrar las sesiones de una persona — cada token de sesión lo lleva, y subirlo («Cerrar sesión en los demás dispositivos» en el perfil, o una super admin en Admin › Usuarios) cierra todas las sesiones dadas antes; los tokens anteriores cuentan como 0 — también al arrancar |
| `047` | `workshop_payments`: devoluciones de las plazas de pago de los talleres — `lang_payment` (su idioma, para los correos), `refund_offer_at` (la fecha cambió después de pagar: hasta que empiece puede cancelar con devolución), `refunded_at`, `released_at`, `stripe_refund_id`; el estado suma `refunded` y `released` — también al arrancar |
| `048` | `user.lang_user`: el idioma de su interfaz (es / en / eu), que se guarda al entrar y en cada renovación de la sesión, para los correos que no responden a algo que acaban de hacer (un taller cancelado, un cambio de fecha) — también al arrancar |
| `049` | `editorial_approvals`: quién ha aprobado cada editorial (un artículo con la categoría `editorial`) mientras espera revisión — una fila por super admin; se publica cuando todas tienen la suya (`utils/editorialReview.js`). Se borran al enviarla de nuevo a revisión, editarla, devolverla o pasarla a borrador. El back-end también la crea al arrancar. |
| `050` | La revisión de la revista (2026-12-25): `user.is_president` (la presidencia de la asociación — la única que publica sin la aprobación de todos los super admins; la primera se pone a mano) y `content_approvals` (tipo, elemento, usuaria/o: quién ha aprobado cada cosa que espera revisión — artículos, proyectos, talleres, exposiciones). Sustituye a `editorial_approvals` (049): sus filas pasan aquí y la tabla se borra. El back-end también lo hace al arrancar. |
| `051` | La revisión de la Galería (2026-12-25): `gallery_exhibitions.review_status_exhibition` (draft / pending / approved / rejected — las de antes: approved), `rejection_reason_exhibition`, `review_seen_exhibition`: la exposición ENTERA la aprueban todos los super admins (o la presidencia) — `content_approvals` tipo `exhibition`; cualquier cambio en una aprobada o en revisión la devuelve a revisión. El back-end también las añade al arrancar. |
| `052` | Talleres y Galería en otros idiomas (2026-12-28): JSON `translations_workshop` (título, descripción), `translations_exhibition` (título, texto), `translations_piece` (título), `translations_work` (título, descripción) — como los artículos (019), limpiados por `utils/translations.js`; se rellenan a mano o con el traductor. El back-end también las añade al arrancar. |
| `053` | El idioma del original (2026-12-28): `magazine_articles.lang_article`, `magazine_projects.lang_project` (`es` / `en` / `eu`, castellano por defecto), que se elige en el primer paso del creador; `translations_*` guarda las versiones en los otros. El back-end también las añade al arrancar. |
| `054` | Artículos relacionados (2026-12-28): `magazine_articles.related_article`, un JSON con los ids de hasta 3 artículos con los que su autora o autor lo relaciona en el último paso del creador (`utils/relatedArticles.js`); se lee en los dos sentidos: cada uno de ellos enseña también este. El back-end también la añade al arrancar. |
| `055` | Podcasts (2026-12-29): `article_blocks.block_type` admite `podcast`, con `podcast_data` (qué audio, su número en la serie, si la transcripción está revisada y si se publica) y `podcast_transcript` (la transcripción corregida; vacía, la automática); y `podcast_audios`, una fila por audio: duración, onda y la transcripción automática con su puesto en la cola. El back-end también las añade al arrancar. |
| `056` | Borrar usuarios (2026-12-29): `user_deletion_requests`, las peticiones de borrar la cuenta de una socia/o de pago, que esperan a que las aprueben todos los super admins (quién lo ha hecho, en `content_approvals`, `kind = 'user'`); se van con la cuenta. El back-end también la crea al arrancar. |
| `057` | Editoriales conjuntas (2027-01-01): `joint_editorials`, una fila por cada editorial hecha de varios textos (su título, en el idioma en que se escribió y traducido, y quién la empezó), y `magazine_articles.joint_editorial_id`, la conjunta a la que pertenece un texto — uno por super admin (`utils/jointEditorials.js`). Se borra con su último texto. El back-end también las añade al arrancar. |

Las tablas de `009`, `010`, `011`, `014`, `015`, `020`, `023` y `027` se crean al arrancar con `sync()` de Sequelize si no existen (las de la galería en orden, porque se referencian entre sí). Los archivos SQL siguen siendo la referencia para una base nueva.

## Tablas

| Tabla | Para qué |
|---|---|
| `user` | Cuentas: roles (`is_editor`, `is_admin`, `is_super_admin`, `is_premium_reader`), vínculo con Google, estado de la invitación de autoría, newsletter (`receives_newsletter`, `newsletter_token`) |
| `magazine_projects` | Proyectos que agrupan publicaciones (tipo, formato, secciones, traducciones) |
| `magazine_articles` | Publicaciones: portada y datos; el contenido está en `article_blocks` |
| `article_blocks` | Bloques de contenido ordenados: `text` / `image` / `iframe` / `comic_panel` / `paisaje` (+ traducciones) |
| `article_authors` | N:M — las autoras/es de un artículo |
| `article_author_invitations` | Invitaciones de coautoría (pendiente / aceptada / rechazada) |
| `joint_editorials` | Editoriales conjuntas: el título que comparten sus textos (uno por super admin, `magazine_articles.joint_editorial_id`) |
| `project_authors` | N:M — las autoras/es de un proyecto |
| `author_profiles` | El perfil público de autoría de un usuario (biografía, enlaces, borrador / publicado) |
| `magazine_metadata` | Fila única: nombre, eslogan, descripción, logos |
| `magazine_theme` | Fila única: tema, colores, fondo de portada, animaciones |
| `magazine_nav` | Fila única: el menú de la barra superior (`nav_config` JSON; NULL = el de por defecto) |
| `magazine_workshops` | Talleres (fecha, lugar, ubicación en el mapa, aforo, público) y concursos (`kind_workshop = 'contest'`: días de inscripción y de fallo, premios, revisión de un super admin) |
| `workshop_authors` | N:M — quién imparte un taller |
| `workshop_reservations` | Reservas |
| `workshop_blocks` | Personas bloqueadas en un taller |
| `workshop_invitations` | Invitaciones a talleres (mientras están pendientes reservan plaza) |
| `workshop_spot_requests` | Solicitudes de una plaza extra en un taller completo (socios/as; aceptar abre una más) |
| `article_likes`, `article_favorites`, `article_comments` | La interacción de quienes leen |
| `project_subscriptions` | Lectoras/es que siguen un proyecto |
| `reader_subscriptions` | Suscripciones de pago (cliente y suscripción de Stripe) |
| `open_space_proposals` | Propuestas literarias enviadas desde Espacio abierto (texto o archivo privado en `uploads/proposals/`, estado) |
| `gallery_exhibitions` | La Galería: una exposición por artista visual (título, texto breve; `prepared_by`: el super admin que la prepara en su nombre, hasta que la acepta — `028`) |
| `gallery_pieces` | Sus obras (≤ 5, `PIECES_MAX`; las super admins, sin límite): título, orden |
| `gallery_works` | Las ilustraciones de cada obra (≤ 10, `PIECE_WORKS_MAX`): imagen WebP en `uploads/gallery/`, título, descripción (≤ 300), tamaño en píxeles, orden, estado de revisión |
| `gallery_conversations` | (Ya no se usa: copiada en `chat_conversations`, `029`) |
| `gallery_messages` | (Ya no se usa: copiada en `chat_messages`, `029`) |
| `chat_conversations` | Las charlas: una por pareja socia/o ↔ autora/or o artista, su estado (pendiente, abierta, rechazada, terminada), su origen, lo que ha leído y visto cada parte |
| `chat_messages` | Sus mensajes |
| `contest_entries` | Las obras de un concurso: una por concursante, con su título, nota, texto y archivo privado |
| `bug_reports` | «Reportar un error»: lo que alguien ha reportado, dónde estaba y su dispositivo; nuevo / visto / arreglado |

## Diferencias con uribarri.online

- La tabla `user` quita `type_user`, `phone_user`, `contributor_user`, `calification_user`, `is_manager` y todas las columnas `telegram_*`.
- La clave única `(email_user, type_user)` se sustituye por una clave única solo en `email_user`: una cuenta por email, porque la revista no tiene tipos de usuario.
- Sin datos iniciales: la revista empieza vacía, según el plan de la separación.
