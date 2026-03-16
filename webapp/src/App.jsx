/* eslint-disable no-undef, no-unused-vars */
import React, { Component, useEffect, useMemo, useState, useCallback } from "react";
import { APIProvider, Map as GoogleMap, Marker, InfoWindow } from "@vis.gl/react-google-maps";

class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, errorInfo) {
    console.error("ErrorBoundary caught an error", error, errorInfo);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: 20, zIndex: 9999, position: 'relative', background: 'white', color: 'red', margin: 20, border: '1px solid red' }}>
          <h2>エラーが発生しました (Error Occurred)</h2>
          <pre style={{ whiteSpace: 'pre-wrap' }}>{this.state.error && this.state.error.toString()}</pre>
        </div>
      );
    }
    return this.props.children;
  }
}
import {
  geocodeAddress, checkAndMarkNewItems, saveNewIds,
  parsePrice, parseArea, parseBuiltYear, parseWalkMinutes, parseFloor, parseLayout,
  normalizeName, saveHomesHistory, getHomesHistory, saveHomesHistoryById, aggregateHomesHistory,
  parseJapaneseEraDate
} from "./utils";
import { mapRawToItem, mapAtHomeToItem } from "./mapper";
import { api } from "./api";

const centerTokyo = { lat: 35.681236, lng: 139.767125 };

// Calculate unit price (万円/㎡) from price and area strings
const calcUnitPrice = (priceStr, areaStr) => {
  const price = parsePrice(priceStr); // Returns number in 万円
  const area = parseArea(areaStr);     // Returns number in ㎡
  if (!price || !area || area === 0) return "-";
  const unit = price / area;
  return unit.toFixed(1) + "万円/㎡";
};

// --- Helper: Option Generators ---
const generatePriceOptions = () => {
  const options = [{ value: "", label: "指定なし" }];
  for (let i = 500; i <= 10000; i += 500) {
    options.push({ value: i, label: `${i}万円` });
  }
  return options;
};

const generateUnitPriceOptions = () => {
  const options = [{ value: "", label: "指定なし" }];
  for (let i = 10; i <= 200; i += 10) {
    options.push({ value: i, label: `${i}万円` });
  }
  return options;
};

const generateAreaOptions = () => {
  const options = [{ value: "", label: "指定なし" }];
  for (let i = 10; i <= 100; i += 5) {
    options.push({ value: i, label: `${i}㎡` });
  }
  return options;
};

const generateYearOptions = () => {
  const currentYear = new Date().getFullYear();
  const options = [{ value: "", label: "指定なし" }];
  // Generate last 50 years? Or until 1950?
  for (let y = currentYear; y >= 1950; y--) {
    // West to Era conversion
    let era = "";
    if (y >= 2019) era = `令和${y - 2018}年`;
    else if (y >= 1989) era = `平成${y - 1988}年`;
    else if (y >= 1926) era = `昭和${y - 1925}年`;

    if (y === 2019) era = "令和元年";
    if (y === 1989) era = "平成元年";

    options.push({ value: y, label: `${y}年 (${era})` });
  }
  return options;
};

const walkOptions = [{ value: "", label: "指定なし" }, ...[1, 3, 5, 7, 10, 15, 20].map(v => ({ value: v, label: `${v}分` }))];
const floorOptions = [{ value: "", label: "指定なし" }, ...[1, 2, 3, 4, 5].map(v => ({ value: v, label: v === 5 ? "5階以上" : `${v}階` }))];
const roomOptions = [{ value: "", label: "指定なし" }, ...[1, 2, 3, 4, 5].map(v => ({ value: v, label: v === 5 ? "5部屋以上" : `${v}部屋` }))];

// --- Component: Input with Select Helper ---
const InputWithSelect = ({ value, onChange, options, placeholder, width = "60px", unit = "" }) => {
  return (
    <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
      <input
        type="number"
        placeholder={placeholder}
        value={value}
        onChange={e => onChange(e.target.value)}
        style={{ width: width, padding: "4px", fontSize: "11px", borderTopRightRadius: 0, borderBottomRightRadius: 0, border: "1px solid #ccc", borderRight: "none" }}
      />
      <select
        onChange={e => onChange(e.target.value)}
        value="" // Always reset
        style={{
          width: "20px",
          padding: "3px 0",
          fontSize: "10px",
          border: "1px solid #ccc",
          background: "#eee",
          cursor: "pointer",
          borderTopLeftRadius: 0,
          borderBottomLeftRadius: 0
        }}
      >
        <option value="" disabled>▼</option>
        {options.map(opt => (
          <option key={opt.label + opt.value} value={opt.value}>{opt.label}</option>
        ))}
      </select>
      {/* Clear Button */}
      {value && (
        <button
          onClick={() => onChange("")}
          style={{
            marginLeft: "2px",
            border: "none",
            background: "transparent",
            color: "#999",
            cursor: "pointer",
            fontSize: "12px",
            padding: "0 2px"
          }}
          title="クリア"
        >
          ×
        </button>
      )}
      {unit && <span style={{ fontSize: "10px", marginLeft: "2px", color: "#666" }}>{unit}</span>}
    </div>
  );
};

