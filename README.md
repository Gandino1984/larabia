# La Rabia — larabia-magazine

**English** · [Español](README.es.md)

**La Rabia** is the community digital magazine of district 02 of Bilbao (Uribarri). Live at **https://larabiamag.com** (API: **https://api.larabiamag.com**).

> **New to La Rabia?** [The La Rabia model](MODEL.md) explains, without technical language, what the magazine is, what it can be used for and how to start one like it somewhere else. This README is the technical documentation.

It began as part of [uribarri.online](https://github.com/Gandino1984/uribarri.online) and was split out so the magazine could grow as its own product, with its own back-end, database and accounts.

## Contents

- [What it does](#what-it-does)
- [Stack](#stack)
- [Repository layout](#repository-layout)
- [Roles and permissions](#roles-and-permissions)
- [Security: sessions and access](#security-sessions-and-access)
- [Security: hardening](#security-hardening-security-review-2026-12-19)
- [Security: uploads](#security-uploads-security-review-2026-12-20)
- [Images](#images)
- [Translator](#translator)
- [Podcasts](#podcasts)
- [How the main pieces work](#how-the-main-pieces-work)
- [Languages (i18n)](#languages-i18n)
- [Local development](#local-development)
- [Tests](#tests)
- [Deployment](#deployment)
- [Database and migrations](#database-and-migrations)
- [Conventions](#conventions)
- [Credits](#credits)

## What it does

**Reading**

- **Home:** a hero slider of featured stories (its title, excerpt and project follow the language chosen in the header; the story's tags and, when it's in that section, «Internacional» go on its image) and of featured Galería exhibitions (first illustration, title, text shortened, publication date — when it first became public, `published_at_exhibition` — number of works, a «Galería» badge and the artist; «Entrar» opens the exhibition), followed by previews of the sections. In the Distrito 02 row, which gathers several sections, each card also says in a light grey badge where it comes from — Espacio abierto, Micro-perfiles, Galería, Talleres or Convocatorias, named as in the menu (workshops and open calls carry only that one).
- **Sections:** the top-bar buttons (Articles, Projects, Workshops, More › Fiction, International…). Any article or project can also appear in other sections, if a super admin approves it.
- **Projects page:** «Projects» in the top bar opens the page of every published project, newest first, with a search bar (title, description or author, ignoring case and accents); each card shows its authors and how many publications it has.
- **Publications** can belong to a **project** (a series, a zine, a book…) or stand on their own. Articles and projects can have a **subtitle** (optional, up to 100 characters, translatable): a line under the title on the page, in the hero and on the cards. Each one is one of these types:
  - an **article** (text, images and embeds, built from blocks);
  - a **comic** (a horizontal reader whose panels can be images, links, audio, embeds or soundscapes, with panel-by-panel navigation, saved reading progress and full screen). Simple panels are just an image; an interactive one is a link or an audio. Panels with sound — audio or soundscape — have a play button at their bottom left: when the reader reaches the panel, it shows up big in the middle of the screen, pulses, then glides to its corner (`ComicAudioPlay.jsx`, the same entry as `PaisajePiece`), and a card says the panel has sound. A soundscape panel is glided to the middle of the screen when the reader stops on it, also from the bottom bar and when reopening there (once per visit; a first or last one gets room on that side; one wider than the viewer — a phone held upright — shows its left side first, where the play button is). An audio can go on over the next panels (once, loop, or until a given panel), with the floating player at the top; in the creator, each panel shows the percentage of its image while it uploads (up to 20 MB; stored optimised — see **Images** below: WebP up to 2560 px on the short side, a comic strip longer than WebP allows as a mozjpeg JPEG at full size, a PNG drawing as lossless WebP when smaller, a GIF as it is);
  - a **micro-profile** (*micro-perfil*: a portrait with its caption, an optional audio with its own caption — what it is — and the person's website and Instagram, both optional; the server checks the address and keeps the Instagram user without @). In the reader the portrait is always whole on screen, never taller than the window, its proportions kept;
  - a **soundscape** (*paisaje sonoro*, a drawing that moves with a sound).
- **Authors:** the directory of author profiles, in alphabetical order with a search bar (by name or specialty, ignoring case and accents), and each author's publications. The website / Twitter / Instagram buttons sit beside the name (`AuthorSocialLinks`); the handle fields take «user», «@user» or a pasted profile link, and the server keeps only the user name, and only an http(s) website (`back-end/utils/socialLinks.js`). Visual artists can have a profile too (from «Autoras/es» or «Mi perfil de autor/a» in «Mi galería»): it leads to their exhibition («Ver su exposición») instead of publications, and the artist's name on their exhibition leads back to it. **One photo per person, the same everywhere** — the header, the profile card, the directory, the avatars next to their name, comments, chat (`image_user`, kept by the server: `back-end/utils/userPhoto.js`). It's their Google picture (saved at every Google sign-in — before, only when the account was made through Google, so an account prepared for an invited author had none), their author profile's photo or one uploaded on their card: **their choice**, in «Tu foto» (`PhotoChooser`: the profile card's «Cambiar foto» and «Elegir qué foto usar» in the author profile editor), where they can also upload a new one — it becomes their author profile's photo if they have a profile, else their account's, and the one used. Until they choose: the author profile's photo, then the uploaded one, then Google's.
- **Workshops and open calls** (*convocatorias*; the «Talleres» button, whose label alternates every 3 s with «Convocatorias» — `CycleText`, `cycle` in the menu; editable in Admin › Navegación):
  - Two tabs, drawn like the tabs of a folder — in greys, no outline: **Talleres** and **Convocatorias** (the one picked comes to the front, joined to the folder that holds the filters and the cards; the other stays behind). Children's workshops are in Talleres: the «Público» filter shows all, the general ones or the children's ones. **All the filters are in one dropdown** with the look of the header's «Más»: the «Filtros» button (with how many are set) opens the search box, Tallerista / Organiza, Público, Plazas, Acceso, Ordenar and Calendario as accordions, Vista (grid / carousel; not on phones), the finished ones (a switch) and «Mis talleres y convocatorias»; «Crear taller» sits right of the page title. Every card says what it is («Taller», «Taller infantil», «Convocatoria», «Convocatoria con premios»). Open calls are rows of `magazine_workshops` with `kind_workshop = 'contest'` (`utils/contests.js`; the internal name stayed), made in the same editor (chosen in step 1 when creating; it can't change afterwards). In step 1 an open call also gets **the magazine section where its works are published** (required: the menu's sections, as for publications — `section_workshop`) and whether it's **also a contest** — prizes and a jury (`with_prizes_workshop`; without it there are no prizes).
  - **Spotlight** (`WorkshopSpotlight.jsx`, `utils/workshopSpotlight.js`): on top of the page, full width above the folder, two cards take turns every 13 seconds with a cross-fade, what each card is («Próximo taller», «Convocatoria abierta» / «Próxima convocatoria») written upwards on its left, fading in half a second after the card; a workshop's «Gratis» / «Gratis para socios/as» on its image, and no talleristas (they're on its own card) — **the next workshop** on the calendar (dated, not finished, the soonest still to start: poster, day and time, place, talleristas, «Gratis» / «Gratis para socios/as», how many places are left with a bar of the ones taken, and **«Reservar plaza»**, which books right there — signed out it asks to sign in, a members-only workshop opens the membership window; full: «Solicitar plaza» for whoever can ask, or the «Plaza solicitada» / «Ya tienes plaza» state) and **the next open call** (open now and closing first, else the next to open: poster, sign-up days, resolution day, the section where the works are published, the first prize, how many have taken part, the days left, and **«Enviar mi propuesta»**, which opens the call's page at its «Participar» box). The time left of a card is its outline, drawn little by little in its colour; small dots switch cards, and so does a swipe on phones; a mouse over it or the keyboard inside it holds the turns. «Ver taller» (right of its row) and «Enviar mi propuesta» are the site's grey buttons with the header bar's rolling text. Only one of them, no turns; none, no spotlight.
  - **Calendar** (`WorkshopCalendar.jsx`, `utils/workshopCalendar.js`), part of the filters (it replaced the «Mes» dropdown): a month with the days that have something on — a dot per workshop in its card's colour (places left, full, finished); in the Convocatorias tab a band over the days sign-ups are open, and dots for their last day and their resolution day. Pick one or several days to see what's on them, or «Todo el mes»; it shows what matches the other filters. It's the «Calendario» accordion of the «Filtros» dropdown: it slides open inside it.
  - An **open call** has no date, place or capacity: sign-ups open on one day and close at the end of another, and a third is its resolution day — the jury's decision, if it's a contest, and the end of the public vote (plain days, Madrid time). Taking part means **sending the work** while sign-ups are open («Participar: enviar mi obra»; anyone with an account, no membership): its title, an optional note and the work pasted and/or as a file (PDF, Word, ODT, TXT, RTF or an image, ≤ 10 MB) — one per person, which they can change or withdraw until sign-ups close (`contest_entries`, `/magazine-workshop/contests/:id/entry`). The files are private (uploads/contest-entries, never served): its author and the call's managers download them; the managers see «Obras recibidas» on the call's page. Its card and page show the days and the phase — sign-ups soon (blue), open (green), closed (orange), resolved (gold), then finished (grey). A contest can award a 1st, 2nd and 3rd place and an honorable mention: each place's prize is shown from the start, its winner only from the jury's day (the server sends it to nobody else before then; its managers fill them in). No invitations or extra places in open calls; its managers see the sign-ups and can remove or block people (their work goes with them).
  - **Each work is reviewed by a super admin** before it's published (`contest_entries.status_entry`: sent → accepted / declined, `call_works.js`): «Aceptar y crear borrador» makes a **draft article** from it — its author is the participant, in the call's section, linked to the call (`call_id_article`), with the title, the note as the excerpt, the pasted text as a text block and an image work as an image block and the cover (WebP); a PDF / Word file is downloaded and its text copied into the draft — which the super admin finishes and publishes in the usual editor («Abrir el borrador»). «Rechazar» takes an optional reason. The participant sees on the call's page where their work stands (in review, accepted, published — with a link —, not selected and why); an accepted work can't be changed or withdrawn, a declined one sent again goes back to the review.
  - **Public vote** on the published works (`call_votes`, `call_vote_api_controller.js`, `CallVoting.jsx`): anyone with an account gives **one vote per call** (they can withdraw it or move it to another work); **super admins vote up to three works per call, counted apart**; nobody votes for their own work. Voting is open until the resolution day. The «Votar» button is next to the work's title and at its end (with the call it belongs to), and on the call's page, which lists its published works. «Resultados de la votación» opens a modal with each tally in its own tab — the public's and the super admins' —: the super admins see it at any time, everyone else from the resolution day on. Deleting a call keeps its works in the magazine (no longer linked) and deletes their votes.
  - **Workshops and open calls go through the review** (every super admin approves them — see **Review** below; only the presidency's are published at once): they appear in Admin › Pendientes («Talleres y convocatorias») with who has approved, and are published or sent back with a reason (the creator hears of it in the bell and sees why in the editor; saving it sends it again). Until then only its managers and the super admins see it, tagged «En revisión» / «Devuelto»; nobody can book, pay or ask for a place in it (`in_review`). **Editing a published one sends it back to review** (hidden until every super admin approves it again) — but whoever already has a place in it keeps seeing it, and their place.
  - In the carousel view, wide screens (from 1200px) show two wide cards per view, laid out sideways (the poster a column on the left); narrower screens keep the narrow, upright card.
  - The cards are public. Their colour says where each one stands (`statusOf`, `WorkshopsList.jsx`): **green** with places left, **orange** when full (with «Solicitar plaza» for whoever can ask), **grey** once finished — greyed out, still legible. A workshop is finished once its day is over (undated ones never are — their card and page say «Fecha por definir»). The cover sits in a 4:3 frame, whole (posters carry text), over a blurred copy of itself, so every card is the same height whatever the image's shape.
  - **Finished workshops** are shown by default, greyed, after the upcoming ones (the most recent first); «Ocultar talleres finalizados» under the tabs hides them and «Mostrar talleres finalizados (N)» brings them back (the button only appears in a tab that has some). A finished workshop can't be booked or asked for a place (the server says «Este taller ya ha terminado», `isPastWorkshop`), and its page says so. Finished workshops and open calls (a call: once its resolution day is over) are tagged «Finalizado» on their card, their page (cover greyed), «Mis talleres y convocatorias» and Admin › Talleres, and they don't appear in the home page's Distrito 02 row.
  - **Sharing:** anyone, with or without an account, can copy a workshop's link with «Recomienda el taller» («Recomienda la convocatoria» on an open call; `WorkshopShareButton.jsx`), always in sight — not inside a menu — on the spotlight cards, the workshop cards and the workshop page (the ⋯ next to it is only for its managers: edit, delete). The link opens the workshop page for someone signed in; signed out, it shows that workshop's card in Talleres (ringed in gold, in its tab, past workshops included) with a note to sign in, and the page opens once they have.
  - Opening one needs a sign-in. Booking a place depends on the workshop, decided when it's created or edited: **free** workshops are open to anyone with an account (a Google sign-in); the others are **for socios/as** — paying or complimentary — and super admins, who book without paying (editors and admins need to be members too). A workshop for socios/as has, from its creation, **a price for non-members** (`price_workshop`, 0,50–999 €, required in the editor): someone who isn't a socio/a pays it **online with Stripe** («Reservar plaza · 15 €» on its page; in the spotlight just «Reservar plaza», with a card icon — the amount is on Stripe's page; `workshop_payment_api_controller.js`). The place is held while they pay (an open Checkout, 30 minutes — `workshop_payments` 'pending'), and booked when Stripe confirms it (the webhook, or the return from Stripe: `/magazine-workshop/checkout/:id/confirm`). **Paid places follow the workshop conditions** (`?legal=talleres`, the association's decisions; `workshop_refunds.js`): if the person can't come there's no refund (a fixed-date leisure activity has no right of withdrawal, art. 103.l TRLGDCU) — they can free the place for someone else («Liberar mi plaza», after a confirmation; payment 'released'; an e-mail records it); if La Rabia cancels, Stripe gives the whole amount back by itself and they get an e-mail in the language they paid in: the workshop deleted before it starts (if any refund fails, it isn't deleted), the person removed or blocked by its managers (refunded before the place goes), a payment arriving for a workshop that's gone. A **new date** (any change of the start, compared as stored) e-mails those who paid: they keep the place, or cancel it from its page until it starts and get the money back (`refund_offer_at`). Under the pay button, on the page and on Stripe's, the rule in one line. Super admins (who book every workshop free) also see «Probar el pago · 12 €» on a priced workshop: it pays the place for real (body `{ test: true }`, marked «PRUEBA» in Stripe) to try the payments end to end; deleting the workshop refunds it. **Those booked without paying** (socios/as, free workshops, invitations) are e-mailed too when it's cancelled or its date changes, in their interface's language (`user.lang_user`, remembered at sign-in and at each session refresh — `utils/userLang.js`). The e-mails go after the answer. One of each, to see them: `docker exec -w /app larabia_back-end node back-end/scripts/workshop-email-samples.js <email> [es|en|eu] [workshop id]`. The cards — the workshop cards and the spotlight ones («Próximo taller») — say only «Gratis» (free for everyone) or «Gratis para socios/as», with no price, since 2026-12-23 (the association's decision): «15 € sin ser socio/a» shows only on the workshop page, while payments are open to that reader. There's an «Acceso» filter. Under the page title, «Cómo funcionan» (`WorkshopsIntro.jsx`) explains all this and the open calls — folded: the (i) button right of the title slides it open.
  - **Extra places:** when a workshop is full, a socio/a (paying or complimentary) can ask for one more place, with an optional message — and so can anyone with an account if the workshop is free, and someone who isn't a socio/a but will pay the price of a workshop for socios/as (without an account, never). **Once per person and workshop**: withdrawing the request uses it up (status 'withdrawn'). The «Solicitar plaza» button is on the workshop card and on its page (never for whoever runs that workshop). **Only the super admins** see the requests — how many and who, on the card, on the workshop page and in the bell (`answersSpotRequests`) — to decide whether to add places or open another workshop; only they answer. Accepting opens a place (capacity + 1) and gives it to that person — or, if they have to pay it, holds it until they do (`awaiting_payment`; «Pagar 15 € y reservar» on their card and page); declining doesn't. The person hears the answer in the bell (`workshop_spot_requests`).
  - Managers — super admins, and the team members who created or teach a workshop (its *talleristas*), like an article's authors — edit it, invite people (an invitation holds a place), remove participants or block them. The talleristas are picked among the team **and the Galería's artists** (super admins also see the authors and artists invited who haven't answered yet; `GET /magazine-workshop/hosts`). Invitations go to socios/as (or anyone, in a free workshop) — but **a super admin invites anyone, member or not, even to a workshop for socios/as**: from the search (people with an account; the panel says «No es socio/a» beside the name) or **by e-mail** («Invitar por email»: an e-mail and, if no account has it yet, a name — an account is made for that e-mail, theirs on their first Google sign-in, like an invited author; `POST /magazine-workshop/manage/:id/invitations/email`). **The invitation holds a place but doesn't give it away** (the association, 2026-12-25): in a workshop for socios/as, someone who isn't one accepts it by **paying their place** («Pagar mi plaza · 12 €» in the invitation box — paying it accepts the invitation) or by **becoming a socio/a** («Hazte socio/a») and then accepting; socios/as accept it as it is; in a free workshop, having an account is enough. They get an e-mail (Spanish and English) saying which of these applies to them: always when invited by e-mail, and from the search when they aren't socios/as and the workshop is for socios/as (the others have the bell). One held place per person: an invited person paying their place doesn't hold two.
  - Each workshop has a location on a map (Leaflet/OpenStreetMap). There's no link out to Google Maps: people find their way on the map itself.
- **Espacio abierto** (open space): the literary proposals the magazine publishes. Anyone with an account (no need to be a member) can send one through a form, then follow its status there.
- **Propón una actividad** (Más › Distrito 02): a public page where anyone proposes a workshop or an open call / contest. Sending one needs a Google sign-in right there (no account yet: signing in makes one); **two in progress at most per person** (sent or being considered — a declined or withdrawn one frees its place), and they see where theirs stand. **Admins and super admins** review them on the same page (and super admins in Admin › Propuestas), hear of each new one in the bell (and the team by email): «Aprobar y avisar» emails the person — in the language they wrote from — that we've received it and are considering it; «Descartar» doesn't write (`activity_proposals`, `/activity-proposals`, `components/activityProposals/`).
- **Galería** (Más › Distrito 02 › Galería): the exhibitions of the neighbourhood's visual artists, open to everyone. Each one has a title, a short text and up to 5 works (obras) — each with a title and up to 10 illustrations (an image, saved as WebP; a title — «Sin título» if none —, a description of up to 300 characters, and its size in pixels) — and appears in the home Distrito 02 row too. Super admins have no limits. On the public pages (gallery cards, exhibition, viewer) the artists' images have no right-click menu, can't be dragged out and have no long-press menu on phones (`protectedImage`, `galleryUtils.js`) — a deterrent: a screenshot or the browser's developer tools still get them.
  - **Its look** (2026-12-28) is the landing's: a dark wall, the first illustration behind the title (`GalleryHero.jsx`; it goes out on the way down), and each thing comes in as the reader gets to it (`useRise.js`, not with `prefers-reduced-motion`). The newest exhibition opens the list, large, and the rest hang after it; pictures are always shown whole. In an exhibition the illustrations hang in rows of the same height, in their artist's order; an obra with seven or more hangs them smaller (two by two on a phone). In the viewer (`WorkViewer.jsx`) one goes from one to another with the arrows, the keyboard or a swipe. At the foot of each exhibition, «Siguiente exposición» (`NextExhibition.jsx`) leads to the one after it in the Galería's list — after the last, the first — with its first illustration behind and its title on the band, as they'll be at the top once inside; not in previews (from Admin or «Mi galería») nor when there's only one.
  - **Sharing and searching:** every exhibition, obra and illustration can be shared, by everyone: «Compartir» on the exhibition, a share icon on each obra and illustration (and in the large viewer). The link (`/?exhibition=<id>`, plus `&piece=<id>` — the page scrolls to that obra and marks it — or `&work=<id>` — that illustration opens large; opened by `App.jsx` even signed out) goes to the phone's share sheet on touch screens and to the clipboard elsewhere (`shareLink`, `galleryUtils.js`). The Galería has a search bar (an artist's name or an exhibition's title; no case, no accents).
  - **Likes and comments:** people with an account like obras and illustrations (one each, a toggle; signed out, they're asked to sign in) and comment on illustrations (up to 2000 characters, 30 an hour). Everyone sees the counts and reads the comments. The exhibition's artist and super admins delete comments. Under each illustration, at the end of each obra's title and in the viewer (`GalleryActions`); the comments window is the articles' one (`CommentsModal` with a `source`). Only on what the public sees (approved illustrations); it all goes with its illustration, obra or account (`gallery_engagement_controller.js`, migration 032).
  - **The artist's bell:** others' new comments and likes on their exhibition reach the artist's bell, one notice per illustration or obra («Leo ha comentado «Puente»» with the comment, «A Leo le gusta «Puente»», or «3 «me gusta» nuevos en…»). A comment notice opens that illustration large with its comments; a like opens the illustration, or scrolls to the obra. They're marked seen, one by one, when the bell is opened (`artist_seen`, migration 033; `artistActivity` in `GET /gallery/feed`, `POST /gallery/feed/activity-seen`); the artist's own likes and comments aren't news.
  - **Visual artists** are a role a super admin grants by invitation, like authors; it adds to whatever the person already is. In «Mi galería» they set up their exhibition: they create obras, upload illustrations to each, order both, and can move an illustration to another obra. **The whole exhibition is reviewed** (since 2026-12-25; see **Review** below): «Enviar a revisión» sends it, every super admin approves it (or the presidency publishes it at once), and approving it approves its illustrations; **any change to an approved or pending exhibition — an illustration, a title, the order — sends the whole exhibition back to review** (hidden until they all approve the new version). The top of «Mi galería» says where it stands: a draft, in review (how many have approved), published, hidden, or sent back (why) — and the artist hears of the decision in the bell. **Super admins edit any artist's gallery** too, like an article («Editar su galería» on the exhibition page or in Admin › Galería — `/gallery/for/:userId`); their changes go through the same review.
  - **Chat:** «Charlar» on an exhibition asks its artist to chat (see **Chat** below).
  - **Galleries prepared on an artist's behalf:** a super admin can «Crear una galería» (Galería page or Admin › Galería: a name and an email, or «Crear su galería» on an artist or someone invited who doesn't manage a gallery of their own) and build the whole of it for them — obras and their images (the exhibition goes through every super admin's review when it's published). Nobody is told while it's being prepared. The page says where it stands and what comes next: **«Publicar» / «Ocultar»** (under «Quién la ve») — super admins decide when it's shown, even before the artist accepts (under the artist's name); publishing one not approved yet sends it to the review — and **«Enviar la invitación»** (under «Invitación») when it's ready (email, and a window plus the bell when they sign in), plus «Ver cómo queda» (a preview, also while hidden). The artist only has to accept it: then it's theirs to manage, published or hidden as it was. Until then they can't change it («Mi galería» says it's being prepared, or shows the invitation). If they decline, it's deleted with its works. In Admin › Galería every artist's gallery shows whether it's published and whether the invitation went out, and super admins can hide or publish any gallery.
- **Editorial** (Más › Editorial; `EditorialPage.jsx`): the magazine's editorials, for everyone — with or without an account, member or not. The latest one opens the page, large (cover, date, title, subtitle, excerpt, who signs it, «Leer la editorial»); the earlier ones follow as cards; each opens in the article reader, whose «Volver» comes back here — there an editorial shows its date under the title (and subtitle) and no excerpt (2026-12-26: the excerpt only teases the text on the cards; the date at the top hid behind the ⋯ and close buttons). An editorial is an article with category `editorial`, written in the publication creator (the «Editorial» type in step 3 — from «Publica» too, on a computer or a phone — or «Escribir una editorial» on its page; another type turns it back into an article, blocks kept): text, image and multimedia blocks only, no project, no sections. The whole team writes them; like everything in the magazine, an editorial is published once EVERY super admin has approved it — or by the presidency (see **Review** below; `utils/review.js`). Editorials aren't in Articles, sections or profiles: they show in Editorial, in the home Distrito 02 row, and in the hero when a super admin features one (Admin › Portada › Editoriales).
- **Chat** («Charlar», a dialogue icon — on an author's card in Autoras/es, the card that opens on an author's name, their profile page, and an artist's exhibition): socios/as (paying members, complimentary ones too; and super admins) ask an author or a visual artist to chat. The author gets the request in the bell and accepts or declines; once accepted both write, and the author can end it at any time. To write again, the member asks again (same conversation, history kept). Everything reaches both sides through the bell; «Mis charlas» (one's own profile card, «Mi galería») lists them all in a side panel. Not a member: the «Hazte socio/a» window explains it's for socios/as.
- **Engagement:** likes, favourites, comments and following projects.
- **Notifications** in the header bell: new content, invitations, answers and membership. **They stay until the person deletes them** («×» on each, «Borrar todas»): every informational one is kept on the server the first time it's seen (`/notifications`, `user_notifications`, with its texts as translation keys — shown in the reader's language — and what it opens), so they're on every device; opening the bell marks them read (greyed; the badge counts only the unread ones). Those waiting for an answer (invitations, requests) go when answered.
- **Top bar:** the bell sits right after the profile photo; «Publica» (editors and up) is the last item of the bar (on phones, an icon left of the burger). The language is chosen at the end of «Más» (a row ES · EN · EU, under «Reportar un error» — anyone signed in; on phones, at the end of the burger menu): until 2026-12-22 both were pills outside the bar, which took the room of «Hazte socio/a». That button and its payment window are **orange** (`--member-accent`, SubscribeButton.css) — red read as an error page — and the button sits left of the bar (under it on phones; not in Admin).
- **Reportar un error** (anyone signed in; in Más under «Sobre La Rabia», and the pale red bug-icon button under the language picker, its name unfolding on hover): a short form («¿Qué ha pasado?»); with it go the address, the view and what was open (an article…), the language, the screen size and the browser; the form's note asks them to say where they were and on what device too (`bug_reports`, `/bug-reports`, 10 an hour per person). The super admins are notified: each new one in the bell and in the Admin badges; they handle them in Admin › Errores (opening one marks it seen; fixed; reply by e-mail; delete).
- **Contact form** and **newsletter** («Recomendaciones»):
  - **Every new account gets it**: signing in with Google for the first time — and an invited author or artist on their first sign-in (their account is prepared without it). The sign-in page says so. Anyone turns it on or off from «Recomendaciones». Accounts made before this aren't changed.
  - Every newsletter has a one-click «Darme de baja» link that works without signing in, and a `List-Unsubscribe` header for the mail client's own button (a random token per person, `user.newsletter_token`, never sent to the front-end).

**Three languages:** Spanish, English and Basque.

- The whole interface, the server's messages and the dates follow the header language.
- Articles and projects can carry English and Basque versions of their texts, and the article reader has its own ES · EN · EU switch.

See [Languages (i18n)](#languages-i18n).

**Publishing**

- **The creator** is a five-step wizard: language you write in and project (none by default, new or existing) → cover, title and excerpt → content type, tags, sections and authors → content → review and publish.
- **Drafts save themselves** (2026-12-28; `components/admin/useDraftAutosave.js`): a few seconds after the last change (and every 20 s when someone writes without a pause), on changing step, on going to «Mis publicaciones» or closing the creator, and when the tab goes to the background. A title is needed; with a new project, from step 4 on (so it isn't created half described). Where «Guardar borrador» was it reads «Guardando…» / «✓ Guardado» (pressing it saves right then); it's a button again when there's something it can't save alone: no draft yet, an invalid address, no connection (one notice, then it keeps trying), or someone who has taken their own name off the authors. **Drafts only**: something in review or published never saves itself, because saving it sends it back to review. The requests carry `?draft=1` and the server refuses them (`409 not_a_draft`, `back-end/utils/onlyDraft.js`) if the article stopped being a draft meanwhile. Only what changed is sent, field by field, and only blocks removed here are deleted: the same draft open in two places doesn't lose what was done in the other. Opening a draft writes nothing.
- **A project created with the publication** is saved as a draft with it; if there's nothing else in it, it goes to review (or is published, when the president publishes) together with the publication, and step 5 says so.
- **A project's editor** (2026-12-28; `components/admin/ProjectEditor.jsx`) is one page with the creator's look, opened from the creator's first step («Editar proyecto») or from the project's own page, where closing it goes back. Its cover is behind, and its title, subtitle and description are written in place, in the three languages, with the translator. Under them, folded with what each holds: type and format, the original's language, sections and authors. Then its publications, each with its state and «Editar» (only for those who may edit it). Nothing changes on the server until it's saved — taking the cover off included — and leaving with unsaved changes asks first. The buttons say what will happen: a draft is saved, sent to review or, by the president, published; one in review or published goes back to review, except the president's changes. The signature list and the sections field are shared with the creator (`AuthorsField.jsx`, `SectionsField.jsx`).
- **«Mi galería»** (2026-12-28; `components/gallery/MyGallery.jsx`, each obra in `GalleryPiece.jsx`, its texts in `galleryTexts.js`) is another page with that look. The illustrations hang as on a wall, each with its title and description written in place, in the three languages, with the translator. Several images can be chosen at once: they go up one after another (five minutes' allowance each) while the work goes on. What's used less (changing the image, moving it to another position or another obra, taking it out) is behind «⋯». Images, order and obras are saved at once. **Texts save themselves in a draft or an exhibition sent back**; in one in review or published they're saved with the button, and the first change asks first, because it sends it back to review. Each change says the state the exhibition was shown in (`?seen=draft`…): if it has been sent or published from somewhere else meanwhile, the server refuses it (`409 moved_on`) and the page catches up without losing what was written.
- **The creator's look** (2026-12-28) follows the landing: near-black greys, Alfa Slab titles, hairlines instead of boxes, orange only for where you are and the main action, each step rising in; long writing stays on a white sheet. It all hangs from `.is-cine` (`components/admin/CreatorCine.css`), and the pieces shared with the project's, the workshops' and the gallery's editors (text written in place, folded parts, the cover's frame, the step that leaves before the next comes in, the fade to black) are in `CineKit.jsx`. In the content step a block's tools (move up / down, delete, formatting bar: `components/admin/blocks/`) show only on the block being touched, and one «+» adds text, image or video. After publishing or sending to review the screen fades to black with the logo — not with `prefers-reduced-motion`.
- **«Mis publicaciones»** (2026-12-28; `components/admin/MyPublications.jsx`) is the creator's other view, in the same look and made of the admin panel's pieces (`AdminKit.jsx`). First what was being written («Estabas escribiendo… Seguir»), then one line per publication: cover, title, state (draft, in review with how many have approved it, published, or sent back with what needs fixing), «Editar», «Ver» (a draft opens in a new tab, as it will be read) and, behind «Más opciones», back to draft / withdraw from review and delete. State filters always; search (title, author, project) and the folded filters from six publications on. How the list is being looked at (`SEE_ALL`) is kept by the creator while a publication is opened and closed. Super admins see the whole team's, with a link for only their own.
- **The admin panel** (2026-12-28; `components/admin/permissions/`) has the same look (`AdminCine.css`, all under `.adm`). It opens on «Resumen» — how many things wait for your decision, each line taking you there — and its ten sections come in three groups: Por revisar (Pendientes, Propuestas, Errores), Contenido (Portada, Talleres, Galería) and La revista (Usuarios, Datos de la revista, Apariencia, Navegación), in a rail on the left or, on phones, behind «Todas las secciones». The section open is `adminTab` in `UIContext` (`navigateToAdmin('gallery')`). `AdminKit.jsx` holds the shared pieces: headings, filters, folded items, switches, who has approved, the review buttons (the reason for returning something is written in place) and the save bar, which stays in view while something isn't saved (Portada, Datos, Apariencia, Navegación); leaving the section with unsaved changes asks first. Previewing a publication, a workshop or an exhibition from the panel comes back to it.
- **Tags** (2026-12-28; `components/common/TagPicker.jsx`, list in `utils/articleFilters.js`): each publication carries 2 or 3 (`tags_article`; the server refuses more than 3, `utils/tags.js`), shown on the cards, the hero, the reader and the e-mails, and used by the filters and the search. They only inform: where something is published depends on its sections and its type. They replaced the single category; `category_article` keeps what isn't a tag (`editorial`, `micro-perfiles`, older Espacio abierto pieces) and older articles show their category until they're edited. Editorials and micro-perfiles have no tags: their type labels them. 47 tags in three tabs (topics, arts and culture, format). In step 3 the types are small cards, and sections and authors are folded with what they hold in the heading.
- **Related articles** (2026-12-28; `components/admin/RelatedPicker.jsx`): on the last step, a search (by title in any language, author, project or tag) to link the publication to up to 3 articles; it's optional. It finds the published ones and the person's own drafts, which readers will see once they're published. The relation goes both ways: at the foot of each article (`components/magazine/RelatedArticles.jsx`, `GET /magazine-article/related/:id`) are the ones it chose and the ones that chose it, six at most and only published ones that reader may read. It's stored in `related_article`, and changing it counts as any other edit (back to review).
- **Review — every super admin approves** (the association's decision, 2026-12-25; `back-end/utils/review.js`): everything published in the magazine — articles of every type and editorials, projects, workshops and open calls, and Galería exhibitions (the whole exhibition at once) — is published only once **EVERY super admin that exists** has approved it. The only exception is the **presidency** (`user.is_president`, a super admin — German Andino): what the president publishes goes out at once, and in Admin › Pendientes they can «Publicar ya» other people's pending work without waiting for the rest. **The president chooses**, every time: «Publicar» (at once) or «Enviar a revisión» (the others approve it first; their approval already counts) — in the creator and its project form, the workshop editor and the Galería; and for something already published, «Guardar cambios» (stays published) or «Guardar y volver a revisión» / «Pedir la revisión de los demás» (back to review, the others told). API: `{ review: true }` on submit, `send_to_review: true` on create / update. A super admin who sends something to review approves it by doing so; any super admin can return it with a reason (draft again, approvals cleared); authors can take it back to draft. **Editing something in review or published** — the article or project, a block, its cover — **sends it back to review**: it stops being shown until every super admin approves the new version (the editor's approval counts if they're a super admin; the president's edits keep it published). Admin › Pendientes shows, on every card, who has approved and who hasn't; the Admin badge counts only what's still waiting for you. **The bell tells every other super admin** when something goes into review — sent, or published and changed (one notice per round, not per block saved): «Para revisar: «título»», who sent it, and it opens Admin › Pendientes (Admin › Galería for an exhibition); the server leaves it in their inbox (`user_notifications`, type `review-pending`) and the bell checks it every minute. If a super admin stops being one, the pending items they were holding are settled. Approvals: table `content_approvals` (kind, item, super admin; migration 050).
- **The editor of workshops and open calls** (`components/workshops/WorkshopEditor.jsx`) works like the creator and has its look since 2026-12-28: four steps — what it is and who it's for (a workshop or an open call, fixed from then on; who can book and the price, or the section and whether there are prizes) → cover, title and description, written in place, with ES · EN · EU and the translator → when, where and who (or days, prizes and organisers) → review and publish, with «Cambiar» on every line. Each step asks for what it lacks before moving on. Something new, sent to review or just published ends in a fade to black and in the list; just saving changes stays where you were. There are no drafts: leaving with unsaved changes asks first. **«Mis talleres y convocatorias»** (`MyWorkshops.jsx`) is the same list as «Mis publicaciones»: what was being edited, upcoming / past / all, search from six on, each one's state (with what needs fixing if it was sent back) and, behind «Más opciones», delete. Admins and super admins create them; their talleristas on the team edit them too.
- **Soundscape editor:** a three-step wizard (image and style → sound and player → framing and summary), used both in articles and in comic panels. Step 2 has an optional title for the audio (up to 120 characters; empty, the article's title is used): in a comic panel it unfolds to the right of the play button while the audio plays.
- **Invited authors:** a super admin can sign up an author who has no account yet and publish on their behalf. The person accepts or declines when they first sign in (see below).

**Administration** (*Admin*, super admins) — its tabs are pills that wrap, so all of them are in sight on a phone too:

- users and roles;
- the review queue (articles, projects, open calls and section changes);
- the **front page** (*Portada*): the order of the hero's featured stories and Galería exhibitions — one list (arrows or drag and drop), taking one out, adding any published story or public exhibition (`magazine_articles.featured_order` and `gallery_exhibitions.featured_order`, one numbering; `GET /magazine-article/featured?gallery=1`, `PATCH /hero/order { items }`, `PATCH /hero/exhibition/:id`). The hero shows only what's featured (at most 10), and an exhibition only while it's public; the most liked stories and the Galería's exhibitions that aren't featured are listed as suggestions, to feature with one click;
- the proposals sent from Espacio abierto (read them, accept or decline them, download the file, reply by e-mail);
- the errors people report («Errores»: what happened and where, seen / fixed, reply by e-mail);
- magazine details (name, slogan, logos);
- workshops;
- appearance (theme presets, colours, animations);
- the top-bar **menu builder** (labels in ES / EN / EU, who sees each button, what it opens, and an optional second text a button alternates with every 3 s).

**Membership** (*hacerse socio/a*): La Rabia is a cultural association (*Asociación Cultural La Rabia*); readers become paying members — *socias/os* — through **Stripe**, with a monthly fee in **three levels** (charged for real since 2026-12-22 — Stripe live mode, a restricted key): **3 €** — 2 workshops a month, **5 €** — 5, **10 €** — every workshop (`back-end/utils/membershipTiers.js`; levels since 2026-12-22). The interface says «socio/a» («Hazte socio/a», the «Socio/a» badge); the code and the tables still call it *subscription*.

- **Workshops a month** (`controllers/magazine_workshop/workshop_allowance.js`, the association's decisions): counted by the month the workshop takes place (Europe/Madrid), not when it's booked; every booking counts, free workshops too — but a free one is never refused; places paid for don't count and a cancelled booking frees its slot; past the limit, a workshop for socios/as can be paid like anyone else's (the page says «Ya has reservado los 2 talleres de tu cuota en enero…» and offers «Reservar plaza · 12 €» and «Subir de cuota») or the socio/a moves up a level in «Gestionar mi cuota» (Stripe's portal; the difference is prorated on the next charge). Before the limit the page says how many are left. Someone who isn't a socio/a sees both ways on a workshop for socios/as: «Reservar plaza · 12 €» and, under an «o», «Hazte socio/a» with the three levels in one line (it opens the level picker); «Cómo funcionan» explains the levels too. Complimentary socios/as and super admins: every workshop. An invitation accepted counts but isn't refused; an extra place accepted past the limit has to be paid. The level shows on the profile card («Cuota de 5 € al mes · 5 talleres al mes») and in Admin › Usuarios.
- Members get a badge, book the workshops for socios/as and can ask authors and artists to chat. Stripe's page opens in the reader's language (Basque → Spanish) and says what is being paid for; «Gestionar mi cuota» opens Stripe's customer portal (card, receipts, cancel at the end of the month paid).
- **Setting up Stripe** (live or test), so the keys never leave the server:
  1. In the Stripe Dashboard: activate the account as the association (non-profit, its tax ID, a representative, the association's bank account for payouts), its public details (name, statement descriptor, support e-mail, the legal pages' links) and e-mail receipts.
  2. Put the secret key in the server's `.env` (`STRIPE_SECRET_KEY`) and restart the back-end.
  3. `docker exec larabia_back-end node back-end/scripts/stripe-setup.js` creates — or brings up to date — the three levels' monthly prices, the webhook endpoint (`<API>/subscription/webhook`, five events) and the customer portal (changing level allowed); it prints the `.env` lines (`STRIPE_PRICE_M3`, `_M5`, `_M10`, `STRIPE_PORTAL_CONFIGURATION`, and `STRIPE_WEBHOOK_SECRET` when it creates the endpoint). Add them and restart the back-end (`docker-compose.yml` passes each one).
- **Legal pages** (`components/legal/LegalPage.jsx`, `?legal=aviso|privacidad|cuota|talleres`): legal notice, privacy policy, membership conditions and workshop conditions in ES/EN/EU (`src/legal/legalTexts.js`), with the association's details in one place (`src/legal/legalEntity.js`). Their links (footer, «Hazte socio/a», sign-in page, a workshop's pay box) show once the address and e-mail are filled in there — they are since 2026-12-22.
- The feature stays off until the `STRIPE_*` variables are set.
- **Public since 2026-12-22** (`MEMBERSHIP_PUBLIC=true` in the server `.env`): anyone can become a member and pay workshop places. Without it, only admins and super admins see «Hazte socio/a» and can pay — the membership or a workshop place — to test it. Anyone else sees no button, members-only workshops just say they're for socios/as (no price), and the server refuses to start a payment (`not_open`). Set it to `true` and restart the back-end to open it.
- **Workshop places** paid by non-members go through the same Stripe account and webhook (`checkout.session.completed` with `metadata.kind = 'workshop'`; `checkout.session.expired` frees the held place at once — `stripe-setup.js` subscribes the endpoint to it). One client for both: `utils/stripeClient.js`.
- A super admin can make someone a **complimentary member** (*socio/a de cortesía*) in Admin › Usuarios: they count as a member (same badge, workshops) without Stripe. It's the `complimentary` column of `reader_subscriptions`, which the Stripe sync never writes.

## Stack

- **Back-end:** Node.js 22+ · Express 4 · Sequelize 6 · MySQL 8 · Sharp (images → optimised WebP, `utils/imageOptimize.js`) · ffmpeg (audio → AAC, loudness-normalised) · Nodemailer · google-auth-library · Stripe
- **Front-end:** React 18 · Vite 6 · i18next (es / en / eu) · react-quill · Leaflet · wavesurfer.js (podcasts) · @react-spring/web · Vitest
- **Infrastructure:** Docker Compose (db, back-end, front-end, translator, transcriber) · external nginx-proxy + Let's Encrypt companion

## Repository layout

```
back-end/
  index.js        Express app: static files, CORS, i18n middleware, routes, boot-time column checks
  config/         Sequelize + environment (CORS origins derive from FRONTEND_URL)
  models/         Sequelize models
  controllers/    One folder per area: user (incl. author_invitation_controller, google_oauth_controller),
                  magazine_article, magazine_project, article_blocks, author_profile, magazine_workshop,
                  engagement, subscription, paisaje, podcast, magazine_metadata, magazine_theme, magazine_nav, contact
  routers/        Express routes (api_router mounts them all)
  middleware/     Upload middlewares (covers, blocks, profiles, logos, theme backgrounds)
  services/       emailService.js (verification, reset, welcome, contact, newsletter, author invitation)
  utils/          authHelper (roles), sections, translations, image conversion/validation, file cleanup
  i18n/           messages.js (the server's messages in en/eu) + translateResponses.js (middleware)
  migrations/     Numbered SQL migrations (see its README)
  uploads/        Runtime uploads (gitignored, a volume in production)

front-end/
  src/app_context/  React contexts: Auth, UI, Magazine, Author, AuthorInvitation, Workshop, Engagement,
                    Subscription, Notification, PendingReview, Metadata, Theme, Nav (+ navConfig, themePresets)
  src/components/   layout, magazine (home, lists, reader, comic viewer), admin (creator, blocks, comic editor,
                    Admin tabs), authors, workshops, podcast, maps, google-auth, notifications, user, common
  src/paisaje/      The soundscape engine (vendored, untouched) + integration/ (the magazine's code) — see its README
  src/utils/        contentLang (content versions), locale (dates), sections, articleFilters, projectKinds…
  src/i18n/         i18next config + locales/{es,en,eu}.json (flat dotted keys)
  nginx/            Production nginx config + keep-assets.sh (keeps previous builds' JS chunks)

Dockerfile            Back-end image (includes ffmpeg)
front-end/Dockerfile  Two stages: vite build → nginx
translator/           La Rabia's own translator (its README)
transcriber/          The podcasts' transcriber (its README)
docker-compose.yml    db, back-end, front-end, translator, transcriber
.env.example          Copy to .env and fill it in
```

## Roles and permissions

Roles are independent flags on `user`. One account can hold several.

| Role | Can |
|---|---|
| Reader (default) | Read, like, comment, follow projects, become a member, book workshops (as a member) |
| Premium reader (`is_premium_reader`) | Also read articles marked premium |
| Editor (`is_editor`) | Create publications and author profiles; everything goes through review. Edit the workshops they teach |
| Admin (`is_admin`) | Like an editor, plus creating workshops and open calls (both go through every super admin's review) and newsletter recommendations |
| Super admin (`is_super_admin`) | Everything; approves others' work (everything needs every super admin's approval); Admin panel; invites authors and artists |
| Visual artist (`is_artist`, combinable with any role) | Their exhibition in the Galería, their author profile, and the chats socios/as ask them for — nothing else |

- `canCreateContent` = editor, admin or super admin. `canPublishDirectly` = the presidency only (`is_president`, which counts only on a super admin). The presidency is one person's: whoever holds it passes it on from Admin › Usuarios («Pasarle la presidencia», `role: 'is_president'` in `/user/grant-role`) and stops holding it; the president can't stop being a super admin without passing it on. The first one is set by hand: `UPDATE user SET is_president = 1 WHERE id_user = <id>;`. Super admins still place publications in sections directly.
- **Only your own:** outside super admins, people change only what's theirs — articles and projects they sign (and their blocks, covers…), their author profile and photo, their account, their exhibition. Creating needs the magazine team and their own signature (super admins publish on others' behalf). Checked on the server (`requireOwnerOrSuperAdmin` / `requireCreator` in `utils/authHelper.js`, authorship in `utils/ownership.js`); roles change only through `/user/grant-role`. The front-end sends `x-user-id` on every write (`utils/axiosConfig.js`), and only shows «Editar» where it's allowed — e.g. «Editar proyecto» in a project page's ⋯ menu, which opens its form in the creator and comes back.
- The server checks the role on each request: it reads the `x-user-id` header — believed only with a valid signed session of that same person (see [Security](#security-sessions-and-access)) — and looks the user up (`back-end/utils/authHelper.js`). Roles come from the database every time, never from the browser.
- When access is refused, the server answers 403 with a `code`. 401 means only that the session isn't valid (`session_required` / `session_expired` / `session_mismatch`): the front-end signs the person out and asks them to sign in again.
- E-mails listed in `SUPER_ADMIN_EMAILS` become super admins when they sign in with Google — only the e-mail Google verifies counts.

## Security: sessions and access

- **Signed sessions (JWT).** Signing in with Google — the only way in — verifies Google's ID token on the server (`controllers/user/google_oauth_controller.js`) and answers with a **JWT (HS256)** signed with `SESSION_SECRET`: `{ sub: <user id>, iat, exp }`, valid 30 days (`back-end/utils/session.js`). The front-end keeps it with the account (`currentUser.token` in localStorage) and sends it on every request as `Authorization: Bearer …` (`front-end/src/utils/axiosConfig.js`); every session refresh (`POST /user/byId`, on load and when the tab gets focus) hands out a new one, so a session in use never runs out.
- **Who is acting.** `middleware/sessionAuth.js` runs before every route: a request carrying `x-user-id` (or `x-profile-user-id`) without a valid token of that same person is refused with 401 — so nobody can act as someone else, or as a super admin, by writing a header. Requests without `x-user-id` go on as a visitor's (public reads). Only the exact `{"alg":"HS256","typ":"JWT"}` header is accepted.
- **Revoking.** Roles aren't in the token (taking a role away applies at once). Every token also carries the person's **session version** (`v`, `user.session_version_user`, migration `046`, `utils/sessionVersion.js`); `sessionAuth` only accepts it while it still matches (401 `session_revoked` otherwise; the version is read from the database and kept 20 s). Raising it ends every session of that person, on every device: «Cerrar sesión en los demás dispositivos» in one's own card (`POST /user/sessions/end-others` — this device gets a new token) or «Cerrar sus sesiones» in Admin › Usuarios (`POST /user/sessions/end/:id_user`, super admins). A deleted account's sessions end with it. Changing `SESSION_SECRET` signs everyone out at once. Without `SESSION_SECRET` a temporary secret is used and every restart signs everyone out.
- **Sessions saved before signed sessions** (no token) aren't restored: the person signs in once more, and the site tells them why.
- **Closed routes:** passwords, e-mail verification and password reset, linking a Google account by hand and accounts made with a password answer `410 google_only`. Reading accounts (`GET /user`, `/user/by-email`, `/user/search-by-name`, `/user/details`), changing one by hand (`PATCH /user/update`) and every author profile with drafts (`/author-profile/all`) are for super admins; `/user/byId` gives your own account only (super admins, anyone's). Newsletter and account photo: your own only — the photo is checked before anything is written. Private files (Espacio abierto proposals, works sent to open calls) are never served, not even through the project-files download route.
- **Trying the API by hand** (no Postman needed): on the server, `docker exec larabia_back-end node back-end/scripts/session-token.js <id_user> [minutes]` prints a token for that account with its current session version (10 minutes by default, 60 at most; `SESSION_SECRET` never leaves the server). Then e.g. `curl -H "Authorization: Bearer <token>" -H "x-user-id: <id_user>" …`. It acts as that person, with their roles: use it for tests and let it expire.

## Security: hardening (security review, 2026-12-19)

- **Written content is cleaned before it's shown.** Articles and text blocks are HTML (Quill): `front-end/src/utils/safeHtml.js` passes them through DOMPurify — no scripts, no event handlers (`onerror`…), no `javascript:` links, no forms; Quill's formatting stays, and links that open a new tab get `rel="noopener noreferrer"`. Embedded content (the «Incrustado» block, iframes in the text, comic panels' iframes and links) is only accepted from an `http(s)` address — the back-end refuses anything else when a block is saved (`validateBlockData`), and the front-end checks again (`safeUrl`).
- **Content-Security-Policy** (`front-end/nginx/nginx.conf`): scripts only from the site itself and Google sign-in (`script-src 'self' https://accounts.google.com/gsi/`), no plugins, no `<base>` changes, the site can't be framed by others. No inline scripts in `index.html` (the boot diagnostics are `public/boot-errors.js`). Adding a third-party script means adding its origin there.
- **API headers:** `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: strict-origin-when-cross-origin`.
- **Errors don't show internals.** In production (`NODE_ENV=production`) `middleware/safeErrors.js` removes `details` and `stack` from error answers, and the last error handler answers only «Petición no válida» / «Error del servidor» (malformed JSON, files too large…) — the real error goes to the server log.
- **Rate limits** (`middleware/rateLimit.js`, per person when signed in, per IP otherwise; 429 `rate_limited` with `Retry-After`): Google sign-in 30 / 15 min, membership checkout 10 / 15 min and portal 20 / 15 min, workshop checkout 10 / 15 min, contact form 5 / hour, activity proposals 10 / hour, newsletter on/off and unsubscribe 20 / 15 min, comments 20 / 10 min. The API trusts `X-Forwarded-For` only from the proxy in front of it (`trust proxy`: loopback and private networks). The limits live in memory: a restart resets them.
- **Deleting an account cancels its membership in Stripe first** (`cancelMembershipOf`, subscription_api_controller.js); if Stripe can't confirm it, the account isn't deleted (502 `stripe_cancel_failed`).
- **Uploaded images** are recognised by their contents with sharp (JPEG, PNG, WebP, AVIF), not by their name or the type the browser sent (`utils/imageValidationUtilities.js`).
- **Dependencies** were updated (Express 4.22, Sequelize 6.37.8, mysql2 3.27, multer 2, sharp 0.35, nodemailer 10, bcrypt 6; i18next 27, vitest 5; the unused react-router-dom removed). What `npm audit` still reports: `uuid` inside Sequelize (only with a `buf` argument Sequelize doesn't use), `minimatch` inside nodemon (development only) and Quill's XSS advisory (covered by the cleaning above). mysql2 3.24+ no longer fetches MySQL 8's RSA key without TLS by default; the database is only reachable inside the Docker network, so `config/sequelize.js` allows it (`allowPublicKeyRetrieval`).

## Security: uploads (security review, 2026-12-20)

- **Who may upload is checked before the file is received** (`before()` in `utils/authHelper.js`, ahead of multer in the routers): article, project and workshop covers (their authors or managers, or super admins), the logo and the landing background (super admins), images and audio of article blocks (the magazine team), the account photo (the signed-in person) and the author profile photo (its owner). Until then the file was received, converted and put in place first and the permission checked afterwards — anyone, without an account, could replace the covers, the logo or the background.
- **File names never come from the sender.** The ids in the upload headers (`x-article-id`, `x-project-id`, `x-workshop-id`, `x-profile-user-id`) must be a plain number (`positiveId`), so they can't name a path; the clean-up of an id's earlier files matches it exactly (it matched any name containing it: article «2» also cleared the covers of 20–29, and user 1's author photo those of 10–19). Temporary files end in `.tmp`; block images take the extension of what sharp reads in them (GIF, WebP and AVIF kept; JPEG and PNG become WebP), block audio an audio extension.
- **Account photos** live in a folder per account id: `uploads/user-photos/<id>/profile-<time>.webp`, always a WebP made by sharp (the `portrait` profile: 800 px at most; up to 10 MB uploaded), the previous one removed, all of them removed with the account (`utils/userPhotoFiles.js`). Before, the folder was the person's name and the file was kept as it came: a renamed account lost its photo and whoever took the name next got it. `back-end/scripts/migrate-user-photos.js` moved the existing ones (dry run first, then `--apply`); `/user/image/<name>` still serves one not moved. The web no longer sends the name in a header (a name with letters outside Latin-1 couldn't upload a photo at all).
- **Uploaded files are never pages:** pictures, sounds, videos and JSON are served as what they are (with `nosniff`); anything else under `/uploads` is downloaded (`Content-Disposition: attachment`) and sandboxed (`Content-Security-Policy: default-src 'none'; sandbox`).
- **Upload sizes:** 60 MB per request to the API, set in the proxy (see [Upload sizes](#upload-sizes)); only the paisaje sonoro uploads stay unlimited, streamed to the API instead of kept on the proxy's disk. Before, the whole API had no limit: one request could fill the server's disk.
- **E-mail:** the SMTP server's certificate is checked and STARTTLS is required (`services/emailService.js`; it was `rejectUnauthorized: false`, so anyone in between could pose as Gmail and read the password).

## Images

Every uploaded image is stored by one function, `back-end/utils/imageOptimize.js` (2026-12-26): the best quality for the smallest file. Each kind has a profile — its size by what the site shows, its WebP quality:

| Profile | Used for | Largest size | WebP quality |
|---|---|---|---|
| `cover` | article, project and workshop covers (the hero spans the screen) | 2048 px | 82 |
| `block` | images in articles, comic panels, micro-perfiles | 2560 px on the **short** side (a strip keeps its length; an A4 page at 300 ppi stays as it is) | 88 |
| `gallery` | the Galería's works (full-screen viewer) | 4096 px | 88 |
| `portrait` | author and profile photos | 800 px | 84 |
| `logo` | the magazine's logo | 1024 px | 90, sharp transparency |
| `background` | the landing's background | 2560 px | 80 |

Always: the phone's EXIF rotation applied, metadata dropped (no GPS or camera data kept), smart chroma subsampling, effort 4. A PNG (a drawing, a logo) is also tried as lossless WebP and kept that way when smaller. A WebP, AVIF or PNG that needs no resizing, has no metadata and would only grow is kept as it came. WebP can't go past 16,383 px a side: a longer comic strip is stored as a mozjpeg JPEG (quality 85) at full size — 8 MB → 2.4 MB on the strips already uploaded. Animated GIFs are kept as they are. Covers, author photos, the logo and the background get **a new file name on every upload** (`article_<id>_<time>.webp`, `logo-light-<time>.webp`…) and the old file is deleted: with a fixed name the browser kept showing the old image until a reload. Files people send to be read, not shown (open-space proposals, contest entries), and the soundscapes' drawings are kept as they come.

## Translator

La Rabia's own translator (2026-12-27): **Spanish ↔ English and Spanish ↔ Basque** (English ↔ Basque through Spanish) on our own server, with no outside service and no cost per use. It drafts a publication's versions for the editor to review — it never publishes anything.

- **The service** (`translator/`, container `larabia_translator`): a small Python server with open Marian models baked into the image — Opus-MT (University of Helsinki) for Spanish ↔ English and HiTZ (UPV/EHU) for Spanish ↔ Basque, all Apache-2.0, at fixed revisions. No port published, not on the proxy network: only the back-end reaches it. Two cores and 2.5 GB at most (it uses ~1.6 GB with the four models). It works offline. Details in `translator/README.md`.
- **The API**: `POST /translate { source, target, segments }` — the magazine team only (editors and up), at most 3,000 characters a request (each takes a few seconds, far from the proxy's 60 s), 300 requests per 15 minutes. Nothing is stored and no text is logged.
- **Who**: editors, admins and super admins (anyone who can create publications) and the Galería's artists (they write their exhibition and can teach workshops); readers, members and visitors get a 403.
- **In the creator** — every kind of publication: articles, editorials, micro-perfiles (their image and audio captions; image, audio, website and Instagram are the same in every language), comics and soundscapes (title, subtitle and excerpt), projects. And outside the creator (2026-12-28, migration 052), with the same bar (`components/common/TranslateBar.jsx`): **workshops and calls** — title and description, on step 1 of their editor — and **the Galería** — «Mi galería» has ES · EN · EU: in EN / EU the same texts of the exhibition (title, statement, each obra's title, each illustration's title and description) are written in place with the original under each, and «Traducir del castellano» (like any change, it goes back to review); on ES, «Traducir al castellano desde …» fills empty originals. Readers get each text in the header's language (`workshopTitle`, `workshopDescription` in `utils/contentLang.js`; `exhibitionTitle`, `exhibitionStatement`, `pieceTitle`, `workTitle`, `workDescription` in `components/gallery/galleryUtils.js`). The language bar (steps 1, 3 and 5, and a project's editor) has **«Traducir del castellano»** on the EN / EU tabs, and **«Traducir al castellano desde …»** on the ES tab when a version exists. It translates the whole publication at once — title, subtitle, excerpt, text blocks (headings, lists and alignment kept; bold or italics only when they wrap a whole paragraph), image captions and alt texts — or the project's title, subtitle and description. **It only fills empty fields**: nothing the editor wrote is replaced. Then it says «Traducción automática: léela y corrígela antes de publicar». Front: `front-end/src/utils/machineTranslate.js`.
- **«La Rabia» is never translated** (it came out as «Rabies»): the capitalised name is swapped for a token the models copy and put back (`TRANSLATOR_PROTECT`, default `La Rabia|LA RABIA`); «la rabia», the word, is translated. Requests may take up to 58 s (the shared client's 10 s cut them short); the creator sends ~1,000 characters at a time.
- **Quality** (local test with the magazine's texts): a good draft for reportage and essays; literary texts and idioms come out very literal; Basque is poorer than English but reads naturally. Always reviewed.

## Podcasts

A type of publication of its own since 2026-12-29 («Podcast», on the creator's step 3; migration 055): cover, title and subtitle, the audio with its wave, a text that goes with it (the usual text, image and video blocks) and an automatic transcript to read.

- **A series is a project** with the format «Podcast»: each episode is a podcast in it, with its number. The creator proposes the next one (drafts count) and says when it's taken. The project's page lists them in order, one per line, and offers «Añadir un episodio» to its authors and super admins — the creator opens with the project and the type already chosen. At the foot of each episode are the others. A podcast can also stand alone, without a project.
- **The audio** goes through the magazine's audio door (`POST /paisaje/audio?for=podcast&lang=es`, no size limit in the proxy), levelled to −16 LUFS and stored as AAC (128 kbps, 96 if it's mono). The server also works out its length and its wave (800 values, `podcast_audios`), so the reader's page draws it **without downloading the audio**, which comes in pieces as it's listened to. An hour takes a few minutes; meanwhile its author can go on with the other steps.
- **The player** (`components/podcast/PodcastPlayer.jsx`, wavesurfer.js on its own `<audio>`): press or drag on the wave, back 15 s, forward 30 s, speed from 0.75× to 2×, volume (on a phone, its own buttons), keyboard (arrows, Home, End, space) and the phone's lock screen. It remembers on the device where each one was left, the speed and the volume. One sound at a time on the page.
- **The transcript** is made on our own server by `transcriber/` (Whisper models, details in `transcriber/README.md`): nothing is sent outside and it costs nothing per use. One audio at a time, in about as long as the audio lasts, in the language its author says it's spoken in; the queue is a table (`podcast_audios`), so a restart loses nothing (`controllers/podcast/podcast_transcriber.js`). A podcast can be published before it's ready: it appears by itself, and that isn't an edit (no new review).
- **To read it**: folded under the player; each paragraph has its minute, pressing it plays from there, and the one being heard is marked. It says «Transcripción automática: puede tener errores» until its author ticks that it has been read and is right.
- **To correct it**: on step 4, paragraph by paragraph, hearing each one. What's corrected is kept on the block (`article_blocks.podcast_transcript`); untouched, readers get the automatic one. It can be asked for again in another language (its uploader, the article's authors and super admins).
- **Quality** (measured 2026-12-29): Spanish and English around 1.5 % of words wrong with clear voices; Basque, between 13 % (clear) and 28 % (noisy) — a draft to read through, and the creator says so.
- An audio no block uses any more is deleted at the next cleanup (24 h of grace), with its transcript.

## How the main pieces work

**Sign-in** is with Google only (Google Identity Services): the server verifies Google's ID token and answers with the signed session ([Security](#security-sessions-and-access)). Signing in with an e-mail whose account isn't linked to Google yet (one a super admin prepared for an invited author or artist) links it — Google has verified the e-mail; an e-mail already linked to another Google account is refused.

**Review workflow:**

- Everyone's work but the president's goes from `draft` to `pending_approval` (*send for review*, `POST /…/submit-for-approval/:id`); each super admin approves it (`PATCH /…/approve/:id`; `{ now: true }` = the president's «Publicar ya») and it's `published` once they all have; or it goes back to `draft` with a reason (`PATCH /…/reject/:id`).
- Super admins work through it in Admin › Pendientes. The header badge counts what's waiting, including unread Espacio abierto proposals.

**Sections** (`back-end/utils/sections.js`, `front-end/src/utils/sections.js`):

- The section list comes from the menu: the buttons of type "article category", plus Espacio abierto and Micro-perfiles.
- They're chosen with a dropdown (`components/common/SectionPicker.jsx` — the creator's step 3, a new project, a project's editor, Admin › Pendientes): «+ Añadir una sección…» lists every section not chosen yet with where it sits in the menu («Más › Distrito 02 › Micro-perfiles»); the chosen ones show underneath as chips with ✕ (2026-12-27; they were toggle chips).
- Each publication stores its *approved* sections and the sections it *requested* (JSON columns). A super admin settles the requests.

**Invited authors** (`back-end/controllers/user/author_invitation_controller.js`):

1. In «Autoras/es», a super admin adds a name and e-mail. The server creates a Google account without a password (or invites the existing reader account) and e-mails the invitation.
2. Until the person answers, super admins can write their profile and credit them. A super admin who is the only author and adds them publishes on their behalf.
3. On their first sign-in, the person sees the invitation (a modal and a bell item):
   - **Accept** → they become an editor.
   - **Decline** → they stay a reader, their profile is hidden, and what nobody else signs is signed «La Rabia».
   - Already made editor by a super admin → nothing to answer: on that first sign-in the invitation counts as accepted (its email says «sign in», not «accept»).
4. The invitation email (in Spanish and English, one after the other; HTML + plain text; replies go to `CONTACT_EMAIL`) records when it went out (`user.author_invite_email_sent_at`). The profile editor says when it was sent, or that it isn't recorded as sent, with «Enviar email». In «Autoras/es», super admins see the pending invitations not recorded as sent — also of people already made editors who haven't signed in yet — and send them all with one button (`GET /user/invite-author/unsent`, `POST /user/invite-author/send-unsent`).

**Galería** (`back-end/controllers/gallery/`, `front-end/src/components/gallery/`, migrations `027`, `028`, `030`):

- Tables: `gallery_exhibitions` (one per artist: title, statement), `gallery_pieces` (its obras: title, position; ≤ `PIECES_MAX` = 5), `gallery_works` (the illustrations — a "work" in the code and the API: `piece_id`, image in `uploads/gallery/` as WebP up to 4096 px a side (the `gallery` profile; `width_px` × `height_px` keep the original's size), title, `description_work` ≤ 300, `width_px` × `height_px` read from the file after its EXIF rotation, position within its obra, `status_work` pending → approved / rejected with a reason; ≤ `PIECE_WORKS_MAX` = 10 per obra). Super admins have no limits (`pieces_max` / `piece_works_max` come back null). At their first boot, the illustrations from before the obras became one obra each (the old `gallery_conversations` / `gallery_messages` were moved to the chat, migration `029`).
- Public: `GET /gallery` (exhibitions with at least one approved work) and `GET /gallery/exhibition/:id` (approved works only).
- Artists: `GET|PATCH /gallery/mine` (the exhibition with its obras and every illustration), obras at `POST /gallery/mine/pieces`, `PATCH /gallery/mine/pieces/order`, `PATCH|DELETE /gallery/mine/pieces/:id` (deleting takes its illustrations) and `PATCH /gallery/mine/pieces/:id/order` (its illustrations); illustrations at `POST /gallery/mine/works` (multipart: image ≤ 20 MB, `piece_id`, title, description), `PATCH /gallery/mine/works/:id` (title, description or image → back to review; `piece_id` moves it, which goes back to review too) and `DELETE /gallery/mine/works/:id`.
- Super admins: `GET /gallery/review` (the exhibitions waiting for review, each with all its illustrations and who has approved it), `POST /gallery/review/exhibitions/:id` {approve | reject, reason, now (the presidency)}, `GET /gallery/review/count` (those still waiting for you — the Admin badge); sending it to review: `POST /gallery/mine/submit` / `POST /gallery/for/:userId/submit` (`gallery_exhibitions.review_status_exhibition`: draft → pending → approved / rejected, `rejection_reason_exhibition`, `review_seen_exhibition` — migration 051); invitations at `POST /gallery/invite`, `GET /gallery/invitations`, `POST /gallery/invitations/:id/resend`, `POST /gallery/invitations/send-unsent` (bilingual email, send recorded in `user.artist_invite_email_sent_at`). The invited person answers with `GET /gallery/invitation` + `POST /gallery/invitation/respond`.
- Galleries prepared on someone's behalf (migrations `028`, `042`; `gallery_exhibitions.prepared_by`, `published_exhibition`, `offered_at`): `POST /gallery/invite` with `gallery: true`, or `POST /gallery/for/:userId` for an artist or someone invited, creates it hidden and sends nothing; the same routes under `/gallery/for/:userId` (`…/pieces…`, `…/works…`) run the artist's own handlers for that person (super admins only — a prepared gallery or any artist's own; their changes go through the review, `offer` only for a prepared one). `POST /gallery/for/:userId/publish { published }` shows or hides it; `POST /gallery/for/:userId/offer` (needs one illustration) sets `offered_at`, puts the invitation as pending and emails it. `POST /gallery/exhibitions/:id/publish` shows or hides any exhibition. Public (`isPublicExhibition`, models/gallery_models.js): approved by the review, published, with an approved illustration, and the artist's or prepared. While `prepared_by` is set the artist's `/gallery/mine…` answer 409 `gallery_preparing` / `gallery_offered`. Accepting an offered one sets `prepared_by` to NULL (it's theirs); declining deletes it and its images. Super admins also see a hidden or not yet approved exhibition (`published: false`, a preview with all its illustrations).
- `GET /gallery/feed` feeds the bell (the decision on the artist's exhibition; for super admins, the exhibitions waiting for them).

**Chat** (`back-end/controllers/chat/`, `models/chat_models.js`, `front-end/src/components/chat/` + `app_context/ChatContext.jsx`, migration `029`):

- Tables: `chat_conversations` — one per member ↔ author pair (`requester_id`, `host_id`), `origin` authors | gallery, `status` requested → active | declined, active → ended (asking again re-opens it), `changed_at` / `requester_seen_at` (the member's bell), each side's last read; times to the millisecond — and `chat_messages`. At their first boot the Galería's conversations were copied in as active ones.
- Who: requesters are socios/as with a live subscription (complimentary too) and super admins; hosts are visual artists and people with a published author profile.
- `GET /chat/mine` (the person's conversations with what the bell needs: requests to answer, `unseen_change`, `unread`), `POST /chat/seen {ids?}`, `POST /chat/request {host_id, origin}` (≤ 20 an hour), `POST /chat/conversations/:id/respond {accept|decline}` and `/end` (the host only), `GET /chat/conversations/:id` (marks it read and seen), `POST /chat/conversations/:id/messages` (while active; ≤ 2,000 characters, ≤ 60 an hour).

**Espacio abierto proposals** (`back-end/controllers/open_space/`, `front-end/src/components/openmic/`):

- `POST /open-space/proposals` (multipart), for anyone signed in. It takes a title, the kind of text, a short explanation (≤ 600 characters) and the text: pasted (≤ 50,000 characters), as a file (PDF, DOC, DOCX, ODT, TXT or RTF, ≤ 5 MB), or both.
- At most 5 proposals per person in 24 hours. Each one e-mails the team (`CONTACT_EMAIL`).
- The files are stored in `uploads/proposals/` under random names and are **not public**. `index.js` answers 404 for that folder before the static route. The sender and super admins download a file through `GET /open-space/proposals/:id/file`.
- Status: `new` → `read` (when a super admin opens it in Admin › Propuestas) → `accepted` / `declined`. The sender sees it in the section and can withdraw the proposal.

**Content in other languages** (`back-end/utils/translations.js`, `front-end/src/utils/contentLang.js`):

- The creator's first step starts with «¿En qué idioma escribes?» (2026-12-28, migration 053): Spanish (the default), English or Basque is the **original's** language — `lang_article` (its blocks follow it), `lang_project` — and the usual columns hold it. Changing it later loses nothing (`changeOriginal`, `utils/contentLang.js`): a version in the new language becomes the original and the old original a version; with none, what's written simply counts as being in that language. Versions in the other two languages live in JSON columns: `translations_article` (title, subtitle, excerpt), `translations_block` (text, caption, alt text) and `translations_project` (title, subtitle, description).
- In the creator, the «Idioma en el que escribes» switch selects which version is being written.
- Readers get the version of their language, or the original when there is none.

**Soundscapes** (`front-end/src/paisaje/`):

- The engine is by Cristian Vergara and **must not be modified**; magazine code goes in `integration/`.
- Images are processed in the browser. The server only stores the drawing and normalises the audio with ffmpeg.
- All magazine audio, comics included, goes through this pipeline (any size, stored as AAC).

**Old JS chunks:** each front-end build renames its chunks. nginx serves `/assets/` from the current build and falls back to a volume that keeps previous builds for 30 days, so tabs opened before a deploy keep working.

## Languages (i18n)

The interface is fully translated into **es / en / eu**. There are three layers:

1. **Interface:**
   - Every visible string goes through `t('key', 'default in Spanish')`. The keys live in `front-end/src/i18n/locales/{es,en,eu}.json` (flat dotted keys; plurals use `_one` / `_other`).
   - Contexts and utilities use `i18n.t` from `src/i18n/config`.
   - The menu labels are stored with `es` / `en` / `eu` and are edited in Admin › Navegación.
   - The page's `lang` and the browser tab's title (`app.title`) follow the language (`src/i18n/config.js`).
2. **Server messages:**
   - The front-end sends the header language as `Accept-Language`.
   - `back-end/i18n/translateResponses.js` translates the `error`, `success` and `message` strings of every JSON answer, using `back-end/i18n/messages.js`.
   - The code keeps writing messages in Spanish. A new message needs an entry there (exact text, or a pattern when it carries values).
   - Send one message, not several joined with commas (it wouldn't match), and never compare a message's text in the front (it arrives translated). A message nested inside `data` isn't translated by the middleware: translate it where it's built (`translateMessage(text, requestLang(req))`, as the audio status does). Labels the server builds for the interface go as a key plus values for the front to say (`label_key` + `title` in a project's files).
3. **Content:** the versions of articles and projects described above.

**Dates** go through `front-end/src/utils/locale.js` (`localDate`). Chrome has no Basque dates (its `Intl` falls back to Spanish), so Basque is formatted by hand there («2026ko urriaren 19a»).

**Not translated:** the soundscape engine's own interface texts — its image converters' controls, which only creators see (the engine is kept as delivered) —, the magazine's own content in the database (name, slogan, author bios) and the e-mails (in Spanish; the invitations in Spanish and English).

## Local development

```bash
# 1. Dependencies (once)
npm install                      # repo root: drives the back-end
cd front-end && npm install

# 2. MySQL (Docker is easiest)
docker compose up -d db

# 3. Back-end (repo root): nodemon on back-end/index.js
npm run dev

# 4. Front-end: Vite on localhost:5174, proxying API paths to VITE_API_URL (default localhost:3000)
cd front-end && npm run dev
```

- The back-end needs `ffmpeg` installed to process audio.
- Without the `EMAIL_*` variables, no e-mails are sent. The rest works.

## Tests

- `cd front-end && npm test` runs the soundscape engine's test suite (Vitest, 277 tests). They must stay green.
- The other features were tested end to end with Puppeteer against a throwaway MySQL. Those scripts aren't part of the repository.

## Deployment

Production runs on a VPS: **https://larabiamag.com** (+ `www.`) and **https://api.larabiamag.com**.

- The site sits behind an external nginx-proxy with its Let's Encrypt companion, on the shared `nginx-proxy` Docker network.
- Routing and certificates come from `VIRTUAL_HOST` / `LETSENCRYPT_HOST` on each service, set from `.env`.

### First-time bring-up

1. Clone the repository on the VPS (e.g. `~/larabia`).
2. Copy `.env.example` to `.env` and fill it in. The defaults point at `larabiamag.com` / `api.larabiamag.com`. Set `SESSION_SECRET` (`openssl rand -hex 32`).
3. Start it: `docker compose up -d --build`. The first database boot runs `back-end/migrations/001_init_schema.sql`.
4. Watch the certificates being issued: `docker logs -f nginx-proxy-le | grep larabiamag`.
5. Check `https://larabiamag.com` and `https://api.larabiamag.com/health`.

### Routine deploy

```bash
cd ~/larabia && git pull origin main \
  && docker compose build --no-cache back-end front-end \
  && docker compose up -d back-end front-end \
  && docker image prune -f && docker builder prune -f
```

- **Rebuild only what changed.** `VITE_API_URL` and `VITE_GOOGLE_CLIENT_ID` are baked into the front-end at build time.
- **`transcriber`** only when `transcriber/` changes: its image is ~3 GB and downloads the models while it's built.
- **Prune after every build:** each `--no-cache` build leaves the old image behind (~1.4 GB for the back-end).
- **Back up the database before a deploy that changes the schema:**
  ```bash
  docker exec larabia_db sh -c 'mysqldump --single-transaction -uroot -p"$MYSQL_ROOT_PASSWORD" "$MYSQL_DATABASE"' \
    | gzip > ~/larabia-backups/db-$(date +%F).sql.gz
  ```

### Upload sizes

The API's upload limits live in the proxy, outside the repository: `deploy/nginx-proxy/api.larabiamag.com` is the copy to put in nginx-proxy's `vhost.d` (it's included in the API's server block). 60 MB per request (the biggest uploads are 50 MB images — nginx keeps a request on its disk until it's whole, so without a cap anyone could fill the disk); `/paisaje/` without a limit and with `proxy_request_buffering off`, so an audio of hours goes straight to the API, which refuses anyone outside the team before reading anything. Node allows 4 hours per request (`server.requestTimeout` in `back-end/index.js`) for those. Every other site on the proxy keeps the global 20 MB (`conf.d/upload_size.conf`).

```bash
docker cp deploy/nginx-proxy/api.larabiamag.com nginx-proxy:/etc/nginx/vhost.d/api.larabiamag.com
docker exec nginx-proxy nginx -t && docker exec nginx-proxy nginx -s reload
```

### Server security

Set up in the security review (2026-12-20); it lives on the VPS, not in the repository.

- **SSH takes keys only:** `/etc/ssh/sshd_config.d/00-larabia-hardening.conf` — `PasswordAuthentication no`, `KbdInteractiveAuthentication no`, `PermitRootLogin no` (the `00-` matters: `50-cloud-init.conf` turns passwords back on, and sshd keeps the first value it reads). There were ~35,000 failed password attempts a week. To let someone in, add their public key to `~ubuntu/.ssh/authorized_keys`.
- **Firewall (ufw):** incoming closed except 22, 80 and 443. Docker-published ports skip ufw (Docker writes its own rules), so a container must never publish a port that shouldn't be public — today only nginx-proxy publishes 80 and 443. Before changing it, schedule a way back: `sudo systemd-run --on-active=300 --unit=ufw-revert ufw disable` (and `sudo systemctl stop ufw-revert.timer` once a new SSH connection works).
- **fail2ban** (sshd jail, `/etc/fail2ban/jail.d/larabia.local`): 5 failures in 10 minutes → 1 hour out, doubling each time the same address comes back (a week at most). `sudo fail2ban-client status sshd`; to let an address back in, `sudo fail2ban-client set sshd unbanip <ip>`.

### Backups

- **On the VPS, every night** (cron of `ubuntu`, 03:30 UTC): `deploy/backup/larabia-backup.sh` dumps the database to `~/larabia-backups/daily/db-<date>.sql.gz` (14 days kept; a dump that didn't complete is refused and logged in `~/larabia-backups/backup.log`).
  ```
  30 3 * * * $HOME/larabia/deploy/backup/larabia-backup.sh >> $HOME/larabia-backups/backup.log 2>&1
  ```
- **Off the VPS, once a day:** a computer of the team runs `deploy/backup/pull-backups.sh` (a systemd user timer; if the computer was off, as soon as it's on; offline, again every 30 minutes). Over SSH it brings the dumps (kept 90 days) and a mirror of `back-end/uploads` and `back-end/assets`, keeping per day what changed or was deleted (90 days) — only what's new travels. If the newest dump is over 2 days old it warns on the desktop. It holds personal data and private files: only on a computer the person alone uses. Install:
  ```bash
  install -Dm755 deploy/backup/pull-backups.sh ~/.local/bin/larabia-pull-backups
  install -Dm644 deploy/backup/larabia-pull-backups.{service,timer} -t ~/.config/systemd/user/
  systemctl --user daemon-reload && systemctl --user enable --now larabia-pull-backups.timer
  ```
  Logs: `journalctl --user -u larabia-pull-backups`. The copies land in `~/larabia-backups` (`LARABIA_LOCAL_BACKUPS`).
- **Not copied:** `.env` (secrets) — keep it in a password manager.
- **Restoring the database:** `gunzip -c db-<date>.sql.gz | docker exec -i larabia_db sh -c 'mysql --default-character-set=utf8mb4 -uroot -p"$MYSQL_ROOT_PASSWORD" "$MYSQL_DATABASE"'`; the files: `rsync -a files/uploads files/assets ubuntu@<vps>:larabia/back-end/`.

### First super admin

Put your e-mail in `SUPER_ADMIN_EMAILS` before signing in for the first time. It is promoted automatically on every sign-in.

### Changing the domain

1. Point the DNS **A** records (`newdomain.com`, `www.newdomain.com`, `api.newdomain.com`) at the VPS.
2. Edit `FRONT_VIRTUAL_HOST`, `API_VIRTUAL_HOST`, `FRONTEND_URL` and `VITE_API_URL` in `.env`.
3. Rebuild with `docker compose build --no-cache front-end && docker compose up -d`.
4. Add the new origins to the Google OAuth client ("Authorized JavaScript origins").

The CORS origins derive from `FRONTEND_URL`, which adds the `www.` variant.

## Database and migrations

The schema is in `back-end/migrations/` ([README](back-end/migrations/README.md) · [ES](back-end/migrations/README.es.md)).

- `001` creates everything on an empty database. The numbered files after it are incremental.
- Since `012`, the back-end also adds its newer columns at boot when they're missing (`back-end/index.js`), so a deploy doesn't depend on applying them by hand.
- Several tables are created at boot with `sync()` if missing (engagement, subscriptions, workshop blocks and invitations).

## Conventions

- **Every visible string in the three languages, in the same change** (interface keys; `messages.js` for server messages).
- **Capitals only on real buttons.** Badges, notifications and clickable text keep their case (`text-transform: none`).
- **One border width:** every border is `var(--border-w)` (1px, the header bar's; `index.css`). Only loading spinners, a CSS arrow and the comic / paisaje play buttons (copies of the engine's) keep their own.
- **Mobile first:** check every screen at 390 px wide as well as on desktop.
- **Soundscape engine:** don't touch `src/paisaje/converter`, `styles`, `wizard` or the player logic; magazine code goes in `integration/`.
- **Authenticated requests** pass `headers: { 'x-user-id': currentUser.id_user }` explicitly (axios adds it by itself on writes, and the session token on every request).

## Credits

- **Paisaje sonoro** (the soundscape engine): **Cristian Vergara**, 2026. It's integrated with his permission ([origin](https://github.com/zuriai-org/paisaje-sonoro-public)).
- Maps © OpenStreetMap contributors.
- **Podcasts**: player with [wavesurfer.js](https://wavesurfer.xyz) (BSD-3-Clause); transcripts with [faster-whisper](https://github.com/SYSTRAN/faster-whisper) (MIT, SYSTRAN) and OpenAI's Whisper medium (MIT), in Basque as taught by Xabier de Zuazo with Common Voice and converted by [Itzune](https://huggingface.co/itzune).
- **Translator models** (Apache-2.0): Opus-MT, by the Language Technology Research Group of the University of Helsinki (Spanish ↔ English), and the HiTZ Center & IXA group of the University of the Basque Country UPV/EHU (Spanish ↔ Basque).

## License

ISC — see [LICENSE](LICENSE) (to be added).
