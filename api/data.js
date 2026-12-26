import { google } from 'googleapis';
import { getSession } from './_session.js';

export default async function handler(req, res) {
    if (req.method !== 'GET') {
        return res.status(405).json({ error: 'Method not allowed' });
    }

    const session = getSession(req);
    if (!session) {
        return res.status(401).json({ error: 'Not authenticated' });
    }

    try {
        const privateKey = (process.env.GOOGLE_PRIVATE_KEY || '').replace(/\\n/g, '\n');

        const auth = new google.auth.JWT({
            email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
            key: privateKey,
            scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'],
        });

        const sheets = google.sheets({ version: 'v4', auth });
        const response = await sheets.spreadsheets.values.get({
            spreadsheetId: process.env.GOOGLE_SHEET_ID,
            range: 'Registrations!1:5000', // Reads the first tab automatically
        });

        const values = response.data.values || [];
        return res.status(200).json({
            email: session.email,
            values,
        });
    } catch (err) {
        console.error('Sheets fetch error:', err);
        return res.status(500).json({ error: 'Failed to load data from Google Sheets.' });
    }
}