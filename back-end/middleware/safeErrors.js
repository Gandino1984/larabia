// back-end/middleware/safeErrors.js
//
// Internal details never reach the browser (security review, 2026-12-19).
//
// - hideErrorDetails: in production, a JSON answer that carries an `error`
//   loses its `details` / `stack` (controllers put `err.message` there: SQL,
//   paths, library messages). The `error` text — what people read — stays;
//   the details stay in the server's log.
// - errorHandler: the last stop for an exception nobody caught (a body too
//   large, broken JSON, a bug): a short JSON answer instead of Express's page.
const isProduction = () => process.env.NODE_ENV === 'production';

export function hideErrorDetails(req, res, next) {
    if (!isProduction()) return next();
    const json = res.json.bind(res);
    res.json = (body) => {
        if (body && typeof body === 'object' && !Array.isArray(body) && body.error
            && ('details' in body || 'stack' in body)) {
            const { details, stack, ...rest } = body;
            return json(rest);
        }
        return json(body);
    };
    next();
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
    if (res.headersSent) return next(err);
    const status = Number(err?.status || err?.statusCode) || 500;
    if (status >= 500) console.error('[error]', req.method, req.originalUrl, err);
    const error = status === 413 ? 'El archivo es demasiado grande'
        : status < 500 ? 'Petición no válida'
            : 'Error del servidor';
    res.status(status >= 400 && status < 600 ? status : 500).json({ error });
}
