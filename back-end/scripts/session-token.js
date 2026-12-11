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
// their roles: use it for tests and let it expire.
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
console.log(issueSession(id, Date.now(), minutes * 60));
