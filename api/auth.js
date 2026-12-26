import { authenticator } from 'otplib';
import { setSessionCookie } from './_session.js';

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

        const isValid = authenticator.verify({
            token: normalizedCode,
            secret: users[secretKey],
        });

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