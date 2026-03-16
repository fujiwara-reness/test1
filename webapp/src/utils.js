// Geocoding and Storage Utilities

// Cache Keys
const STORAGE_KEY_GEO = 'reins_geo_cache';
const STORAGE_KEY_KNOWN_IDS = 'reins_known_ids';
const STORAGE_KEY_FAVORITES = 'reins_favorites';

// 1. Geocoding Service (with Cache)
export async function geocodeAddress(address, apiKey) {
    if (!address) return null;

    // Check Cache
    const cacheRaw = localStorage.getItem(STORAGE_KEY_GEO);
    const cache = cacheRaw ? JSON.parse(cacheRaw) : {};

    if (cache[address]) {
        return cache[address];
    }

    // Rate limit buffer (simple sleep)
    await new Promise(r => setTimeout(r, 300));

    // Fetch from API
    const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(address)}&key=${apiKey}`;

    try {
        const res = await fetch(url);
        const json = await res.json();

        if (json.status === 'OK' && json.results?.[0]) {
            const location = json.results[0].geometry.location;

            // Update Cache
            cache[address] = location;
            localStorage.setItem(STORAGE_KEY_GEO, JSON.stringify(cache));

            return location;
        } else {
            console.warn(`Geocode failed for ${address}: ${json.status}`);
            return null;
        }
    } catch (e) {
        console.error("Geocode Error:", e);
        return null;
    }
}

// 2. New Item Detection Logic
export function checkAndMarkNewItems(items) {
    const rawIds = localStorage.getItem(STORAGE_KEY_KNOWN_IDS);
    const knownIds = new Set(rawIds ? JSON.parse(rawIds) : []);
    const newIdsFound = [];

    const processed = items.map(item => {
        const isNew = !knownIds.has(item.id);
        if (isNew) {
            newIdsFound.push(item.id);
        }
        return { ...item, isNew };
    });

    return { processed, knownIds, newIdsFound };
}

// 3. Save New IDs (Call this after user sees them)
export function saveNewIds(idsToSave) {
    const rawIds = localStorage.getItem(STORAGE_KEY_KNOWN_IDS);
    const knownIds = new Set(rawIds ? JSON.parse(rawIds) : []);

    idsToSave.forEach(id => knownIds.add(id));

    localStorage.setItem(STORAGE_KEY_KNOWN_IDS, JSON.stringify(Array.from(knownIds)));
}

// 4. Property History Storage (by Building Name)
const STORAGE_KEY_HISTORY = 'reins_property_history';

// Helper to create a content hash for comparison
function getPropertyContentHash(item) {
    return JSON.stringify({
        price: item.price || '-',
        area: item.area || '-',
        layout: item.layout || '-',
        floor: item.floor || '-',
        transaction_mode: item.transaction_mode || '-',
        company: item.company || '-',
        phone: item.phone || '-',
        type: item.type || 'listing', // NEW
        contract_date: item.contract_date || '-', // NEW
        source: item.source, // Persist Source
        url: item.url,       // Persist URL
    });
}

export function savePropertyHistory(item) {
    if (!item.building_name) return { saved: false, hasChanges: false };

    const rawHistory = localStorage.getItem(STORAGE_KEY_HISTORY);
    const history = rawHistory ? JSON.parse(rawHistory) : {};

    const buildingName = item.building_name;
    if (!history[buildingName]) {
        history[buildingName] = [];
    }

    const newContentHash = getPropertyContentHash(item);

    // Check if content already exists (regardless of ID)
    const existingWithSameContent = history[buildingName].find(h =>
        getPropertyContentHash(h) === newContentHash
    );

    if (existingWithSameContent) {
        return { saved: false, hasChanges: false }; // No changes, don't save
    }

    // Add new entry (content is different)
    history[buildingName].push({
        id: item.id,
        // Map Display Fields
        building_name: item.building_name,
        address: item.address,
        station: item.station,
        walk_minutes: item.walk_minutes,
        built_year: item.built_year,
        // Metadata
        price: item.price || '-',
        area: item.area || '-',
        layout: item.layout || '-',
        floor: item.floor || '-',
        transaction_mode: item.transaction_mode || '-',
        company: item.company || '-',
        phone: item.phone || '-',
        type: item.type || 'listing', // NEW
        contract_date: item.contract_date || '-', // NEW
        source: item.source, // NEW
        url: item.url,       // NEW
        importedAt: new Date().toISOString()
    });

    localStorage.setItem(STORAGE_KEY_HISTORY, JSON.stringify(history));
    return { saved: true, hasChanges: true };
}

// Check if property has changes compared to history
export function hasPropertyChanges(item) {
    if (!item.building_name) return true; // No building name = treat as new

    const rawHistory = localStorage.getItem(STORAGE_KEY_HISTORY);
    if (!rawHistory) return true; // No history = new

    const history = JSON.parse(rawHistory);
    const buildingHistory = history[item.building_name];
    if (!buildingHistory || buildingHistory.length === 0) return true;

    const newContentHash = getPropertyContentHash(item);
    const hasMatchingContent = buildingHistory.some(h =>
        getPropertyContentHash(h) === newContentHash
    );

    return !hasMatchingContent; // Has changes if no matching content found
}

export function getPropertyHistory(buildingName) {
    if (!buildingName) return [];

    const rawHistory = localStorage.getItem(STORAGE_KEY_HISTORY);
    if (!rawHistory) return [];

    const history = JSON.parse(rawHistory);
    return history[buildingName] || [];
}

// Retrieve ALL historical items (flattened)
export function getAllHistoricalItems() {
    const rawHistory = localStorage.getItem(STORAGE_KEY_HISTORY);
    if (!rawHistory) return [];

    const history = JSON.parse(rawHistory);
    const allItems = [];

    Object.values(history).forEach(buildingItems => {
        buildingItems.forEach(item => {
            // Only include items that have an address (required for map)
            if (item.address) {
                // Determine if it should be marked as read (it's history, so logically read)
                allItems.push({ ...item, isNew: false });
            }
        });
    });

    return allItems;
}

// Clear ALL Storage (Factory Reset)
export function clearAllStorage() {
    localStorage.removeItem(STORAGE_KEY_KNOWN_IDS);
    localStorage.removeItem(STORAGE_KEY_HISTORY);
    // Note: We deliberately KEEP the Geo Cache (STORAGE_KEY_GEO) to save API calls
}

// --- Favorites Handling ---
export function getFavorites() {
    const raw = localStorage.getItem(STORAGE_KEY_FAVORITES);
    return raw ? JSON.parse(raw) : [];
}

export function saveFavorites(favorites) {
    localStorage.setItem(STORAGE_KEY_FAVORITES, JSON.stringify(favorites));
}

// --- Parsing Utilities for Filtering ---

// "2,980万円" -> 2980
export function parsePrice(priceStr) {
    if (!priceStr) return 0;
    const clean = priceStr.replace(/[^\d]/g, '');
    return parseInt(clean, 10) || 0;
}

// "70.00㎡"Or"70.00m2" -> 70.00
export function parseArea(areaStr) {
    if (!areaStr) return 0;
    const clean = areaStr.replace(/[^\d.]/g, '');
    return parseFloat(clean) || 0;
}

// "1980年（昭和55年） 4月" -> 1980
// "2023年 1月" -> 2023
export function parseBuiltYear(yearStr) {
    if (!yearStr) return 0;
    const match = yearStr.match(/(\d{4})年/);
    return match ? parseInt(match[1], 10) : 0;
}

// "徒歩 5分" -> 5
export function parseWalkMinutes(walkStr) {
    if (!walkStr) return 999; // Unknown = treat as far
    const match = walkStr.match(/(\d+)分/);
    return match ? parseInt(match[1], 10) : 999;
}

// "5階" -> 5, "B1階" -> -1
export function parseFloor(floorStr) {
    if (!floorStr) return 0;
    // Simple parsing: just get first number. "3階"->3.
    // If needed to handle B1, we can improve later.
    const match = floorStr.match(/(\d+)階/);
    return match ? parseInt(match[1], 10) : 0;
}

// "3LDK" -> { count: 3, type: "LDK" }
// "ワンルーム" -> { count: 1, type: "ワンルーム" }
// "1R" -> { count: 1, type: "ワンルーム" }
export function parseLayout(layoutStr) {
    if (!layoutStr) return { count: 0, type: '不明' };

    // Normalize string: half-width alphanumeric, trim
    let n = layoutStr.replace(/[０-９]/g, s => String.fromCharCode(s.charCodeAt(0) - 0xFEE0));
    n = n.replace(/[\uff21-\uff3a\uff41-\uff5a]/g, s => String.fromCharCode(s.charCodeAt(0) - 0xFEE0)).trim();

    // Handle "One Room" variations
    if (n === 'ワンルーム' || n.toUpperCase() === '1R') {
        return { count: 1, type: 'ワンルーム' };
    }

    // Standard format: Number + Type (e.g., 3LDK, 1DK)
    // Also handles S (Service room) like 2SLDK
    const match = n.match(/^(\d+)([a-zA-Z]+)/);
    if (match) {
        let type = match[2].toUpperCase();
        // Check if type matches user's list, otherwise just return as is
        return { count: parseInt(match[1], 10), type: type };
    }

    return { count: 0, type: '不明' };
}

// "令和 8年 1月31日" -> Date
export function parseJapaneseEraDate(eraStr) {
    if (!eraStr) return null;
    // Normalize spaces and numbers
    const n = eraStr.replace(/[０-９]/g, s => String.fromCharCode(s.charCodeAt(0) - 0xFEE0)).replace(/\s+/g, '');
    const match = n.match(/(令和|平成|昭和)(\d+|元)年(\d{1,2})月/);
    if (!match) return null;

    const eraPrefix = match[1];
    let year = match[2] === '元' ? 1 : parseInt(match[2], 10);
    const month = parseInt(match[3], 10);
    const dayMatch = n.match(/(\d{1,2})日/);
    const day = dayMatch ? parseInt(dayMatch[1], 10) : 1;

    let baseYear = 0;
    if (eraPrefix === '令和') baseYear = 2018;
    else if (eraPrefix === '平成') baseYear = 1988;
    else if (eraPrefix === '昭和') baseYear = 1925;

    const fullYear = baseYear + year;
    return new Date(fullYear, month - 1, day);
}

// --- Normalization Helper ---
export function normalizeName(name) {
    if (!name) return "";
    return name
        .replace(/[Ａ-Ｚａ-ｚ０-９]/g, function (s) {
            return String.fromCharCode(s.charCodeAt(0) - 0xFEE0);
        })
        .replace(/\s+/g, "") // Remove all spaces
        .replace(/・/g, ""); // Remove dots if needed? Maybe safer to keep dots but usually they are inconsistent.
}

// --- HOMES History Storage ---
const STORAGE_KEY_HOMES = 'homes_history';

export function saveHomesHistory(buildingName, historyArray) {
    if (!buildingName || !historyArray) return;

    const rawData = localStorage.getItem(STORAGE_KEY_HOMES);
    const allData = rawData ? JSON.parse(rawData) : {};

    // Store history array keyed by building name
    allData[buildingName] = historyArray;

    localStorage.setItem(STORAGE_KEY_HOMES, JSON.stringify(allData));
}

// Get HOMES history - checks by propertyId first, then falls back to building name
export function getHomesHistory(buildingName, propertyId = null) {
    const rawData = localStorage.getItem(STORAGE_KEY_HOMES);
    if (!rawData) return [];

    const allData = JSON.parse(rawData);

    // 1. Check by property ID first (most reliable)
    if (propertyId && allData[`id:${propertyId}`]) {
        return allData[`id:${propertyId}`];
    }

    // 2. Fall back to building name match
    if (!buildingName) return [];

    // Try exact match first
    if (allData[buildingName]) {
        return allData[buildingName];
    }

    // Try normalized name match
    const normalizedTarget = normalizeName(buildingName);
    for (const key of Object.keys(allData)) {
        if (key.startsWith('id:')) continue; // Skip ID-based entries
        if (normalizeName(key) === normalizedTarget) {
            return allData[key];
        }
        // Also try partial match (building name contained in key or vice versa)
        const normalizedKey = normalizeName(key);
        if (normalizedKey.length > 3 && normalizedTarget.length > 3) {
            if (normalizedKey.includes(normalizedTarget) || normalizedTarget.includes(normalizedKey)) {
                return allData[key];
            }
        }
    }

    return [];
}

// Save HOMES history by property ID (used when dropping on InfoWindow)
export function saveHomesHistoryById(propertyId, historyArray) {
    if (!propertyId || !historyArray) return;

    const rawData = localStorage.getItem(STORAGE_KEY_HOMES);
    const allData = rawData ? JSON.parse(rawData) : {};

    // Store with id: prefix to distinguish from building name keys
    allData[`id:${propertyId}`] = historyArray;

    localStorage.setItem(STORAGE_KEY_HOMES, JSON.stringify(allData));
}

// --- HOMES History Aggregation Logic ---

// Parse "2024年1月" -> Date object
function parseHomesDate(periodStr) {
    if (!periodStr) return null;
    const match = periodStr.match(/(\d{4})年(\d{1,2})月/);
    if (!match) return null;
    return new Date(parseInt(match[1]), parseInt(match[2]) - 1, 1);
}

// Check if d2 is the next month after d1
function isNextMonth(d1, d2) {
    if (!d1 || !d2) return false;
    // Normalize to 1st of month just in case
    const c1 = new Date(d1.getFullYear(), d1.getMonth(), 1);
    const c2 = new Date(d2.getFullYear(), d2.getMonth(), 1);

    // Add 1 month to c1
    c1.setMonth(c1.getMonth() + 1);

    return c1.getTime() === c2.getTime();
}

/**
 * Aggregates HOMES history data.
 * Rules:
 * 1. Same Floor AND Same Area = Same Room candidate
 * 2. Consecutive months (no gaps) = Same Listing Period
 * 3. Aggregated record shows period range and price range
 */
export function aggregateHomesHistory(history) {
    if (!history || history.length === 0) return [];

    // Helper to extract key features
    const getKey = (item) => `${item.floor}_${item.area}`;

    // 1. Sort by Key (Floor/Area) then Period (Ascending)
    // We need ascending period to check for consecutive months easily
    const sorted = [...history].sort((a, b) => {
        const keyA = getKey(a);
        const keyB = getKey(b);
        if (keyA !== keyB) return keyA.localeCompare(keyB);

        const dateA = parseHomesDate(a.period);
        const dateB = parseHomesDate(b.period);
        return (dateA && dateB) ? dateA - dateB : 0;
    });

    const aggregated = [];
    let currentGroup = [];

    for (let i = 0; i < sorted.length; i++) {
        const item = sorted[i];

        if (currentGroup.length === 0) {
            currentGroup.push(item);
            continue;
        }

        const lastItem = currentGroup[currentGroup.length - 1];
        const lastDate = parseHomesEndDate(lastItem.period);
        const currentDate = parseHomesDate(item.period);

        // Check if "Same Room" (Floor & Area)
        const isSameRoom = getKey(lastItem) === getKey(item);

        // Check if "Consecutive Month"
        const isConsecutive = isSameRoom && isNextMonth(lastDate, currentDate);

        if (isConsecutive) {
            // Add to current group
            currentGroup.push(item);
        } else {
            // Close current group and start new
            aggregated.push(createAggregatedRecord(currentGroup));
            currentGroup = [item];
        }
    }

    // Push the last group
    if (currentGroup.length > 0) {
        aggregated.push(createAggregatedRecord(currentGroup));
    }



    // Finally, sort descending by period (newest first) for display
    return aggregated.sort((a, b) => {
        // Use periodEnd if aggregated, otherwise use period
        const pEndA = a.periodEnd || a.period;
        const pEndB = b.periodEnd || b.period;

        const dateA = parseHomesEndDate(pEndA);
        const dateB = parseHomesEndDate(pEndB);
        return (dateB && dateA) ? dateB - dateA : 0;
    });
}

function createAggregatedRecord(items) {
    if (items.length === 1) {
        return items[0]; // No aggregation needed
    }

    const first = items[0];
    const last = items[items.length - 1];

    // Check for price changes
    // items are sorted by date asc, so iterate to see flow
    const priceChanges = [];
    let lastPrice = parsePrice(first.price);

    items.forEach(item => {
        const p = parsePrice(item.price);
        if (p !== lastPrice) {
            // Price changed
            // Actually we might want to store all prices or just changes
            // Let's store the full detailed history in 'items' anyway
        }
        lastPrice = p;
    });

    const startPrice = first.price;
    const endPrice = last.price;
    const hasPriceChange = startPrice !== endPrice || items.some(i => i.price !== startPrice);

    // Format period nicely (e.g. remove existing ranges if any)
    const fDate = parseHomesDate(first.period);
    const lDate = parseHomesDate(last.period);
    const fStr = fDate ? `${fDate.getFullYear()}年${fDate.getMonth() + 1}月` : first.period;
    const lStr = lDate ? `${lDate.getFullYear()}年${lDate.getMonth() + 1}月` : last.period;

    return {
        isAggregated: true,
        periodStart: first.period, // Keep original for reference
        periodEnd: last.period,    // Keep original for reference
        period: `${fStr}〜${lStr}`,
        priceStart: startPrice,
        priceEnd: endPrice,
        price: hasPriceChange ? `${startPrice}→${endPrice}` : startPrice,
        floor: first.floor,
        area: first.area,
        layout: first.layout,
        items: items.reverse(), // Reverse to show newest first in detail view
        hasPriceChange: hasPriceChange
    };
}

// Parse last occurrence of "2024年1月" -> Date object
function parseHomesEndDate(periodStr) {
    if (!periodStr) return null;
    const matches = [...periodStr.matchAll(/(\d{4})年(\d{1,2})月/g)];
    if (matches.length === 0) return null;
    const lastMatch = matches[matches.length - 1];
    return new Date(parseInt(lastMatch[1]), parseInt(lastMatch[2]) - 1, 1);
}
