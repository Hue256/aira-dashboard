import crypto from 'crypto';
import { setSessionCookie } from './_session.js';

function base32ToBuffer(base32) {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    const cleaned = String(base32 || '')
        .toUpperCase()
        .replace(/=+$/, '')
        .replace(/\s+/g, '');

    let bits = '';
    for (const char of cleaned) {
        const val = alphabet.indexOf(char);
        if (val === -1) continue;
        bits += val.toString(2).padStart(5, '0');
    }

    const bytes = [];
    for (let i = 0; i + 8 <= bits.length; i += 8) {
        bytes.push(parseInt(bits.slice(i, i + 8), 2));
    }
    return Buffer.from(bytes);
}

function generateTOTP(secret, windowOffset = 0) {
    const key = base32ToBuffer(secret);
    const epoch = Math.floor(Date.now() / 1000);
    const timeStep = Math.floor(epoch / 30) + windowOffset;

    const timeBuf = Buffer.alloc(8);
    timeBuf.writeBigInt64BE(BigInt(timeStep));

    const hmac = crypto.createHmac('sha1', key).update(timeBuf).digest();
    const offset = hmac[hmac.length - 1] & 0x0f;
    const code = (hmac.readUInt32BE(offset) & 0x7fffffff) % 1000000;

    return code.toString().padStart(6, '0');
}

function verifyTOTP(token, secret) {
    // Check current 30s window, plus 1 step before/after for clock drift
    return [-1, 0, 1].some((offset) => generateTOTP(secret, offset) === token);
}

export default async function handler(req, res) {
    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method not allowed' });
    }

    try {
        const { email, code } = req.body || {};
        const normalizedEmail = String(email || '').trim().toLowerCase();
        const normalizedCode = String(code || '').replace(/\s+/g, '');

        if (!normalizedEmail || !normalizedCode) {
            return res.status(400).json({ error: 'Email and 6-digit code are required.' });
        }

        const users = JSON.parse(process.env.AUTH_USERS_JSON || '{}');
        const secretKey = Object.keys(users).find(
            (k) => k.trim().toLowerCase() === normalizedEmail
        );

        if (!secretKey) {
            return res.status(401).json({ error: 'Unauthorized email address.' });
        }

        const isValid = verifyTOTP(normalizedCode, users[secretKey]);
        if (!isValid) {
            return res.status(401).json({ error: 'Invalid or expired authenticator code.' });
        }

        setSessionCookie(res, normalizedEmail);
        return res.status(200).json({ ok: true, email: normalizedEmail });
    } catch (err) {
        console.error('Auth error:', err);
        return res.status(500).json({ error: 'Server authentication error.' });
    }
}