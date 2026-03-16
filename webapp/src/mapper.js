
/* eslint-disable no-undef, no-unused-vars */
import { parsePrice, parseArea, parseBuiltYear, parseWalkMinutes, parseFloor } from "./utils";

/**
 * Maps raw grid data (from extension) to a normalized Property Item.
 * Handles both "For Sale" (Listing) and "Contracted" (Contract) cases.
 */
export function mapRawToItem(rawData) {
    // If data already has cleaned fields (legacy), use them.
    // But if raw_grid is present, prioritize it for consistency.
    const grid = rawData.raw_grid || {};

    // Helper to safely get text
    const get = (r, c) => grid[`${r}_${c}`]?.trim() || "";

    // 1. Detect Type
    // Contracted cases have a date in 4_2 (e.g. "令和 8年 1月31日")
    const val_4_2 = get(4, 2);
    const isContract = /令和|平成|昭和/.test(val_4_2) && /年/.test(val_4_2);

    // 2. Base Mapping (Common Fields)
    // Helper for deterministic ID
    const generateHashId = (str) => {
        let hash = 0;
        for (let i = 0; i < str.length; i++) {
            const char = str.charCodeAt(i);
            hash = ((hash << 5) - hash) + char;
            hash = hash & hash; // Convert to 32bit integer
        }
        return "gen_" + Math.abs(hash);
    };

    // 2. Base Mapping (Common Fields)
    // Generate a stable key if ID is missing: Name + Area + Floor + Price
    const fallbackKey = [
        get(2, 13), // Building Name
        get(1, 10), // Area
        get(2, 19), // Floor
        get(2, 5)   // Price
    ].join("_");

    const item = {
        id: rawData.id || get(1, 2) || generateHashId(fallbackKey),
        raw_grid: grid,
        raw_grid: grid,
        _scraped_at: rawData._scraped_at || new Date().toISOString(),
        // Debug / Scraper Fields
        _debug_drawing_onclick: rawData._debug_drawing_onclick,
        _debug_drawing_html: rawData._debug_drawing_html, // New field
        has_drawing: rawData.has_drawing,
        drawing_url: rawData.drawing_url,

        // Type-specific logic to follow
        type: isContract ? 'contract' : 'listing',
    };

    if (isContract) {
        // --- CONTRACT MAPPING ---
        item.address = get(1, 13);
        item.building_name = get(2, 13);
        item.price = get(2, 5); // Contract Price
        item.contract_date = val_4_2; // Contract Date

        item.area = get(1, 10);
        item.layout = get(2, 23);
        item.built_year = get(5, 5);
        item.transaction_mode = get(2, 2);
        item.unit_price = get(2, 10); // Check if valid

        item.station = get(3, 13);
        item.walk_minutes = get(3, 19);

        // Floor is often missing in Contract view (User feedback)
        // Try 2_19 anyway, or leave blank/0
        item.floor = get(2, 19) || "0";

    } else {
        // --- LISTING MAPPING (Standard) ---
        // Inherit from legacy if raw_grid missing, otherwise map from grid
        if (Object.keys(grid).length === 0) {
            // Legacy mode (no raw_grid captured yet)
            return { ...rawData, type: 'listing' };
        }

        item.id = get(1, 2);
        item.address = get(1, 13);
        item.price = get(2, 5);
        item.area = get(1, 10);
        item.building_name = get(2, 13);
        item.built_year = get(5, 5);

        item.transaction_mode = get(2, 2);
        item.layout = get(2, 23);
        item.station = get(3, 13);
        item.walk_minutes = get(3, 19);
        item.floor = get(2, 19);
        item.unit_price = get(2, 10); // 平米単価

        // Company and Phone
        let companyRaw = get(4, 13);
        // Deduplicate if repeated (e.g. "ABC ABC")
        const companyMatch = companyRaw.match(/^(.+?)[\s\u3000]*\1$/);
        item.company = companyMatch ? companyMatch[1] : companyRaw;
        item.phone = get(5, 13);
    }

    // Normalize ID (Remove whitespace)
    if (item.id) item.id = item.id.replace(/\s+/g, "");

    return item;
}

/**
 * Cleans building name by removing marketing suffixes.
 * e.g. "西新井アークタワー～5階部分、西向き～" -> "西新井アークタワー"
 */
function cleanBuildingName(name) {
    if (!name) return "";
    let clean = name;

    // Remove text starting with "～" (Full-width tilde)
    // Often used as separator for catchphrases
    clean = clean.replace(/～.*$/, '');

    // Remove text in brackets 【...】
    clean = clean.replace(/【.*?】/g, '');

    // Remove text in parentheses (...) if likely marketing
    // Conservative: only if at end? Or just keep simple for now.

    return clean.trim();
}

/**
 * Maps AtHome JSON data to a normalized Property Item.
 */
export function mapAtHomeToItem(rawItem) {
    const rawName = rawItem.building_name || rawItem.title || '';
    return {
        id: rawItem.id || `athome_${Date.now()}_${Math.random()}`,
        type: 'listing',
        source: 'ATHOME',

        building_name: cleanBuildingName(rawName),
        address: rawItem.address || '',
        price: rawItem.price || '',
        area: rawItem.area || '',
        layout: rawItem.layout || '',
        floor: rawItem.floor || '',
        total_floors: rawItem.total_floors || '',
        built_year: rawItem.built_year || '',
        structure: rawItem.structure || '',
        station: rawItem.station || '',
        walk_minutes: rawItem.walk_minutes || '',
        company: rawItem.company || '',
        url: rawItem.url || '',

        _scraped_at: new Date().toISOString(),
    };
}
