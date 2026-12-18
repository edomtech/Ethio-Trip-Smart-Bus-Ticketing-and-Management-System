'use strict';

const fs = require('fs');
const path = require('path');
const scheduleService = require('./scheduleService');
const Company = require('../models/Company');
const { getPassengerDbContext } = require('./passengerContextService');

const KB_PATH = path.join(__dirname, '../data/aiKnowledgeBase.json');
const KNOWLEDGE_BASE = JSON.parse(fs.readFileSync(KB_PATH, 'utf8'));

const STOPWORDS = new Set((KNOWLEDGE_BASE.stopwords || []).map((w) => w.toLowerCase()));

// Build reverse synonym lookup: variant -> canonical concept token
const SYNONYM_TO_CANONICAL = new Map();
for (const [canonical, variants] of Object.entries(KNOWLEDGE_BASE.synonyms || {})) {
  const c = canonical.toLowerCase();
  SYNONYM_TO_CANONICAL.set(c, c);
  for (const v of variants) {
    SYNONYM_TO_CANONICAL.set(String(v).toLowerCase(), c);
  }
}

const stemToken = (token) => {
  if (!token || /[\u1200-\u137F]/.test(token)) return token;
  let t = token;
  if (t.length > 5 && t.endsWith('ations')) t = t.slice(0, -6);
  else if (t.length > 5 && t.endsWith('ation')) t = t.slice(0, -5);
  else if (t.length > 4 && t.endsWith('ing')) t = t.slice(0, -3);
  else if (t.length > 4 && t.endsWith('ed')) t = t.slice(0, -2);
  else if (t.length > 4 && t.endsWith('es')) t = t.slice(0, -2);
  else if (t.length > 3 && t.endsWith('s') && !t.endsWith('ss')) t = t.slice(0, -1);
  return t;
};

const normalizeText = (text) =>
  String(text || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s'-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const tokenize = (text, { keepStopwords = false } = {}) => {
  const norm = normalizeText(text);
  if (!norm) return [];
  const rawTokens = norm.split(/\s+/).filter(Boolean);
  const tokens = [];

  for (const raw of rawTokens) {
    if (!keepStopwords && STOPWORDS.has(raw)) continue;
    const stemmed = stemToken(raw);
    const canonical = SYNONYM_TO_CANONICAL.get(raw) || SYNONYM_TO_CANONICAL.get(stemmed);
    tokens.push(stemmed);
    if (canonical && canonical !== stemmed) {
      tokens.push(canonical);
    }
  }
  return tokens;
};

const buildTrigrams = (str) => {
  const s = ` ${normalizeText(str)} `;
  const grams = new Set();
  for (let i = 0; i <= s.length - 3; i += 1) {
    grams.add(s.slice(i, i + 3));
  }
  return grams;
};

const jaccardSimilarity = (setA, setB) => {
  if (!setA.size || !setB.size) return 0;
  let intersection = 0;
  for (const item of setA) {
    if (setB.has(item)) intersection += 1;
  }
  return intersection / (setA.size + setB.size - intersection);
};

const levenshtein = (a, b) => {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const dp = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = 0; i <= a.length; i += 1) dp[i][0] = i;
  for (let j = 0; j <= b.length; j += 1) dp[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[a.length][b.length];
};

// Build static TF-IDF retrieval index from aiKnowledgeBase.json
const buildIndex = () => {
  const intents = KNOWLEDGE_BASE.intents || [];
  const docFreq = new Map();
  const docs = intents.map((intent) => {
    const weightedTerms = new Map();
    const addTokens = (text, weight) => {
      for (const tok of tokenize(text)) {
        weightedTerms.set(tok, (weightedTerms.get(tok) || 0) + weight);
      }
    };

    addTokens(intent.title, 2.5);
    (intent.keywords || []).forEach((kw) => addTokens(kw, 3.0));
    (intent.utterances || []).forEach((u) => addTokens(u, 2.2));
    Object.values(intent.responses || {}).forEach((r) => addTokens(r, 0.7));

    for (const term of weightedTerms.keys()) {
      docFreq.set(term, (docFreq.get(term) || 0) + 1);
    }

    const trigramSet = new Set();
    for (const phrase of [...(intent.keywords || []), ...(intent.utterances || [])]) {
      for (const g of buildTrigrams(phrase)) trigramSet.add(g);
    }

    return {
      intent,
      weightedTerms,
      keywordsNorm: (intent.keywords || []).map((k) => normalizeText(k)),
      utterancesNorm: (intent.utterances || []).map((u) => normalizeText(u)),
      trigramSet,
    };
  });

  const N = Math.max(1, docs.length);
  const idf = new Map();
  for (const [term, df] of docFreq.entries()) {
    idf.set(term, Math.log((N + 1) / (df + 1)) + 1);
  }

  for (const doc of docs) {
    let normSq = 0;
    const tfidf = new Map();
    for (const [term, tf] of doc.weightedTerms.entries()) {
      const val = (1 + Math.log(tf)) * (idf.get(term) || 1);
      tfidf.set(term, val);
      normSq += val * val;
    }
    doc.tfidf = tfidf;
    doc.norm = Math.sqrt(normSq) || 1;
  }

  return { docs, idf };
};