export default function App() {
  const [items, setItems] = useState([]);
  const [dbItems, setDbItems] = useState([]);
  const [positions, setPositions] = useState({});
  const [selectedItem, setSelectedItem] = useState(null);
  const [itemsAtLocation, setItemsAtLocation] = useState([]); // All items at clicked location
  // --- State for Filtering ---
  const [filterStatus, setFilterStatus] = useState('all'); // 'all', 'new', 'read'
  const [ownerChangeFilter, setOwnerChangeFilter] = useState('all'); // 'all', 'only', 'exclude'
  const [selectedTransactions, setSelectedTransactions] = useState(new Set());
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyOneOpen, setHistoryOneOpen] = useState(false);
  const [historyState, setHistoryState] = useState({ contracts: false, listings: false, homes: false, currentListings: false, atHomeListings: false });
  const [expandedHomesItems, setExpandedHomesItems] = useState(new Set()); // For toggling aggregated items in HOMES history
  const [sidePanel, setSidePanel] = useState({ open: false, type: null, data: [], title: '', sections: [] }); // Side panel for expanded list
  const [favorites, setFavorites] = useState(new Set());

  useEffect(() => {
    api.getAllProperties().then(data => {
      setDbItems(data);
      setFavorites(new Set(data.filter(i => i.favorite).map(i => i.id)));
    });
  }, []);

  // Load change logs when selected item changes
  useEffect(() => {
    if (!selectedItem) {
      setSelectedItemChangeLogs([]);
      return;
    }
    api.getChangeLogs(selectedItem.id).then(setSelectedItemChangeLogs);
  }, [selectedItem?.id]);
  const [showFavoritesOnly, setShowFavoritesOnly] = useState(false);
  // NEW: Toggle for Contract Cases on Map
  const [showContracts, setShowContracts] = useState(false);
  // NEW: Loading State
  const [isLoading, setIsLoading] = useState(false);

  const toggleFavorite = useCallback((id) => {
    // ... existing toggleFavorite ...
    const isFav = favorites.has(id);
    setFavorites(prev => {
      const newSet = new Set(prev);
      if (isFav) newSet.delete(id);
      else newSet.add(id);
      return newSet;
    });

    // 2. API Call
    api.toggleFavorite(id, !isFav).then(updated => {
      if (updated) {
        // Sync with DB state
        setDbItems(prev => prev.map(i => i.id === id ? updated : i));
      }
    });
  }, [favorites]);

  const handleToggleSidePanel = useCallback((newSection) => {
    setSidePanel(prev => {
      const currentSections = prev.sections || [];
      const exists = currentSections.find(s => s.type === newSection.type);

      let nextSections;
      if (exists) {
        // Remove functionality
        nextSections = currentSections.filter(s => s.type !== newSection.type);
      } else {
        // Add functionality (maintain order)
        const order = ['currentListings', 'listings', 'atHomeListings', 'contracts', 'homes'];
        nextSections = [...currentSections, newSection].sort((a, b) => {
          return order.indexOf(a.type) - order.indexOf(b.type);
        });
      }

      return {
        ...prev,
        open: nextSections.length > 0,
        title: `${selectedItem ? selectedItem.building_name : ''} 詳細情報`,
        sections: nextSections
      };
    });
  }, [selectedItem]);

  // Advanced Filters
  const [priceRange, setPriceRange] = useState({ min: '', max: '' });
  const [areaRange, setAreaRange] = useState({ min: '', max: '' }); // Area (㎡)
  const [unitPriceRange, setUnitPriceRange] = useState({ min: '', max: '' }); // 万円/㎡

  // Refined Range Filters
  const [builtYearRange, setBuiltYearRange] = useState({ min: '', max: '' }); // Built Year (e.g. 1980 ~ 2000)
  const [walkRange, setWalkRange] = useState({ min: '', max: '' }); // Walk Minutes
  const [floorRange, setFloorRange] = useState({ min: '', max: '' }); // Floor Number
  const [roomCountRange, setRoomCountRange] = useState({ min: '', max: '' }); // Room Count (1~3)

  // Specific Layout Types
  const [selectedLayoutTypes, setSelectedLayoutTypes] = useState(new Set());
  const layoutTypesList = ["ワンルーム", "K", "DK", "LK", "LDK", "SK", "SDK", "SLK", "SLDK"];

  const [accordionOpen, setAccordionOpen] = useState({
    status: true,
    advanced: false
  });

  // --- State for Tabs & Search ---
  const [activeTab, setActiveTab] = useState('import'); // 'import' | 'search' | 'changes'
  const [searchBuildingName, setSearchBuildingName] = useState('');
  const [searchAddress, setSearchAddress] = useState('');
  const [searchType, setSearchType] = useState('');
  const [searchStatus, setSearchStatus] = useState('');
  const [searchResults, setSearchResults] = useState(null); // null = not searched yet

  // --- State for Change Detection ---
  const [importSummary, setImportSummary] = useState(null);
  const [selectedItemChangeLogs, setSelectedItemChangeLogs] = useState([]);
  const [recentChanges, setRecentChanges] = useState([]);
  const [recentChangesLoaded, setRecentChangesLoaded] = useState(false);

  // --- State for REINS連携 (direct send from extension) ---
  const [reinsSearchBuildingName, setReinsSearchBuildingName] = useState('');
  const [reinsSearchPrefecture, setReinsSearchPrefecture] = useState('');
  const [reinsSearchType, setReinsSearchType] = useState('03');
  const [reinsSearchMode, setReinsSearchMode] = useState('listing');
  const [pollingActive, setPollingActive] = useState(false);
  const [pollingStatus, setPollingStatus] = useState('');

  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
  const [isDragOver, setIsDragOver] = useState(false);

  const totalHistoricalCount = useMemo(() => {
    return dbItems.length;
  }, [dbItems]);

  // Derived data for InfoWindow (must be top-level to use hooks correctly)
  const infoWindowData = useMemo(() => {
    if (!selectedItem) return {
      contracts: [], currentListings: [], historyListings: [], homesHistory: []
    };

    const fullHistory = dbItems.filter(h =>
      h.building_name && selectedItem.building_name &&
      normalizeName(h.building_name) === normalizeName(selectedItem.building_name)
    );

    const contracts = fullHistory.filter(h => h.type === 'contract').sort((a, b) => {
      const dateA = parseJapaneseEraDate(a.contract_date);
      const dateB = parseJapaneseEraDate(b.contract_date);
      if (dateA && dateB) return dateB - dateA; // Newest first
      if (dateA) return -1;
      if (dateB) return 1;
      return 0;
    });

    const currentItemIds = new Set(items.map(i => i.id));

    // REINS Listings (Exclude AtHome)
    const currentListings = fullHistory
      .filter(h => h.type !== 'contract' && currentItemIds.has(h.id) && h.source !== 'ATHOME')
      .sort((a, b) => parseFloor(a.floor) - parseFloor(b.floor));

    // REINS History (Exclude AtHome)
    const historyListings = fullHistory
      .filter(h => h.type !== 'contract' && !currentItemIds.has(h.id) && h.source !== 'ATHOME')
      .sort((a, b) => new Date(b.importedAt) - new Date(a.importedAt));

    // AtHome Listings (New)
    const atHomeListings = fullHistory
      .filter(h => h.type !== 'contract' && h.source === 'ATHOME')
      .sort((a, b) => new Date(b.importedAt) - new Date(a.importedAt));

    const rawHomesHistory = getHomesHistory(selectedItem.building_name, selectedItem.id);
    const homesHistory = aggregateHomesHistory(rawHomesHistory);

    return { contracts, currentListings, historyListings, homesHistory, atHomeListings };
  }, [selectedItem, items]);

  const { contracts, currentListings, historyListings, homesHistory, atHomeListings } = infoWindowData;

  // --- Helper: Process Mapped Items (Available for REINS & AtHome) ---
  const processMappedItems = useCallback(async (mappedItems, sourceLabel) => {
    // 1. Separate Contracts and Listings
    const newContracts = mappedItems.filter(i => i.type === 'contract');
    const newListings = mappedItems.filter(i => i.type !== 'contract');

    // NEW: Auto-show contracts if any are imported
    if (newContracts.length > 0) {
      setShowContracts(true);
    }

    const isAreaMatch = (a1, a2) => {
      const v1 = parseFloat(a1);
      const v2 = parseFloat(a2);
      if (isNaN(v1) || isNaN(v2)) return a1 === a2;
      return Math.abs(v1 - v2) < 0.5;
    };

    // 1. DEDUPLICATION FOR LISTINGS
    //    Score-based matching: name(50) + area(25) + floor(15) + company(10), threshold 65pts
    const scoreMatch = (a, existing) => {
      if (existing.type !== 'listing') return 0;
      let score = 0;
      const normA = normalizeName(a.building_name || '');
      const normE = normalizeName(existing.building_name || '');
      // Name is required
      if (normE === normA) score += 50;
      else if (normE.length > 2 && normA.length > 2 &&
        (normE.includes(normA) || normA.includes(normE))) score += 35;
      else return 0; // disqualify if no name match
      // Area
      const v1 = parseFloat(a.area); const v2 = parseFloat(existing.area);
      if (!isNaN(v1) && !isNaN(v2)) {
        const diff = Math.abs(v1 - v2);
        if (diff < 0.5) score += 25;
        else if (diff < 2.0) score += 15;
        else if (diff < 5.0) score += 5;
      }
      // Floor
      if (a.floor && existing.floor && a.floor === existing.floor) score += 15;
      // Company
      if (a.company && existing.company &&
        normalizeName(a.company) === normalizeName(existing.company)) score += 10;
      return score;
    };

    newListings.forEach(listing => {
      let matchedItem = null;
      let bestScore = 0;

      for (let existing of dbItems) {
        const score = scoreMatch(listing, existing);
        if (score >= 65 && score > bestScore) {
          bestScore = score;
          matchedItem = existing;
        }
      }

      if (matchedItem) {
        // UPDATE ID to match existing record
        listing.id = matchedItem.id;
        // Keep existing metadata
        listing.memo = matchedItem.memo;
        listing.favorite = matchedItem.favorite;
        listing.drawing_url = matchedItem.drawing_url || listing.drawing_url;
        listing.importHash = matchedItem.importHash;

        // If price changed, it's still the same property ID, just updated info.
      }
    });

    // 2. Canonicalize Names for Contracts (using dbItems as reference)
    //    NEW: "Nayose" (Merge) Logic - If a listing exists with same Name/Area/Floor, merge it!
    newContracts.forEach(contract => {
      let matchedItem = null;
      let bestScore = 0;

      for (let existing of dbItems) {
        const score = scoreMatch(contract, existing);
        if (score >= 65 && score > bestScore) {
          bestScore = score;
          matchedItem = existing;
        }
      }

      if (matchedItem) {
        console.log("Contract Merged with Listing:", matchedItem.building_name, matchedItem.id);
        // MERGE: Update the existing item to be a contract
        // Override ID to match existing listing -> forcing an UPDATE
        contract.id = matchedItem.id;

        // Preserve valuable metadata from listing
        contract.drawing_url = matchedItem.drawing_url;
        contract.renovationDetails = matchedItem.renovationDetails;
        contract.memo = matchedItem.memo;
        contract.favorite = matchedItem.favorite;
        contract.importHash = matchedItem.importHash; // Keep hash if needed

        // Ensure name is canonical
        contract.building_name = matchedItem.building_name;

        // Mark as NOT new (it's an update of an existing listing)
        // Actually, user wants it to disappear from Listing and appear in Contract.
        // It will be saved as type='contract', so it will move lists.
      }
    });

    // 3. Save to Backend & Detect Changes
    const savedList = [];
    const newIds = [];
    let failCount = 0;
    const changeEvents = [];

    // Process all items relative to CURRENT DB state
    const allItemsToProcess = [...newListings, ...newContracts];

    // De-duplicate within the import file itself (crucial for stable hash IDs)
    const uniqueItemsMap = new Map();
    allItemsToProcess.forEach(i => uniqueItemsMap.set(i.id, i));
    const uniqueItems = Array.from(uniqueItemsMap.values());

    for (const item of uniqueItems) {
      const existing = dbItems.find(d => d.id === item.id);

      // 価格変更検出 (listing のみ)
      if (existing && existing.type !== 'contract' && item.type !== 'contract') {
        if (existing.price && item.price && existing.price !== item.price) {
          changeEvents.push({
            propertyId: item.id,
            buildingName: item.building_name,
            changeType: 'PRICE_CHANGED',
            oldPrice: existing.price,
            newPrice: item.price,
            floor: item.floor || '',
            area: item.area || '',
            layout: item.layout || '',
            description: `価格変更: ${existing.price} → ${item.price}`
          });
        }
        // 再公開検出 (delisted → active)
        if (existing.status === 'delisted') {
          changeEvents.push({
            propertyId: item.id,
            buildingName: item.building_name,
            changeType: 'RESTORED',
            oldPrice: existing.price || '',
            newPrice: item.price || '',
            floor: item.floor || '',
            area: item.area || '',
            layout: item.layout || '',
            description: `再公開されました (価格: ${item.price})`
          });
        }
      }

      // Always set active on save (restore if was delisted)
      item.status = 'active';

      const saved = await api.saveProperty(item);

      if (saved) {
        saved.isNew = !existing;
        if (!existing) newIds.push(saved.id);
        savedList.push(saved);
      } else {
        failCount++;
      }
    }

    // 4. 非公開/売却検出: 同一建物名の既存 DB 物件がインポートに含まれていない場合
    if (newListings.length > 0) {
      const importedByBuilding = {};
      newListings.forEach(l => {
        const norm = normalizeName(l.building_name || '');
        if (!importedByBuilding[norm]) importedByBuilding[norm] = new Set();
        importedByBuilding[norm].add(l.id);
      });

      const delistedItems = [];
      Object.entries(importedByBuilding).forEach(([normBuildingName, importedIds]) => {
        dbItems
          .filter(d =>
            d.type !== 'contract' &&
            d.source !== 'ATHOME' &&
            normalizeName(d.building_name || '') === normBuildingName &&
            d.status !== 'delisted'
          )
          .filter(d => !importedIds.has(d.id))
          .forEach(missing => {
            delistedItems.push(missing);
            changeEvents.push({
              propertyId: missing.id,
              buildingName: missing.building_name,
              changeType: 'DELISTED',
              oldPrice: missing.price || '',
              newPrice: '',
              floor: missing.floor || '',
              area: missing.area || '',
              layout: missing.layout || '',
              description: `レインズ検索結果から消えました（売却/非公開の可能性あり）`
            });
          });
      });

      // 非公開物件の status を DB で更新
      for (const missing of delistedItems) {
        const updated = await api.updateStatus(missing.id, 'delisted');
        if (updated) {
          setDbItems(prev => prev.map(i => i.id === missing.id ? updated : i));
          setItems(prev => prev.map(i => i.id === missing.id ? updated : i));
        }
      }
    }

    // 5. 変更履歴を保存
    if (changeEvents.length > 0) {
      await api.saveChangeLogs(changeEvents);
    }

    // Update UI Display Items
    setItems(prevItems => {
      const itemMap = new Map(prevItems.map(i => [i.id, i]));
      savedList.forEach(item => itemMap.set(item.id, item));
      return Array.from(itemMap.values());
    });

    // Update DB Items (keeps historical count and deduplication in sync)
    setDbItems(prevDbItems => {
      const dbMap = new Map(prevDbItems.map(i => [i.id, i]));
      savedList.forEach(item => dbMap.set(item.id, item));
      return Array.from(dbMap.values());
    });

    // Stop Loading
    setIsLoading(false);

    // インポート結果サマリーをモーダルで表示
    const savedIds = new Set(savedList.map(s => s.id));
    const prevDbIds = new Set(dbItems.map(d => d.id));
    setImportSummary({
      sourceLabel,
      newListings: savedList.filter(s => !prevDbIds.has(s.id) && s.type !== 'contract'),
      updatedListings: savedList.filter(s => prevDbIds.has(s.id) && s.type !== 'contract'),
      newContracts: savedList.filter(s => !prevDbIds.has(s.id) && s.type === 'contract'),
      priceChanges: changeEvents.filter(e => e.changeType === 'PRICE_CHANGED'),
      delistedItems: changeEvents.filter(e => e.changeType === 'DELISTED'),
      restoredItems: changeEvents.filter(e => e.changeType === 'RESTORED'),
    });
  }, [dbItems]);

  // --- File Handler (Common for Drop and Click) ---
  const processFile = (file) => {
    if (!file) return;
    if (file.type !== "application/json" && !file.name.endsWith('.json')) {
      alert("JSONファイルを選択してください");
      return;
    }

    // Start Loading
    setIsLoading(true);

    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const rawJson = JSON.parse(ev.target.result);

        // Check if this is a HOMES JSON file
        if (rawJson.source === "HOMES" && rawJson.history && rawJson.building_name) {
          saveHomesHistory(rawJson.building_name, rawJson.history);
          setIsLoading(false);
          alert(`HOMES履歴を保存しました！\n\nマンション名: ${rawJson.building_name}\n履歴件数: ${rawJson.history.length}件\n\nこのマンションの物件を選択すると、「HOMES履歴」として表示されます。`);
          return;
        }

        // Check if this is an ATHOME JSON file
        if (rawJson.source === "ATHOME" && Array.isArray(rawJson.items)) {
          console.log("Processing AtHome JSON:", rawJson.items.length, "items");
          const mappedItems = rawJson.items.map(raw => mapAtHomeToItem(raw));
          processMappedItems(mappedItems, "アットホーム");
          return;
        }

        // Check for REINS / Standard Array
        if (Array.isArray(rawJson)) {
          // 1. Map Raw Data to Normalized Items
          const mappedItems = rawJson.map(raw => mapRawToItem(raw));
          processMappedItems(mappedItems, "REINS");
          return;
        }

        alert("無効なフォーマットです (配列形式のJSONが必要です)");
        setIsLoading(false);

      } catch (err) {
        console.error(err);
        alert("JSON読み込みエラー");
        setIsLoading(false);
      }
    };
    reader.readAsText(file);
  };

  // --- Clear All Data ---
  const handleClearAll = () => {
    setItems([]);
    setSelectedItem(null);
  };

  // --- Mark All As Read ---
  const handleMarkAllAsRead = () => {
    if (items.length === 0) return;
    const newItems = items.filter(i => i.isNew);
    if (newItems.length === 0) return;
    const idsToSave = newItems.map(i => i.id);
    saveNewIds(idsToSave);
    setItems(prev => prev.map(item => ({ ...item, isNew: false })));
  };

  // --- Load All History ---
  const handleLoadHistory = () => {
    if (dbItems.length === 0) {
      alert("表示できる履歴がありません（データベースに保存されていません）。");
      return;
    }

    setItems(prev => {
      const existingIds = new Set(prev.map(i => i.id));
      const toAdd = dbItems.filter(i => !existingIds.has(i.id));
      return [...prev, ...toAdd];
    });

    alert(`${dbItems.length}件の履歴を読み込みました`);
  };

  // --- DB Search ---
  const handleSearch = useCallback(() => {
    const params = {};
    if (searchBuildingName) params.buildingName = searchBuildingName;
    if (searchAddress) params.address = searchAddress;
    if (searchType) params.type = searchType;
    if (searchStatus) params.status = searchStatus;
    api.searchProperties(params).then(results => {
      setSearchResults(results);
    });
  }, [searchBuildingName, searchAddress, searchType, searchStatus]);

  const handleLoadRecentChanges = useCallback(() => {
    api.getRecentChanges().then(changes => {
      setRecentChanges(changes);
      setRecentChangesLoaded(true);
    });
  }, []);

  // --- REINS連携: Open REINS with search params and start polling ---
  const handleReinsSearch = useCallback(() => {
    const params = new URLSearchParams();
    if (reinsSearchBuildingName) params.set('building_name', reinsSearchBuildingName);
    if (reinsSearchPrefecture) params.set('prefecture', reinsSearchPrefecture);
    params.set('type', reinsSearchType || '03');
    params.set('mode', reinsSearchMode || 'listing');
    params.set('auto_search', 'true');
    const url = `https://system.reins.jp/main/BK/GBK001210?${params.toString()}`;
    window.open(url, '_blank');
    setPollingActive(true);
    setPollingStatus('レインズで検索後、拡張機能の「バックエンドに送信」を押してください');
  }, [reinsSearchBuildingName, reinsSearchPrefecture, reinsSearchType, reinsSearchMode]);

  // --- Polling for Pending Import from extension ---
  useEffect(() => {
    if (!pollingActive) return;
    const intervalId = setInterval(async () => {
      const result = await api.consumePendingImport();
      if (result.status === 'ok' && result.items && result.items.length > 0) {
        setPollingStatus(`✅ ${result.count}件のデータを受信しました`);
        setIsLoading(true);
        const mappedItems = result.items.map(raw => mapRawToItem(raw));
        processMappedItems(mappedItems, 'REINS連携');
      }
    }, 3000);
    return () => clearInterval(intervalId);
  }, [pollingActive, processMappedItems]);

  // --- Load History with Address Query ---
  const handleLoadHistoryByAddress = () => {
    if (dbItems.length === 0) {
      alert("表示できる履歴がありません。");
      return;
    }

    const query = prompt("住所または建物名の一部を入力してください（例：港区赤坂, ○○マンション）");
    if (!query) return;

    const filtered = dbItems.filter(i =>
      (i.address && i.address.includes(query)) ||
      (i.building_name && i.building_name.includes(query))
    );

    if (filtered.length === 0) {
      alert("条件に一致する履歴が見つかりませんでした。");
      return;
    }

    setItems(prev => {
      const existingIds = new Set(prev.map(i => i.id));
      const toAdd = filtered.filter(i => !existingIds.has(i.id));
      return [...prev, ...toAdd];
    });

    alert(`条件「${query}」に一致する${filtered.length}件の履歴を読み込みました`);
  };

  // --- Full Factory Reset ---
  const handleFullReset = async () => {
    const confirmed = window.confirm(
      "⚠️ 本当に全データを削除しますか？\n\n" +
      "この操作を実行すると、データベースに保存された全ての物件情報（履歴・お気に入り含む）が完全に削除されます。\n\n" +
      "この操作は取り消せません。"
    );
    if (!confirmed) return;

    const doubleConfirm = window.confirm(
      "最終確認です。\n\n本当に全てのデータを削除してよろしいですか？"
    );
    if (!doubleConfirm) return;

    const success = await api.deleteAll();
    if (success) {
      setItems([]);
      setDbItems([]);
      setPositions({});
      setSelectedItem(null);
      setFavorites(new Set());
      alert("全データを削除しました。ページを再読み込みします。");
      window.location.reload();
    } else {
      alert("データの削除に失敗しました。バックエンドが起動しているか確認してください。");
    }
  };

  // --- Event Handlers ---
  const handleDrop = useCallback((e) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files.length) {
      processFile(e.dataTransfer.files[0]);
    }
  }, []);

  const handleDragOver = (e) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = () => {
    setIsDragOver(false);
  };

  // --- Geocoding Effect ---
  useEffect(() => {
    if (items.length === 0) return;
    let cancelled = false;
    (async () => {
      const nextPositions = { ...positions };
      let changed = false;
      for (const item of items) {
        if (!nextPositions[item.id]) {
          let loc = null;
          if (item.building_name) {
            loc = await geocodeAddress(item.building_name, apiKey);
          }
          if (!loc && item.address) {
            loc = await geocodeAddress(item.address, apiKey);
          }
          if (loc) {
            nextPositions[item.id] = loc;
            changed = true;
          }
        }
      }
      if (!cancelled && changed) {
        setPositions(nextPositions);
      }
    })();
    return () => { cancelled = true; };
  }, [items, apiKey]);

  // Compute unique BASE transaction modes for dropdown
  const transactionTypes = useMemo(() => {
    const types = new Set();
    items.forEach(i => {
      const mode = i.transaction_mode || "不明";
      // Normalize: Remove "オーナーチェンジ" and brackets
      const base = mode.replace(/[\(（]オーナーチェンジ[\)）]?/g, '').replace(/オーナーチェンジ/g, '').trim();
      if (base) types.add(base);
    });
    return Array.from(types).sort();
  }, [items]);

  // Filter Logic
  const filteredItems = useMemo(() => {
    return items.filter(item => {
      // 1. Status Filter
      if (filterStatus === 'new' && !item.isNew) return false;
      if (filterStatus === 'read' && item.isNew) return false;

      // 2. Transaction Filter (Base Match)
      if (selectedTransactions.size > 0) {
        const mode = item.transaction_mode || "";
        // Check if ANY selected base mode is included in the item's mode string
        const isMatch = Array.from(selectedTransactions).some(base => mode.includes(base));
        if (!isMatch) return false;
      }

      // 3. Owner Change Filter
      const isOwnerChange = (item.transaction_mode || "").includes("オーナーチェンジ");
      if (ownerChangeFilter === 'exclude' && isOwnerChange) return false;
      if (ownerChangeFilter === 'only' && !isOwnerChange) return false;

      // 3. Price Filter
      const priceVal = parsePrice(item.price);
      if (priceRange.min && priceVal < Number(priceRange.min)) return false;
      if (priceRange.max && priceVal > Number(priceRange.max)) return false;

      // 4. Unit Price Filter (Price / Area)
      const areaVal = parseArea(item.area);
      if (areaVal > 0) {
        if (areaRange.min && areaVal < Number(areaRange.min)) return false;
        if (areaRange.max && areaVal > Number(areaRange.max)) return false;

        const unitPrice = priceVal / areaVal;
        if (unitPriceRange.min && unitPrice < Number(unitPriceRange.min)) return false;
        if (unitPriceRange.max && unitPrice > Number(unitPriceRange.max)) return false;
      }

      // 5. Built Year Filter (Range)
      const yearVal = parseBuiltYear(item.built_year);
      if (builtYearRange.min && yearVal < Number(builtYearRange.min)) return false;
      if (builtYearRange.max && yearVal > Number(builtYearRange.max)) return false;

      // 6. Walk Minutes Filter (Range)
      const walkVal = parseWalkMinutes(item.walk_minutes);
      if (walkRange.min && walkVal < Number(walkRange.min)) return false;
      if (walkRange.max && walkVal > Number(walkRange.max)) return false;

      // 7. Floor Filter (Range)
      const floorVal = parseFloor(item.floor);
      if (floorRange.min && floorVal < Number(floorRange.min)) return false;
      if (floorRange.max && floorVal > Number(floorRange.max)) return false;

      // 8. Layout Filter
      const { count: roomCount, type: layoutType } = parseLayout(item.layout);
      if (roomCountRange.min && roomCount < Number(roomCountRange.min)) return false;
      if (roomCountRange.max && roomCount > Number(roomCountRange.max)) return false;

      if (selectedLayoutTypes.size > 0) {
        if (!selectedLayoutTypes.has(layoutType)) return false;
      }

      // 9. Favorites Filter
      if (showFavoritesOnly && !favorites.has(item.id)) return false;

      return true;
    });
  }, [items, filterStatus, ownerChangeFilter, selectedTransactions, priceRange, areaRange, unitPriceRange, builtYearRange, walkRange, floorRange, roomCountRange, selectedLayoutTypes, showFavoritesOnly, favorites]);

  // Toggle Handler
  const toggleTransaction = (type) => {
    const newSet = new Set(selectedTransactions);
    if (newSet.has(type)) {
      newSet.delete(type);
    } else {
      newSet.add(type);
    }
    setSelectedTransactions(newSet);
  };

  const handleMarkerClick = (item) => {
    const clickedPos = positions[item.id];
    let sameLocationItems = [];
    if (clickedPos) {
      sameLocationItems = filteredItems.filter(i => {
        if (i.type === 'contract') return false;
        const pos = positions[i.id];
        if (!pos) return false;
        return Math.abs(pos.lat - clickedPos.lat) < 0.0001 &&
          Math.abs(pos.lng - clickedPos.lng) < 0.0001;
      });
    } else {
      sameLocationItems = [item];
    }

    const historyItems = dbItems.filter(h =>
      h.type !== 'contract' &&
      h.building_name && item.building_name &&
      normalizeName(h.building_name) === normalizeName(item.building_name)
    ).filter(h => !sameLocationItems.some(s => s.id === h.id));

    const allItems = [...sameLocationItems, ...historyItems];
    setItemsAtLocation(allItems);

    console.log("Selected Item Clicked:", item);
    setSelectedItem(item);

    if (item.isNew) {
      setItems(prev => prev.map(i =>
        i.id === item.id ? { ...i, isNew: false } : i
      ));
      saveNewIds([item.id]);
    }
  };

  return (
    <APIProvider apiKey={apiKey}>
      <ErrorBoundary>
        <div
          style={{ width: "100vw", height: "100vh", position: "relative", fontFamily: "sans-serif" }}
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
        >
          {isDragOver && (
            <div style={{
              position: 'absolute', inset: 0, zIndex: 200,
              background: 'rgba(240,248,255, 0.9)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 32, fontWeight: 'bold', color: '#007bff', pointerEvents: 'none'
            }}>
              ここにファイルをドロップ！
            </div>
          )}

          {isLoading && (
            <div style={{
              position: 'absolute', inset: 0, zIndex: 300,
              background: 'rgba(0,0,0, 0.6)',
              display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
              color: 'white', pointerEvents: 'none'
            }}>
              <div style={{
                width: "50px", height: "50px", border: "5px solid #f3f3f3",
                borderTop: "5px solid #3498db", borderRadius: "50%",
                animation: "spin 1s linear infinite", marginBottom: "20px"
              }} />
              <style>{`
                 @keyframes spin {
                   0% { transform: rotate(0deg); }
                   100% { transform: rotate(360deg); }
                 }
               `}</style>
              <div style={{ fontSize: "24px", fontWeight: "bold" }}>読み込み中...</div>
              <div style={{ marginTop: "10px", fontSize: "14px" }}>データを解析・保存しています</div>
            </div>
          )}

          <div style={{
            position: "absolute", top: 12, left: 12, zIndex: 10,
            background: "white", padding: "16px", borderRadius: 8,
            boxShadow: "0 2px 10px rgba(0,0,0,0.15)", width: 280,
            maxHeight: "90vh", overflowY: "auto"
          }}>
            <h3 style={{ margin: "0 0 8px 0", fontSize: "17px", fontWeight: "bold" }}>
              REINS Mapper
            </h3>

            {/* タブナビゲーション */}
            <div style={{ display: "flex", gap: "2px", marginBottom: "12px", borderBottom: "2px solid #ddd" }}>
              {[
                { id: 'import', label: '📁 インポート' },
                { id: 'search', label: '🔍 DB検索' },
                { id: 'changes', label: '📋 変更履歴' },
                { id: 'reins', label: '🔗 REINS連携' },
              ].map(tab => (
                <button
                  key={tab.id}
                  onClick={() => {
                    setActiveTab(tab.id);
                    if (tab.id === 'changes' && !recentChangesLoaded) handleLoadRecentChanges();
                  }}
                  style={{
                    flex: 1, padding: "5px 2px", fontSize: "10px", border: "none", cursor: "pointer",
                    background: activeTab === tab.id ? "#007bff" : "#f0f0f0",
                    color: activeTab === tab.id ? "white" : "#555",
                    borderRadius: "4px 4px 0 0",
                    fontWeight: activeTab === tab.id ? "bold" : "normal",
                    borderBottom: activeTab === tab.id ? "2px solid #007bff" : "none",
                    transition: "background 0.15s"
                  }}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* ===== TAB: インポート ===== */}
            {activeTab === 'import' && <div style={{ marginBottom: "16px" }}>
              <label style={{
                display: "block",
                padding: "12px",
                border: "2px dashed #007bff",
                borderRadius: "6px",
                textAlign: "center",
                cursor: "pointer",
                background: "#f0f7ff",
                color: "#007bff",
                fontSize: "14px",
                fontWeight: "bold",
                transition: "0.2s"
              }} onMouseOver={e => e.currentTarget.style.background = "#e0efff"}
                onMouseOut={e => e.currentTarget.style.background = "#f0f7ff"}>
                📁 JSONファイルを選択
                <span style={{ display: "block", fontSize: "11px", fontWeight: "normal", marginTop: "4px", color: "#666" }}>
                  またはここにドラッグ＆ドロップ
                </span>
                <input
                  type="file"
                  accept=".json"
                  style={{ display: "none" }}
                  onChange={(e) => {
                    if (e.target.files.length) processFile(e.target.files[0]);
                    e.target.value = "";
                  }}
                />
              </label>

              {items.length > 0 && (
                <div style={{ marginTop: "8px", display: "flex", gap: "8px" }}>
                  <button
                    onClick={handleMarkAllAsRead}
                    style={{
                      flex: 1, padding: "8px", border: "1px solid #28a745", borderRadius: "6px",
                      background: "white", color: "#28a745", fontSize: "12px", fontWeight: "bold", cursor: "pointer"
                    }}
                    onMouseOver={e => { e.currentTarget.style.background = "#28a745"; e.currentTarget.style.color = "white"; }}
                    onMouseOut={e => { e.currentTarget.style.background = "white"; e.currentTarget.style.color = "#28a745"; }}
                  >
                    ✅ 全て既読にする
                  </button>
                  <button
                    onClick={handleClearAll}
                    style={{
                      flex: 1, padding: "8px", border: "1px solid #dc3545", borderRadius: "6px",
                      background: "white", color: "#dc3545", fontSize: "12px", fontWeight: "bold", cursor: "pointer"
                    }}
                    onMouseOver={e => { e.currentTarget.style.background = "#dc3545"; e.currentTarget.style.color = "white"; }}
                    onMouseOut={e => { e.currentTarget.style.background = "white"; e.currentTarget.style.color = "#dc3545"; }}
                  >
                    🗑️ 全消去
                  </button>
                </div>
              )}

              <div style={{ marginTop: "8px" }}>
                <button
                  onClick={handleLoadHistory}
                  style={{
                    display: "block", width: "100%", padding: "8px", border: "1px dashed #666", borderRadius: "6px",
                    background: "#f9f9f9", color: "#666", fontSize: "12px", cursor: "pointer"
                  }}
                  onMouseOver={e => { e.currentTarget.style.background = "#eee"; }}
                  onMouseOut={e => { e.currentTarget.style.background = "#f9f9f9"; }}
                >
                  📁 過去の全履歴を表示
                </button>
                <button
                  onClick={handleLoadHistoryByAddress}
                  style={{
                    display: "block", width: "100%", padding: "8px", border: "1px dashed #666", borderRadius: "6px",
                    background: "#f9f9f9", color: "#007bff", fontSize: "12px", cursor: "pointer", marginTop: "4px"
                  }}
                  onMouseOver={e => { e.currentTarget.style.background = "#e6f2ff"; }}
                  onMouseOut={e => { e.currentTarget.style.background = "#f9f9f9"; }}
                >
                  🔍 住所を指定して履歴を表示
                </button>
              </div>

              <div style={{ marginTop: "24px", paddingTop: "12px", borderTop: "1px dashed #ddd" }}>
                <button
                  onClick={handleFullReset}
                  style={{
                    display: "block", width: "100%", padding: "6px", border: "1px solid #999", borderRadius: "6px",
                    background: "#666", color: "white", fontSize: "11px", cursor: "pointer"
                  }}
                  onMouseOver={e => { e.currentTarget.style.background = "#444"; }}
                  onMouseOut={e => { e.currentTarget.style.background = "#666"; }}
                >
                  ⚠️ データを完全に初期化（履歴も削除）
                </button>
              </div>
            </div>}

            {activeTab === 'import' && <>
            <div style={{ fontSize: "14px", lineHeight: "1.6", marginBottom: "12px" }}>
              <div style={{ fontSize: "12px", color: "#888", marginBottom: "4px" }}>
                過去取込済み: <b>{totalHistoricalCount}</b> 件
              </div>
              <div>表示中: <b>{items.length}</b> 件</div>
              <div style={{ color: "crimson", fontWeight: "bold" }}>
                うち新着: {items.filter(i => i.isNew).length} 件
              </div>
            </div>

            <div style={{ background: "#f5f5f5", padding: "10px", borderRadius: "6px", marginBottom: "12px" }}>
              <h4 style={{ margin: "0 0 8px 0", fontSize: "13px", color: "#444" }}>絞り込み設定</h4>

              <div style={{ marginBottom: "10px" }}>
                <label style={{ fontSize: "12px", display: "block", marginBottom: "4px", fontWeight: "bold" }}>ステータス</label>
                <select
                  value={filterStatus}
                  onChange={e => setFilterStatus(e.target.value)}
                  style={{ width: "100%", padding: "6px", borderRadius: "4px", border: "1px solid #ccc" }}
                >
                  <option value="all">すべて表示</option>
                  <option value="new">新着のみ</option>
                  <option value="read">既読のみ</option>
                </select>
              </div>

              <div style={{ marginBottom: "10px" }}>
                <label style={{ display: "flex", alignItems: "center", fontSize: "12px", cursor: "pointer", color: "#e74c3c", fontWeight: "bold" }}>
                  <input
                    type="checkbox"
                    checked={showFavoritesOnly}
                    onChange={e => setShowFavoritesOnly(e.target.checked)}
                    style={{ marginRight: "6px" }}
                  />
                  ❤️ お気に入りのみ表示
                </label>
              </div>

              <div style={{ marginBottom: "10px" }}>
                <label style={{ display: "flex", alignItems: "center", fontSize: "12px", cursor: "pointer", color: "#27ae60", fontWeight: "bold" }}>
                  <input
                    type="checkbox"
                    checked={showContracts}
                    onChange={e => setShowContracts(e.target.checked)}
                    style={{ marginRight: "6px" }}
                  />
                  📜 成約事例を表示
                </label>
              </div>

              <div style={{ marginBottom: "10px" }}>
                <div
                  onClick={() => setAccordionOpen(prev => ({ ...prev, status: !prev.status }))}
                  style={{ cursor: "pointer", fontSize: "12px", fontWeight: "bold", marginBottom: "4px", display: "flex", justifyContent: "space-between" }}
                >
                  <span>取引態様(複数選択可)</span>
                  <span>{accordionOpen.status ? '▼' : '▶'}</span>
                </div>
                {accordionOpen.status && (
                  <div style={{ maxHeight: "120px", overflowY: "auto", border: "1px solid #eee", padding: "4px", borderRadius: "4px", background: "white" }}>
                    {transactionTypes.map(mode => (
                      <label key={mode} style={{ display: "flex", alignItems: "center", fontSize: "12px", marginBottom: "2px", cursor: "pointer" }}>
                        <input
                          type="checkbox"
                          checked={selectedTransactions.has(mode)}
                          onChange={() => toggleTransaction(mode)}
                          style={{ marginRight: "4px" }}
                        />
                        {mode}
                      </label>
                    ))}
                  </div>
                )}
              </div>

              <div style={{ marginTop: "12px", borderTop: "1px dashed #ccc", paddingTop: "8px" }}>
                <div
                  onClick={() => setAccordionOpen(prev => ({ ...prev, advanced: !prev.advanced }))}
                  style={{ cursor: "pointer", fontWeight: "bold", fontSize: "13px", display: "flex", justifyContent: "space-between", color: "#007bff" }}
                >
                  <span>🔍 詳細条件で絞り込み</span>
                  <span>{accordionOpen.advanced ? '▼' : '▶'}</span>
                </div>

                {accordionOpen.advanced && (
                  <div style={{ marginTop: "8px" }}>
                    <div style={{ marginBottom: "12px", textAlign: "right" }}>
                      <button
                        onClick={() => {
                          setPriceRange({ min: '', max: '' });
                          setAreaRange({ min: '', max: '' });
                          setUnitPriceRange({ min: '', max: '' });
                          setBuiltYearRange({ min: '', max: '' });
                          setWalkRange({ min: '', max: '' });
                          setFloorRange({ min: '', max: '' });
                          setRoomCountRange({ min: '', max: '' });
                          setSelectedLayoutTypes(new Set());
                          setOwnerChangeFilter('all');
                        }}
                        style={{
                          padding: "4px 8px", fontSize: "11px", background: "#eee", border: "1px solid #ccc",
                          borderRadius: "4px", cursor: "pointer"
                        }}
                      >
                        ❌ 条件をすべてクリア
                      </button>
                    </div>

                    <div style={{ marginBottom: "12px" }}>
                      <label style={{ fontSize: "11px", fontWeight: "bold", display: "block", marginBottom: "2px" }}>オーナーチェンジ</label>
                      <select
                        value={ownerChangeFilter}
                        onChange={e => setOwnerChangeFilter(e.target.value)}
                        style={{ width: "100%", padding: "4px", borderRadius: "4px", border: "1px solid #ccc", fontSize: "12px" }}
                      >
                        <option value="all">指定なし</option>
                        <option value="exclude">オーナーチェンジを除く</option>
                        <option value="only">オーナーチェンジのみ</option>
                      </select>
                    </div>

                    {[
                      { label: "価格 (万円)", val: priceRange, set: setPriceRange, opts: generatePriceOptions() },
                      { label: "専有面積 (㎡)", val: areaRange, set: setAreaRange, opts: generateAreaOptions() },
                      { label: "平米単価 (万円/㎡)", val: unitPriceRange, set: setUnitPriceRange, opts: generateUnitPriceOptions() },
                      { label: "築年数 (年)", val: builtYearRange, set: setBuiltYearRange, opts: generateYearOptions(), width: "50px" },
                      { label: "駅徒歩 (分)", val: walkRange, set: setWalkRange, opts: walkOptions, width: "50px" },
                      { label: "階数 (階)", val: floorRange, set: setFloorRange, opts: floorOptions, width: "50px" },
                      { label: "部屋数 (部屋)", val: roomCountRange, set: setRoomCountRange, opts: roomOptions, width: "50px" }
                    ].map((f, i) => (
                      <div key={i} style={{ marginBottom: "8px" }}>
                        <label style={{ fontSize: "11px", fontWeight: "bold" }}>{f.label}</label>
                        <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                          <InputWithSelect
                            value={f.val.min} onChange={v => f.set({ ...f.val, min: v })}
                            options={f.opts} placeholder="下限" width={f.width}
                          />
                          <span>~</span>
                          <InputWithSelect
                            value={f.val.max} onChange={v => f.set({ ...f.val, max: v })}
                            options={f.opts} placeholder="上限" width={f.width}
                          />
                        </div>
                      </div>
                    ))}

                    <div style={{ marginBottom: "8px" }}>
                      <label style={{ fontSize: "11px", fontWeight: "bold", display: "block", marginBottom: "2px" }}>間取りタイプ</label>
                      <div style={{ maxHeight: "150px", overflowY: "auto", border: "1px solid #eee", padding: "4px", background: "white", display: "grid", gridTemplateColumns: "1fr 1fr", gap: "2px" }}>
                        {layoutTypesList.map(type => (
                          <label key={type} style={{ display: "flex", alignItems: "center", fontSize: "11px", marginBottom: "2px", cursor: "pointer" }}>
                            <input
                              type="checkbox"
                              checked={selectedLayoutTypes.has(type)}
                              onChange={() => {
                                const newSet = new Set(selectedLayoutTypes);
                                if (newSet.has(type)) newSet.delete(type);
                                else newSet.add(type);
                                setSelectedLayoutTypes(newSet);
                              }}
                              style={{ marginRight: "4px" }}
                            />
                            {type}
                          </label>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
              <div style={{ fontSize: "10px", color: "#888", marginTop: "2px" }}>
                ※未選択時はすべて表示
              </div>
              <div style={{ marginTop: "8px", fontSize: "12px", textAlign: "right", color: "#666" }}>
                表示中: <b>{filteredItems.length}</b> 件
              </div>
            </div>

            <div style={{ fontSize: "11px", color: "#666", padding: "8px", borderRadius: "4px" }}>
              <div style={{ display: "flex", alignItems: "center", marginBottom: "4px" }}>
                <img src="http://maps.google.com/mapfiles/ms/icons/red-dot.png" width="16" style={{ marginRight: 4 }} />
                新着 (NEW)
              </div>
              <div style={{ display: "flex", alignItems: "center", marginBottom: "4px" }}>
                <img src="http://maps.google.com/mapfiles/ms/icons/blue-dot.png" width="16" style={{ marginRight: 4 }} />
                既読 (過去に表示済み)
              </div>
              <div style={{ display: "flex", alignItems: "center", marginBottom: "4px" }}>
                <img src="http://maps.google.com/mapfiles/ms/icons/green-dot.png" width="16" style={{ marginRight: 4 }} />
                成約事例
              </div>
              <div style={{ display: "flex", alignItems: "center" }}>
                <img src="http://maps.google.com/mapfiles/ms/icons/grey-dot.png" width="16" style={{ marginRight: 4 }} />
                非公開/売却済み
              </div>
            </div>
            </>}

            {/* ===== TAB: DB検索 ===== */}
            {activeTab === 'search' && (
              <div style={{ fontSize: "12px" }}>
                <div style={{ marginBottom: "8px", display: "flex", gap: "4px", flexDirection: "column" }}>
                  <input
                    type="text"
                    placeholder="建物名で検索..."
                    value={searchBuildingName}
                    onChange={e => setSearchBuildingName(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && handleSearch()}
                    style={{ width: "100%", padding: "6px 8px", border: "1px solid #ccc", borderRadius: "4px", fontSize: "12px", boxSizing: "border-box" }}
                  />
                  <input
                    type="text"
                    placeholder="住所で検索..."
                    value={searchAddress}
                    onChange={e => setSearchAddress(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && handleSearch()}
                    style={{ width: "100%", padding: "6px 8px", border: "1px solid #ccc", borderRadius: "4px", fontSize: "12px", boxSizing: "border-box" }}
                  />
                  <div style={{ display: "flex", gap: "4px" }}>
                    <select value={searchType} onChange={e => setSearchType(e.target.value)}
                      style={{ flex: 1, padding: "5px", border: "1px solid #ccc", borderRadius: "4px", fontSize: "11px" }}>
                      <option value="">種別: 全て</option>
                      <option value="listing">販売中</option>
                      <option value="contract">成約</option>
                    </select>
                    <select value={searchStatus} onChange={e => setSearchStatus(e.target.value)}
                      style={{ flex: 1, padding: "5px", border: "1px solid #ccc", borderRadius: "4px", fontSize: "11px" }}>
                      <option value="">状態: 全て</option>
                      <option value="active">公開中</option>
                      <option value="delisted">非公開/売却</option>
                    </select>
                  </div>
                  <div style={{ display: "flex", gap: "4px" }}>
                    <button
                      onClick={handleSearch}
                      style={{ flex: 1, padding: "7px", background: "#007bff", color: "white", border: "none", borderRadius: "4px", fontSize: "12px", fontWeight: "bold", cursor: "pointer" }}
                    >
                      🔍 検索
                    </button>
                    <button
                      onClick={() => { setSearchBuildingName(''); setSearchAddress(''); setSearchType(''); setSearchStatus(''); setSearchResults(null); }}
                      style={{ padding: "7px 10px", background: "#eee", color: "#555", border: "1px solid #ccc", borderRadius: "4px", fontSize: "12px", cursor: "pointer" }}
                    >
                      クリア
                    </button>
                  </div>
                </div>

                {searchResults !== null && (
                  <div>
                    <div style={{ fontSize: "11px", color: "#888", marginBottom: "6px" }}>
                      検索結果: <b>{searchResults.length}</b> 件
                    </div>
                    <div style={{ maxHeight: "calc(90vh - 280px)", overflowY: "auto" }}>
                      {searchResults.length === 0 && (
                        <div style={{ color: "#999", textAlign: "center", padding: "20px 0" }}>
                          条件に一致する物件が見つかりませんでした
                        </div>
                      )}
                      {searchResults.map(r => (
                        <div
                          key={r.id}
                          onClick={() => {
                            // Add to items if not already shown
                            setItems(prev => {
                              const exists = prev.find(i => i.id === r.id);
                              return exists ? prev : [...prev, r];
                            });
                            setSelectedItem(r);
                          }}
                          style={{
                            background: r.status === 'delisted' ? "#f5f5f5" : "#fff",
                            border: "1px solid #ddd",
                            borderLeft: r.status === 'delisted' ? "3px solid #999" : "3px solid #007bff",
                            borderRadius: "4px", padding: "8px", marginBottom: "6px", cursor: "pointer",
                            opacity: r.status === 'delisted' ? 0.7 : 1
                          }}
                          onMouseOver={e => e.currentTarget.style.background = '#f0f7ff'}
                          onMouseOut={e => e.currentTarget.style.background = r.status === 'delisted' ? '#f5f5f5' : '#fff'}
                        >
                          <div style={{ fontWeight: "bold", marginBottom: "2px", display: "flex", justifyContent: "space-between" }}>
                            <span style={{ fontSize: "11px" }}>{r.building_name || "名称なし"}</span>
                            {r.status === 'delisted' && <span style={{ fontSize: "9px", background: "#999", color: "white", padding: "1px 4px", borderRadius: "2px" }}>非公開</span>}
                            {r.type === 'contract' && <span style={{ fontSize: "9px", background: "#28a745", color: "white", padding: "1px 4px", borderRadius: "2px" }}>成約</span>}
                          </div>
                          <div style={{ color: "#666", fontSize: "10px", marginBottom: "2px" }}>{r.address}</div>
                          <div style={{ fontSize: "11px", fontWeight: "bold" }}>{r.price}</div>
                          <div style={{ fontSize: "10px", color: "#555" }}>{r.floor} | {r.area} | {r.layout}</div>
                          {r.type === 'contract' && r.contract_date && (
                            <div style={{ fontSize: "10px", color: "#28a745" }}>成約日: {r.contract_date}</div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {searchResults === null && (
                  <div style={{ color: "#aaa", textAlign: "center", padding: "20px 0", fontSize: "11px" }}>
                    条件を入力して検索してください<br />
                    <span style={{ fontSize: "10px" }}>（DBに保存済みの全物件が対象）</span>
                  </div>
                )}
              </div>
            )}

            {/* ===== TAB: REINS連携 ===== */}
            {activeTab === 'reins' && (
              <div style={{ fontSize: "12px" }}>
                <div style={{ fontSize: "11px", color: "#555", marginBottom: "10px", padding: "8px", background: "#f0f7ff", borderRadius: "4px", lineHeight: "1.5" }}>
                  レインズを自動検索し、拡張機能から直接データを受信できます
                </div>
                <div style={{ marginBottom: "8px" }}>
                  <label style={{ display: "block", fontSize: "11px", fontWeight: "bold", marginBottom: "3px" }}>マンション名</label>
                  <input
                    type="text"
                    placeholder="例: パークハウス"
                    value={reinsSearchBuildingName}
                    onChange={e => setReinsSearchBuildingName(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && handleReinsSearch()}
                    style={{ width: "100%", padding: "6px 8px", border: "1px solid #ccc", borderRadius: "4px", fontSize: "12px", boxSizing: "border-box" }}
                  />
                </div>
                <div style={{ marginBottom: "8px" }}>
                  <label style={{ display: "block", fontSize: "11px", fontWeight: "bold", marginBottom: "3px" }}>都道府県</label>
                  <input
                    type="text"
                    placeholder="例: 東京都"
                    value={reinsSearchPrefecture}
                    onChange={e => setReinsSearchPrefecture(e.target.value)}
                    style={{ width: "100%", padding: "6px 8px", border: "1px solid #ccc", borderRadius: "4px", fontSize: "12px", boxSizing: "border-box" }}
                  />
                </div>
                <div style={{ marginBottom: "10px", display: "flex", gap: "6px" }}>
                  <div style={{ flex: 1 }}>
                    <label style={{ display: "block", fontSize: "11px", fontWeight: "bold", marginBottom: "3px" }}>種別</label>
                    <select
                      value={reinsSearchType}
                      onChange={e => setReinsSearchType(e.target.value)}
                      style={{ width: "100%", padding: "5px", border: "1px solid #ccc", borderRadius: "4px", fontSize: "11px" }}
                    >
                      <option value="01">売土地</option>
                      <option value="02">売一戸建</option>
                      <option value="03">売マンション</option>
                      <option value="04">売外全</option>
                      <option value="05">売外一</option>
                    </select>
                  </div>
                  <div style={{ flex: 1 }}>
                    <label style={{ display: "block", fontSize: "11px", fontWeight: "bold", marginBottom: "3px" }}>モード</label>
                    <select
                      value={reinsSearchMode}
                      onChange={e => setReinsSearchMode(e.target.value)}
                      style={{ width: "100%", padding: "5px", border: "1px solid #ccc", borderRadius: "4px", fontSize: "11px" }}
                    >
                      <option value="listing">売出中</option>
                      <option value="contract">成約</option>
                    </select>
                  </div>
                </div>
                <button
                  onClick={handleReinsSearch}
                  style={{
                    width: "100%", padding: "10px", background: "#1a73e8", color: "white",
                    border: "none", borderRadius: "6px", fontSize: "13px", fontWeight: "bold", cursor: "pointer", marginBottom: "14px"
                  }}
                  onMouseOver={e => e.currentTarget.style.background = '#1558b0'}
                  onMouseOut={e => e.currentTarget.style.background = '#1a73e8'}
                >
                  🔍 レインズで検索開始
                </button>

                <div style={{ borderTop: "1px dashed #ddd", paddingTop: "12px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                    <span style={{ fontSize: "11px", fontWeight: "bold" }}>データ受信</span>
                    <button
                      onClick={() => { setPollingActive(!pollingActive); if (pollingActive) setPollingStatus(''); }}
                      style={{
                        padding: "5px 12px", border: "none", borderRadius: "4px", fontSize: "11px",
                        cursor: "pointer", fontWeight: "bold",
                        background: pollingActive ? "#dc3545" : "#28a745", color: "white"
                      }}
                    >
                      {pollingActive ? '⏹ 停止' : '▶ 受信開始'}
                    </button>
                  </div>
                  {pollingActive && (
                    <div style={{ fontSize: "11px", color: "#1a73e8", background: "#e8f0fe", padding: "7px", borderRadius: "4px", marginBottom: "6px" }}>
                      ⏳ 拡張機能からのデータを待機中...
                    </div>
                  )}
                  {pollingStatus && (
                    <div style={{ fontSize: "11px", color: "#333", background: "#f5f5f5", padding: "7px", borderRadius: "4px" }}>
                      {pollingStatus}
                    </div>
                  )}
                  <div style={{ fontSize: "10px", color: "#888", marginTop: "8px", lineHeight: "1.5" }}>
                    ① 検索開始 → ② レインズで検索 → ③ 拡張機能「バックエンドに送信」
                  </div>
                </div>
              </div>
            )}

            {/* ===== TAB: 変更履歴 ===== */}
            {activeTab === 'changes' && (
              <div style={{ fontSize: "12px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                  <div style={{ color: "#888", fontSize: "11px" }}>最近の変更 (最大200件)</div>
                  <button
                    onClick={handleLoadRecentChanges}
                    style={{ padding: "4px 8px", fontSize: "11px", background: "#007bff", color: "white", border: "none", borderRadius: "4px", cursor: "pointer" }}
                  >
                    更新
                  </button>
                </div>
                <div style={{ maxHeight: "calc(90vh - 180px)", overflowY: "auto" }}>
                  {!recentChangesLoaded && (
                    <div style={{ color: "#aaa", textAlign: "center", padding: "20px 0", fontSize: "11px" }}>
                      読み込み中...
                    </div>
                  )}
                  {recentChangesLoaded && recentChanges.length === 0 && (
                    <div style={{ color: "#aaa", textAlign: "center", padding: "20px 0", fontSize: "11px" }}>
                      変更履歴がありません
                    </div>
                  )}
                  {recentChanges.map(c => (
                    <div
                      key={c.id}
                      style={{
                        background: c.changeType === 'PRICE_CHANGED' ? "#fff8e6" :
                          c.changeType === 'DELISTED' ? "#f5f5f5" :
                            c.changeType === 'RESTORED' ? "#e8f5e9" : "#f0f7ff",
                        border: `1px solid ${c.changeType === 'PRICE_CHANGED' ? "#f0c060" : c.changeType === 'DELISTED' ? "#ccc" : c.changeType === 'RESTORED' ? "#a5d6a7" : "#bee3f8"}`,
                        borderRadius: "4px", padding: "7px", marginBottom: "5px"
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "2px" }}>
                        <span style={{
                          fontSize: "10px", fontWeight: "bold", padding: "1px 5px", borderRadius: "3px",
                          background: c.changeType === 'PRICE_CHANGED' ? "#f0a000" : c.changeType === 'DELISTED' ? "#888" : c.changeType === 'RESTORED' ? "#28a745" : "#007bff",
                          color: "white"
                        }}>
                          {c.changeType === 'PRICE_CHANGED' ? '価格変更' : c.changeType === 'DELISTED' ? '非公開/売却' : c.changeType === 'RESTORED' ? '再公開' : c.changeType}
                        </span>
                        <span style={{ fontSize: "10px", color: "#888" }}>
                          {c.detectedAt ? new Date(c.detectedAt).toLocaleDateString('ja-JP') : ''}
                        </span>
                      </div>
                      <div style={{ fontWeight: "bold", fontSize: "11px", marginBottom: "1px" }}>{c.buildingName}</div>
                      <div style={{ fontSize: "10px", color: "#555" }}>{c.floor} | {c.area} | {c.layout}</div>
                      {c.changeType === 'PRICE_CHANGED' && (
                        <div style={{ fontSize: "11px", marginTop: "2px" }}>
                          <span style={{ color: "#999", textDecoration: "line-through" }}>{c.oldPrice}</span>
                          <span style={{ color: "#007bff", fontWeight: "bold", marginLeft: "6px" }}>→ {c.newPrice}</span>
                        </div>
                      )}
                      {c.changeType === 'DELISTED' && (
                        <div style={{ fontSize: "10px", color: "#888", marginTop: "2px" }}>最終価格: {c.oldPrice}</div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

          </div>

          <GoogleMap
            defaultCenter={centerTokyo}
            defaultZoom={12}
            gestureHandling="greedy"
            disableDefaultUI={true}
            style={{ width: '100%', height: '100%' }}
          >
            {filteredItems.map(item => {
              const pos = positions[item.id];
              // Modified: Allow contract items if showContracts is true
              if (!pos) return null;
              if (item.type === 'contract' && !showContracts) return null;

              return (
                <Marker
                  key={item.id} position={pos}
                  icon={
                    item.type === 'contract' ? "http://maps.google.com/mapfiles/ms/icons/green-dot.png" :
                    item.status === 'delisted' ? "http://maps.google.com/mapfiles/ms/icons/grey-dot.png" :
                    item.isNew ? "http://maps.google.com/mapfiles/ms/icons/red-dot.png" :
                    "http://maps.google.com/mapfiles/ms/icons/blue-dot.png"
                  }
                  label={{
                    text: (favorites.has(item.id) ? "❤️ " : "") + (item.building_name || ""),
                    color: favorites.has(item.id) ? "#e74c3c" : "#222222",
                    fontSize: "11px", fontWeight: "bold", className: "map-marker-label"
                  }}
                  onClick={() => handleMarkerClick(item)}
                />
              );
            })}

            {selectedItem && positions[selectedItem.id] && (
              <InfoWindow
                position={positions[selectedItem.id]}
                onCloseClick={() => { setSelectedItem(null); setItemsAtLocation([]); }}
              >
                <div style={{ minWidth: "220px", fontFamily: "sans-serif" }}>

                  <h3 style={{ marginTop: 0, marginBottom: "4px", fontSize: "16px", borderBottom: "1px solid #eee", paddingBottom: "4px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span>{selectedItem.building_name || "名称なし"}</span>
                    <button
                      onClick={() => toggleFavorite(selectedItem.id)}
                      style={{
                        background: "none", border: "none", cursor: "pointer", fontSize: "18px",
                        padding: "0 4px", color: favorites.has(selectedItem.id) ? "#e74c3c" : "#ccc",
                        transition: "transform 0.2s"
                      }}
                      onMouseOver={e => e.currentTarget.style.transform = "scale(1.2)"}
                      onMouseOut={e => e.currentTarget.style.transform = "scale(1.0)"}
                      title={favorites.has(selectedItem.id) ? "お気に入りから削除" : "お気に入りに追加"}
                    >
                      {favorites.has(selectedItem.id) ? "❤️" : "🤍"}
                    </button>
                  </h3>

                  <div style={{ color: "#666", fontSize: "10px", marginBottom: "6px" }}>
                    {selectedItem.address}
                  </div>

                  <div style={{ lineHeight: "1.6", fontSize: "13px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between" }}>
                      <span style={{ color: "#666" }}>築年</span>
                      <span>{selectedItem.built_year}</span>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between" }}>
                      <span style={{ color: "#666" }}>駅徒歩</span>
                      <span>{selectedItem.station} {selectedItem.walk_minutes}</span>
                    </div>
                  </div>

                  <div style={{ marginTop: "8px", borderTop: "1px dashed #eee", paddingTop: "6px", fontSize: "11px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "4px" }}>
                      <span style={{ fontWeight: "bold", fontSize: "13px" }}>{selectedItem.price}</span>
                      <span style={{ color: "#666" }}>@{calcUnitPrice(selectedItem.price, selectedItem.area)}</span>
                    </div>
                    <div style={{ marginBottom: "2px", color: "#555" }}>
                      {selectedItem.floor || '-'} | {selectedItem.area} | {selectedItem.layout}
                    </div>
                    <div style={{ marginBottom: "2px" }}>
                      <span style={{ background: "#eee", padding: "1px 4px", borderRadius: "3px", marginRight: "6px" }}>
                        {selectedItem.transaction_mode || "不明"}
                      </span>
                    </div>
                    <div style={{ fontWeight: "bold", color: "#333", marginBottom: "2px" }}>
                      {selectedItem.company}
                    </div>
                    {selectedItem.phone && (
                      <div>
                        <a href={`tel: ${selectedItem.phone}`} style={{ color: "#007bff", textDecoration: "none" }}>{selectedItem.phone}</a>
                      </div>
                    )}
                  </div>

                  {selectedItem.drawing_url && (
                    <div style={{ marginTop: "8px", textAlign: "center" }}>
                      <a
                        href={selectedItem.drawing_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          display: "inline-block", background: "#28a745", color: "white", textDecoration: "none",
                          fontSize: "12px", padding: "6px 12px", borderRadius: "4px", fontWeight: "bold"
                        }}
                      >
                        📄 図面を表示 (PDF)
                      </a>
                    </div>
                  )}

                  <div style={{ marginTop: "8px", display: "flex", flexDirection: "column", gap: "8px", alignItems: "center" }}>

                    {/* Top Row: REINS Search */}
                    {selectedItem.building_name && (
                      <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                        <span style={{ fontSize: "11px", fontWeight: "bold", color: "#555" }}>REINS:</span>
                        <select
                          style={{
                            padding: "4px", fontSize: "11px", borderRadius: "4px", border: "1px solid #ccc"
                          }}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => {
                            e.target.dataset.mode = e.target.value;
                          }}
                          defaultValue="listing"
                          id={`reins-mode-select-${selectedItem.id}`}
                        >
                          <option value="listing">在庫</option>
                          <option value="contract">成約</option>
                        </select>
                        <button
                          onClick={() => {
                            const modeSelect = document.getElementById(`reins-mode-select-${selectedItem.id}`);
                            const searchMode = modeSelect ? modeSelect.value : 'listing';

                            const searchType = '03'; // Mansion
                            const buildingName = selectedItem.building_name;
                            // Extract Prefecture
                            const prefMatch = selectedItem.address ? selectedItem.address.match(/^(.{2,3}?[都道府県])/) : null;
                            const prefecture = prefMatch ? prefMatch[0] : '';

                            // Both modes use the SAME base URL
                            const baseUrl = 'https://system.reins.jp/main/BK/GBK001210';

                            const searchUrl = `${baseUrl}?auto_search=true&building_name=${encodeURIComponent(buildingName)}&type=${searchType}&prefecture=${encodeURIComponent(prefecture)}&mode=${searchMode}`;
                            window.open(searchUrl, '_blank');
                          }}
                          style={{
                            background: "#007bff", color: "white", border: "none",
                            fontSize: "12px", padding: "6px 12px", borderRadius: "4px", fontWeight: "bold",
                            cursor: "pointer"
                          }}
                        >
                          🔍 REINS
                        </button>
                        {/* Mansion Review Button (Gray) */}
                        <button
                          onClick={() => {
                            const buildingName = selectedItem.building_name;
                            const baseUrl = 'https://www.mansion-review.jp/';
                            const searchUrl = `${baseUrl}?auto_search=true&building_name=${encodeURIComponent(buildingName)}`;
                            window.open(searchUrl, '_blank');
                          }}
                          style={{
                            background: "#95a5a6", color: "white", border: "none",
                            fontSize: "12px", padding: "6px 12px", borderRadius: "4px", fontWeight: "bold",
                            cursor: "pointer", marginLeft: "4px"
                          }}
                        >
                          🔍 マンションレビュー
                        </button>
                      </div>
                    )}

                    {/* Start Assessment Button */}
                    {selectedItem.building_name && (
                      <button
                        onClick={() => {
                          const buildingName = selectedItem.building_name;
                          // 1. REINS Contract Search
                          // Extract Prefecture
                          const prefMatch = selectedItem.address ? selectedItem.address.match(/^(.{2,3}?[都道府県])/) : null;
                          const prefecture = prefMatch ? prefMatch[0] : '';
                          const reinsUrl = `https://system.reins.jp/main/BK/GBK001210?auto_search=true&building_name=${encodeURIComponent(buildingName)}&type=03&prefecture=${encodeURIComponent(prefecture)}&mode=contract`;
                          window.open(reinsUrl, '_blank');

                          // 2. HOMES Archive Search
                          const homesUrl = `https://www.homes.co.jp/archive/list/search/?keyword=${encodeURIComponent(buildingName)}`;
                          window.open(homesUrl, '_blank');
                        }}
                        style={{
                          marginTop: "8px", width: "100%", padding: "8px",
                          background: "linear-gradient(to right, #6a11cb 0%, #2575fc 100%)", color: "white", border: "none",
                          fontSize: "13px", borderRadius: "4px", fontWeight: "bold", cursor: "pointer",
                          boxShadow: "0 2px 4px rgba(0,0,0,0.2)", marginBottom: "8px"
                        }}
                        title="REINSの成約事例とHOMESの過去事例を同時に検索します"
                      >
                        📊 査定を開始する (自動抽出)
                      </button>
                    )}

                    {/* Bottom Row: Portal Searches */}
                    <div style={{ display: "flex", gap: "4px", flexWrap: "wrap", justifyContent: "center" }}>
                      {selectedItem.building_name && getHomesHistory(selectedItem.building_name, selectedItem.id).length === 0 && (
                        <a
                          href={`https://www.homes.co.jp/archive/list/search/?keyword=${encodeURIComponent(selectedItem.building_name)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{
                            display: "inline-block", background: "#ff6b00", color: "white", textDecoration: "none",
                            fontSize: "12px", padding: "6px 12px", borderRadius: "4px", fontWeight: "bold"
                          }}
                        >
                          🔍 ホームズ
                        </a>
                      )}

                      {selectedItem.building_name && (
                        <>
                          {/* SUUMO Search Button */}
                          <button
                            onClick={() => {
                              const buildingName = selectedItem.building_name;
                              const baseUrl = 'https://suumo.jp/library/';
                              const searchUrl = `${baseUrl}?auto_search=true&building_name=${encodeURIComponent(buildingName)}`;
                              window.open(searchUrl, '_blank');
                            }}
                            style={{
                              background: "#ffe600", color: "#333", border: "none", // Brighter yellow
                              fontSize: "12px", padding: "6px 12px", borderRadius: "4px", fontWeight: "bold",
                              cursor: "pointer"
                            }}
                          >
                            🔍 SUUMO
                          </button>

                          {/* AtHome Search Button */}
                          <button
                            onClick={() => {
                              const buildingName = selectedItem.building_name;
                              // Open actual AtHome Building Library Search with auto_search params
                              const baseUrl = 'https://www.athome.co.jp/bldg-library/';
                              // AtHome doesn't support 'auto_search' natively, so we append it for our content script to read.
                              // We use URL query params which our content script will parse.
                              const searchUrl = `${baseUrl}?auto_search=true&building_name=${encodeURIComponent(buildingName)}`;
                              window.open(searchUrl, '_blank');
                            }}
                            style={{
                              background: "#e63946", color: "white", border: "none",
                              fontSize: "12px", padding: "6px 12px", borderRadius: "4px", fontWeight: "bold",
                              cursor: "pointer"
                            }}
                          >
                            🔍 AtHome
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  <div style={{ marginTop: "10px", borderTop: "1px solid #ddd", paddingTop: "8px" }}>

                    {currentListings.length > 0 && (
                      <div style={{ marginBottom: "8px" }}>
                        <div
                          style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}
                        >
                          <div
                            onClick={() => setHistoryState(prev => ({ ...prev, currentListings: !prev.currentListings }))}
                            style={{
                              cursor: "pointer", fontWeight: "bold", fontSize: "12px", color: "#d35400",
                              display: "flex", alignItems: "center", flex: 1
                            }}
                          >
                            <span style={{ marginRight: "4px" }}>{historyState.currentListings ? '▼' : '▶'}</span>
                            🏠 販売中物件 ({currentListings.length}件)
                          </div>
                          <button
                            onClick={() => handleToggleSidePanel({ type: 'currentListings', title: `🏠 販売中物件 (${currentListings.length}件)`, data: currentListings, color: '#d35400' })}
                            style={{
                              background: (sidePanel.sections || []).some(s => s.type === 'currentListings') ? "#999" : "#d35400",
                              color: "white", border: "none", borderRadius: "3px",
                              padding: "2px 6px", fontSize: "10px", cursor: "pointer",
                              transition: "background 0.2s"
                            }}
                          >
                            {(sidePanel.sections || []).some(s => s.type === 'currentListings') ? "↘ 閉じる" : "↗ 展開"}
                          </button>
                        </div>
                        {historyState.currentListings && (
                          <div style={{ marginTop: "6px", maxHeight: "150px", overflowY: "auto", fontSize: "10px" }}>
                            {currentListings.map((h, idx) => (
                              <div
                                key={'cur' + idx}
                                style={{
                                  background: h.id === selectedItem.id ? "#fcf3cf" : "#fff",
                                  padding: "6px", marginBottom: "4px", borderRadius: "4px",
                                  border: h.id === selectedItem.id ? "2px solid #d35400" : "1px solid #f9e79f",
                                  cursor: "pointer"
                                }}
                                onClick={() => {
                                  setSelectedItem(h);
                                  if (h.isNew) {
                                    setItems(prev => prev.map(i => i.id === h.id ? { ...i, isNew: false } : i));
                                    saveNewIds([h.id]);
                                  }
                                }}
                              >
                                <div style={{ fontWeight: "bold", marginBottom: "2px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                  <span>
                                    {h.floor || '-'} {h.isNew && <span style={{ color: "#d35400" }}>★新着</span>}
                                    {h.id === selectedItem.id && <span style={{ color: "#d35400", marginLeft: "4px" }}>(選択中)</span>}
                                  </span>
                                  <button
                                    onClick={(e) => { e.stopPropagation(); toggleFavorite(h.id); }}
                                    style={{ background: "none", border: "none", cursor: "pointer", fontSize: "14px" }}
                                  >
                                    {favorites.has(h.id) ? "❤️" : "🤍"}
                                  </button>
                                </div>
                                <div style={{ fontSize: "11px", fontWeight: "bold" }}>{h.price} <span style={{ color: "#666", fontWeight: "normal" }}>@{calcUnitPrice(h.price, h.area)}</span></div>
                                <div style={{ color: "#555" }}>{h.transaction_mode} | {h.area} | {h.layout}</div>
                                <div style={{ color: "#666" }}>{h.company}</div>
                                {h.phone && <div style={{ color: "#888" }}>{h.phone}</div>}
                                {h.id && (
                                  <a
                                    href={`https://system.reins.jp/main/BK/GBK004100?search_id=${h.id}`}
                                    target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}
                                    style={{ display: "inline-block", marginTop: "4px", fontSize: "10px", color: "#007bff", textDecoration: "none" }}
                                  >
                                    🔍 REINSで検索
                                  </a>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {historyListings.length > 0 && (
                      <div style={{ marginBottom: "8px" }}>
                        <div
                          style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}
                        >
                          <div
                            onClick={() => setHistoryState(prev => ({ ...prev, listings: !prev.listings }))}
                            style={{
                              cursor: "pointer", fontWeight: "bold", fontSize: "12px", color: "#007bff",
                              display: "flex", alignItems: "center", flex: 1
                            }}
                          >
                            <span style={{ marginRight: "4px" }}>{historyState.listings ? '▼' : '▶'}</span>
                            📜 販売履歴 ({historyListings.length}件)
                          </div>
                          <button
                            onClick={() => handleToggleSidePanel({ type: 'listings', title: `📜 販売履歴 (${historyListings.length}件)`, data: historyListings, color: '#007bff' })}
                            style={{
                              background: (sidePanel.sections || []).some(s => s.type === 'listings') ? "#999" : "#007bff",
                              color: "white", border: "none", borderRadius: "3px",
                              padding: "2px 6px", fontSize: "10px", cursor: "pointer",
                              transition: "background 0.2s"
                            }}
                          >
                            {(sidePanel.sections || []).some(s => s.type === 'listings') ? "↘ 閉じる" : "↗ 展開"}
                          </button>
                        </div>
                        {historyState.listings && (
                          <div style={{ marginTop: "6px", maxHeight: "150px", overflowY: "auto", fontSize: "10px" }}>
                            {historyListings.map((h, idx) => (
                              <div key={'l' + idx} style={{
                                background: "#f9f9f9", padding: "6px", marginBottom: "4px", borderRadius: "4px", border: "1px solid #eee"
                              }}>
                                <div style={{ fontWeight: "bold", marginBottom: "2px" }}>
                                  📅 {new Date(h.importedAt).toLocaleDateString('ja-JP')} | {h.floor || '-'}
                                </div>
                                <div style={{ fontSize: "11px", fontWeight: "bold" }}>{h.price} <span style={{ color: "#666", fontWeight: "normal" }}>@{calcUnitPrice(h.price, h.area)}</span></div>
                                <div style={{ color: "#555" }}>{h.transaction_mode} | {h.area} | {h.layout}</div>
                                <div style={{ color: "#666" }}>{h.company}</div>
                                {h.phone && <div style={{ color: "#888" }}>{h.phone}</div>}
                                {h.id && (
                                  <a
                                    href={`https://system.reins.jp/main/BK/GBK004100?search_id=${h.id}`}
                                    target="_blank" rel="noopener noreferrer"
                                    style={{ display: "inline-block", marginTop: "4px", fontSize: "10px", color: "#007bff", textDecoration: "none" }}
                                  >
                                    🔍 REINSで検索
                                  </a>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {contracts.length > 0 && (
                      <div style={{ marginBottom: "8px" }}>
                        <div
                          style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}
                        >
                          <div
                            onClick={() => setHistoryState(prev => ({ ...prev, contracts: !prev.contracts }))}
                            style={{
                              cursor: "pointer", fontWeight: "bold", fontSize: "12px", color: "#28a745",
                              display: "flex", alignItems: "center", flex: 1
                            }}
                          >
                            <span style={{ marginRight: "4px" }}>{historyState.contracts ? '▼' : '▶'}</span>
                            ㊗ 成約事例 ({contracts.length}件)
                          </div>
                          <button
                            onClick={() => handleToggleSidePanel({ type: 'contracts', title: `㊗ 成約事例 (${contracts.length}件)`, data: contracts, color: '#28a745' })}
                            style={{
                              background: (sidePanel.sections || []).some(s => s.type === 'contracts') ? "#999" : "#28a745",
                              color: "white", border: "none", borderRadius: "3px",
                              padding: "2px 6px", fontSize: "10px", cursor: "pointer",
                              transition: "background 0.2s"
                            }}
                          >
                            {(sidePanel.sections || []).some(s => s.type === 'contracts') ? "↘ 閉じる" : "↗ 展開"}
                          </button>
                        </div>
                        {historyState.contracts && (
                          <div style={{ marginTop: "6px", maxHeight: "150px", overflowY: "auto", fontSize: "10px" }}>
                            {contracts.map((h, idx) => (
                              <div key={'c' + idx} style={{
                                background: "#eaffea", padding: "6px", marginBottom: "4px", borderRadius: "4px", border: "1px solid #c3e6cb"
                              }}>
                                <div style={{ fontWeight: "bold", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                  <span>㊗ {h.contract_date} 成約</span>
                                  <button
                                    onClick={(e) => { e.stopPropagation(); toggleFavorite(h.id); }}
                                    style={{ background: "none", border: "none", cursor: "pointer", fontSize: "14px" }}
                                  >
                                    {favorites.has(h.id) ? "❤️" : "🤍"}
                                  </button>
                                </div>
                                <div style={{ fontSize: "11px", fontWeight: "bold" }}>{h.price} <span style={{ color: "#666", fontWeight: "normal" }}>@{calcUnitPrice(h.price, h.area)}</span></div>
                                <div style={{ color: "#555" }}>{h.transaction_mode} | {h.area} | {h.layout}</div>
                                {h.id && (
                                  <a
                                    href={`https://system.reins.jp/main/BK/GBK004100?search_id=${h.id}&type=contract`}
                                    target="_blank" rel="noopener noreferrer"
                                    style={{ display: "inline-block", marginTop: "4px", fontSize: "10px", color: "#007bff", textDecoration: "none" }}
                                  >
                                    🔍 REINSで検索
                                  </a>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {atHomeListings.length > 0 && (
                      <div style={{ marginBottom: "8px" }}>
                        <div
                          style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}
                        >
                          <div
                            onClick={() => setHistoryState(prev => ({ ...prev, atHomeListings: !prev.atHomeListings }))}
                            style={{
                              cursor: "pointer", fontWeight: "bold", fontSize: "12px", color: "#e63946",
                              display: "flex", alignItems: "center", flex: 1
                            }}
                          >
                            <span style={{ marginRight: "4px" }}>{historyState.atHomeListings ? '▼' : '▶'}</span>
                            🏠 アットホーム履歴 ({atHomeListings.length}件)
                          </div>
                          <button
                            onClick={() => handleToggleSidePanel({ type: 'atHomeListings', title: `🏠 アットホーム履歴 (${atHomeListings.length}件)`, data: atHomeListings, color: '#e63946' })}
                            style={{
                              background: (sidePanel.sections || []).some(s => s.type === 'atHomeListings') ? "#999" : "#e63946",
                              color: "white", border: "none", borderRadius: "3px",
                              padding: "2px 6px", fontSize: "10px", cursor: "pointer",
                              transition: "background 0.2s"
                            }}
                          >
                            {(sidePanel.sections || []).some(s => s.type === 'atHomeListings') ? "↘ 閉じる" : "↗ 展開"}
                          </button>
                        </div>
                        {historyState.atHomeListings && (
                          <div style={{ marginTop: "6px", maxHeight: "150px", overflowY: "auto", fontSize: "10px" }}>
                            {atHomeListings.map((h, idx) => (
                              <div key={'ah' + idx} style={{
                                background: "#ffe6e9", padding: "6px", marginBottom: "4px", borderRadius: "4px", border: "1px solid #ffccd2"
                              }}>
                                <div style={{ fontWeight: "bold", marginBottom: "2px" }}>
                                  📅 {new Date(h.importedAt).toLocaleDateString('ja-JP')} | {h.floor || '-'}
                                </div>
                                <div style={{ fontSize: "11px", fontWeight: "bold" }}>{h.price} <span style={{ color: "#666", fontWeight: "normal" }}>@{calcUnitPrice(h.price, h.area)}</span></div>
                                <div style={{ color: "#555" }}>{h.transaction_mode} | {h.area} | {h.layout}</div>
                                <div style={{ color: "#666" }}>{h.company}</div>
                                {h.phone && <div style={{ color: "#888" }}>{h.phone}</div>}
                                {h.url && (
                                  <a
                                    href={h.url}
                                    target="_blank" rel="noopener noreferrer"
                                    style={{ display: "inline-block", marginTop: "4px", fontSize: "10px", color: "#e63946", textDecoration: "none" }}
                                  >
                                    🔗 アットホームで見る
                                  </a>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {homesHistory.length > 0 && (
                      <div style={{ marginTop: "8px" }}>
                        <div
                          style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}
                        >
                          <div
                            onClick={() => setHistoryState(prev => ({ ...prev, homes: !prev.homes }))}
                            style={{
                              cursor: "pointer", fontWeight: "bold", fontSize: "12px", color: "#ff6b00",
                              display: "flex", alignItems: "center", flex: 1
                            }}
                          >
                            <span style={{ marginRight: "4px" }}>{historyState.homes ? '▼' : '▶'}</span>
                            🏠 HOMES履歴 ({homesHistory.length}件)
                          </div>
                          <button
                            onClick={() => handleToggleSidePanel({ type: 'homes', title: `🏠 HOMES履歴 (${homesHistory.length}件)`, data: homesHistory, color: '#ff6b00' })}
                            style={{
                              background: (sidePanel.sections || []).some(s => s.type === 'homes') ? "#999" : "#ff6b00",
                              color: "white", border: "none", borderRadius: "3px",
                              padding: "2px 6px", fontSize: "10px", cursor: "pointer",
                              transition: "background 0.2s"
                            }}
                          >
                            {(sidePanel.sections || []).some(s => s.type === 'homes') ? "↘ 閉じる" : "↗ 展開"}
                          </button>
                        </div>
                        {historyState.homes && (
                          <div style={{ marginTop: "6px", maxHeight: "150px", overflowY: "auto", fontSize: "10px" }}>
                            {homesHistory.map((h, idx) => (
                              <div key={'h' + idx} style={{
                                background: "#fff5eb", padding: "6px", marginBottom: "4px", borderRadius: "4px", border: "1px solid #ffe0c3"
                              }}>
                                <div style={{ fontWeight: "bold", marginBottom: "2px" }}>
                                  📅 {h.period}
                                </div>
                                <div>価格: {h.price} | {h.area} | {h.layout} | {h.floor} | {calcUnitPrice(h.price, h.area)}</div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* 変更履歴セクション */}
                    {selectedItemChangeLogs.length > 0 && (
                      <div style={{ marginTop: "8px", marginBottom: "8px" }}>
                        <div style={{
                          fontWeight: "bold", fontSize: "12px", color: "#555", marginBottom: "4px",
                          display: "flex", alignItems: "center", gap: "4px"
                        }}>
                          📋 変更履歴 ({selectedItemChangeLogs.length}件)
                        </div>
                        <div style={{ maxHeight: "120px", overflowY: "auto" }}>
                          {selectedItemChangeLogs.map((c, idx) => (
                            <div key={idx} style={{
                              background: c.changeType === 'PRICE_CHANGED' ? "#fff8e6" : c.changeType === 'DELISTED' ? "#f5f5f5" : c.changeType === 'RESTORED' ? "#e8f5e9" : "#f0f7ff",
                              border: `1px solid ${c.changeType === 'PRICE_CHANGED' ? "#f0c060" : c.changeType === 'DELISTED' ? "#ccc" : "#a5d6a7"}`,
                              borderRadius: "3px", padding: "5px", marginBottom: "3px", fontSize: "10px"
                            }}>
                              <div style={{ display: "flex", justifyContent: "space-between" }}>
                                <span style={{
                                  fontWeight: "bold",
                                  color: c.changeType === 'PRICE_CHANGED' ? "#e67e00" : c.changeType === 'DELISTED' ? "#888" : "#28a745"
                                }}>
                                  {c.changeType === 'PRICE_CHANGED' ? '💰 価格変更' : c.changeType === 'DELISTED' ? '🚫 非公開/売却' : c.changeType === 'RESTORED' ? '✅ 再公開' : c.changeType}
                                </span>
                                <span style={{ color: "#aaa" }}>{c.detectedAt ? new Date(c.detectedAt).toLocaleDateString('ja-JP') : ''}</span>
                              </div>
                              {c.changeType === 'PRICE_CHANGED' && (
                                <div style={{ marginTop: "2px" }}>
                                  <span style={{ color: "#999", textDecoration: "line-through" }}>{c.oldPrice}</span>
                                  <span style={{ fontWeight: "bold", color: "#007bff", marginLeft: "6px" }}>→ {c.newPrice}</span>
                                </div>
                              )}
                              {c.changeType === 'DELISTED' && <div style={{ color: "#888" }}>最終価格: {c.oldPrice}</div>}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* 非公開バッジ */}
                    {selectedItem.status === 'delisted' && (
                      <div style={{
                        marginTop: "8px", padding: "8px", background: "#f5f5f5", border: "1px solid #ccc",
                        borderRadius: "4px", textAlign: "center", fontSize: "11px", color: "#888"
                      }}>
                        🚫 この物件はレインズ検索から消えました<br />
                        <span style={{ fontSize: "10px" }}>売却済み/非公開の可能性があります</span>
                        <button
                          onClick={() => {
                            api.updateStatus(selectedItem.id, 'active').then(updated => {
                              if (updated) {
                                setDbItems(prev => prev.map(i => i.id === selectedItem.id ? updated : i));
                                setItems(prev => prev.map(i => i.id === selectedItem.id ? updated : i));
                                setSelectedItem(updated);
                              }
                            });
                          }}
                          style={{ display: "block", margin: "6px auto 0", padding: "4px 10px", fontSize: "10px", background: "#28a745", color: "white", border: "none", borderRadius: "3px", cursor: "pointer" }}
                        >
                          公開中に戻す
                        </button>
                      </div>
                    )}

                    {homesHistory.length === 0 && (
                      <div
                        style={{
                          marginTop: "8px", padding: "8px", border: "2px dashed #ff6b00", borderRadius: "6px",
                          textAlign: "center", fontSize: "11px", color: "#ff6b00", cursor: "pointer", background: "#fff9f5"
                        }}
                        onDragOver={(e) => {
                          e.preventDefault(); e.stopPropagation();
                          e.currentTarget.style.background = "#ffe8d6";
                        }}
                        onDragLeave={(e) => {
                          e.currentTarget.style.background = "#fff9f5";
                        }}
                        onDrop={(e) => {
                          e.preventDefault(); e.stopPropagation();
                          e.currentTarget.style.background = "#fff9f5";
                          const file = e.dataTransfer.files[0];
                          if (!file || !file.name.endsWith('.json')) {
                            alert("JSONファイルをドロップしてください");
                            return;
                          }
                          const reader = new FileReader();
                          reader.onload = (ev) => {
                            try {
                              const json = JSON.parse(ev.target.result);
                              if (json.source === "HOMES" && json.history) {
                                if (json.building_name && selectedItem.building_name) {
                                  const jsonName = json.building_name.replace(/\s+/g, '');
                                  const targetName = selectedItem.building_name.replace(/\s+/g, '');
                                  if (!jsonName.includes(targetName) && !targetName.includes(jsonName)) {
                                    if (!confirm(`物件名が一致しません。\n\n取り込み先: ${selectedItem.building_name}\nJSONデータ: ${json.building_name}\n\nそれでも取り込みますか？`)) {
                                      return;
                                    }
                                  }
                                }
                                saveHomesHistoryById(selectedItem.id, json.history);
                                alert(`この物件にHOMES履歴を紐付けました！\n\n履歴件数: ${json.history.length}件\n\n画面を更新すると反映されます。`);
                                const current = selectedItem;
                                setSelectedItem(null);
                                setTimeout(() => setSelectedItem(current), 50);
                              } else {
                                alert("HOMES形式のJSONではありません。\n\nHOMESページで「販売履歴をダウンロード」したファイルを使用してください。");
                              }
                            } catch (err) {
                              console.error(err);
                              alert("JSONの読み込みに失敗しました");
                            }
                          };
                          reader.readAsText(file);
                        }}
                      >
                        🏠 HOMES JSONをここにドロップ
                      </div>
                    )}
                  </div>

                </div>
              </InfoWindow>
            )}
          </GoogleMap>

          {sidePanel.open && (
            <div style={{
              position: "fixed", top: 0, right: 0, width: "400px", height: "100vh",
              background: "white", boxShadow: "-4px 0 20px rgba(0,0,0,0.15)", zIndex: 1000,
              display: "flex", flexDirection: "column", overflow: "hidden"
            }}>
              <div style={{
                padding: "16px", borderBottom: "1px solid #eee", display: "flex", justifyContent: "space-between", alignItems: "center",
                background: "#333", color: "white"
              }}>
                <h3 style={{ margin: 0, fontSize: "16px" }}>{sidePanel.title}</h3>
                <button
                  onClick={() => setSidePanel({ open: false, sections: [] })}
                  style={{
                    background: "rgba(255,255,255,0.2)", border: "none", color: "white", fontSize: "18px",
                    cursor: "pointer", padding: "4px 10px", borderRadius: "4px"
                  }}
                >
                  ×
                </button>
              </div>

              <div style={{ flex: 1, overflowY: "auto", padding: "12px" }}>
                {sidePanel.sections && sidePanel.sections.map((section, sIdx) => (
                  <div key={'sec' + sIdx} style={{ marginBottom: "24px" }}>
                    <div style={{
                      padding: "8px", background: section.color, color: "white", fontWeight: "bold", borderRadius: "4px", marginBottom: "8px", fontSize: "14px"
                    }}>
                      {section.title}
                    </div>
                    {section.data.map((h, idx) => {
                      const uniqueId = `sec${sIdx}_item${idx}`;
                      return (
                        <div
                          key={uniqueId}
                          style={{
                            background: section.type === 'currentListings' ? (h.id === selectedItem?.id ? "#fcf3cf" : "#fff") :
                              section.type === 'contracts' ? "#eaffea" :
                                section.type === 'atHomeListings' ? "#ffe6e9" :
                                  section.type === 'homes' ? "#fff5eb" : "#f9f9f9",
                            padding: "12px", marginBottom: "8px", borderRadius: "6px",
                            border: section.type === 'currentListings' && h.id === selectedItem?.id ? "2px solid #d35400" :
                              section.type === 'contracts' ? "1px solid #c3e6cb" :
                                section.type === 'atHomeListings' ? "1px solid #ffccd2" :
                                  section.type === 'homes' ? "1px solid #ffe0c3" : "1px solid #eee",
                            cursor: (section.type === 'currentListings' || (section.type === 'homes' && h.isAggregated)) ? "pointer" : "default"
                          }}
                          onClick={() => {
                            if (section.type === 'currentListings') {
                              setSelectedItem(h);
                              if (h.isNew) {
                                setItems(prev => prev.map(i => i.id === h.id ? { ...i, isNew: false } : i));
                                saveNewIds([h.id]);
                              }
                            } else if (section.type === 'homes' && h.isAggregated) {
                              setExpandedHomesItems(prev => {
                                const newSet = new Set(prev);
                                if (newSet.has(uniqueId)) newSet.delete(uniqueId);
                                else newSet.add(uniqueId);
                                return newSet;
                              });
                            }
                          }}
                        >
                          <div style={{ fontWeight: "bold", marginBottom: "4px", fontSize: "13px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                            <span>
                              {section.type === 'contracts' ? (
                                <>㊗ {h.contract_date} 成約</>
                              ) : section.type === 'currentListings' ? (
                                <>
                                  {h.floor || '-'} {h.isNew && <span style={{ color: "#d35400" }}>★新着</span>}
                                  {h.id === selectedItem?.id && <span style={{ color: "#d35400", marginLeft: "4px" }}>(選択中)</span>}
                                </>
                              ) : section.type === 'homes' ? (
                                <>📅 {h.period} | {h.floor}</>
                              ) : (
                                <>📜 {new Date(h.importedAt).toLocaleDateString('ja-JP')} | {h.floor || '-'}</>
                              )}
                            </span>
                            <button
                              onClick={(e) => { e.stopPropagation(); toggleFavorite(h.id); }}
                              style={{ background: "none", border: "none", cursor: "pointer", fontSize: "14px" }}
                            >
                              {favorites.has(h.id) ? "❤️" : "🤍"}
                            </button>
                          </div>

                          <div style={{ fontSize: "14px", fontWeight: "bold", marginBottom: "4px" }}>
                            {h.price} <span style={{ color: "#666", fontWeight: "normal" }}>@{calcUnitPrice(h.isAggregated ? h.priceEnd : h.price, h.area)}</span>
                          </div>

                          <div style={{ color: "#555", fontSize: "12px", marginBottom: "2px" }}>
                            {h.transaction_mode} | {h.area} | {h.layout}
                          </div>
                          <div style={{ color: "#666", fontSize: "12px" }}>{h.company}</div>
                          {h.phone && <div style={{ color: "#888", fontSize: "11px" }}>{h.phone}</div>}

                          {h.isAggregated && (
                            <div style={{ marginTop: "4px", fontSize: "11px", color: "#ff6b00", fontWeight: "bold" }}>
                              {expandedHomesItems.has(uniqueId) ? "▲ 詳細を閉じる" : "▼ 詳細を表示"}
                            </div>
                          )}

                          {h.isAggregated && expandedHomesItems.has(uniqueId) && (
                            <div style={{ marginTop: "8px", borderTop: "1px dashed #ff6b00", paddingTop: "8px", background: "rgba(255,107,0,0.05)", padding: "8px", borderRadius: "4px" }}>
                              {h.items.map((sub, subIdx) => (
                                <div key={subIdx} style={{ display: "flex", justifyContent: "space-between", fontSize: "11px", marginBottom: "4px", borderBottom: "1px solid #eee", paddingBottom: "2px" }}>
                                  <span>{sub.period}</span>
                                  <span style={{ fontWeight: "bold" }}>{sub.price}</span>
                                </div>
                              ))}
                            </div>
                          )}

                          {h.id && section.type !== 'atHomeListings' && (
                            <a
                              href={`https://system.reins.jp/main/BK/GBK004100?auto_search=true&search_id=${h.id}${section.type === 'contracts' ? '&mode=contract' : ''}`}
                              target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}
                              style={{ display: "inline-block", marginTop: "6px", fontSize: "11px", color: "#007bff", textDecoration: "none" }}
                            >
                              🔍 REINSで検索
                            </a>
                          )}
                          {h.url && section.type === 'atHomeListings' && (
                            <div style={{ marginTop: "6px", display: "flex", gap: "8px" }}>
                              <a
                                href={h.url}
                                target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}
                                style={{ fontSize: "11px", color: "#e63946", textDecoration: "none", fontWeight: "bold" }}
                              >
                                🔗 アットホームで見る
                              </a>
                            </div>
                          )}
                          {!h.id && section.type === 'homes' && (
                            <a
                              href={`https://www.homes.co.jp/archive/list/search/?keyword=${encodeURIComponent(selectedItem?.building_name || h.building_name || "")}`}
                              target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}
                              style={{ display: "inline-block", marginTop: "6px", fontSize: "11px", color: "#ff6b00", textDecoration: "none" }}
                            >
                              🏠 ホームズで検索
                            </a>
                          )}
                        </div>
                      );
                    }
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
          {/* ===== インポート結果モーダル ===== */}
          {importSummary && (
            <div style={{
              position: "fixed", inset: 0, zIndex: 500, background: "rgba(0,0,0,0.55)",
              display: "flex", alignItems: "center", justifyContent: "center", padding: "16px"
            }}>
              <div style={{
                background: "white", borderRadius: "10px", padding: "24px",
                maxWidth: "520px", width: "100%", maxHeight: "80vh", overflowY: "auto",
                boxShadow: "0 10px 40px rgba(0,0,0,0.3)"
              }}>
                <h3 style={{ margin: "0 0 16px 0", fontSize: "18px", borderBottom: "2px solid #007bff", paddingBottom: "8px" }}>
                  📥 インポート完了 ({importSummary.sourceLabel})
                </h3>

                {/* サマリーカード */}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "8px", marginBottom: "16px" }}>
                  {[
                    { label: "新着物件", count: importSummary.newListings.length, color: "#e74c3c", icon: "🆕" },
                    { label: "更新物件", count: importSummary.updatedListings.length, color: "#007bff", icon: "🔄" },
                    { label: "新着成約", count: importSummary.newContracts.length, color: "#28a745", icon: "㊗" },
                    { label: "価格変更", count: importSummary.priceChanges.length, color: "#f0a000", icon: "💰" },
                    { label: "非公開/売却", count: importSummary.delistedItems.length, color: "#888", icon: "🚫" },
                    { label: "再公開", count: importSummary.restoredItems.length, color: "#17a2b8", icon: "✅" },
                  ].map(s => (
                    <div key={s.label} style={{
                      background: s.count > 0 ? `${s.color}15` : "#f9f9f9",
                      border: `1px solid ${s.count > 0 ? s.color : "#eee"}`,
                      borderRadius: "6px", padding: "10px", textAlign: "center"
                    }}>
                      <div style={{ fontSize: "20px" }}>{s.icon}</div>
                      <div style={{ fontSize: "22px", fontWeight: "bold", color: s.count > 0 ? s.color : "#ccc" }}>{s.count}</div>
                      <div style={{ fontSize: "10px", color: "#666" }}>{s.label}</div>
                    </div>
                  ))}
                </div>

                {/* 価格変更詳細 */}
                {importSummary.priceChanges.length > 0 && (
                  <div style={{ marginBottom: "12px" }}>
                    <div style={{ fontWeight: "bold", fontSize: "13px", color: "#f0a000", marginBottom: "6px" }}>💰 価格変更一覧</div>
                    {importSummary.priceChanges.map((c, i) => (
                      <div key={i} style={{ background: "#fff8e6", border: "1px solid #f0c060", borderRadius: "4px", padding: "6px", marginBottom: "4px", fontSize: "11px" }}>
                        <div style={{ fontWeight: "bold" }}>{c.buildingName} {c.floor}</div>
                        <div><span style={{ color: "#999", textDecoration: "line-through" }}>{c.oldPrice}</span> → <span style={{ color: "#007bff", fontWeight: "bold" }}>{c.newPrice}</span></div>
                        <div style={{ color: "#888" }}>{c.area} | {c.layout}</div>
                      </div>
                    ))}
                  </div>
                )}

                {/* 非公開/売却詳細 */}
                {importSummary.delistedItems.length > 0 && (
                  <div style={{ marginBottom: "12px" }}>
                    <div style={{ fontWeight: "bold", fontSize: "13px", color: "#888", marginBottom: "6px" }}>🚫 非公開/売却の可能性</div>
                    <div style={{ fontSize: "11px", color: "#888", marginBottom: "4px" }}>
                      ※ 同一建物名の既存物件がレインズ検索結果から消えました
                    </div>
                    {importSummary.delistedItems.map((c, i) => (
                      <div key={i} style={{ background: "#f5f5f5", border: "1px solid #ccc", borderRadius: "4px", padding: "6px", marginBottom: "4px", fontSize: "11px" }}>
                        <div style={{ fontWeight: "bold" }}>{c.buildingName} {c.floor}</div>
                        <div style={{ color: "#888" }}>最終価格: {c.oldPrice} | {c.area} | {c.layout}</div>
                      </div>
                    ))}
                  </div>
                )}

                <button
                  onClick={() => setImportSummary(null)}
                  style={{
                    display: "block", width: "100%", padding: "10px",
                    background: "#007bff", color: "white", border: "none",
                    borderRadius: "6px", fontSize: "14px", fontWeight: "bold", cursor: "pointer",
                    marginTop: "8px"
                  }}
                >
                  閉じる
                </button>
              </div>
            </div>
          )}

        </div>
      </ErrorBoundary>
    </APIProvider >
  );
}
