// server/bridge/errors.js
// Fehler nach Vertrag 1.1, Abschnitt 12: { error: { code, message } }

class ApiError extends Error {
    constructor(status, code, message) {
        super(message);
        this.name = 'ApiError';
        this.status = status;
        this.code = code;
    }
}

function sendError(res, status, code, message) {
    res.status(status).json({ error: { code, message } });
}

module.exports = { ApiError, sendError };