const RETRIEVAL_INDEX = buildIndex();

const retrieveBestIntent = (query) => {
  const normQuery = normalizeText(query);
  const qTokens = tokenize(query);
  const qTf = new Map();
  for (const t of qTokens) {
    qTf.set(t, (qTf.get(t) || 0) + 1);
  }

  const qVec = new Map();
  let qNormSq = 0;
  for (const [term, count] of qTf.entries()) {
    const idfVal = RETRIEVAL_INDEX.idf.get(term) || 1.2;
    const val = (1 + Math.log(count)) * idfVal;
    qVec.set(term, val);
    qNormSq += val * val;
  }
  const qNorm = Math.sqrt(qNormSq) || 1;
  const qTrigrams = buildTrigrams(query);

  const ranked = RETRIEVAL_INDEX.docs.map((doc) => {
    let dot = 0;
    for (const [term, qVal] of qVec.entries()) {
      const dVal = doc.tfidf.get(term);
      if (dVal) dot += qVal * dVal;
    }
    const cosine = dot / (qNorm * doc.norm);

    let phraseBoost = 0;
    for (const kw of doc.keywordsNorm) {
      if (kw && normQuery.includes(kw)) {
        phraseBoost = Math.max(phraseBoost, kw.includes(' ') ? 0.45 : 0.25);
      }
    }
    for (const utt of doc.utterancesNorm) {
      if (utt && (normQuery === utt || normQuery.includes(utt))) {
        phraseBoost = Math.max(phraseBoost, 0.55);
      }
    }

    const trigramSim = jaccardSimilarity(qTrigrams, doc.trigramSet);
    const score = cosine * 0.72 + trigramSim * 0.28 + phraseBoost;

    return { intent: doc.intent, score, cosine, phraseBoost };
  });

  ranked.sort((a, b) => b.score - a.score);
  return ranked[0] || { intent: null, score: 0 };
};

const detectLanguage = (text, preferredLanguage = 'en') => {
  if (/[\u1200-\u137F]/.test(text)) return 'am';
  const norm = normalizeText(text);
  const omMarkers = [
    'akkam', 'nagaa', 'atoobisii', 'busii', 'tikkeettii', 'kaffaltii', 'kaffaluu',
    'haquu', 'deebii', 'maallaqa', 'teessoo', 'sagantaa', 'barbaada', 'barbaaduu',
    'finfinnee', 'hawaasaa', 'baahir daar', 'boru', "har'a", 'irraa', 'gara', 'maal',
    'eessa', 'yoom', 'akkamitti', 'galmaa', 'jechadarbii', 'gargaarsa', 'deeggarsa',
    'hir\'ina', 'naaf', 'dhaabbata', 'imala',
  ];
  if (omMarkers.some((m) => norm.includes(m))) return 'om';
  if (['am', 'om', 'en'].includes(preferredLanguage) && norm.split(' ').length <= 2 && /^(hi|hey|ok|thanks)$/i.test(norm)) {
    return preferredLanguage;
  }
  return 'en';
};

