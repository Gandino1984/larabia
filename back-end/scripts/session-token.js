// back-end/scripts/session-token.js
//
// Prints a short-lived session token (JWT, utils/session.js) for one account,
// to try the API by hand — with curl, no Postman needed. Run it where the API
// runs, so SESSION_SECRET never leaves the server:
//
//   docker exec larabia_back-end node back-end/scripts/session-token.js <id_user> [minutes]
//
// Then, for example:
//   curl -H "Authorization: Bearer <token>" -H "x-user-id: <id_user>" \
//        -X POST -H "Content-Type: application/json" -d '{"id_user": <id_user>}' \
//        https://api.example.org/user/byId
//
// Minutes: 10 by default, 60 at most. The token acts as that person, with
// their roles: use it for tests and let it expire. It carries the person's
// current session version (utils/sessionVersion.js), read from the database —
// so it stops working, like any other session of theirs, when their sessions
// are ended.
import 'dotenv/config';
import mysql from 'mysql2/promise';
import { issueSession } from '../utils/session.js';

const [idArg, minutesArg] = process.argv.slice(2);
const id = Number(idArg);
const minutes = Math.min(60, Math.max(1, Number(minutesArg) || 10));
if (!Number.isInteger(id) || id <= 0) {
    console.error('Usage: node back-end/scripts/session-token.js <id_user> [minutes]');
    process.exit(1);
}
if (String(process.env.SESSION_SECRET || '').length < 32) {
    console.error('SESSION_SECRET is not set here (32+ characters): run it inside the back-end container.');
    process.exit(1);
}
// One query, on its own connection (config/sequelize.js would open the app's pool).
const db = await mysql.createConnection({
    host: process.env.MYSQL_HOST,
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER,
    password: process.env.MYSQL_PASSWORD,
    database: process.env.MYSQL_DATABASE,
    allowPublicKeyRetrieval: true // as in config/sequelize.js
});
try {
    const [rows] = await db.execute('SELECT session_version_user FROM user WHERE id_user = ?', [id]);
    if (!rows.length) {
        console.error(`No account with id ${id}.`);
        process.exitCode = 1;
    } else {
        console.log(issueSession(id, Date.now(), minutes * 60, Number(rows[0].session_version_user) || 0));
    }
} finally {
    await db.end();
}
