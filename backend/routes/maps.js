const express = require('express');
const axios = require('axios');
const router = express.Router();

// Utility: simple text helpers
function tokenize(text = '') {
  return String(text)
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[#@]/g, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

function jaccardScore(aTokens, bTokens) {
  const a = new Set(aTokens);
  const b = new Set(bTokens);
  const intersection = new Set([...a].filter((t) => b.has(t)));
  const union = new Set([...a, ...b]);
  return union.size === 0 ? 0 : intersection.size / union.size;
}

const FNB_KEYWORDS = [
  'food',
  'drink',
  'coffee',
  'cafe',
  'restaurant',
  'bakery',
  'bistro',
  'ramen',
  'pizza',
  'burger',
  'sushi',
  'steak',
  'bar',
  'tea',
  'brunch',
  'dessert',
];

function keywordBoost(tokens) {
  const set = new Set(tokens);
  let count = 0;
  for (const k of FNB_KEYWORDS) if (set.has(k)) count += 1;
  return Math.min(1, count / 3);
}

function isSocialUrl(url = '') {
  try {
    const u = new URL(url);
    return /instagram\.com|tiktok\.com|youtube\.com|youtu\.be|twitter\.com|x\.com|facebook\.com/.test(u.hostname);
  } catch {
    return false;
  }
}

async function fetchOEmbedInstagram(url) {
  try {
    const token = process.env.IG_OEMBED_TOKEN; // format: app-id|client-token
    if (!token) return null;
    const { data } = await axios.get('https://graph.facebook.com/v19.0/instagram_oembed', {
      params: { url, access_token: token },
      timeout: 8000,
    });
    return { title: data?.title, author: data?.author_name, html: data?.html, source: 'instagram_oembed' };
  } catch {
    return null;
  }
}

async function fetchOEmbedTikTok(url) {
  try {
    const { data } = await axios.get('https://www.tiktok.com/oembed', { params: { url }, timeout: 8000 });
    return { title: data?.title, author: data?.author_name, thumbnail: data?.thumbnail_url, source: 'tiktok_oembed' };
  } catch {
    return null;
  }
}

async function fetchOEmbedYouTube(url) {
  try {
    const { data } = await axios.get('https://www.youtube.com/oembed', { params: { url, format: 'json' }, timeout: 8000 });
    return { title: data?.title, author: data?.author_name, thumbnail: data?.thumbnail_url, source: 'youtube_oembed' };
  } catch {
    return null;
  }
}

async function fetchOpenGraph(url) {
  try {
    const resp = await axios.get(url, { timeout: 8000, maxRedirects: 5 });
    const html = String(resp.data || '');
    const pick = (name) => {
      const m = html.match(new RegExp(`<meta[^>]+property=["']${name}["'][^>]+content=["']([^"']+)["']`, 'i'))
        || html.match(new RegExp(`<meta[^>]+name=["']${name}["'][^>]+content=["']([^"']+)["']`, 'i'));
      return m ? m[1] : undefined;
    };
    const title = pick('og:title') || pick('twitter:title');
    const description = pick('og:description') || pick('twitter:description');
    const image = pick('og:image') || pick('twitter:image');
    return { title, description, image, source: 'open_graph' };
  } catch {
    return null;
  }
}

async function getSocialMetadata(url) {
  if (!isSocialUrl(url)) return null;
  const host = new URL(url).hostname;
  if (host.includes('instagram.com')) return (await fetchOEmbedInstagram(url)) || (await fetchOpenGraph(url));
  if (host.includes('tiktok.com')) return (await fetchOEmbedTikTok(url)) || (await fetchOpenGraph(url));
  if (host.includes('youtube.com') || host.includes('youtu.be')) return (await fetchOEmbedYouTube(url)) || (await fetchOpenGraph(url));
  // X/Twitter & Facebook: OG fallback only
  return await fetchOpenGraph(url);
}

// Decode basic HTML entities and hex/decimal entities commonly found in OG captions
function decodeHtmlEntities(input = '') {
  if (!input) return '';
  let out = String(input)
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
  // malformed hex entities sometimes appear as &x2705; (without #)
  out = out.replace(/&x([0-9a-fA-F]+);/g, (_, hex) => {
    try { return String.fromCodePoint(parseInt(hex, 16)); } catch { return ' '; }
  });
  // hex entities: &#x1F60A;
  out = out.replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
    try { return String.fromCodePoint(parseInt(hex, 16)); } catch { return ' '; }
  });
  // decimal entities: &#128512;
  out = out.replace(/&#(\d+);/g, (_, dec) => {
    try { return String.fromCodePoint(parseInt(dec, 10)); } catch { return ' '; }
  });
  return out;
}

