const express = require('express');
const axios = require('axios');
const router = express.Router();

// Get nearby places
router.get('/places/nearby', async (req, res) => {
  try {
    const { latitude, longitude, radius = 1000, type } = req.query;

    if (!latitude || !longitude) {
      return res.status(400).json({ error: 'Latitude and longitude are required' });
    }

    const apiKey = process.env.GOOGLE_MAPS_API_KEY;
    if (!apiKey) {
      return res.status(500).json({ error: 'Server missing GOOGLE_MAPS_API_KEY' });
    }

    const params = {
      location: `${latitude},${longitude}`,
      radius,
      key: apiKey,
    };
    if (type) params.type = type;

    const url = 'https://maps.googleapis.com/maps/api/place/nearbysearch/json';
    const { data } = await axios.get(url, { params });

    if (data.status !== 'OK' || !Array.isArray(data.results)) {
      return res.status(502).json({ error: 'Failed to fetch nearby places', status: data.status });
    }

    const places = data.results.map((r) => {
      const primaryType = (r.types || []).find((t) => ['restaurant', 'cafe', 'bakery'].includes(t)) || type;
      const photoUrls = (r.photos || []).slice(0, 3).map((p) =>
        `https://maps.googleapis.com/maps/api/place/photo?maxwidth=400&photo_reference=${encodeURIComponent(p.photo_reference)}&key=${apiKey}`
      );

      return {
        id: r.place_id,
        name: r.name,
        latitude: r.geometry?.location?.lat,
        longitude: r.geometry?.location?.lng,
        rating: r.rating || 0,
        type: primaryType,
        category: primaryType?.charAt(0).toUpperCase() + primaryType?.slice(1),
        priceLevel: r.price_level ?? null,
        address: r.vicinity || '',
        phone: '',
        isOpen: r.opening_hours?.open_now ?? null,
        hours: '',
        description: '',
        photos: photoUrls,
        totalRatings: r.user_ratings_total || 0,
      };
    });

    res.json({ places, count: places.length });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch nearby places', message: error.message });
  }
});

// Save a favorite location
router.post('/favorites', async (req, res) => {
  try {
    const { name, latitude, longitude, description } = req.body;
    
    if (!name || !latitude || !longitude) {
      return res.status(400).json({
        error: 'Name, latitude, and longitude are required'
      });
    }

    // Mock saved favorite
    const favorite = {
      id: Date.now().toString(),
      name,
      latitude,
      longitude,
      description: description || '',
      createdAt: new Date().toISOString()
    };

    res.status(201).json({
      message: 'Favorite saved successfully',
      favorite
    });
  } catch (error) {
    res.status(500).json({
      error: 'Failed to save favorite',
      message: error.message
    });
  }
});

// Get user favorites
router.get('/favorites', (req, res) => {
  try {
    // Mock favorites data
    const favorites = [
      {
        id: '1',
        name: 'Home',
        latitude: 37.7749,
        longitude: -122.4194,
        description: 'My home location',
        createdAt: '2024-01-01T00:00:00.000Z'
      }
    ];

    res.json({
      favorites,
      count: favorites.length
    });
  } catch (error) {
    res.status(500).json({
      error: 'Failed to fetch favorites',
      message: error.message
    });
  }
});

module.exports = router;
/**
 * GET /api/places/details
 * Proxy to Google Places Details API
 * Query params: placeId (required)
 */
router.get('/places/details', async (req, res) => {
  try {
    const { placeId } = req.query;
    if (!placeId) {
      return res.status(400).json({ error: 'placeId is required' });
    }

    const apiKey = process.env.GOOGLE_MAPS_API_KEY;
    if (!apiKey) {
      return res.status(500).json({ error: 'Server missing GOOGLE_MAPS_API_KEY' });
    }

    const url = 'https://maps.googleapis.com/maps/api/place/details/json';
    const params = {
      place_id: placeId,
      key: apiKey,
      fields: [
        'place_id',
        'name',
        'formatted_address',
        'formatted_phone_number',
        'geometry/location',
        'rating',
        'user_ratings_total',
        'opening_hours/open_now',
        'opening_hours/weekday_text',
        'price_level',
        'website',
        'url'
      ].join(','),
    };

    const { data } = await axios.get(url, { params });
    if (data.status !== 'OK' || !data.result) {
      return res.status(502).json({ error: 'Failed to fetch place details', status: data.status });
    }

    const r = data.result;
    // Normalize to frontend shape
    const normalized = {
      id: r.place_id,
      name: r.name,
      latitude: r.geometry?.location?.lat,
      longitude: r.geometry?.location?.lng,
      rating: r.rating || 0,
      totalRatings: r.user_ratings_total || 0,
      priceLevel: r.price_level ?? null,
      address: r.formatted_address || '',
      phone: r.formatted_phone_number || '',
      isOpen: r.opening_hours?.open_now ?? null,
      hours: r.opening_hours?.weekday_text?.join(' \u2022 ') || '',
      website: r.website || '',
      googleUrl: r.url || ''
    };

    res.json({ place: normalized });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch place details', message: error.message });
  }
});

/**
 * GET /api/places/search
 * Text search for a place using Google Places API (Find Place from Text)
 * Query params: query (required)
 */
router.get('/places/search', async (req, res) => {
  try {
    const { query, latitude, longitude, radius } = req.query;
    if (!query || String(query).trim().length === 0) {
      return res.status(400).json({ error: 'query is required' });
    }

    const apiKey = process.env.GOOGLE_MAPS_API_KEY;
    if (!apiKey) {
      return res.status(500).json({ error: 'Server missing GOOGLE_MAPS_API_KEY' });
    }

    const url = 'https://maps.googleapis.com/maps/api/place/findplacefromtext/json';
    const params = {
      input: query,
      inputtype: 'textquery',
      fields: [
        'place_id',
        'name',
        'geometry/location',
        'formatted_address',
        'rating',
        'user_ratings_total',
        'price_level',
        'types',
        'opening_hours/open_now'
      ].join(','),
      key: apiKey,
    };

    // Bias results toward user's area if provided
    if (latitude && longitude) {
      const rad = Number(radius) || 5000; // meters
      params.locationbias = `circle:${Math.max(100, Math.min(50000, rad))}@${latitude},${longitude}`;
    }

    const { data } = await axios.get(url, { params });
    if (data.status !== 'OK' || !Array.isArray(data.candidates)) {
      return res.status(200).json({ places: [], count: 0, status: data.status });
    }

    const places = data.candidates.map((c) => {
      const primaryType = (c.types || []).find((t) => ['restaurant', 'cafe', 'bakery'].includes(t));
      return {
        id: c.place_id,
        name: c.name,
        latitude: c.geometry?.location?.lat,
        longitude: c.geometry?.location?.lng,
        rating: c.rating || 0,
        totalRatings: c.user_ratings_total || 0,
        priceLevel: c.price_level ?? null,
        address: c.formatted_address || '',
        isOpen: c.opening_hours?.open_now ?? null,
        category: primaryType?.charAt(0).toUpperCase() + primaryType?.slice(1),
        type: primaryType,
      };
    });

    // Google already orders by relevance; return as-is
    res.json({ places, count: places.length });
  } catch (error) {
    res.status(500).json({ error: 'Failed to search place', message: error.message });
  }
});