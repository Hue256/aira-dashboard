import crypto from 'crypto';

const COOKIE_NAME = 'aira_session';
const MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days

function sign(payload, secret) {
    const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const signature = crypto
        .createHmac('sha256', secret)
        .update(data)
        .digest('base64url');
    return `${data}.${signature}`;
}

export function setSessionCookie(res, email) {
    const secret = process.env.SESSION_SECRET;
    const payload = {
        email,
        exp: Date.now() + MAX_AGE_SECONDS * 1000,
    };
    const token = sign(payload, secret);
    const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);

    const parts = [
        `${COOKIE_NAME}=${token}`,
        'Path=/',
        'HttpOnly',
        'SameSite=Lax',
        `Max-Age=${MAX_AGE_SECONDS}`,
    ];
    if (isProd) parts.push('Secure');

    res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(res) {
    const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
    const parts = [
        `${COOKIE_NAME}=`,
        'Path=/',
        'HttpOnly',
        'SameSite=Lax',
        'Max-Age=0',
    ];
    if (isProd) parts.push('Secure');

    res.setHeader('Set-Cookie', parts.join('; '));
}

export function getSession(req) {
    const secret = process.env.SESSION_SECRET;
    const cookieHeader = req.headers?.cookie || '';
    if (!secret || !cookieHeader) return null;

    const match = cookieHeader
        .split(';')
        .map((c) => c.trim())
        .find((c) => c.startsWith(`${COOKIE_NAME}=`));

    if (!match) return null;

    const token = match.slice(COOKIE_NAME.length + 1);
    const [data, signature] = token.split('.');
    if (!data || !signature) return null;

    const expectedSig = crypto
        .createHmac('sha256', secret)
        .update(data)
        .digest('base64url');

    const sigBuf = Buffer.from(signature);
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
        return null;
    }

    try {
        const payload = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
        if (!payload.exp || Date.now() > payload.exp) return null;
        return payload;
    } catch {
        return null;
    }
}