function stripEmojisAndSymbols(input = '') {
  return String(input).replace(/[\u{1F300}-\u{1FAFF}\u{1F900}-\u{1F9FF}\u{2600}-\u{27BF}]/gu, ' ');
}

function extractPlaceNameHints(originalText = '') {
  const text = originalText;
  const phrases = new Set();
  // Capitalized multi-word sequences up to 4 tokens
  const capPhrases = text.match(/\b([A-Z][\p{L}\p{N}'&\.]+(?:\s+[A-Z][\p{L}\p{N}'&\.]+){1,3})\b/g);
  if (capPhrases) {
    capPhrases.slice(0, 6).forEach((p) => phrases.add(p.trim()));
  }
  // Common Indonesian food prefixes paired with a capitalized word, e.g., Bakwan Erna
  const indoPairs = text.match(/\b(Bakso|Bakwan|Warung|Depot|RM|Resto|Kedai|Kopi|Cafe|Kafe|Sate|Soto)\s+[A-Z][\p{L}\p{N}'&\.]+\b/gi);
  if (indoPairs) indoPairs.slice(0, 6).forEach((p) => phrases.add(p.trim()))
  return [...phrases];
}

// LLM-extracted keywords from social captions (optimized for FnB discovery)
async function getLLMKeywords(text, limit = 12) {
  try {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey || !text || String(text).trim().length < 3) return [];
    const model = process.env.LLM_MODEL || 'gpt-4o-mini';

    const maxOut = Math.max(1, Math.min(20, Number(limit) || 12));
    const system = `Extract up to ${maxOut} concise, high-signal keywords for food & beverage place discovery from a social media caption.
Rules:
- Focus on venue names, brand names, cuisines, neighborhoods, streets, cities, and meaningful hashtags
- Each keyword is 1-3 words; no punctuation or emojis
- Lowercase the output; deduplicate; remove stopwords and generic adjectives
- Do NOT output 1-2 letter fragments (e.g., an, ul, in) or country/language codes
- Exclude times, dates, prices, emojis, and irrelevant terms
Return strict JSON only: {"keywords": string[]}`;

    const original = decodeHtmlEntities(String(text).slice(0, 8000));
    const cleanedForModel = stripEmojisAndSymbols(original).replace(/[#@]/g, ' ').replace(/https?:\/\/\S+/g, ' ');

    const { data } = await axios.post(
      'https://api.openai.com/v1/chat/completions',
      {
        model,
        temperature: 0.2,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: cleanedForModel },
        ],
        response_format: { type: 'json_object' },
        max_tokens: 300,
      },
      { headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' }, timeout: 12000 }
    );

    const content = data?.choices?.[0]?.message?.content?.trim();
    if (!content) return [];
    let parsed = {};
    try { parsed = JSON.parse(content); } catch { return []; }
    const llmKeywords = Array.isArray(parsed?.keywords) ? parsed.keywords : [];

    const stopwords = new Set([
      // generic
      'and','or','the','with','for','from','near','by','at','in','on','to','of','a','an','ul','in','id','ig','fb','yt','tt','x','rt','rw','jl','jalan','kec','kel','desa','kota','prov','kab','ii','iii','iv','v','vi','vii',
      // indonesian common fillers
      'dan','yang','untuk','di','ke','dari','pukul','jam','hari','buka','tutup','status','halal','lokasi','samping','dekat','area','merr','unesa','lane','gf','surabaya',
    ]);

    const cleaned = llmKeywords
      .map((k) => String(k || '').toLowerCase().replace(/[\p{P}\p{S}]+/gu, ' ').replace(/\s+/g, ' ').trim())
      .filter((k) => k.length >= 3 && k.length <= 40)
      .filter((k) => !/^\d+$/.test(k))
      .filter((k) => !stopwords.has(k))
      .slice(0, maxOut);

    // Heuristic name hints from original text; place these first if present
    const nameHints = extractPlaceNameHints(original)
      .map((s) => s.toLowerCase())
      .map((s) => s.replace(/[\p{P}\p{S}]+/gu, ' ').replace(/\s+/g, ' ').trim())
      .filter((s) => s.split(' ').length >= 2 && s.length >= 6);

    const merged = [...nameHints, ...cleaned];
    return [...new Set(merged)].slice(0, maxOut);
  } catch {
    return [];
  }
}

// Optional LLM-assisted candidate extraction using OpenAI
async function getOpenAICandidates(text, hint, debugLog = false) {
  try {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey || !text || String(text).trim().length < 3) {
      if (debugLog && !apiKey) console.log('[OpenAI] Missing OPENAI_API_KEY, skipping.');
      return [];
    }
    const model = process.env.LLM_MODEL || 'gpt-4o-mini';

    const system = 'Analyze this social media caption. Identify the primary business or venue being discussed. Return a list of up to 3 concise search queries for Google Maps to find this single place. Prioritize the most likely name. Output strict JSON: {"queries": string[]}';
    const user = [
      hint && hint.latitude && hint.longitude ? `Location hint: ${hint.latitude},${hint.longitude} radius ${hint.radius || 5000}m` : null,
      'Text:',
      String(text).slice(0, 8000),
    ].filter(Boolean).join('\n');

    const { data } = await axios.post('https://api.openai.com/v1/chat/completions', {
      model,
      temperature: 0.2,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      response_format: { type: 'json_object' },
      max_tokens: 300,
    }, {
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      timeout: 12000,
    });

    if (debugLog) {
      try {
        console.log('[OpenAI] raw response (truncated):', JSON.stringify(data, null, 2).slice(0, 4000));
      } catch {}
    }

    const content = data?.choices?.[0]?.message?.content?.trim();
    if (!content) return [];
    let parsed = {};
    try { parsed = JSON.parse(content); } catch { return []; }
    const queries = Array.isArray(parsed?.queries) ? parsed.queries : [];
    return queries
      .map((q) => String(q).trim())
      .filter((q) => q.length > 0)
      .slice(0, 3);
  } catch (err) {
    if (debugLog) {
      console.log('[OpenAI] error:', err?.message);
      if (err?.response?.data) console.log('[OpenAI] error response:', JSON.stringify(err.response.data, null, 2));
    }
    return [];
  }
}

