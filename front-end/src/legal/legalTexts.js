// front-end/src/legal/legalTexts.js
//
// The four legal pages in Spanish, English and Basque: Aviso legal (LSSI-CE),
// Política de privacidad (GDPR / LOPDGDD), Condiciones de la cuota de
// socia/o and Condiciones de los talleres (paid places: no refund if they
// can't come; a refund if La Rabia cancels or changes the date — the
// association's decisions, 2026-12-20; back-end workshop_refunds.js). Shown by components/legal/LegalPage.jsx; {name}, {nif}, {address},
// {email} (the magazine: fees, workshops), {legalEmail} (legal matters and
// personal data), {registry}, {site}, {fee}, {hosting} come from legalEntity.js.
//
// Each document: { title, intro?, sections: [{ h, p?: [...], ul?: [...] }] }.
// A list item or paragraph written as { text, needs: 'registry' } only shows
// when that field of LEGAL_ENTITY is filled in.
//
// Drafted for the association to review (2026-12-11); the Spanish version
// prevails. Change the texts together in the three languages.

export const LEGAL_TEXTS = {
  es: {
    prevails: 'Este texto existe en castellano, inglés y euskera; en caso de duda, prevalece la versión en castellano.',
    aviso: {
      title: 'Aviso legal',
      sections: [
        {
          h: 'Quién está detrás de este sitio',
          p: ['En cumplimiento del artículo 10 de la Ley 34/2002, de servicios de la sociedad de la información y de comercio electrónico (LSSI-CE), estos son los datos de quien gestiona {site}:'],
          ul: [
            'Titular: {name}, asociación sin ánimo de lucro.',
            'NIF: {nif}{nifNote}.',
            'Domicilio social: {address}.',
            'Correo electrónico: {email}. Para cuestiones legales: {legalEmail}.',
            { text: 'Inscripción: {registry}.', needs: 'registry' }
          ]
        },
        {
          h: 'Para qué sirve',
          p: ['{site} es la web de La Rabia, la revista comunitaria que edita la asociación. En ella se pueden leer las publicaciones de la revista, participar en ella (comentarios, propuestas, convocatorias, talleres) y hacerse socia/o de la asociación.']
        },
        {
          h: 'Condiciones de uso',
          p: [
            'Leer la revista es libre y gratuito. Para participar hace falta una cuenta, que se crea entrando con una cuenta de Google.',
            'Quien usa el sitio se compromete a hacerlo de forma lícita y respetuosa: no publicar contenidos ilegales, ofensivos, discriminatorios o que vulneren derechos de otras personas, ni intentar dañar el sitio o acceder a lo que no le corresponde. La asociación puede retirar contenidos y suspender cuentas que incumplan estas condiciones.'
          ]
        },
        {
          h: 'Propiedad intelectual',
          p: [
            'Los textos, imágenes, sonidos, vídeos y demás obras publicadas pertenecen a sus autoras y autores, que conservan sus derechos y las publican en La Rabia con su permiso. El nombre, los logotipos y el diseño de La Rabia pertenecen a la asociación.',
            'No se permite reproducir, distribuir ni transformar estos contenidos sin el permiso de quien tenga sus derechos, salvo en los usos que permite la ley (como la cita). Compartir enlaces a la revista está permitido y es bienvenido.'
          ]
        },
        {
          h: 'Lo que envías o publicas',
          p: ['Cuando publicas o envías algo (un comentario, una propuesta, un trabajo para una convocatoria…) declaras que tienes derecho a hacerlo y que no vulnera derechos de otras personas, y autorizas a la asociación a mostrarlo en la revista mientras esté publicado. Puedes pedir que lo retiremos en cualquier momento.']
        },
        {
          h: 'Responsabilidad',
          p: [
            'La asociación procura que la información sea correcta y que el sitio funcione bien, pero no puede garantizar que no haya errores ni interrupciones. Las opiniones de cada publicación son de quien la firma.',
            'Los enlaces a otros sitios se ofrecen como referencia: la asociación no responde de sus contenidos.'
          ]
        },
        {
          h: 'Ley aplicable',
          p: ['Este sitio se rige por la legislación española. Si eres consumidora o consumidor, son competentes los juzgados de tu domicilio; en los demás casos, los de Bilbao.']
        }
      ]
    },
    privacidad: {
      title: 'Política de privacidad',
      intro: 'Te contamos qué datos tratamos, para qué y cuáles son tus derechos, según el Reglamento General de Protección de Datos (RGPD) y la Ley Orgánica 3/2018 (LOPDGDD).',
      sections: [
        {
          h: 'Responsable',
          p: ['{name}, NIF {nif}, con domicilio en {address}. Para cualquier cuestión sobre tus datos: {legalEmail}.']
        },
        {
          h: 'Qué datos tratamos y para qué',
          ul: [
            'Tu cuenta: al entrar con Google recibimos tu nombre, tu email, tu foto de Google y un identificador de Google. Los usamos para crear y mantener tu cuenta, reconocerte cuando entras y mostrar tu nombre y foto donde participas. También guardamos el idioma en que usas la web, para escribirte en él.',
            'Lo que publicas o envías: publicaciones, perfil de autora/or, comentarios, «me gusta», propuestas (Espacio abierto, Propón una actividad), trabajos para convocatorias y sus archivos, votos, mensajes de las charlas y avisos de error. Para publicarlo, revisarlo y gestionarlo.',
            'Talleres: reservas, invitaciones y peticiones de plaza, para gestionar las plazas. Quien imparte el taller ve el nombre de quienes participan. Si pagas una plaza, guardamos el importe, las fechas, el estado del pago (y de su devolución, si la hay) y sus identificadores en Stripe, nunca los datos de tu tarjeta.',
            'Cuota de socia/o: el pago se hace en la página de Stripe y nosotros no vemos ni guardamos los datos de tu tarjeta. Guardamos tu identificador de cliente y de cuota en Stripe, el estado de tu cuota y sus fechas, para gestionar tu condición de socia/o y cumplir las obligaciones contables.',
            'Recomendaciones (newsletter): tu email, para enviártelas. Las cuentas nuevas quedan apuntadas al crearse (lo avisamos al entrar) y puedes darte de baja con un clic desde cualquier correo o desde «Recomendaciones».',
            'Formulario de contacto: lo que nos escribes, para responderte.',
            'Datos técnicos: los registros del servidor (dirección IP, fecha, página pedida), para la seguridad y el buen funcionamiento del sitio.'
          ]
        },
        {
          h: 'Por qué podemos tratarlos',
          ul: [
            'Porque nos pides un servicio: tu cuenta, publicar, participar en talleres y convocatorias, hacerte socia/o (artículo 6.1.b del RGPD).',
            'Por interés legítimo: enviar las recomendaciones de la revista a quienes tienen cuenta y proteger el sitio (artículo 6.1.f). Puedes oponerte cuando quieras.',
            'Por obligación legal: conservar los datos de las cuotas y de los pagos que exigen las normas contables y fiscales (artículo 6.1.c).'
          ]
        },
        {
          h: 'Quién más los trata',
          p: ['No vendemos tus datos ni los cedemos con fines publicitarios. Para que el sitio funcione usamos estos proveedores, que los tratan por cuenta nuestra o al prestarte su servicio:'],
          ul: [
            'Google: el inicio de sesión con Google, el envío de correos y las tipografías de la web (Google Fonts).',
            'Stripe Payments Europe Ltd. (Irlanda): el cobro de las cuotas y de las plazas de los talleres.',
            '{hosting}: el servidor donde se aloja el sitio.',
            'OpenStreetMap: los mapas de los talleres (tu navegador pide los mapas a sus servidores).',
            'Las plataformas de vídeo y audio cuyo contenido incrustamos en algunas publicaciones (como YouTube o Vimeo), cuando lo reproduces.'
          ]
        },
        {
          h: 'Transferencias fuera de Europa',
          p: ['Algunos de estos proveedores pueden tratar datos fuera del Espacio Económico Europeo (por ejemplo, en Estados Unidos). Lo hacen con las garantías que prevé el RGPD, como el Marco de Privacidad de Datos UE-EE. UU. o las cláusulas contractuales tipo de la Comisión Europea.']
        },
        {
          h: 'Cuánto tiempo los guardamos',
          p: ['Mientras mantengas tu cuenta. Si pides borrarla, eliminamos tus datos, salvo los que la ley nos obliga a conservar (por ejemplo, los de las cuotas y los pagos, durante los plazos de la normativa contable y fiscal, hasta seis años). Lo que has publicado sigue publicado hasta que pidas retirarlo. Los registros del servidor se borran pasado un tiempo limitado.']
        },
        {
          h: 'Lo que guarda tu navegador',
          p: ['No usamos cookies de publicidad ni de analítica. La web guarda en tu navegador (almacenamiento local) tu sesión y algunas preferencias, como el idioma o por dónde ibas leyendo: son imprescindibles para que funcione. Google, al usar su botón de inicio de sesión, y Stripe, en su página de pago, pueden usar sus propias cookies según sus políticas.']
        },
        {
          h: 'Tus derechos',
          p: [
            'Puedes pedir acceder a tus datos, corregirlos, borrarlos, oponerte a su tratamiento, limitarlo o llevártelos (portabilidad), y retirar tu consentimiento cuando quieras, escribiendo a {legalEmail}.',
            'Si crees que no hemos tratado bien tus datos, puedes reclamar ante la Agencia Española de Protección de Datos (www.aepd.es).'
          ]
        },
        {
          h: 'Edad',
          p: ['Para tener una cuenta hay que tener al menos 14 años. Para hacerse socia/o y pagar la cuota, 18 años, o contar con el permiso de tu madre, padre o tutor.']
        },
        {
          h: 'Cambios',
          p: ['Si cambiamos esta política, lo avisaremos en la web y, si el cambio es importante, por correo.']
        }
      ]
    },
    cuota: {
      title: 'Condiciones de la cuota de socia/o',
      intro: '{name} (NIF {nif}) es una asociación sin ánimo de lucro que edita la revista La Rabia. Hacerte socia/o es apoyarla con una cuota mensual. Tu relación con la asociación como socia/o se rige también por sus estatutos.',
      sections: [
        {
          h: 'Niveles y precio',
          p: ['Hay tres niveles de cuota, que se pagan cada mes: {fee}. El nivel decide a cuántos talleres puedes apuntarte cada mes sin pagar la plaza:'],
          ul: [
            '3 € al mes: 2 talleres al mes.',
            '5 € al mes: 5 talleres al mes.',
            '10 € al mes: todos los talleres.'
          ]
        },
        {
          h: 'Cobro',
          p: [
            'Se cobra al hacerte socia/o y después cada mes, el mismo día, con la tarjeta u otro medio de pago que elijas en la página segura de Stripe. Stripe te envía por correo el recibo de cada cobro.',
            'Nosotros no vemos ni guardamos los datos de tu tarjeta.'
          ]
        },
        {
          h: 'Cómo se cuentan los talleres',
          ul: [
            'Por el mes en que se celebra cada taller, no por cuándo lo reservas: con la cuota de 3 € puedes ir a 2 talleres en enero y a otros 2 en febrero, aunque los reserves todos a la vez.',
            'Cuentan todas tus reservas de talleres, también las de los gratuitos. Los talleres gratuitos nunca se te cierran: están abiertos a cualquiera con cuenta.',
            'No cuentan las plazas que pagas aparte, y si cancelas una reserva, su hueco queda libre.',
            'Cuando has usado los talleres de tu nivel en un mes, puedes pagar la plaza de otro taller para socias/os, como quien no es socia/o, o subir de nivel.'
          ]
        },
        {
          h: 'Cambiar de nivel',
          p: ['Puedes cambiar de nivel cuando quieras desde tu perfil, en «Gestionar mi cuota». El cambio vale desde ese momento, y Stripe ajusta la diferencia, en proporción a los días que quedan, en el siguiente cobro.']
        },
        {
          h: 'Qué incluye',
          ul: [
            'Reservar plaza sin pagarla en los talleres, según tu nivel, mientras queden plazas.',
            'Pedir una charla con las autoras/es y artistas de la revista.',
            'La insignia de socia/o en tu perfil.',
            'Y, sobre todo, que La Rabia siga existiendo.'
          ]
        },
        {
          h: 'Requisitos',
          p: ['Tener una cuenta en la revista (se crea entrando con Google) y ser mayor de edad o contar con el permiso de tu madre, padre o tutor.']
        },
        {
          h: 'Baja, sin permanencia',
          p: ['Te das de baja cuando quieras desde tu perfil, en «Gestionar mi cuota». La baja se hace efectiva al terminar el mes ya pagado: hasta entonces sigues siendo socia/o y no se te vuelve a cobrar.']
        },
        {
          h: 'Devoluciones',
          p: ['Si te has hecho socia/o por error, puedes pedir que te devolvamos la primera cuota en los 14 días siguientes, escribiendo a {email}. Las cuotas de meses ya empezados no se devuelven, salvo que se hayan cobrado por error.']
        },
        {
          h: 'Si un cobro falla',
          p: ['Stripe lo intentará de nuevo durante unos días. Si no se puede cobrar, la cuota se cancela y dejas de ser socia/o; puedes volver a hacerte socia/o cuando quieras.']
        },
        {
          h: 'Cambios en la cuota',
          p: ['Si cambia el importe o lo que incluye tu nivel, te lo diremos por correo al menos 30 días antes. Si no estás de acuerdo, puedes cambiar de nivel o darte de baja antes de que se aplique.']
        },
        {
          h: 'Socias/os de cortesía',
          p: ['La asociación puede dar la condición de socia/o sin cuota a personas que colaboran con ella. Tienen las mismas ventajas, y pueden ir a todos los talleres.']
        },
        {
          h: 'Contacto',
          p: ['Para cualquier duda sobre tu cuota: {email}.']
        }
      ]
    },
    talleres: {
      title: 'Condiciones de los talleres',
      intro: '{name} (NIF {nif}) organiza los talleres de La Rabia. Estas condiciones se aplican cuando reservas una plaza y, sobre todo, cuando la pagas.',
      sections: [
        {
          h: 'Quién puede reservar',
          ul: [
            'En los talleres gratuitos, cualquier persona con cuenta en la revista (se crea entrando con Google).',
            'En los talleres para socias/os, las socias/os de La Rabia reservan sin pagar los talleres que incluye su nivel de cuota cada mes (2, 5 o todos; ver las condiciones de la cuota). Pasado ese número, o sin ser socia/o, se reserva pagando el precio de la plaza, si el taller lo tiene.',
            'En los talleres infantiles reserva una persona adulta, que se hace responsable de la niña o el niño.'
          ]
        },
        {
          h: 'Precio y pago',
          p: [
            'El precio que ves en el taller es el precio final de la plaza, sin gastos añadidos. Se paga con tarjeta u otro medio en la página segura de Stripe; nosotros no vemos ni guardamos los datos de tu tarjeta.',
            'Mientras pagas, tu plaza queda guardada durante 30 minutos. La reserva queda hecha cuando se completa el pago, y Stripe te envía el recibo por correo.'
          ]
        },
        {
          h: 'Si no puedes venir',
          p: [
            'Cada taller tiene una fecha fija. Por eso, como prevé la ley para las actividades de ocio con fecha concreta (artículo 103.l de la Ley General para la Defensa de los Consumidores y Usuarios), no hay derecho de desistimiento: si no puedes venir, lo que pagaste no se devuelve.',
            'Puedes liberar tu plaza desde la página del taller («Liberar mi plaza») para que la aproveche otra persona. Si después quieres volver, tendrás que reservar y pagar de nuevo.',
            'Si reservaste sin pagar (socias/os o talleres gratuitos), puedes cancelar tu reserva cuando quieras desde la página del taller. Hazlo cuanto antes, para que otra persona pueda ocupar tu plaza.'
          ]
        },
        {
          h: 'Si La Rabia cancela el taller o cambia su fecha',
          ul: [
            'Si cancelamos el taller, te devolvemos todo lo que pagaste, sin que tengas que pedirlo.',
            'Si cambiamos la fecha o la hora, te avisamos por correo. Tu plaza sigue reservada para la nueva fecha; si no te viene bien, puedes cancelarla desde la página del taller hasta que empiece y te devolvemos todo lo que pagaste.',
            'Si la organización del taller cancela tu plaza, también te devolvemos lo que pagaste.',
            'Las devoluciones van a la tarjeta o el medio con que pagaste y suelen llegar en 5–10 días. Te avisamos por correo cuando las hacemos.',
            'Si reservaste sin pagar, también te avisamos por correo si cancelamos el taller o cambiamos su fecha.'
          ]
        },
        {
          h: 'Durante el taller',
          p: ['Lo que incluye cada taller (lugar, fecha, duración, materiales) se indica en su página. Te pedimos puntualidad y respeto hacia las demás personas y hacia quien imparte el taller.']
        },
        {
          h: 'Contacto',
          p: ['Para cualquier duda sobre tu plaza o un pago: {email}.']
        }
      ]
    }
  },

  en: {
    prevails: 'This text exists in Spanish, English and Basque; if in doubt, the Spanish version prevails.',
    aviso: {
      title: 'Legal notice',
      sections: [
        {
          h: 'Who is behind this site',
          p: ['As required by article 10 of Spain’s Law 34/2002 on information society services and electronic commerce (LSSI-CE), these are the details of who runs {site}:'],
          ul: [
            'Owner: {name}, a non-profit association.',
            'Tax ID (NIF): {nif}{nifNote}.',
            'Registered address: {address}.',
            'E-mail: {email}. For legal matters: {legalEmail}.',
            { text: 'Registration: {registry}.', needs: 'registry' }
          ]
        },
        {
          h: 'What it is for',
          p: ['{site} is the website of La Rabia, the community magazine published by the association. Here you can read the magazine, take part in it (comments, proposals, open calls, workshops) and become a member of the association.']
        },
        {
          h: 'Terms of use',
          p: [
            'Reading the magazine is free. Taking part needs an account, made by signing in with a Google account.',
            'Whoever uses the site agrees to do so lawfully and respectfully: not to publish illegal, offensive or discriminatory content or content that infringes other people’s rights, and not to try to harm the site or reach what isn’t theirs. The association may remove content and suspend accounts that break these terms.'
          ]
        },
        {
          h: 'Intellectual property',
          p: [
            'The texts, images, sounds, videos and other works published belong to their authors, who keep their rights and publish them in La Rabia with their permission. La Rabia’s name, logos and design belong to the association.',
            'This content may not be reproduced, distributed or transformed without the permission of whoever holds its rights, except for the uses the law allows (such as quotation). Sharing links to the magazine is allowed and welcome.'
          ]
        },
        {
          h: 'What you send or publish',
          p: ['When you publish or send something (a comment, a proposal, a work for an open call…) you state that you’re entitled to do so and that it doesn’t infringe anyone’s rights, and you allow the association to show it in the magazine while it’s published. You can ask us to remove it at any time.']
        },
        {
          h: 'Liability',
          p: [
            'The association tries to keep the information accurate and the site working, but can’t guarantee there will be no errors or interruptions. The opinions in each publication are those of whoever signs it.',
            'Links to other sites are offered as a reference: the association isn’t responsible for their content.'
          ]
        },
        {
          h: 'Applicable law',
          p: ['This site is governed by Spanish law. If you are a consumer, the courts of your place of residence are competent; in any other case, those of Bilbao.']
        }
      ]
    },
    privacidad: {
      title: 'Privacy policy',
      intro: 'What data we process, why, and what your rights are, under the General Data Protection Regulation (GDPR) and Spain’s Organic Law 3/2018 (LOPDGDD).',
      sections: [
        {
          h: 'Controller',
          p: ['{name}, tax ID {nif}, registered at {address}. For anything about your data: {legalEmail}.']
        },
        {
          h: 'What data we process and why',
          ul: [
            'Your account: when you sign in with Google we receive your name, e-mail, Google photo and a Google identifier. We use them to create and keep your account, recognise you when you sign in and show your name and photo where you take part. We also keep the language you use the site in, to write to you in it.',
            'What you publish or send: publications, author profile, comments, likes, proposals (Open space, Propose an activity), works for open calls and their files, votes, chat messages and problem reports. To publish, review and manage them.',
            'Workshops: bookings, invitations and requests for a place, to manage the places. Whoever runs a workshop sees the names of its participants. If you pay for a place, we keep the amount, the dates, the state of the payment (and of its refund, if any) and its Stripe identifiers — never your card details.',
            'Membership fee: payment happens on Stripe’s page and we never see or store your card details. We keep your Stripe customer and membership identifiers, the state of your membership and its dates, to manage your membership and meet our accounting obligations.',
            'Recommendations (newsletter): your e-mail, to send them to you. New accounts are signed up when they’re created (we say so when you sign in) and you can unsubscribe with one click from any e-mail or from «Recomendaciones».',
            'Contact form: what you write to us, to answer you.',
            'Technical data: the server logs (IP address, date, page requested), for the site’s security and proper working.'
          ]
        },
        {
          h: 'Why we may process them',
          ul: [
            'Because you ask us for a service: your account, publishing, taking part in workshops and open calls, becoming a member (article 6.1.b GDPR).',
            'Legitimate interest: sending the magazine’s recommendations to account holders and protecting the site (article 6.1.f). You can object at any time.',
            'Legal obligation: keeping the records of membership fees and payments that accounting and tax rules require (article 6.1.c).'
          ]
        },
        {
          h: 'Who else processes them',
          p: ['We don’t sell your data or share it for advertising. To run the site we use these providers, who process it on our behalf or while providing their service to you:'],
          ul: [
            'Google: Google sign-in, sending e-mails and the site’s typefaces (Google Fonts).',
            'Stripe Payments Europe Ltd. (Ireland): collecting the membership fees and the workshop places.',
            '{hosting}: the server the site runs on.',
            'OpenStreetMap: the workshops’ maps (your browser asks their servers for the maps).',
            'The video and audio platforms whose content is embedded in some publications (such as YouTube or Vimeo), when you play it.'
          ]
        },
        {
          h: 'Transfers outside Europe',
          p: ['Some of these providers may process data outside the European Economic Area (for example, in the United States). They do so with the safeguards the GDPR provides for, such as the EU-US Data Privacy Framework or the European Commission’s standard contractual clauses.']
        },
        {
          h: 'How long we keep them',
          p: ['As long as you keep your account. If you ask us to delete it, we delete your data, except what the law obliges us to keep (for example, membership-fee and payment records, for the periods accounting and tax rules set, up to six years). What you have published stays published until you ask for it to be removed. Server logs are deleted after a limited time.']
        },
        {
          h: 'What your browser keeps',
          p: ['We don’t use advertising or analytics cookies. The site keeps your session and a few preferences in your browser (local storage), such as the language or where you were reading: they’re needed for it to work. Google, when you use its sign-in button, and Stripe, on its payment page, may use their own cookies under their own policies.']
        },
        {
          h: 'Your rights',
          p: [
            'You can ask to access your data, correct it, delete it, object to its processing, restrict it or take it with you (portability), and withdraw your consent at any time, by writing to {legalEmail}.',
            'If you think we haven’t handled your data properly, you can complain to the Spanish Data Protection Agency (www.aepd.es).'
          ]
        },
        {
          h: 'Age',
          p: ['You need to be at least 14 to have an account. To become a member and pay the fee, 18, or have your parent’s or guardian’s permission.']
        },
        {
          h: 'Changes',
          p: ['If we change this policy, we’ll say so on the site and, if the change is important, by e-mail.']
        }
      ]
    },
    cuota: {
      title: 'Membership fee conditions',
      intro: '{name} (tax ID {nif}) is a non-profit association that publishes the magazine La Rabia. Becoming a member means supporting it with a monthly fee. Your relationship with the association as a member is also governed by its statutes.',
      sections: [
        {
          h: 'Levels and price',
          p: ['There are three membership levels, paid every month: {fee}. The level sets how many workshops you can join each month without paying for the place:'],
          ul: [
            '€3 a month: 2 workshops a month.',
            '€5 a month: 5 workshops a month.',
            '€10 a month: all workshops.'
          ]
        },
        {
          h: 'Payment',
          p: [
            'It’s charged when you become a member and then every month on the same day, with the card or other payment method you choose on Stripe’s secure page. Stripe e-mails you a receipt for each payment.',
            'We never see or store your card details.'
          ]
        },
        {
          h: 'How workshops are counted',
          ul: [
            'By the month each workshop takes place, not when you book it: with the €3 level you can go to 2 workshops in January and another 2 in February, even if you book them all at once.',
            'All your workshop bookings count, free ones too. Free workshops are never closed to you: they’re open to anyone with an account.',
            'Places you pay for separately don’t count, and if you cancel a booking, its slot is free again.',
            'Once you’ve used your level’s workshops for a month, you can pay for a place in another members’ workshop, like non-members do, or move up a level.'
          ]
        },
        {
          h: 'Changing level',
          p: ['You can change level whenever you like from your profile, in «Manage my membership». The change applies at once, and Stripe adjusts the difference, in proportion to the days left, on the next payment.']
        },
        {
          h: 'What it includes',
          ul: [
            'Booking a place in workshops without paying for it, according to your level, while places last.',
            'Asking the magazine’s authors and artists for a chat.',
            'The member badge on your profile.',
            'And above all, keeping La Rabia alive.'
          ]
        },
        {
          h: 'Requirements',
          p: ['An account in the magazine (made by signing in with Google), and being of age or having your parent’s or guardian’s permission.']
        },
        {
          h: 'Cancelling, no commitment',
          p: ['You can cancel whenever you like from your profile, in «Manage my membership». It takes effect at the end of the month already paid: until then you’re still a member and you won’t be charged again.']
        },
        {
          h: 'Refunds',
          p: ['If you became a member by mistake, you can ask us to refund your first fee within the following 14 days by writing to {email}. Fees for months already started aren’t refunded, unless they were charged by mistake.']
        },
        {
          h: 'If a payment fails',
          p: ['Stripe will try again for a few days. If it can’t be charged, the membership is cancelled and you’re no longer a member; you can become one again whenever you like.']
        },
        {
          h: 'Changes to the fee',
          p: ['If the amount or what your level includes changes, we’ll tell you by e-mail at least 30 days before. If you don’t agree, you can change level or cancel before it applies.']
        },
        {
          h: 'Complimentary members',
          p: ['The association can make people who collaborate with it members without a fee. They have the same benefits, and can go to all workshops.']
        },
        {
          h: 'Contact',
          p: ['For any question about your membership: {email}.']
        }
      ]
    },
    talleres: {
      title: 'Workshop conditions',
      intro: '{name} (NIF {nif}) runs La Rabia’s workshops. These conditions apply when you book a place and, above all, when you pay for it.',
      sections: [
        {
          h: 'Who can book',
          ul: [
            'Free workshops: anyone with an account in the magazine (made by signing in with Google).',
            'Workshops for members: La Rabia’s members book without paying the workshops their membership level includes each month (2, 5 or all; see the membership conditions). Beyond that number, or without being a member, you book by paying the price of the place, if the workshop has one.',
            'Children’s workshops are booked by an adult, who is responsible for the child.'
          ]
        },
        {
          h: 'Price and payment',
          p: [
            'The price shown on the workshop is the final price of the place, with no added charges. You pay by card or another method on Stripe’s secure page; we never see or keep your card details.',
            'While you pay, your place is held for 30 minutes. The booking is made once the payment is complete, and Stripe e-mails you the receipt.'
          ]
        },
        {
          h: 'If you can’t come',
          p: [
            'Each workshop has a fixed date. For that reason, as the law provides for leisure activities on a specific date (article 103.l of the Spanish General Law for the Defence of Consumers and Users), there is no right of withdrawal: if you can’t come, what you paid isn’t refunded.',
            'You can free your place from the workshop’s page («Free my place») so someone else can have it. If you want to come back later, you’ll have to book and pay again.',
            'If you booked without paying (members or free workshops), you can cancel your booking whenever you like from the workshop’s page. Please do it as soon as you can, so someone else can take your place.'
          ]
        },
        {
          h: 'If La Rabia cancels the workshop or changes its date',
          ul: [
            'If we cancel the workshop, we refund everything you paid, without you having to ask.',
            'If we change the date or time, we tell you by e-mail. Your place stays booked for the new date; if it doesn’t suit you, you can cancel it from the workshop’s page until it starts and we refund everything you paid.',
            'If the workshop’s organisers cancel your place, we also refund what you paid.',
            'Refunds go to the card or method you paid with and usually arrive in 5–10 days. We e-mail you when we make them.',
            'If you booked without paying, we also e-mail you if we cancel the workshop or change its date.'
          ]
        },
        {
          h: 'During the workshop',
          p: ['What each workshop includes (place, date, length, materials) is on its page. Please be on time and respectful to the other participants and to whoever runs the workshop.']
        },
        {
          h: 'Contact',
          p: ['For any question about your place or a payment: {email}.']
        }
      ]
    }
  },

  eu: {
    prevails: 'Testu hau gaztelaniaz, ingelesez eta euskaraz dago; zalantzarik izanez gero, gaztelaniazko bertsioa nagusituko da.',
    aviso: {
      title: 'Lege-oharra',
      sections: [
        {
          h: 'Nor dago gune honen atzean',
          p: ['Informazioaren gizartearen zerbitzuei eta merkataritza elektronikoari buruzko 34/2002 Legearen (LSSI-CE) 10. artikuluak agintzen duena betez, hauek dira {site} kudeatzen duenaren datuak:'],
          ul: [
            'Titularra: {name}, irabazi-asmorik gabeko elkartea.',
            'IFZ: {nif}{nifNote}.',
            'Egoitza soziala: {address}.',
            'Helbide elektronikoa: {email}. Lege-gaietarako: {legalEmail}.',
            { text: 'Inskripzioa: {registry}.', needs: 'registry' }
          ]
        },
        {
          h: 'Zertarako da',
          p: ['{site} La Rabiaren webgunea da, elkarteak argitaratzen duen auzo-aldizkariarena. Hemen aldizkariaren argitalpenak irakur daitezke, aldizkarian parte hartu (iruzkinak, proposamenak, deialdiak, tailerrak) eta elkarteko bazkide egin.']
        },
        {
          h: 'Erabilera-baldintzak',
          p: [
            'Aldizkaria irakurtzea librea eta doakoa da. Parte hartzeko kontu bat behar da, Google kontu batekin sartuta sortzen dena.',
            'Gunea erabiltzen duenak legez eta begirunez erabiltzeko konpromisoa hartzen du: legez kanpoko edukirik, iraingarririk edo diskriminatzailerik ez argitaratzea, ezta beste pertsonen eskubideak urratzen dituenik ere, eta gunea kaltetzen edo dagokiona ez dena eskuratzen ez saiatzea. Elkarteak baldintza hauek betetzen ez dituzten edukiak kendu eta kontuak eten ditzake.'
          ]
        },
        {
          h: 'Jabetza intelektuala',
          p: [
            'Argitaratutako testuak, irudiak, soinuak, bideoak eta gainerako lanak beren egileenak dira; haiek gordetzen dituzte eskubideak eta beren baimenarekin argitaratzen dituzte La Rabian. La Rabiaren izena, logotipoak eta diseinua elkartearenak dira.',
            'Ezin dira eduki hauek erreproduzitu, banatu edo eraldatu eskubideen jabearen baimenik gabe, legeak onartzen dituen erabileretan izan ezik (aipamena, adibidez). Aldizkarirako estekak partekatzea baimenduta dago, eta ongi etorria da.'
          ]
        },
        {
          h: 'Bidaltzen edo argitaratzen duzuna',
          p: ['Zerbait argitaratzen edo bidaltzen duzunean (iruzkin bat, proposamen bat, deialdi baterako lan bat…), hori egiteko eskubidea duzula eta beste inoren eskubiderik urratzen ez duela adierazten duzu, eta elkarteari baimena ematen diozu aldizkarian erakusteko argitaratuta dagoen bitartean. Edozein unetan eska dezakezu kentzeko.']
        },
        {
          h: 'Erantzukizuna',
          p: [
            'Elkarteak ahalegina egiten du informazioa zuzena izan dadin eta guneak ondo funtziona dezan, baina ezin du bermatu akatsik edo etenik ez dagoenik. Argitalpen bakoitzeko iritziak sinatzen duenarenak dira.',
            'Beste guneetarako estekak erreferentzia gisa eskaintzen dira: elkarteak ez du haien edukien gaineko erantzukizunik.'
          ]
        },
        {
          h: 'Lege aplikagarria',
          p: ['Gune hau Espainiako legeriak arautzen du. Kontsumitzailea bazara, zure bizilekuko epaitegiak dira eskudun; gainerako kasuetan, Bilbokoak.']
        }
      ]
    },
    privacidad: {
      title: 'Pribatutasun-politika',
      intro: 'Zer datu tratatzen ditugun, zertarako eta zein diren zure eskubideak, Datuak Babesteko Erregelamendu Orokorraren (DBEO) eta 3/2018 Lege Organikoaren (LOPDGDD) arabera.',
      sections: [
        {
          h: 'Arduraduna',
          p: ['{name}, IFZ {nif}, egoitza: {address}. Zure datuei buruzko edozertarako: {legalEmail}.']
        },
        {
          h: 'Zer datu tratatzen ditugun eta zertarako',
          ul: [
            'Zure kontua: Googlerekin sartzean zure izena, posta elektronikoa, Googleko argazkia eta Googleko identifikatzaile bat jasotzen ditugu. Zure kontua sortu eta mantentzeko, sartzean zu ezagutzeko eta parte hartzen duzun tokietan zure izena eta argazkia erakusteko erabiltzen ditugu. Weba erabiltzen duzun hizkuntza ere gordetzen dugu, hizkuntza horretan idazteko.',
            'Argitaratzen edo bidaltzen duzuna: argitalpenak, egile-profila, iruzkinak, «atsegin dut» markak, proposamenak (Espazio irekia, Proposatu jarduera bat), deialdietarako lanak eta haien fitxategiak, botoak, berriketa-mezuak eta akats-abisuak. Argitaratzeko, berrikusteko eta kudeatzeko.',
            'Tailerrak: erreserbak, gonbidapenak eta plaza-eskaerak, plazak kudeatzeko. Tailerra ematen duenak parte-hartzaileen izenak ikusten ditu. Plaza bat ordaintzen baduzu, zenbatekoa, datak, ordainketaren egoera (eta itzulketarena, baldin badago) eta Stripeko identifikatzaileak gordetzen ditugu; inoiz ez zure txartelaren datuak.',
            'Bazkide-kuota: ordainketa Striperen orrian egiten da, eta guk ez ditugu zure txartelaren datuak ikusten ezta gordetzen ere. Striperen bezero- eta kuota-identifikatzaileak, kuotaren egoera eta datak gordetzen ditugu, zure bazkide izaera kudeatzeko eta kontabilitate-betebeharrak betetzeko.',
            'Gomendioak (buletina): zure posta elektronikoa, bidaltzeko. Kontu berriak sortzean izena emanda geratzen dira (sartzean esaten dugu), eta klik batekin eman dezakezu baja edozein mezutatik edo «Recomendaciones» ataletik.',
            'Harremanetarako inprimakia: idazten diguzuna, erantzuteko.',
            'Datu teknikoak: zerbitzariaren erregistroak (IP helbidea, data, eskatutako orria), gunearen segurtasunerako eta funtzionamendu egokirako.'
          ]
        },
        {
          h: 'Zergatik trata ditzakegun',
          ul: [
            'Zerbitzu bat eskatzen diguzulako: zure kontua, argitaratzea, tailerretan eta deialdietan parte hartzea, bazkide egitea (DBEOren 6.1.b artikulua).',
            'Interes legitimoagatik: aldizkariaren gomendioak kontua dutenei bidaltzea eta gunea babestea (6.1.f artikulua). Nahi duzunean egin diezaiokezu aurka.',
            'Legezko betebeharragatik: kontabilitate- eta zerga-arauek eskatzen dituzten kuoten eta ordainketen datuak gordetzea (6.1.c artikulua).'
          ]
        },
        {
          h: 'Nork tratatzen dituen gainera',
          p: ['Ez ditugu zure datuak saltzen, ezta publizitaterako lagatzen ere. Guneak funtziona dezan hornitzaile hauek erabiltzen ditugu; gure kontura tratatzen dituzte datuak, edo zuri beren zerbitzua ematean:'],
          ul: [
            'Google: Googlerekin sartzea, mezuak bidaltzea eta webguneko letra-tipoak (Google Fonts).',
            'Stripe Payments Europe Ltd. (Irlanda): kuoten eta tailerretako plazen kobrantza.',
            '{hosting}: gunea ostatatzen duen zerbitzaria.',
            'OpenStreetMap: tailerren mapak (zure nabigatzaileak haien zerbitzariei eskatzen dizkie mapak).',
            'Argitalpen batzuetan txertatzen ditugun bideo- eta audio-plataformak (YouTube edo Vimeo, adibidez), haien edukia erreproduzitzen duzunean.'
          ]
        },
        {
          h: 'Europatik kanpoko transferentziak',
          p: ['Hornitzaile horietako batzuek Europako Esparru Ekonomikotik kanpo trata ditzakete datuak (Estatu Batuetan, adibidez). DBEOk aurreikusten dituen bermeekin egiten dute, hala nola EB-AEB Datuen Pribatutasun Esparruarekin edo Europako Batzordearen kontratu-klausula tipoekin.']
        },
        {
          h: 'Zenbat denboraz gordetzen ditugun',
          p: ['Zure kontua mantentzen duzun bitartean. Ezabatzeko eskatzen badiguzu, zure datuak ezabatzen ditugu, legeak gordetzera behartzen gaituenak izan ezik (adibidez, kuoten eta ordainketen datuak, kontabilitate- eta zerga-arauek ezarritako epeetan, sei urte arte). Argitaratu duzuna argitaratuta geratzen da kentzeko eskatu arte. Zerbitzariaren erregistroak denbora mugatu baten ondoren ezabatzen dira.']
        },
        {
          h: 'Zure nabigatzaileak gordetzen duena',
          p: ['Ez dugu publizitate- edo analitika-cookierik erabiltzen. Webguneak zure saioa eta hobespen batzuk gordetzen ditu zure nabigatzailean (tokiko biltegian), hala nola hizkuntza edo non zinen irakurtzen: ezinbestekoak dira funtziona dezan. Googlek, haren saio-hasierako botoia erabiltzean, eta Stripek, haren ordainketa-orrian, beren cookieak erabil ditzakete, beren politiken arabera.']
        },
        {
          h: 'Zure eskubideak',
          p: [
            'Zure datuak eskuratzeko, zuzentzeko, ezabatzeko, haien tratamenduaren aurka egiteko, mugatzeko edo eramateko (eramangarritasuna) eska dezakezu, baita zure baimena nahi duzunean kentzeko ere, {legalEmail} helbidera idatzita.',
            'Zure datuak ondo tratatu ez ditugula uste baduzu, erreklamazioa aurkez dezakezu Datuak Babesteko Espainiako Agentzian (www.aepd.es).'
          ]
        },
        {
          h: 'Adina',
          p: ['Kontu bat izateko gutxienez 14 urte izan behar dira. Bazkide egin eta kuota ordaintzeko, 18 urte, edo zure ama, aita edo tutorearen baimena izan.']
        },
        {
          h: 'Aldaketak',
          p: ['Politika hau aldatzen badugu, webgunean jakinaraziko dugu eta, aldaketa garrantzitsua bada, posta elektronikoz.']
        }
      ]
    },
    cuota: {
      title: 'Bazkide-kuotaren baldintzak',
      intro: '{name} (IFZ {nif}) La Rabia aldizkaria argitaratzen duen irabazi-asmorik gabeko elkartea da. Bazkide egitea hileko kuota batekin babestea da. Elkartearekin bazkide gisa duzun harremana haren estatutuek ere arautzen dute.',
      sections: [
        {
          h: 'Mailak eta prezioa',
          p: ['Kuotak hiru maila ditu, eta hilero ordaintzen dira: {fee}. Mailak erabakitzen du hilean zenbat tailerretan eman dezakezun izena plaza ordaindu gabe:'],
          ul: [
            'Hilean 3 €: 2 tailer hilean.',
            'Hilean 5 €: 5 tailer hilean.',
            'Hilean 10 €: tailer guztiak.'
          ]
        },
        {
          h: 'Kobrantza',
          p: [
            'Bazkide egitean kobratzen da, eta gero hilero, egun berean, Striperen orri seguruan aukeratzen duzun txartelarekin edo beste ordainbide batekin. Stripek kobrantza bakoitzaren ordainagiria bidaltzen dizu posta elektronikoz.',
            'Guk ez ditugu zure txartelaren datuak ikusten ezta gordetzen ere.'
          ]
        },
        {
          h: 'Tailerrak nola zenbatzen diren',
          ul: [
            'Tailer bakoitza egiten den hilabetearen arabera, ez erreserbatzen duzun unearen arabera: 3 €-ko mailarekin 2 tailerretara joan zaitezke urtarrilean eta beste 2tara otsailean, guztiak batera erreserbatu arren.',
            'Zure tailer-erreserba guztiak zenbatzen dira, doakoenak ere bai. Doako tailerrak ez zaizkizu inoiz ixten: kontua duen edonorentzat daude irekita.',
            'Aparte ordaintzen dituzun plazak ez dira zenbatzen, eta erreserba bat bertan behera uzten baduzu, haren tokia libre geratzen da.',
            'Hilabete batean zure mailako tailerrak erabili dituzunean, bazkideentzako beste tailer bateko plaza ordain dezakezu, bazkide ez direnek bezala, edo maila igo.'
          ]
        },
        {
          h: 'Maila aldatzea',
          p: ['Nahi duzunean alda dezakezu maila zure profiletik, «Kudeatu nire kuota» atalean. Aldaketa unean bertan aplikatzen da, eta Stripek aldea doitzen du, geratzen diren egunen proportzioan, hurrengo kobrantzan.']
        },
        {
          h: 'Zer barne hartzen du',
          ul: [
            'Tailerretan plaza erreserbatzea hura ordaindu gabe, zure mailaren arabera, plazak dauden bitartean.',
            'Aldizkariko egile eta artistei berriketaldi bat eskatzea.',
            'Bazkide-ikurra zure profilean.',
            'Eta, batez ere, La Rabiak bizirik jarraitzea.'
          ]
        },
        {
          h: 'Baldintzak',
          p: ['Aldizkarian kontu bat izatea (Googlerekin sartuta sortzen da) eta adin nagusikoa izatea, edo zure ama, aita edo tutorearen baimena izatea.']
        },
        {
          h: 'Baja, iraunkortasunik gabe',
          p: ['Nahi duzunean eman dezakezu baja zure profiletik, «Kudeatu nire kuota» atalean. Baja ordaindutako hilabetea amaitzean gauzatzen da: ordura arte bazkide izaten jarraituko duzu eta ez zaizu berriro kobratuko.']
        },
        {
          h: 'Itzulketak',
          p: ['Bazkide oker egin bazara, lehen kuota itzultzeko eska dezakezu hurrengo 14 egunetan, {email} helbidera idatzita. Hasitako hilabeteetako kuotak ez dira itzultzen, oker kobratu badira izan ezik.']
        },
        {
          h: 'Kobrantza batek huts egiten badu',
          p: ['Stripek berriro saiatuko da egun batzuetan. Kobratu ezin bada, kuota ezeztatu egiten da eta bazkide izateari uzten diozu; nahi duzunean egin zaitezke berriro bazkide.']
        },
        {
          h: 'Kuotaren aldaketak',
          p: ['Zenbatekoa edo zure mailak barne hartzen duena aldatzen bada, posta elektronikoz esango dizugu gutxienez 30 egun lehenago. Ados ez bazaude, maila alda dezakezu edo baja eman aplikatu aurretik.']
        },
        {
          h: 'Doako bazkideak',
          p: ['Elkarteak kuotarik gabe eman diezaieke bazkide izaera berarekin lankidetzan aritzen diren pertsonei. Abantaila berberak dituzte, eta tailer guztietara joan daitezke.']
        },
        {
          h: 'Harremana',
          p: ['Zure kuotari buruzko edozein zalantzatarako: {email}.']
        }
      ]
    },
    talleres: {
      title: 'Tailerren baldintzak',
      intro: '{name} elkarteak (IFZ {nif}) antolatzen ditu La Rabiaren tailerrak. Baldintza hauek plaza bat erreserbatzen duzunean aplikatzen dira, eta batez ere ordaintzen duzunean.',
      sections: [
        {
          h: 'Nork erreserba dezake',
          ul: [
            'Doako tailerretan, aldizkarian kontua duen edonork (Googlerekin sartuta sortzen da).',
            'Bazkideentzako tailerretan, La Rabiako bazkideek ordaindu gabe erreserbatzen dituzte haien kuota-mailak hilean barne hartzen dituen tailerrak (2, 5 edo guztiak; ikus kuotaren baldintzak). Kopuru horretatik aurrera, edo bazkide izan gabe, plazaren prezioa ordainduta erreserbatzen da, tailerrak preziorik badu.',
            'Haurrentzako tailerretan heldu batek erreserbatzen du, eta hura da haurraren arduraduna.'
          ]
        },
        {
          h: 'Prezioa eta ordainketa',
          p: [
            'Tailerrean ikusten duzun prezioa plazaren azken prezioa da, gastu gehigarririk gabe. Txartelarekin edo beste bide batekin ordaintzen da Striperen orri seguruan; guk ez ditugu zure txartelaren datuak ikusten ez gordetzen.',
            'Ordaintzen ari zaren bitartean, zure plaza 30 minutuz gordetzen da. Erreserba ordainketa osatzen denean egiten da, eta Stripek ordainagiria bidaltzen dizu posta elektronikoz.'
          ]
        },
        {
          h: 'Ezin baduzu etorri',
          p: [
            'Tailer bakoitzak data finkoa du. Horregatik, legeak data zehatzeko aisialdi-jardueretarako aurreikusten duen bezala (Kontsumitzaileen eta Erabiltzaileen Defentsarako Lege Orokorraren 103.l artikulua), ez dago atzera egiteko eskubiderik: ezin baduzu etorri, ordaindutakoa ez da itzultzen.',
            'Zure plaza tailerraren orritik askatu dezakezu («Askatu nire plaza»), beste norbaitek aprobetxa dezan. Gero itzuli nahi baduzu, berriro erreserbatu eta ordaindu beharko duzu.',
            'Ordaindu gabe erreserbatu bazenuen (bazkideak edo doako tailerrak), nahi duzunean utz dezakezu bertan behera zure erreserba tailerraren orritik. Egin ahalik eta lehenen, beste norbaitek zure plaza har dezan.'
          ]
        },
        {
          h: 'La Rabiak tailerra bertan behera uzten badu edo data aldatzen badu',
          ul: [
            'Tailerra bertan behera uzten badugu, ordaindu zenuen guztia itzuliko dizugu, eskatu beharrik gabe.',
            'Data edo ordua aldatzen badugu, posta elektronikoz jakinaraziko dizugu. Zure plaza data berrirako gordeta geratzen da; ondo ez badatorkizu, tailerraren orritik bertan behera utz dezakezu hasi arte, eta ordaindu zenuen guztia itzuliko dizugu.',
            'Tailerraren antolakuntzak zure plaza bertan behera uzten badu, ordaindutakoa ere itzuliko dizugu.',
            'Itzulketak ordaintzeko erabili zenuen txartelera edo bidera doaz, eta normalean 5-10 egunetan iristen dira. Egiten ditugunean posta elektronikoz jakinaraziko dizugu.',
            'Ordaindu gabe erreserbatu bazenuen, tailerra bertan behera uzten badugu edo data aldatzen badugu ere posta elektronikoz jakinaraziko dizugu.'
          ]
        },
        {
          h: 'Tailerrean',
          p: ['Tailer bakoitzak zer dakarren (lekua, data, iraupena, materialak) haren orrian adierazten da. Puntualtasuna eta errespetua eskatzen dizugu, gainerako parte-hartzaileekiko eta tailerra ematen duenarekiko.']
        },
        {
          h: 'Harremana',
          p: ['Zure plazari edo ordainketa bati buruzko edozein zalantzatarako: {email}.']
        }
      ]
    }
  }
};
