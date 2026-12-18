// server/bridge/url-guard.js
// Prüft URLs nach Vertrag 1.1, Abschnitt 4.3.
// Nicht enthalten: Weiterleitungsprüfung. yt-dlp folgt Weiterleitungen selbst (Restrisiko, siehe bridge/README.md).
const dns = require('dns').promises;
const net = require('net');
const { ApiError } = require('./errors');

const MAX_LENGTH = 4096;

function ipv4ToInt(ip) {
    return ip.split('.').reduce((acc, part) => ((acc << 8) + Number(part)) >>> 0, 0);
}

function inRange(ip, base, bits) {
    const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
    return ((ipv4ToInt(ip) & mask) >>> 0) === ((ipv4ToInt(base) & mask) >>> 0);
}

const BLOCKED_V4 = [
    ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
    ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16],
    ['224.0.0.0', 4], ['240.0.0.0', 4]
];

function isBlockedIPv4(ip) {
    return BLOCKED_V4.some(([base, bits]) => inRange(ip, base, bits));
}

// ::ffff:a.b.c.d oder ::ffff:xxxx:yyyy (so liefert URL die Adresse oft normalisiert)
function mappedIPv4(ip) {
    const rest = ip.slice(7);
    if (rest.includes('.')) return rest;
    const [hi, lo] = rest.split(':').map(h => parseInt(h, 16));
    if (Number.isNaN(hi) || Number.isNaN(lo)) return null;
    return [hi >> 8, hi & 255, lo >> 8, lo & 255].join('.');
}

function isBlockedIPv6(ip) {
    const v = ip.toLowerCase();
    if (v === '::' || v === '::1') return true;
    if (v.startsWith('::ffff:')) {
        const v4 = mappedIPv4(v);
        return v4 === null ? true : isBlockedIPv4(v4);
    }
    if (/^fe[89ab]/.test(v)) return true;   // fe80::/10 Link-Local
    if (/^f[cd]/.test(v)) return true;      // fc00::/7 ULA
    if (v.startsWith('ff')) return true;    // Multicast
    return false;
}

function isBlockedAddress(address) {
    return net.isIPv4(address) ? isBlockedIPv4(address) : isBlockedIPv6(address);
}

function invalid(message) {
    return new ApiError(400, 'invalid_url', message);
}

// Liefert die normalisierte URL oder wirft ApiError.
async function checkUrl(raw, options = {}) {
    if (typeof raw !== 'string' || raw.length === 0 || raw.length > MAX_LENGTH) {
        throw invalid('Die URL fehlt oder ist zu lang.');
    }
    if (/[\x00-\x1f\x7f]/.test(raw)) throw invalid('Die URL enthält Steuerzeichen.');

    let u;
    try {
        u = new URL(raw);
    } catch {
        throw invalid('Die URL ist ungültig.');
    }

    if (u.protocol !== 'http:' && u.protocol !== 'https:') {
        throw invalid('Nur http- und https-Adressen sind erlaubt.');
    }
    if (u.username || u.password) {
        throw invalid('Zugangsdaten in der URL sind nicht erlaubt.');
    }

    const port = u.port ? Number(u.port) : (u.protocol === 'https:' ? 443 : 80);
    if (![80, 443].includes(port) && !options.allowCustomPorts) {
        throw new ApiError(403, 'url_not_allowed', 'Nur die Ports 80 und 443 sind erlaubt.');
    }

    if (!options.allowPrivateNetworks) {
        const host = u.hostname.replace(/^\[|\]$/g, '');
        let addresses;
        if (net.isIP(host)) {
            addresses = [host];
        } else {
            try {
                addresses = (await dns.lookup(host, { all: true })).map(a => a.address);
            } catch {
                throw invalid('Der Host lässt sich nicht auflösen.');
            }
        }
        if (addresses.some(isBlockedAddress)) {
            throw new ApiError(403, 'url_not_allowed',
                'Der Host liegt in einem privaten oder lokalen Netz. Dieser Zugriff ist nicht erlaubt.');
        }
    }

    return u.href;
}

module.exports = { checkUrl, isBlockedAddress };