// LLM-assisted candidate extraction using Google Gemini
// Tries a list of candidate models and falls back until one works
// Returns: { queries: string[], model?: string }
async function getGeminiCandidates(text, hint, debugLog = false) {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || !text || String(text).trim().length < 3) {
      if (debugLog && !apiKey) console.log('[Gemini] Missing GEMINI_API_KEY, skipping.');
      return { queries: [] };
    }
    const preferred = (process.env.GEMINI_MODEL || '').trim();
    const modelCandidates = [
      preferred,
    ].filter(Boolean);

    const system = 'Analyze this social media caption. Identify the primary business or venue being discussed. Return a list of up to 3 concise search queries for Google Maps to find this single place. Prioritize the most likely name. Output strict JSON: {"queries": string[]}';
    const user = [
      hint && hint.latitude && hint.longitude ? `Location hint: ${hint.latitude},${hint.longitude} radius ${hint.radius || 5000}m` : null,
      'Text:',
      String(text).slice(0, 8000),
    ].filter(Boolean).join('\n');

    for (const model of modelCandidates) {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
        const payload = {
          contents: [{ parts: [{ text: `${system}\n\n${user}` }] }],
          generationConfig: { responseMimeType: 'application/json' },
        };

        const { data } = await axios.post(url, payload, { headers: { 'Content-Type': 'application/json' }, timeout: 12000 });

        if (debugLog) {
          try {
            console.log(`[Gemini] using model: ${model}`);
            console.log('[Gemini] raw response (truncated):', JSON.stringify(data, null, 2).slice(0, 4000));
          } catch {}
        }

        const content = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (!content) continue;
        let parsed = {};
        try { parsed = JSON.parse(content); } catch { continue; }
        const queries = Array.isArray(parsed?.queries) ? parsed.queries : [];
        const cleaned = queries
          .map((q) => String(q).trim())
          .filter((q) => q.length > 0)
          .slice(0, 3);
        if (cleaned.length) return { queries: cleaned, model };
      } catch (err) {
        if (debugLog) {
          const status = err?.response?.status;
          const code = err?.code || status;
          console.log(`[Gemini] model ${model} failed (${code}):`, err?.message);
          if (err?.response?.data) console.log('[Gemini] error response:', JSON.stringify(err.response.data, null, 2));
        }
        // try next model
        continue;
      }
    }
    return { queries: [] };
  } catch (err) {
    if (debugLog) {
      console.log('[Gemini] unexpected error:', err?.message);
      if (err?.response?.data) console.log('[Gemini] error response:', JSON.stringify(err.response.data, null, 2));
    }
    return { queries: [] };
  }
}

