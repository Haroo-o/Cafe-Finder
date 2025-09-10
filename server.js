const express = require('express');
const cors = require('cors');
const axios = require('axios');

const app = express();
const PORT = process.env.PORT || 3000;
const YELP_API_KEY = process.env.YELP_API_KEY;

app.use(cors());

function ensureYelpKey(req, res, next) {
    if (!YELP_API_KEY) {
        return res.status(500).json({ error: 'Missing YELP_API_KEY environment variable on server.' });
    }
    next();
}

const yelp = axios.create({
    baseURL: 'https://api.yelp.com/v3',
    headers: { Authorization: `Bearer ${YELP_API_KEY || ''}` },
});

app.get('/yelp/search', ensureYelpKey, async (req, res) => {
    try {
        const { term = 'cafes', latitude, longitude, radius = 2000, limit = 20 } = req.query;
        const response = await yelp.get('/businesses/search', {
            params: { term, latitude, longitude, radius, limit },
        });
        res.json(response.data);
    } catch (err) {
        const status = err.response?.status || 500;
        res.status(status).json({ error: 'Yelp search failed', details: err.response?.data || err.message });
    }
});

app.get('/yelp/businesses/:id', ensureYelpKey, async (req, res) => {
    try {
        const response = await yelp.get(`/businesses/${encodeURIComponent(req.params.id)}`);
        res.json(response.data);
    } catch (err) {
        const status = err.response?.status || 500;
        res.status(status).json({ error: 'Yelp business details failed', details: err.response?.data || err.message });
    }
});

app.get('/yelp/businesses/:id/reviews', ensureYelpKey, async (req, res) => {
    try {
        const response = await yelp.get(`/businesses/${encodeURIComponent(req.params.id)}/reviews`);
        res.json(response.data);
    } catch (err) {
        const status = err.response?.status || 500;
        res.status(status).json({ error: 'Yelp reviews failed', details: err.response?.data || err.message });
    }
});

app.listen(PORT, () => {
    console.log(`Yelp proxy listening on http://localhost:${PORT}`);
});



