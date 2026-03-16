const API_BASE = "/api/properties";
const CHANGES_BASE = "/api/changes";

// Helper: Convert snake_case item to camelCase (for Backend)
const toBackend = (item) => {
    return {
        id: item.id,
        type: item.type,
        source: item.source,
        buildingName: item.building_name,
        address: item.address,
        price: item.price,
        area: item.area,
        layout: item.layout,
        floor: item.floor,
        builtYear: item.built_year,
        station: item.station,
        walkMinutes: item.walk_minutes,
        transactionMode: item.transaction_mode,
        unitPrice: item.unit_price,
        company: item.company,
        phone: item.phone,
        url: item.url,
        contractDate: item.contract_date,
        rawGrid: item.raw_grid ? JSON.stringify(item.raw_grid) : null,
        favorite: !!item.favorite,
        lat: item.lat,
        lng: item.lng,
        // New Fields
        drawingUrl: item.drawing_url,
        renovationDetails: item.renovation_details,
        transportation: item.transportation,
        // Change Tracking Fields
        status: item.status || "active",
        lastSeenAt: item.last_seen_at || null,
    };
};

// Helper: Convert camelCase item to snake_case (for Frontend)
const toFrontend = (p) => {
    let grid = {};
    if (p.rawGrid) {
        try {
            grid = JSON.parse(p.rawGrid);
        } catch (e) {
            console.warn("Failed to parse rawGrid", e);
        }
    }

    return {
        id: p.id,
        type: p.type,
        source: p.source,
        building_name: p.buildingName,
        address: p.address,
        price: p.price,
        area: p.area,
        layout: p.layout,
        floor: p.floor,
        built_year: p.builtYear,
        station: p.station,
        walk_minutes: p.walkMinutes,
        transaction_mode: p.transactionMode,
        unit_price: p.unitPrice,
        company: p.company,
        phone: p.phone,
        url: p.url,
        contract_date: p.contractDate,
        raw_grid: grid,
        favorite: p.favorite,
        lat: p.lat,
        lng: p.lng,
        importedAt: p.importedAt,
        // New Fields
        drawing_url: p.drawingUrl,
        renovation_details: p.renovationDetails,
        transportation: p.transportation,
        // Change Tracking Fields
        status: p.status || "active",
        last_seen_at: p.lastSeenAt,
    };
};

export const api = {
    // Fetch all properties
    getAllProperties: async () => {
        try {
            const res = await fetch(API_BASE);
            if (!res.ok) throw new Error("Failed to fetch properties");
            const data = await res.json();
            return data.map(toFrontend);
        } catch (err) {
            console.error("API Get Error:", err);
            return [];
        }
    },

    // Search properties with filters
    searchProperties: async (params) => {
        try {
            const filtered = Object.entries(params).filter(([, v]) => v && v !== "");
            const query = new URLSearchParams(filtered).toString();
            const res = await fetch(`${API_BASE}/search?${query}`);
            if (!res.ok) throw new Error("Failed to search properties");
            const data = await res.json();
            return data.map(toFrontend);
        } catch (err) {
            console.error("API Search Error:", err);
            return [];
        }
    },

    // Save a single property
    saveProperty: async (item) => {
        try {
            const payload = toBackend(item);
            const res = await fetch(API_BASE, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify([payload])
            });
            if (!res.ok) {
                const errorText = await res.text();
                console.error("API Save Failed:", res.status, errorText);
                throw new Error("Failed to save property: " + errorText);
            }
            const savedList = await res.json();
            return savedList && savedList.length > 0 ? toFrontend(savedList[0]) : null;
        } catch (err) {
            console.error("API Save Error:", err);
            return null;
        }
    },

    // Toggle Favorite
    toggleFavorite: async (id, isFavorite) => {
        try {
            const res = await fetch(`${API_BASE}/${id}/favorite`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(isFavorite)
            });
            if (!res.ok) throw new Error("Failed to toggle favorite");
            const data = await res.json();
            return toFrontend(data);
        } catch (err) {
            console.error("API Favorite Error:", err);
            return null;
        }
    },

    // Update property status (active / delisted)
    updateStatus: async (id, status) => {
        try {
            const res = await fetch(`${API_BASE}/${id}/status`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(status)
            });
            if (!res.ok) throw new Error("Failed to update status");
            const data = await res.json();
            return toFrontend(data);
        } catch (err) {
            console.error("API UpdateStatus Error:", err);
            return null;
        }
    },

    // Delete all properties (Full Reset)
    deleteAll: async () => {
        try {
            const res = await fetch(API_BASE, { method: "DELETE" });
            if (!res.ok) throw new Error("Failed to delete all properties");
            return true;
        } catch (err) {
            console.error("API Delete Error:", err);
            return false;
        }
    },

    // === Change Log APIs ===

    // Get change logs for a specific property
    getChangeLogs: async (propertyId) => {
        try {
            const res = await fetch(`${CHANGES_BASE}/${encodeURIComponent(propertyId)}`);
            if (!res.ok) throw new Error("Failed to fetch change logs");
            return await res.json();
        } catch (err) {
            console.error("API ChangeLogs Error:", err);
            return [];
        }
    },

    // Get recent changes (all properties)
    getRecentChanges: async () => {
        try {
            const res = await fetch(CHANGES_BASE);
            if (!res.ok) throw new Error("Failed to fetch recent changes");
            return await res.json();
        } catch (err) {
            console.error("API RecentChanges Error:", err);
            return [];
        }
    },

    // Save batch of change logs
    saveChangeLogs: async (logs) => {
        try {
            const res = await fetch(`${CHANGES_BASE}/batch`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(logs)
            });
            if (!res.ok) throw new Error("Failed to save change logs");
            return await res.json();
        } catch (err) {
            console.error("API SaveChangeLogs Error:", err);
            return [];
        }
    },

    // === Pending Import (Extension → Backend direct send) ===

    // Poll for pending import from extension. Returns { status, items, count } or { status: "empty" }
    consumePendingImport: async () => {
        try {
            const res = await fetch("/api/pending-import/consume");
            if (!res.ok) throw new Error("Failed to consume pending import");
            return await res.json();
        } catch (err) {
            console.error("API ConsumePendingImport Error:", err);
            return { status: "error" };
        }
    },
};