const formatDate = (dateObj) => {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

// Build alias -> canonical lookup sorted longest-first for accurate city matching
const CITY_ALIASES = [];
for (const entry of KNOWLEDGE_BASE.cities || []) {
  for (const alias of entry.aliases || []) {
    CITY_ALIASES.push({ alias: alias.toLowerCase(), canonical: entry.canonical });
  }
}
CITY_ALIASES.sort((a, b) => b.alias.length - a.alias.length);

const matchCityText = (fragment) => {
  const lower = normalizeText(fragment);
  if (!lower) return null;
  for (const { alias, canonical } of CITY_ALIASES) {
    if (lower.includes(alias)) return canonical;
  }
  // Fuzzy word match for minor spelling mistakes (ASCII aliases >= 5 chars)
  const words = lower.split(/\s+/).filter((w) => w.length >= 4);
  for (let i = 0; i < words.length; i += 1) {
    const oneWord = words[i];
    const twoWords = i + 1 < words.length ? `${words[i]} ${words[i + 1]}` : '';
    for (const { alias, canonical } of CITY_ALIASES) {
      if (alias.length < 5 || /[\u1200-\u137F]/.test(alias)) continue;
      if (twoWords && levenshtein(twoWords, alias) <= 2) return canonical;
      if (!alias.includes(' ') && levenshtein(oneWord, alias) <= (alias.length >= 7 ? 2 : 1)) {
        return canonical;
      }
    }
  }
  return null;
};

const extractSearchParameters = (text, history = []) => {
  const lower = String(text || '').toLowerCase();
  let origin = null;
  let destination = null;

  // 1. Amharic "ከ X ወደ Y"
  const amharicMatch = text.match(/ከ\s*([^\s]+(?:\s+[^\s]+)?)\s*ወደ\s*([^\s]+(?:\s+[^\s]+)?)/i);
  if (amharicMatch) {
    origin = matchCityText(amharicMatch[1]);
    destination = matchCityText(amharicMatch[2]);
  }

  // 2. Oromoo "X irraa gara Y"
  if (!origin || !destination) {
    const omMatch = lower.match(/([a-zA-Z'\s]+?)\s+irraa\s+gara\s+([a-zA-Z'\s]+)/i);
    if (omMatch) {
      origin = matchCityText(omMatch[1]) || origin;
      destination = matchCityText(omMatch[2]) || destination;
    }
  }

  // 3. English "from X to Y" or "X to Y"
  if (!origin || !destination) {
    const fromToMatch = lower.match(/(?:from\s+)?([a-zA-Z\s]+?)\s+to\s+([a-zA-Z\s]+)/i);
    if (fromToMatch) {
      const candFrom = matchCityText(fromToMatch[1]);
      const candTo = matchCityText(fromToMatch[2]);
      if (candFrom) origin = candFrom;
      if (candTo) destination = candTo;
    }
  }

  // 4. Ordered scan of city occurrences in text
  if (!origin || !destination) {
    const norm = normalizeText(text);
    const hits = [];
    for (const { alias, canonical } of CITY_ALIASES) {
      if (alias.length < 3) continue;
      const idx = norm.indexOf(alias);
      if (idx !== -1 && !hits.some((h) => h.canonical === canonical)) {
        hits.push({ idx, canonical });
      }
    }
    hits.sort((a, b) => a.idx - b.idx);

    if (hits.length >= 2) {
      origin = origin || hits[0].canonical;
      destination = destination || hits[1].canonical;
    } else if (hits.length === 1) {
      const onlyCity = hits[0].canonical;
      if (lower.includes('to ') || lower.includes('ወደ') || lower.includes('gara ')) {
        destination = destination || onlyCity;
      } else {
        origin = origin || onlyCity;
      }
    } else {
      const fuzzySingle = matchCityText(text);
      if (fuzzySingle) {
        if (lower.includes('to ') || lower.includes('ወደ') || lower.includes('gara ')) {
          destination = fuzzySingle;
        } else {
          origin = fuzzySingle;
        }
      }
    }
  }

  // 5. Recover missing city from recent conversation turn if assistant asked for it
  if ((origin && !destination) || (!origin && destination)) {
    const recent = (Array.isArray(history) ? history : []).slice(-4);
    for (let i = recent.length - 1; i >= 0; i -= 1) {
      const msgText = recent[i]?.content || recent[i]?.text || '';
      const prevCity = matchCityText(msgText);
      if (prevCity && prevCity !== (origin || destination)) {
        if (!origin) origin = prevCity;
        else if (!destination) destination = prevCity;
        break;
      }
    }
  }

  let date = formatDate(new Date());
  if (lower.includes('day after tomorrow') || text.includes('ከነገ ወዲያ') || lower.includes('iftaan')) {
    const dat = new Date();
    dat.setDate(dat.getDate() + 2);
    date = formatDate(dat);
  } else if (lower.includes('tomorrow') || text.includes('ነገ') || lower.includes('boru')) {
    const tom = new Date();
    tom.setDate(tom.getDate() + 1);
    date = formatDate(tom);
  } else {
    const isoDateMatch = text.match(/\b(202\d-[01]\d-[0-3]\d)\b/);
    if (isoDateMatch) {
      date = isoDateMatch[1];
    }
  }

  let passengers = 1;
  const paxMatch = text.match(/(\d+)\s*(?:passenger|passengers|seats|seat|people|person|ሰው|ወንበር|ተሳፋሪ|nama|teessoo)/i);
  if (paxMatch) {
    passengers = Math.max(1, Math.min(10, parseInt(paxMatch[1], 10)));
  }

  return { origin, destination, date, passengers };
};

const renderTemplate = (tpl, vars = {}) =>
  String(tpl || '').replace(/\{\{(\w+)\}\}/g, (_, k) => (vars[k] !== undefined ? vars[k] : ''));

const formatScheduleLine = (s, lang) => {
  const company = s.companyId?.companyName || 'Ethio Trip';
  const from = s.route?.from || 'Origin';
  const to = s.route?.to || 'Destination';
  if (lang === 'am') {
    return `• **${company}**: ${from} ➔ ${to} | ቀን: ${s.date} | መነሻ: ${s.departureTime} | ዋጋ: ${s.price} ብር | ክፍት ወንበሮች: ${s.availableSeats}`;
  }
  if (lang === 'om') {
    return `• **${company}**: ${from} ➔ ${to} | Guyyaa: ${s.date} | Sa'aatii: ${s.departureTime} | Gatii: ETB ${s.price} | Teessoo banaa: ${s.availableSeats}`;
  }
  return `• **${company}**: ${from} ➔ ${to} | Date: ${s.date}, Departs: ${s.departureTime} | Fare: ETB ${s.price} | Open Seats: ${s.availableSeats}`;
};

const askAssistant = async (prompt, conversationHistory = [], authenticatedUser = null) => {
  if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
    const err = new Error('Prompt is required');
    err.statusCode = 400;
    throw err;
  }

  const query = prompt.trim();
  const lower = query.toLowerCase();
  const lang = detectLanguage(query, authenticatedUser?.preferredLanguage);
  const isLoggedIn = !!(authenticatedUser && (authenticatedUser._id || authenticatedUser.id));
  const passengerName = authenticatedUser?.name || authenticatedUser?.firstName || 'Passenger';

  // 1. Restricted admin/staff/conductor scope guard
  const restrictedKeywords = [
    'delete route', 'delete schedule', 'delete bus', 'delete user',
    'add bus', 'add route', 'create route', 'create schedule',
    'approve refund', 'reject refund', 'approve payment', 'verify payment',
    'conductor scan', 'conductor validate', 'offline scanner',
    'admin panel', 'manage staff', 'manage conductor', 'drop database',
  ];
  if (restrictedKeywords.some((kw) => lower.includes(kw))) {
    const replies = {
      am: 'ይቅርታ፤ እኔ የተጓዦች ረዳት ብቻ ነኝ። የአስተዳዳሪ፣ የኩባንያ ሠራተኛ ወይም የኮንዳክተር ሥራዎችን ማከናወን አልችልም። አውቶቡስ ለመፈለግ፣ ቲኬት ለመያዝ ወይም የክፍያ መመሪያዎችን ለመጠየቅ ልረዳዎ እችላለሁ።',
      om: 'Dhiifama; ani gargaaraa imaltootaa qofa. Hojii bulchiinsaa, hojjetaa ykn kondaktaraa raawwachuu hin danda\'u. Atoobisii barbaaduu fi odeeffannoo imalaaf si gargaaruu nan danda\'a.',
      en: 'I am strictly authorized for passenger travel assistance only (searching bus schedules, seat availability, booking guidance, payments, and refund rules). I cannot perform administrative, staff, or conductor operations.',
    };
    return {
      reply: replies[lang],
      source: 'ethiotrip_passenger_scope_guard',
      language: lang,
      extractedSearch: null,
    };
  }

  // 2. Direct DB write / auto-booking guard
  const isDirectDbOrAutoWrite =
    lower.includes('insert into') ||
    lower.includes('delete from') ||
    lower.includes('query db') ||
    lower.includes('access database') ||
    lower.includes('book for me now') ||
    lower.includes('book this for me') ||
    lower.includes('reserve for me') ||
    lower.includes('create booking for me') ||
    query.includes('ትኬት ቁረጥልኝ') ||
    query.includes('መዝግብልኝ');

  if (isDirectDbOrAutoWrite) {
    const replies = {
      am: 'ለደህንነትዎ ሲባል በቀጥታ የዳታቤዝ ትዕዛዞችን ማከናወን ወይም ትኬቶችን በራስ-ሰር መቁረጥ አልችልም። እባክዎ በ"Search & Book Bus" ገጽ ላይ ወንበርዎን በመምረጥ በChapa ወይም በደረሰኝ ክፍያ ይፈጽሙ።',
      om: 'Nageenya keetiif jedhee kallattiin daataabeezii hin tuqu, akkasumas bakka kee bu\'ee tikkeettii hin kutu. Maaloo fuula "Search & Book Bus" irraa teessoo filadhu.',
      en: 'For your security and data integrity, I cannot write to the database or book seats automatically on your behalf. Please select your seats on the interactive bus layout in Search & Book Bus and complete checkout.',
    };
    return {
      reply: replies[lang],
      source: 'ethiotrip_security_guard',
      language: lang,
      extractedSearch: null,
    };
  }

  // 3. Out-of-scope guard (non-transit queries)
  const outOfScopePatterns = [
    /\b(write\s+(?:a\s+)?(?:code|program|python|javascript|script|essay|story|poem|song|recipe))\b/i,
    /\b(python|javascript|typescript|c\+\+|java\b|html|css|sql|function\s*\(|def\s+[a-z_])/i,
    /\b(who\s+is\s+the\s+president|prime\s+minister|capital\s+of|weather\s+in|forecast\s+for)\b/i,
    /\b(tell\s+me\s+a\s+joke|write\s+an\s+essay|solve\s+math|do\s+my\s+homework)\b/i,
    /\b(crypto|bitcoin|ethereum|forex\s+trading|stock\s+market)\b/i,
    /\b(flights?\s+to|airline|hotel\s+in|train\s+in|subway|eurostar|uber|lyft)\b/i,
  ];
  const hasCity = Boolean(matchCityText(query));
  const hasTransitKeyword =
    hasCity ||
    ['ethio', 'trip', 'bus', 'ticket', 'seat', 'chapa', 'telebirr', 'cbe', 'schedule', 'route', 'fare', 'refund', 'cancel', 'hold', 'አውቶቡስ', 'ትኬት', 'ጉዞ', 'ክፍያ', 'ወንበር', 'atoobisii', 'tikkeettii', 'kaffaltii']
      .some((kw) => lower.includes(kw));

  if (!hasTransitKeyword && outOfScopePatterns.some((pattern) => pattern.test(lower))) {
    const replies = {
      am: 'ይቅርታ፤ እኔ የኢትዮ ትሪፕ (Ethio Trip) የአውቶቡስ ትኬት አገልግሎት ረዳት ብቻ ነኝ። አጠቃላይ ዕውቀት፣ የኮዲንግ ወይም ከአውቶቡስ ጉዞ ውጪ ያሉ ጥያቄዎችን መመለስ አልችልም።',
      om: 'Dhiifama; ani gargaaraa imala atoobisii Ethio Trip qofa. Gaaffiiwwan imalaan ala ta\'an deebisuu hin danda\'u.',
      en: 'I am exclusively the Ethio Trip Passenger Travel Assistant. I can only help with Ethiopian intercity bus schedules, seat reservations, fares, payments, e-tickets, and cancellations/refunds.',
    };
    return {
      reply: replies[lang],
      source: 'ethiotrip_scope_guard',
      language: lang,
      extractedSearch: null,
    };
  }

  // 4. Extract city/date/passenger entities + run static TF-IDF NLP retrieval
  const { origin, destination, date, passengers } = extractSearchParameters(query, conversationHistory);
  const { intent, score } = retrieveBestIntent(query);

  // 5. If user mentions origin & destination, execute live schedule retrieval immediately
  if (origin && destination && origin !== destination) {
    try {
      const schedules = await scheduleService.searchSchedules({ from: origin, to: destination, date });
      const count = Array.isArray(schedules) ? schedules.length : 0;
      const topList = (schedules || []).slice(0, 5).map((s) => formatScheduleLine(s, lang)).join('\n');

      let reply = '';
      if (lang === 'am') {
        reply = count > 0
          ? `ከ**${origin}** ወደ **${destination}** በቀን **${date}** ${count} የሚገኙ አውቶቡሶች ተገኝተዋል፦\n\n${topList}\n\nየፍለጋ ቅጹን አዘጋጅቼልዎታለሁ — "Search Buses" ን በመጫን ወንበር መምረጥ ይችላሉ!`
          : `ከ**${origin}** ወደ **${destination}** በቀን **${date}** የተመዘገበ አውቶቡስ አልተገኘም። እባክዎ ሌላ ቀን ይሞክሩ ወይም ያሉትን መርሃ-ግብሮች ይመልከቱ።`;
      } else if (lang === 'om') {
        reply = count > 0
          ? `**${origin}** irraa gara **${destination}** guyyaa **${date}** atoobisoonni ${count} argamaniiru:\n\n${topList}\n\nGuca barbaachaa siif guuteera — teessoo filachuuf itti fufi!`
          : `**${origin}** irraa gara **${destination}** guyyaa **${date}** sagantaan atoobisii hin argamne. Maaloo guyyaa biraa yaali.`;
      } else {
        reply = count > 0
          ? `Found **${count}** scheduled bus trip(s) from **${origin}** to **${destination}** on **${date}**:\n\n${topList}\n\nI have prepared your search details below so you can jump straight to seat selection!`
          : `No scheduled buses were found from **${origin}** to **${destination}** on **${date}**. Try searching another travel date or ask *"show available buses"* to see all upcoming trips.`;
      }

      return {
        reply,
        toolExecuted: 'searchBuses',
        intent: 'search_buses',
        confidence: Number(Math.max(score, 0.85).toFixed(3)),
        language: lang,
        source: 'ethiotrip_static_nlp_retrieval',
        extractedSearch: { origin, destination, date, passengers },
        schedulesCount: count,
      };
    } catch (err) {
      console.error('[AIService] Schedule retrieval error:', err.message);
    }
  }

  // 6. If only one city was provided and user intends to find buses, prompt for the missing city
  if ((origin && !destination) || (!origin && destination)) {
    const knownCity = origin || destination;
    const missingRole = origin ? 'destination' : 'origin';
    const replies = {
      am: `**${knownCity}** ተገኝቷል። እባክዎ ${missingRole === 'destination' ? 'የመድረሻ' : 'የመነሻ'} ከተማውንም ይጥቀሱ (ለምሳሌ፡ *ከ${knownCity} ወደ ...*)።`,
      om: `Magaalaan **${knownCity}** argameera. Maaloo magaalaa ${missingRole === 'destination' ? 'gahumsaa' : 'ka\'umsaa'} dabalataan naaf himi.`,
      en: `I detected **${knownCity}**. Please also share your ${missingRole} city (for example: *"${origin ? `From ${knownCity} to Bahir Dar` : `From Addis Ababa to ${knownCity}`}"*) so I can check live bus schedules.`,
    };
    return {
      reply: replies[lang],
      intent: 'clarify_route',
      confidence: 0.75,
      language: lang,
      source: 'ethiotrip_static_nlp_retrieval',
      extractedSearch: null,
    };
  }

  // 7. Action-driven intents using live DB retrieval (backed by JSON intent classification)
  const intentId = intent?.id;

  if (intent?.action === 'list_available_buses') {
    try {
      const schedules = await scheduleService.searchSchedules(date && /\b202\d-/.test(query) ? { date } : {});
      const count = Array.isArray(schedules) ? schedules.length : 0;
      if (count > 0) {
        const list = schedules.slice(0, 6).map((s) => formatScheduleLine(s, lang)).join('\n');
        const replies = {
          am: `በአሁኑ ጊዜ በኢትዮ ትሪፕ የሚገኙ ንቁ የአውቶቡስ መርሃ-ግብሮች (${count} ተገኝተዋል)፦\n\n${list}\n\nትኬት ለመያዝ **"Search & Book Bus"** ን ይክፈቱ!`,
          om: `Sagantaalee atoobisii Ethio Trip irra jiran (${count} argamaniiru):\n\n${list}\n\nTeessoo qabachuuf **"Search & Book Bus"** banaa!`,
          en: `Here are the live available bus schedules on Ethio Trip (**${count}** upcoming trip(s)):\n\n${list}\n\nOpen **Search & Book Bus** or tell me your route and date to filter further.`,
        };
        return {
          reply: replies[lang],
          toolExecuted: 'listAvailableBuses',
          intent: intentId,
          confidence: Number(score.toFixed(3)),
          language: lang,
          source: 'ethiotrip_static_nlp_retrieval',
          extractedSearch: null,
          schedulesCount: count,
        };
      }
      const noTrips = {
        am: 'በአሁኑ ሰዓት የተመዘገበ ንቁ የአውቶቡስ መርሃ-ግብር የለም። እባክዎ ቆየት ብለው ይሞክሩ።',
        om: 'Yeroo ammaa sagantaan atoobisii banaa ta\'e hin jiru.',
        en: 'There are currently no upcoming scheduled buses published. Please check back shortly.',
      };
      return {
        reply: noTrips[lang],
        intent: intentId,
        confidence: Number(score.toFixed(3)),
        language: lang,
        source: 'ethiotrip_static_nlp_retrieval',
        extractedSearch: null,
        schedulesCount: 0,
      };
    } catch (err) {
      console.error('[AIService] listAvailableBuses error:', err.message);
    }
  }

  if (intent?.action === 'list_companies') {
    try {
      const activeCompanies = await Company.find({ status: 'active' }).select('companyName city rating').sort({ companyName: 1 }).lean();
      if (activeCompanies.length > 0) {
        const list = activeCompanies
          .map((c) => `• **${c.companyName}** (${c.city || 'Ethiopia'} · ★ ${Number(c.rating || 4.8).toFixed(1)})`)
          .join('\n');
        const replies = {
          am: `በኢትዮ ትሪፕ ላይ በንቃት የሚሰሩ የተመዘገቡ የአውቶቡስ ኩባንያዎች (${activeCompanies.length})፦\n\n${list}`,
          om: `Dhaabbilee atoobisii Ethio Trip irratti galmaa'an (${activeCompanies.length}):\n\n${list}`,
          en: `Active partner bus operators currently registered on Ethio Trip (**${activeCompanies.length}**):\n\n${list}`,
        };
        return {
          reply: replies[lang],
          intent: intentId,
          confidence: Number(score.toFixed(3)),
          language: lang,
          source: 'ethiotrip_static_nlp_retrieval',
          extractedSearch: null,
        };
      }
    } catch (err) {
      console.warn('[AIService] Company lookup error:', err.message);
    }
  }

  if (intent?.action === 'my_bookings' || (isLoggedIn && /\b(my\s+(?:booking|ticket|payment|refund)|ትኬቴ|ቦታዬ|tikkeettii koo)\b/i.test(query))) {
    if (!isLoggedIn) {
      const replies = {
        am: 'የግል ትኬቶችዎን፣ ክፍያዎችዎን ወይም የተመላሽ ሁኔታዎን ለማየት እባክዎ መጀመሪያ ወደ ተጓዥ መለያዎ ይግቡ (Sign In)።',
        om: 'Tikkeettii, kaffaltii ykn haala deebii maallaqaa keessan ilaaluuf jalqaba gara herrega keessaniitti seenaa (Login).',
        en: 'Please **sign in** to your passenger account to view your personal bookings, active e-tickets, pending payments, or refund status.',
      };
      return {
        reply: replies[lang],
        intent: 'my_bookings_status',
        requiresLogin: true,
        language: lang,
        source: 'ethiotrip_passenger_login_guard',
        extractedSearch: null,
      };
    }

    try {
      const ctx = await getPassengerDbContext(authenticatedUser);
      const bookings = ctx.bookings || [];
      const activeTickets = (ctx.tickets || []).filter((t) => t.status === 'ACTIVE');
      const pendingPayments = bookings.filter((b) => b.status === 'PENDING_PAYMENT');
      const refunds = ctx.refunds || [];

      if (bookings.length === 0) {
        const replies = {
          am: `ሰላም ${passengerName}፤ እስካሁን የተመዘገበ ትኬት የለዎትም። **Search & Book Bus** ን በመጠቀም መጓዝ የሚፈልጉበትን አውቶቡስ መፈለግ ይችላሉ!`,
          om: `Akkam ${passengerName}; hanga ammaatti qabannaa tikkeettii hin qabdu. **Search & Book Bus** fayyadamuun imala barbaadi!`,
          en: `Hi ${passengerName}, you don't have any bookings on your account yet. Use **Search & Book Bus** to reserve your first trip!`,
        };
        return {
          reply: replies[lang],
          intent: 'my_bookings_status',
          language: lang,
          source: 'ethiotrip_static_nlp_retrieval',
          extractedSearch: null,
        };
      }

      const recentLines = bookings.slice(0, 4).map((b) => {
        const from = b.route?.from || 'Origin';
        const to = b.route?.to || 'Destination';
        const dStr = b.schedule?.date || b.outboundLeg?.date || '';
        return `• **${b.ticketNumber}** (${b.company?.companyName || 'Bus'}): ${from} ➔ ${to} ${dStr ? `(${dStr})` : ''} — **${b.status}** (${b.paymentStatus})`;
      }).join('\n');

      const replies = {
        am: `ሰላም ${passengerName}፤ የመለያዎ ማጠቃለያ፦\n• ንቁ ኢ-ትኬቶች: **${activeTickets.length}** | ክፍያ በመጠባበቅ ላይ: **${pendingPayments.length}** | የተመላሽ ጥያቄዎች: **${refunds.length}**\n\n**የቅርብ ጊዜ ትኬቶችዎ፦**\n${recentLines}`,
        om: `Akkam ${passengerName}; cuunfaa herrega keetii:\n• E-Tikkeettii hojjetu: **${activeTickets.length}** | Kaffaltii eeggatu: **${pendingPayments.length}** | Gaaffii deebii: **${refunds.length}**\n\n**Qabannaa dhiyoo:**\n${recentLines}`,
        en: `Hi ${passengerName}, here is your account summary:\n• Active E-Tickets: **${activeTickets.length}** | Pending Payment: **${pendingPayments.length}** | Refund Requests: **${refunds.length}**\n\n**Recent Bookings:**\n${recentLines}`,
      };

      return {
        reply: replies[lang],
        intent: 'my_bookings_status',
        language: lang,
        source: 'ethiotrip_static_nlp_retrieval',
        extractedSearch: null,
      };
    } catch (err) {
      console.warn('[AIService] Passenger context lookup failed:', err.message);
    }
  }

  // 8. Return best retrieved static JSON knowledge entry if score meets threshold
  const CONFIDENCE_THRESHOLD = 0.08;
  if (intent && score >= CONFIDENCE_THRESHOLD) {
    const rawResponse = intent.responses?.[lang] || intent.responses?.en || '';
    const nameSuffix = isLoggedIn ? ` ${passengerName}` : '';
    const reply = renderTemplate(rawResponse, { nameSuffix });

    return {
      reply,
      intent: intent.id,
      category: intent.category,
      confidence: Number(score.toFixed(3)),
      language: lang,
      source: 'ethiotrip_static_nlp_retrieval',
      extractedSearch: null,
    };
  }

  // 9. Low-confidence helpful fallback in detected language
  const fallbackReplies = {
    am: 'ጥያቄዎን በትክክል ለመመለስ እንድችል ስለሚከተሉት አንዱን ይጠይቁኝ፦\n• *"ያሉ አውቶቡሶችን አሳየኝ"* ወይም *"ነገ ከአዲስ አበባ ወደ ባህር ዳር"*\n• *"ትኬት እንዴት ልቁረጥ?"* ወይም *"የ15 ደቂቃ ወንበር መያዣ"*\n• *"በChapa እና Telebirr እንዴት ልክፈል?"*\n• *"ስረዛ እና የተመላሽ ገንዘብ ደንብ"*\n• *"የኔን ትኬቶች አሳየኝ"*',
    om: 'Gaaffii kee sirriitti deebisuuf waan armaan gadii keessaa tokko na gaafadhu:\n• *"Atoobisiiwwan jiran naaf agarsiisi"* ykn *"Finfinnee irraa gara Baahir Daar boru"*\n• *"Akkamittin tikkeettii qabadha?"*\n• *"Karaa Chapa fi Telebirr akkamitti kaffalu?"*\n• *"Seera haquu fi deebii maallaqaa"*',
    en: 'I want to make sure I answer accurately! Try asking me about:\n• **Bus Schedules:** *"Show available buses"* or *"Buses from Addis Ababa to Bahir Dar tomorrow"*\n• **Booking & Seat Hold:** *"How to book a ticket"* or *"How long are seats held?"*\n• **Payments:** *"How to pay with Chapa, Telebirr, or CBE?"*\n• **E-Tickets & Refunds:** *"How to download my QR ticket"* or *"Cancellation and refund policy"*\n• **Your Account:** *"Show my bookings"*',
  };

  return {
    reply: fallbackReplies[lang],
    intent: 'fallback_guidance',
    confidence: Number(score.toFixed(3)),
    language: lang,
    source: 'ethiotrip_static_nlp_retrieval',
    extractedSearch: null,
  };
};

module.exports = {
  askAssistant,
  extractSearchParameters,
  retrieveBestIntent,
  detectLanguage,
};