function buildCandidates(text) {
  if (!text) return [];
  const cleaned = text
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[#@]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const candidates = new Set();
  // Direct cleaned string
  if (cleaned.length > 0) candidates.add(cleaned);
  // Phrases after "at" / "in"
  const atMatch = cleaned.match(/\b(?:at|in|di)\s+([\p{L}\p{N}\s\-,'&\.]{3,})/iu);
  if (atMatch && atMatch[1]) candidates.add(atMatch[1].trim());
  // Take top 3-5 capitalized phrases
  const capPhrases = cleaned.match(/([A-Z][\p{L}\p{N}'&\.]+(?:\s+[A-Z][\p{L}\p{N}'&\.]+){0,3})/g);
  if (capPhrases) capPhrases.slice(0, 5).forEach((p) => candidates.add(p));
  // Hashtags as additional hints
  const tags = text.match(/#([\p{L}\p{N}_]{2,})/gu);
  if (tags) tags.slice(0, 5).forEach((t) => candidates.add(t.replace('#', ' ')));
  return [...candidates].slice(0, 5);
}

async function googleFindPlace(query, { latitude, longitude, radius }, apiKey) {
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
      'opening_hours/open_now',
    ].join(','),
    key: apiKey,
  };
  if (latitude && longitude) {
    const rad = Number(radius) || 5000;
    params.locationbias = `circle:${Math.max(100, Math.min(50000, rad))}@${latitude},${longitude}`;
  }
  const { data } = await axios.get(url, { params });
  if (!Array.isArray(data?.candidates)) return [];
  return data.candidates.map((c) => {
    const fnbTypeSet = new Set(['restaurant', 'cafe', 'bakery', 'bar', 'meal_takeaway', 'meal_delivery']);
    const primaryType = (c.types || []).find((t) => fnbTypeSet.has(t));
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
      types: c.types || [],
    };
  });
}

router.post('/social/resolve', async (req, res) => {
  try {
    const { url, latitude, longitude, radius, debug } = req.body || {};
    if (!url || !isSocialUrl(url)) {
      return res.status(400).json({ error: 'Valid social URL is required' });
    }
    const apiKey = process.env.GOOGLE_MAPS_API_KEY;
    if (!apiKey) return res.status(500).json({ error: 'Server missing GOOGLE_MAPS_API_KEY' });

    const meta = (await getSocialMetadata(url)) || {};
    const textSignals = [meta.title, meta.description, meta.author].filter(Boolean).join(' ');
    const bias = { latitude, longitude, radius };
    if (debug) {
      try {
        console.log('--- /api/social/resolve debug ---');
        console.log('url:', url);
        console.log('raw meta:', JSON.stringify(meta, null, 2));
        console.log('textSignals:', textSignals);
      } catch {}
    }
    // LLM-assisted extraction (if configured), merged with heuristic candidates
    const [geminiOut, openaiCandidates, heuristicCandidates] = await Promise.all([
      getGeminiCandidates(textSignals, bias, Boolean(debug)),
      getOpenAICandidates(textSignals, bias, Boolean(debug)),
      Promise.resolve(buildCandidates(textSignals)),
    ]);
    const geminiCandidates = Array.isArray(geminiOut?.queries) ? geminiOut.queries : [];
    const geminiModel = geminiOut?.model;
    const candidates = [...new Set([...(geminiCandidates || []), ...(openaiCandidates || []), ...(heuristicCandidates || [])])].slice(0, 8);

    const allResults = [];

    function haversineMeters(a, b) {
      const toRad = (x) => (x * Math.PI) / 180;
      const R = 6371000;
      const dLat = toRad(b.latitude - a.latitude);
      const dLng = toRad(b.longitude - a.longitude);
      const lat1 = toRad(a.latitude);
      const lat2 = toRad(b.latitude);
      const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
      return 2 * R * Math.asin(Math.sqrt(h));
    }

    for (const q of candidates) {
      // eslint-disable-next-line no-await-in-loop
      const results = await googleFindPlace(q, bias, apiKey);
      const qTokens = tokenize(q);
      results.forEach((p) => {
        const nameTokens = tokenize(`${p.name} ${(p.type || '')} ${(p.address || '')}`);
        const textSim = jaccardScore(qTokens, nameTokens);
        const keyBoost = keywordBoost(qTokens);
        const typeBoost = p.type ? 1 : 0;
        const ratingBoost = Math.min(1, (p.rating || 0) / 5);
        let distanceBoost = 0.5;
        let distanceMeters = null;
        if (latitude && longitude && p.latitude && p.longitude) {
          const origin = { latitude: Number(latitude), longitude: Number(longitude) };
          const dest = { latitude: Number(p.latitude), longitude: Number(p.longitude) };
          distanceMeters = haversineMeters(origin, dest);
          const radM = Math.max(100, Math.min(50000, Number(radius) || 5000));
          distanceBoost = 1 - Math.min(distanceMeters / radM, 1);
        }
        const score = 0.5 * textSim + 0.15 * keyBoost + 0.1 * (typeBoost ? 1 : 0) + 0.15 * distanceBoost + 0.1 * ratingBoost;
        allResults.push({ place: p, score, components: { query: q, textSim, keyBoost, typeBoost: typeBoost ? 1 : 0, distanceBoost, ratingBoost, distanceMeters } });
      });
    }

    // Dedupe by place id keeping highest score
    const byId = new Map();
    for (const r of allResults) {
      const existing = byId.get(r.place.id);
      if (!existing || r.score > existing.score) byId.set(r.place.id, r);
    }
    const ranked = [...byId.values()].sort((a, b) => b.score - a.score).slice(0, 8);
    const suggestions = ranked.map((r) => r.place);
    const resolved = suggestions[0];
    const response = { suggestions, resolved, meta: { title: meta.title, author: meta.author, source: meta.source } };
    if (debug) {
      response.debug = {
        candidates,
        geminiCandidates,
        geminiModel,
        openaiCandidates,
        scored: ranked.map((r) => ({ id: r.place.id, name: r.place.name, score: r.score, components: r.components })),
      };
    }
    return res.json(response);
  } catch (error) {
    return res.status(500).json({ error: 'Failed to resolve social link', message: error.message });
  }
});

// Extract LLM-filtered keywords from Instagram oEmbed
router.post('/social/ig/keywords', async (req, res) => {
  try {
    const { url, limit = 12, debug } = req.body || {};
    if (!url) return res.status(400).json({ error: 'url is required' });
    let host = '';
    try { host = new URL(url).hostname; } catch {}
    const isIG = /instagram\.com$/i.test(host) || host.includes('instagram.com');

    const meta = (isIG ? (await fetchOEmbedInstagram(url)) : null) || (await fetchOpenGraph(url)) || {};
    const textSignals = decodeHtmlEntities([meta.title, meta.description, meta.author].filter(Boolean).join(' '));
    const keywords = await getLLMKeywords(textSignals, limit);
    const response = { keywords, meta: { title: meta.title, author: meta.author, source: meta.source || 'unknown' } };
    if (debug) response.debug = { textSignals };
    return res.json(response);
  } catch (error) {
    return res.status(500).json({ error: 'Failed to extract IG keywords', message: error.message });
  }
});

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
 * Text search for places using Google Places Text Search (returns multiple results)
 * Query params: query (required), latitude?, longitude?, radius?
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

    const url = 'https://maps.googleapis.com/maps/api/place/textsearch/json';
    const params = {
      query,
      key: apiKey,
    };

    if (latitude && longitude) {
      params.location = `${latitude},${longitude}`;
      params.radius = Math.max(100, Math.min(50000, Number(radius) || 5000));
    }

    const { data } = await axios.get(url, { params });
    if (!Array.isArray(data?.results)) {
      return res.status(200).json({ places: [], count: 0, status: data?.status });
    }

    const places = data.results.slice(0, 10).map((r) => {
      const fnbTypeSet = new Set(['restaurant', 'cafe', 'bakery', 'bar', 'meal_takeaway', 'meal_delivery']);
      const primaryType = (r.types || []).find((t) => fnbTypeSet.has(t));
      return {
        id: r.place_id,
        name: r.name,
        latitude: r.geometry?.location?.lat,
        longitude: r.geometry?.location?.lng,
        rating: r.rating || 0,
        totalRatings: r.user_ratings_total || 0,
        priceLevel: r.price_level ?? null,
        address: r.formatted_address || r.vicinity || '',
        isOpen: r.opening_hours?.open_now ?? null,
        category: primaryType?.charAt(0).toUpperCase() + primaryType?.slice(1),
        type: primaryType,
        types: r.types || [],
      };
    });

    res.json({ places, count: places.length, status: data?.status });
  } catch (error) {
    res.status(500).json({ error: 'Failed to search place', message: error.message });
  }
});