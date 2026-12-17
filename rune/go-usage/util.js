// Small helpers kept free of Date/URLSearchParams so the code runs in Psychoscript.

const HEX = "0123456789ABCDEF";

function enc(value) {
    const str = String(value);
    const bytes = [];
    for (let i = 0; i < str.length; i++) {
        let code = str.charCodeAt(i);
        if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
            const next = str.charCodeAt(i + 1);
            if (next >= 0xdc00 && next <= 0xdfff) {
                code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
                i++;
            }
        }
        if (code < 0x80) bytes.push(code);
        else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
        else if (code < 0x10000) {
            bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
        } else {
            bytes.push(
                0xf0 | (code >> 18),
                0x80 | ((code >> 12) & 0x3f),
                0x80 | ((code >> 6) & 0x3f),
                0x80 | (code & 0x3f)
            );
        }
    }
    let out = "";
    for (let i = 0; i < bytes.length; i++) {
        const b = bytes[i];
        const safe =
            (b >= 48 && b <= 57) ||
            (b >= 65 && b <= 90) ||
            (b >= 97 && b <= 122) ||
            b === 45 ||
            b === 95 ||
            b === 46 ||
            b === 126;
        if (safe) out += String.fromCharCode(b);
        else out += "%" + HEX.charAt((b >> 4) & 15) + HEX.charAt(b & 15);
    }
    return out;
}

function formBody(pairs) {
    const parts = [];
    for (let i = 0; i < pairs.length; i++) {
        parts.push(enc(pairs[i][0]) + "=" + enc(pairs[i][1]));
    }
    return parts.join("&");
}

function pad2(n) {
    const v = Math.floor(Math.abs(Number(n) || 0));
    return (v < 10 ? "0" : "") + String(v);
}

function daysFromCivil(y, m, d) {
    const yy = y - (m <= 2 ? 1 : 0);
    const era = Math.floor(yy / 400);
    const yoe = yy - era * 400;
    const mp = m + (m > 2 ? -3 : 9);
    const doy = Math.floor((153 * mp + 2) / 5) + d - 1;
    const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
    return era * 146097 + doe - 719468;
}

function civilFromDays(z) {
    const zz = z + 719468;
    const era = Math.floor(zz / 146097);
    const doe = zz - era * 146097;
    const yoe = Math.floor(
        (doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365
    );
    const y = yoe + era * 400;
    const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
    const mp = Math.floor((5 * doy + 2) / 153);
    const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
    const m = mp + (mp < 10 ? 3 : -9);
    return [y + (m <= 2 ? 1 : 0), m, d];
}

// Start of the current local day, as an ISO string (what the Console API expects).
function localDayStartIso(nowMs, offsetSeconds) {
    const offsetMs = (Number(offsetSeconds) || 0) * 1000;
    const localMs = nowMs + offsetMs;
    const days = Math.floor(localMs / 86400000);
    const midnight = days * 86400000 - offsetMs;
    return isoFromMs(midnight);
}

function isoFromMs(ms) {
    const days = Math.floor(ms / 86400000);
    const rem = ms - days * 86400000;
    const civil = civilFromDays(days);
    const hh = Math.floor(rem / 3600000);
    const mm = Math.floor((rem % 3600000) / 60000);
    const ss = Math.floor((rem % 60000) / 1000);
    const milli = rem % 1000;
    const date = civil[0] + "-" + pad2(civil[1]) + "-" + pad2(civil[2]);
    return date + "T" + pad2(hh) + ":" + pad2(mm) + ":" + pad2(ss) + "." + String(1000 + milli).slice(1) + "Z";
}

// Parses the ISO timestamps the Console API returns ("...Z" or with a numeric offset).
function parseIso(value) {
    if (typeof value !== "string" || value.length < 19) return NaN;
    const y = Number(value.slice(0, 4));
    const mo = Number(value.slice(5, 7));
    const d = Number(value.slice(8, 10));
    const h = Number(value.slice(11, 13));
    const mi = Number(value.slice(14, 16));
    const s = Number(value.slice(17, 19));
    if (!isFiniteNum(y) || !isFiniteNum(mo) || !isFiniteNum(d) || !isFiniteNum(h) || !isFiniteNum(mi) || !isFiniteNum(s)) {
        return NaN;
    }
    let ms = daysFromCivil(y, mo, d) * 86400000 + ((h * 60 + mi) * 60 + s) * 1000;
    let i = 19;
    if (value.charAt(i) === ".") {
        i++;
        let frac = "";
        while (i < value.length && value.charAt(i) >= "0" && value.charAt(i) <= "9") {
            frac += value.charAt(i);
            i++;
        }
        if (frac.length > 0) ms += Number((frac + "000").slice(0, 3));
    }
    const tz = value.slice(i);
    if (tz === "" || tz === "Z" || tz === "z") return ms;
    if (tz.charAt(0) === "+" || tz.charAt(0) === "-") {
        const oh = Number(tz.slice(1, 3));
        const om = Number(tz.slice(4, 6) || "0");
        if (isFiniteNum(oh) && isFiniteNum(om)) {
            const sign = tz.charAt(0) === "+" ? 1 : -1;
            return ms - sign * (oh * 60 + om) * 60000;
        }
    }
    return NaN;
}

function localClock(ms, offsetSeconds) {
    const local = ms + (Number(offsetSeconds) || 0) * 1000;
    const dayMs = 86400000;
    const rem = ((local % dayMs) + dayMs) % dayMs;
    const hh = Math.floor(rem / 3600000);
    const mm = Math.floor((rem % 3600000) / 60000);
    const ss = Math.floor((rem % 60000) / 1000);
    return pad2(hh) + ":" + pad2(mm) + ":" + pad2(ss);
}

function isFiniteNum(value) {
    return typeof value === "number" && value === value && value !== Infinity && value !== -Infinity;
}

function fmtUsd(value) {
    const n = Number(value);
    return "$" + (isFiniteNum(n) ? n : 0).toFixed(2);
}

function fmtTokens(value) {
    const n = Number(value);
    if (!isFiniteNum(n) || n < 0) return "--";
    if (n >= 1e9) return (n / 1e9).toFixed(2) + "B";
    return (n / 1e6).toFixed(1) + "M";
}

function fmtReset(iso, nowMs) {
    if (!iso) return "";
    const target = parseIso(iso);
    if (!isFiniteNum(target)) return "";
    const left = target - nowMs;
    if (left <= 0) return "可重置";
    const minutes = Math.floor(left / 60000);
    const days = Math.floor(minutes / 1440);
    const hours = Math.floor((minutes % 1440) / 60);
    if (days >= 1) return hours > 0 ? days + "d " + hours + "h" : days + "d";
    if (hours >= 1) return hours + "h " + (minutes % 60) + "m";
    return minutes + "m";
}

module.exports = {
    enc: enc,
    formBody: formBody,
    localDayStartIso: localDayStartIso,
    isoFromMs: isoFromMs,
    parseIso: parseIso,
    localClock: localClock,
    isFiniteNum: isFiniteNum,
    fmtUsd: fmtUsd,
    fmtTokens: fmtTokens,
    fmtReset: fmtReset,
};
