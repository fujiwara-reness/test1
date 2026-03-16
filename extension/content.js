// REINS Data Scraper Content Script (Stable Synchronous Version)

// Helper to clean text
const cleanParams = (text) => text?.replace(/[\n\r\t]/g, '').trim() || '';

// Main scraping function based on verified Grid Layout
// Reverted to SYNCHRONOUS execution to prevent timeouts
function scrapeReinsData() {
  const rows = document.querySelectorAll('.p-table-body-row');
  const results = [];

  console.log(`Found ${rows.length} rows`);

  rows.forEach((row, index) => {
    const items = row.querySelectorAll('.p-table-body-item');
    const data = {};

    items.forEach(item => {
      const style = item.getAttribute('style') || "";
      const text = cleanParams(item.textContent);

      if (!text) return;

      // Helper to extract Grid Coords strictly
      const getGridPos = (s) => {
        const row = s.match(/grid-row-start:\s*(\d+)/);
        const col = s.match(/grid-column:\s*(\d+)/);
        return {
          r: row ? parseInt(row[1]) : null,
          c: col ? parseInt(col[1]) : null
        };
      };
      const { r, c } = getGridPos(style);
      if (!r || !c) return;

      // Logic derived from verified Grid Layout

      // --- RAW GRID CAPTURE (For Flexible Mapping) ---
      if (!data.raw_grid) data.raw_grid = {};
      data.raw_grid[`${r}_${c}`] = text;

      // --- LEGACY FIXED MAPPING (Keep for "For Sale" listings compatibility) ---
      // ID: Row 1, Col 2
      if (r === 1 && c === 2) data.id = text;
      // Address: Row 1, Col 13
      if (r === 1 && c === 13) data.address = text;
      // Price: Row 2, Col 5
      if (r === 2 && c === 5) data.price = text;
      // Area: Row 1, Col 10
      if (r === 1 && c === 10) data.area = text;
      // Building Name: Row 2, Col 13
      if (r === 2 && c === 13) data.building_name = text;
      // Built Year: Row 5, Col 5
      if (r === 5 && c === 5) data.built_year = text;

      // Contract Date (New Prediction): Row 2, Col 5 (If data is different?)
      // We will rely on raw_grid in the App logic to detect Contract vs Listing.

      // --- New Fields ---
      // Transaction Mode (取引態様): Row 2, Col 2
      if (r === 2 && c === 2) data.transaction_mode = text;

      // Layout (間取り): Row 2, Col 23
      if (r === 2 && c === 23) data.layout = text;

      // Station (沿線駅): Row 3, Col 13
      if (r === 3 && c === 13) data.station = text;

      // Walk Minutes (徒歩): Row 3, Col 19
      if (r === 3 && c === 19) data.walk_minutes = text;

      // Floor (所在階): Row 2, Col 19
      if (r === 2 && c === 19) data.floor = text;

      // Company (商号): Row 4, Col 13
      if (r === 4 && c === 13) {
        // Deduplicate if repeated (e.g. "ABC ABC" or "ABCABC")
        // Regex looks for a string that repeats itself once, optionally separated by space
        const match = text.match(/^(.+?)[\s　]*\1$/);
        if (match) {
          data.company = match[1];
        } else {
          data.company = text;
        }
      }

      // Phone (電話番号): Row 5, Col 13
      if (r === 5 && c === 13) data.phone = text;
    });

    // --- CAPTURE DRAWING BUTTON (Robust) ---
    // Search for any element that looks like a Drawing button
    let drawingBtn = null;

    // Strategy 1: Input button with value "図面"
    if (!drawingBtn) {
      const inputs = row.querySelectorAll('input[type="button"]');
      inputs.forEach(btn => {
        if (btn.value && btn.value.includes('図面')) drawingBtn = btn;
      });
    }

    // Strategy 2: Button tag with text "図面"
    if (!drawingBtn) {
      const btns = row.querySelectorAll('button');
      btns.forEach(btn => {
        if (btn.innerText && btn.innerText.includes('図面')) drawingBtn = btn;
      });
    }

    // Strategy 3: Image with alt "図面" or src including "zumen"
    if (!drawingBtn) {
      const imgs = row.querySelectorAll('img');
      imgs.forEach(img => {
        if ((img.alt && img.alt.includes('図面')) || (img.src && img.src.includes('zumen'))) {
          drawingBtn = img;
        }
      });
    }

    // Strategy 4: Anchor tag with text "図面"
    if (!drawingBtn) {
      const anchors = row.querySelectorAll('a');
      anchors.forEach(a => {
        if (a.innerText && a.innerText.includes('図面')) drawingBtn = a;
      });
    }

    if (drawingBtn) {
      console.log("Found Drawing Button!", drawingBtn);
      data.has_drawing = true;
      data._debug_drawing_onclick = drawingBtn.getAttribute('onclick') || drawingBtn.getAttribute('href');
      data._debug_drawing_html = drawingBtn.outerHTML; // Capture full HTML tag
      // If it's wrapped in an <a> tag (common for images), get the parent's href/onclick
      if (!data._debug_drawing_onclick && drawingBtn.parentElement.tagName === 'A') {
        data._debug_drawing_onclick = drawingBtn.parentElement.getAttribute('onclick') || drawingBtn.parentElement.getAttribute('href');
        data._debug_drawing_html = drawingBtn.parentElement.outerHTML;
      }
    }

    // Valid data check: Must have at least ID or Address
    const hasData = data.id || (data.raw_grid && Object.keys(data.raw_grid).length > 5);

    // Only add if we successfully captured meaningful data
    if (hasData) {
      // If ID is missing but we have raw grid, try to find it in likely spots or generate temp ID
      if (!data.id && data.raw_grid) {
        // Fallback ID Finding logic could go here, or handled in App
        // For now, if no ID in 1_2, we might mark it as "unknown_id"
        if (data.raw_grid["1_2"]) data.id = data.raw_grid["1_2"];
      }

      data._scraped_at = new Date().toISOString();

      // --- Fallback from raw_grid if direct mapping failed ---
      if (!data.company && data.raw_grid && data.raw_grid["4_13"]) {
        let companyText = data.raw_grid["4_13"];
        // Deduplicate repeated company names
        const match = companyText.match(/^(.+?)[\s　]*\1$/);
        data.company = match ? match[1] : companyText;
      }
      if (!data.phone && data.raw_grid && data.raw_grid["5_13"]) {
        // Only if it looks like a phone number
        const phoneCandidate = data.raw_grid["5_13"];
        if (/[\d\-]+/.test(phoneCandidate)) {
          data.phone = phoneCandidate;
        }
      }
      if (!data.floor && data.raw_grid && data.raw_grid["2_19"]) {
        data.floor = data.raw_grid["2_19"];
      }

      // --- PDF URL INJECTION (From Storage) ---
      const pdfMap = window._pdf_map_cache || {};
      if (data.id && pdfMap[data.id]) {
        data.drawing_url = pdfMap[data.id];
        data.has_drawing = true;
      } else if (data.raw_grid && data.raw_grid["1_2"] && pdfMap[data.raw_grid["1_2"]]) {
        data.drawing_url = pdfMap[data.raw_grid["1_2"]];
        data.has_drawing = true;
      }

      results.push(data);
    }
  });

  return results;
}

// Message listener to trigger download or post to backend
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "scrape_and_post") {
    // Send scraped data directly to backend (no JSON download)
    chrome.storage.local.get(['pdf_map', 'backend_url'], (result) => {
      const pdfMap = result.pdf_map || {};
      const backendUrl = (result.backend_url || 'http://localhost:9090').replace(/\/$/, '');
      window._pdf_map_cache = pdfMap;

      try {
        const data = scrapeReinsData();
        if (data.length === 0) {
          sendResponse({ status: "empty", message: "物件データが見つかりませんでした" });
          return;
        }

        fetch(`${backendUrl}/api/pending-import`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data)
        })
          .then(res => res.json())
          .then(json => {
            sendResponse({ status: "success", count: data.length, backend: json });
          })
          .catch(err => {
            sendResponse({ status: "error", message: "バックエンド送信失敗: " + err.message });
          });
      } catch (e) {
        sendResponse({ status: "error", message: e.toString() });
      }
    });
    return true; // async
  }

  if (request.action === "scrape_and_download") {
    // Sync Storage Call (Async)
    chrome.storage.local.get(['pdf_map'], (result) => {
      const pdfMap = result.pdf_map || {};
      window._pdf_map_cache = pdfMap;

      console.log("★ STORAGE LOADED:", Object.keys(pdfMap).length, "IDs found");
      console.log("Map Content:", pdfMap);

      try {
        const data = scrapeReinsData();

        // Debug Matching
        if (data.length > 0) {
          const sample = data[0];
          const sampleId = sample.id || (sample.raw_grid ? sample.raw_grid["1_2"] : "unknown");
          const inMap = pdfMap[sampleId];
          console.log(`Debug Match: Row ID [${sampleId}] -> Map has it? [${!!inMap}]`);
        }

        if (data.length === 0) {
          const tableCount = document.querySelectorAll('.p-table-body-row').length;
          if (tableCount === 0) {
            alert("物件リストが見つかりません。");
            sendResponse({ status: "error" });
          } else {
            alert("データが抽出できませんでした。");
            sendResponse({ status: "empty" });
          }
          return;
        }

        // Count matches
        const matchedCount = data.filter(r => r.drawing_url).length;
        console.log(`★ Matched ${matchedCount} items with Drawing URLs out of ${data.length} total.`);

        // Don't use alert here - it blocks sendResponse!
        // The popup will show the result.

        const dateStr = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
        const filename = `reins_properties_${dateStr}.json`;

        sendResponse({ status: "success", data: data, filename: filename });

      } catch (e) {
        console.error(e);
        sendResponse({ status: "error", message: e.toString() });
      }
    });

    return true; // Keep channel open for async response
  }
});

console.log("REINS Scraper Loaded (Restored Synchronous Version)");

// --- CLICK CAPTURE: Remember which property's Drawing button was clicked ---
let lastClickedPropertyId = null;

function setupDrawingButtonListeners() {
  const rows = document.querySelectorAll('.p-table-body-row');
  rows.forEach(row => {
    const btns = row.querySelectorAll('button');
    btns.forEach(btn => {
      if (btn.innerText && btn.innerText.includes('図面')) {
        btn.addEventListener('click', () => {
          // Extract the ID from this row
          const items = row.querySelectorAll('.p-table-body-item');
          items.forEach(item => {
            const style = item.getAttribute('style') || "";
            const colMatch = style.match(/grid-column:\s*2[^\d]/);
            const rowMatch = style.match(/grid-row-start:\s*1[^\d]/);
            if (colMatch && rowMatch) {
              const text = item.textContent?.replace(/[\n\r\t]/g, '').trim();
              if (text && /^\d+$/.test(text)) {
                lastClickedPropertyId = text;
                console.log("📌 Drawing button clicked for ID:", lastClickedPropertyId);
              }
            }
          });
        });
      }
    });
  });
  console.log("Drawing button listeners attached.");
}

// Run on page load and also observe for dynamic content
setupDrawingButtonListeners();
const observer = new MutationObserver(() => { setupDrawingButtonListeners(); });
observer.observe(document.body, { childList: true, subtree: true });

// --- Floating Export Button Injection ---
function injectScrapeButton() {
  // Only inject if result table rows exist
  const rows = document.querySelectorAll('.p-table-body-row');
  if (rows.length === 0) return;

  if (document.getElementById('reins-scrape-btn-container')) return;

  console.log("REINS: Injecting floating export button...");

  const container = document.createElement('div');
  container.id = 'reins-scrape-btn-container';
  container.style.cssText = `
    position: fixed;
    bottom: 20px;
    right: 20px;
    z-index: 9999;
  `;

  const btn = document.createElement('button');
  btn.textContent = '📥 物件データを書き出し';
  btn.style.cssText = `
    padding: 12px 20px;
    background: #28a745;
    color: white;
    border: none;
    border-radius: 8px;
    font-size: 16px;
    font-weight: bold;
    cursor: pointer;
    box-shadow: 0 4px 12px rgba(0,0,0,0.3);
  `;

  btn.onclick = () => {
    btn.disabled = true;
    btn.textContent = '⌛ 抽出中...';
    btn.style.background = '#666';

    setTimeout(() => {
      try {
        const data = scrapeReinsData();
        if (data.length === 0) {
          alert("物件データが見つかりませんでした。");
          btn.disabled = false;
          btn.textContent = '📥 物件データを書き出し';
          btn.style.background = '#28a745';
          return;
        }

        const dateStr = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
        const filename = `reins_properties_${dateStr}.json`;
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();

        btn.textContent = '✅ 完了';
        setTimeout(() => {
          btn.disabled = false;
          btn.textContent = '📥 物件データを書き出し';
          btn.style.background = '#28a745';
        }, 2000);
      } catch (err) {
        console.error(err);
        alert("書き出しエラー: " + err.message);
        btn.disabled = false;
        btn.textContent = '📥 物件データを書き出し';
        btn.style.background = '#28a745';
      }
    }, 100);
  };

  container.appendChild(btn);
  document.body.appendChild(container);
}

// Check for injection
setTimeout(injectScrapeButton, 2000);
const injectObserver = new MutationObserver(() => { injectScrapeButton(); });
injectObserver.observe(document.body, { childList: true, subtree: true });

// Listen for PDF URL from background script
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "CAPTURED_PDF_URL") {
    console.log("Received PDF URL:", request.url);

    if (lastClickedPropertyId) {
      // Save URL with the CORRECT property ID
      chrome.storage.local.get(['pdf_map'], (result) => {
        const map = result.pdf_map || {};
        map[lastClickedPropertyId] = request.url;
        chrome.storage.local.set({ pdf_map: map }, () => {
          console.log("✅ Saved URL for Property ID:", lastClickedPropertyId);
          alert(`【図面URL取得成功！】\n\n物件ID: ${lastClickedPropertyId}\n\nURLが保存されました。「取得」で反映されます。`);
        });
      });
    } else {
      alert(`【エラー】物件IDが取得できませんでした。\n\nページをリロードしてから、もう一度「図面」を押してください。`);
    }
  }
});

// --- REINS Auto-Search Feature ---
// Detect if this is the search page (GBK001210 OR GBK004100)
(function () {
  const isSearchPage = window.location.href.includes('/GBK001210') || window.location.href.includes('/GBK004100');
  if (!isSearchPage) return;

  // Check for search parameter in URL hash or query
  const urlParams = new URLSearchParams(window.location.search);
  const autoSearch = urlParams.get('auto_search');
  const itemsName = urlParams.get('building_name');
  const searchId = urlParams.get('search_id'); // NEW: Property ID
  const typeCode = urlParams.get('type'); // '03' = Mansion, etc.

  // NEW: Search Mode (listing vs contract)
  // Check 'mode' first, but also fallback to 'type' if it equals 'contract' (for backward compatibility)
  const modeParam = urlParams.get('mode');
  const typeParam = urlParams.get('type');
  const mode = (modeParam === 'contract' || typeParam === 'contract') ? 'contract' : 'listing';

  // --- DEBUG HELPER ---
  function highlightElement(el, color = "red") {
    if (!el) return;
    el.style.outline = `3px solid ${color}`;
    el.style.boxShadow = `0 0 10px ${color}`;
    setTimeout(() => {
      el.style.outline = "";
      el.style.boxShadow = "";
    }, 3000);
  }

  function injectDebugButton() {
    if (document.getElementById('reins-debug-btn')) return;
    const btn = document.createElement('button');
    btn.id = 'reins-debug-btn';
    btn.textContent = '🐞 解析&実行';
    btn.style.cssText = `
        position: fixed; bottom: 80px; left: 20px; z-index: 99999;
        padding: 10px; background: #8e44ad; color: white; border: none; font-weight: bold;
      `;
    btn.onclick = () => {
      console.log("--- MANUAL DEBUG START ---");
      const urlParams = new URLSearchParams(window.location.search);
      const name = urlParams.get('building_name');
      const id = urlParams.get('search_id');
      const type = urlParams.get('type');
      // Re-trigger logic
      if (mode === 'contract') clickContractRadio();
      fillReinsSearchForm(name, id, type);
    };
    document.body.appendChild(btn);
  }
  // Inject debug button immediately
  // if (window.location.href.includes('GBK')) injectDebugButton();

  function clickContractRadio() {
    console.log("[REINS Debug] Attempting to click Contract radio...");

    // Strategy 1: Find by Value "2"
    const radioTwos = document.querySelectorAll('input[type="radio"][value="2"]');
    console.log(`[REINS Debug] Found ${radioTwos.length} radio(s) with value="2"`);

    let clicked = false;

    if (radioTwos.length > 0) {
      const target = radioTwos[0];
      highlightElement(target, "red");
      safeClick(target);

      // BootstrapVue sibling label
      if (target.nextElementSibling) {
        console.log("[REINS Debug] Found next sibling:", target.nextElementSibling.tagName, target.nextElementSibling.className);
        highlightElement(target.nextElementSibling, "orange");
        target.nextElementSibling.click();
      }

      // Parent wrapper
      if (target.parentElement && (target.parentElement.classList.contains('custom-control') || target.parentElement.tagName === 'LABEL' || target.parentElement.tagName === 'DIV')) {
        console.log("[REINS Debug] Clicking parent:", target.parentElement.tagName);
        highlightElement(target.parentElement, "blue");
        target.parentElement.click();
      }
      clicked = true;
    }

    // Strategy 2: Find by Text "成約" (Contract)
    if (!clicked) {
      const labels = Array.from(document.querySelectorAll('label'));
      const contractLabel = labels.find(l => l.textContent.includes('成約'));
      if (contractLabel) {
        console.log("[REINS Debug] Found label with text '成約'");
        highlightElement(contractLabel, "green");
        contractLabel.click();

        const forId = contractLabel.getAttribute('for');
        if (forId) {
          const input = document.getElementById(forId);
          if (input) {
            highlightElement(input, "red");
            safeClick(input);
          }
        }
        clicked = true;
      }
    }

    console.log("[REINS Debug] Contract Radio Click Attempted. Success?", clicked);
  }

  function safeClick(el) {
    if (!el) return;
    el.click();
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }

  if (!autoSearch && !searchId) return; // If neither is present, do nothing. Priority to searchId.
  if (!itemsName && !searchId) return; // Must have at least name or ID

  console.log("[REINS Auto-Search] Detected:", { itemsName, searchId, typeCode, mode });

  // Wait for page to load
  setTimeout(() => {
    // If Contract mode, toggle Radio buttons first
    if (mode === 'contract') {
      console.log("[REINS Auto-Search] Switching to Contract Mode...");
      clickContractRadio();

      // 2. CHECK PAGE TYPE:
      // If we are on Property Number Search (GBK004100), there is NO "Contract Date" radio to wait for.
      // We should proceed immediately.
      const isPropertyNumberSearch = window.location.href.includes('/GBK004100');

      if (isPropertyNumberSearch) {
        console.log("[REINS Auto-Search] Property Number Search detected. Skipping 'Contract Date' check.");
        setTimeout(() => {
          fillReinsSearchForm(itemsName, searchId, typeCode);
        }, 500);
      } else {
        // Robust Polling for value="0" (Only for Mansion Search GBK001210)
        let attempts = 0;
        const maxAttempts = 20;

        const intervalId = setInterval(() => {
          attempts++;
          let targetRadio = null;

          const labels = Array.from(document.querySelectorAll('th, td, div, label, span'));
          const contractDateLabel = labels.find(el => el.textContent.trim() === '成約年月日');

          if (contractDateLabel) {
            const row = contractDateLabel.closest('tr');
            if (row) {
              const radioZero = row.querySelector('input[type="radio"][value="0"]');
              if (radioZero) targetRadio = radioZero;
            } else {
              const parent = contractDateLabel.parentNode;
              const radioZero = parent.querySelector('input[type="radio"][value="0"]');
              if (radioZero) targetRadio = radioZero;

              if (!targetRadio && parent.nextElementSibling) {
                const nextRadio = parent.nextElementSibling.querySelector('input[type="radio"][value="0"]');
                if (nextRadio) targetRadio = nextRadio;
              }
            }
          }

          if (!targetRadio) {
            const radioZeros = document.querySelectorAll('input[type="radio"][value="0"]');
            if (radioZeros.length > 0) {
              targetRadio = radioZeros[radioZeros.length - 1]; // Try the last one
            }
          }

          if (targetRadio) {
            clearInterval(intervalId);
            targetRadio.click();
            targetRadio.dispatchEvent(new Event('change', { bubbles: true }));
            targetRadio.dispatchEvent(new Event('input', { bubbles: true }));
            console.log("-> Clicked 'Contract Date' Radio value=0", targetRadio);

            setTimeout(() => {
              fillReinsSearchForm(itemsName, searchId, typeCode);
            }, 500);
          } else if (attempts >= maxAttempts) {
            console.warn("[REINS Auto-Search] Timed out waiting for Radio value=0");
            clearInterval(intervalId);
            fillReinsSearchForm(itemsName, searchId, typeCode);
          }
        }, 500);
      }

    } else {
      fillReinsSearchForm(itemsName, searchId, typeCode);
    }

  }, 1500);

  function fillReinsSearchForm(name, id, type) {
    console.log("[REINS Auto-Search] Filling form with:", { name, id, type });

    const urlParams = new URLSearchParams(window.location.search);
    const prefecture = urlParams.get('prefecture');

    // 1. Select Property Type
    let typeSelected = false;
    const typeMap = { '01': '売土地', '02': '売一戸建', '03': '売マンション', '04': '売外全', '05': '売外一' };
    const targetText = typeMap[type] || '売マンション';

    const selects = document.querySelectorAll('select');
    for (const select of selects) {
      if (Array.from(select.options).some(opt => opt.text.includes(targetText))) {
        const matchingOption = Array.from(select.options).find(opt => opt.text.includes(targetText));
        if (matchingOption) {
          select.value = matchingOption.value;
          select.dispatchEvent(new Event('change', { bubbles: true }));
          typeSelected = true;
          break;
        }
      }
    }

    // 2. Fill Property ID (Priority if present)
    if (id) {
      console.log("[REINS Debug] Searching for Property ID input...");
      let idInput = findInputByLabel(['物件番号', '登録番号']);

      if (!idInput && window.location.href.includes('GBK004100')) {
        console.log("[REINS Debug] GBK004100 detected. Trying first text input fallback.");
        const allInputs = Array.from(document.querySelectorAll('input[type="text"]'));
        if (allInputs.length > 0) {
          idInput = allInputs[0];
        }
      }

      if (idInput) {
        console.log("[REINS Debug] Found ID Input:", idInput);
        // highlightElement(idInput, "magenta"); // Disable visual noise for production
        idInput.value = id;
        idInput.dispatchEvent(new Event('input', { bubbles: true }));
        idInput.dispatchEvent(new Event('change', { bubbles: true }));

        // Execute Search
        setTimeout(() => clickSearchButton(id, "物件番号"), 500);
        return;
      } else {
        console.error("[REINS Debug] Could not find Property ID input.");
        // alert("【デバッグ】物件番号の入力欄が見つかりませんでした。\nF12でコンソールを確認してください。");
      }
    }

    // 3. Fill Prefecture
    if (prefecture) {
      const inputs = Array.from(document.querySelectorAll('input[type="text"]'));
      let prefInput = inputs.find(i => i.maxLength === 10);
      if (!prefInput) prefInput = findInputByLabel(['都道府県', '所在県']);

      if (prefInput) {
        prefInput.value = prefecture;
        prefInput.dispatchEvent(new Event('input', { bubbles: true }));
        prefInput.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }

    // 4. Fill Building Name
    if (name) {
      const inputs = Array.from(document.querySelectorAll('input[type="text"]'));
      const nameInput = inputs.find(i => i.maxLength === 35);
      const heuristicInput = nameInput || findNameInputFallback();

      if (heuristicInput) {
        heuristicInput.value = name;
        heuristicInput.dispatchEvent(new Event('input', { bubbles: true }));
        heuristicInput.dispatchEvent(new Event('change', { bubbles: true }));
        setTimeout(() => clickSearchButton(name, targetText), 500);
      } else {
        const labelInput = findInputByLabel(['マンション名', '物件名', '所在地名']);
        if (labelInput) {
          labelInput.value = name;
          labelInput.dispatchEvent(new Event('input', { bubbles: true }));
          labelInput.dispatchEvent(new Event('change', { bubbles: true }));
          setTimeout(() => clickSearchButton(name, targetText), 500);
        } else {
          // alert(`物件名の入力欄が見つかりませんでした。\n\nコピーした物件名: ${name}\n\n手動で貼り付けてください。`);
          navigator.clipboard.writeText(name).catch(() => { });
        }
      }
    }
  }

  function findNameInputFallback() {
    return findInputByLabel(['マンション名', '物件名', '所在地名']);
  }

  function findInputByLabel(labelKeywords) {
    const labels = Array.from(document.querySelectorAll('label, th, td, div'));
    for (const el of labels) {
      const text = el.textContent?.trim() || "";
      if (labelKeywords.some(kw => text.includes(kw))) {
        let input = el.querySelector('input[type="text"]');
        if (!input && el.nextElementSibling) input = el.nextElementSibling.querySelector('input[type="text"]');
        if (!input && (el.tagName === 'TH' || el.tagName === 'TD')) {
          const nextCell = el.nextElementSibling;
          if (nextCell) input = nextCell.querySelector('input[type="text"]');
        }
        if (input) return input;
      }
    }
    return null;
  }

  function clickSearchButton(name, typeLabel) {
    // Strategy: Find button or input[type=button/submit] with text/value "検索"
    let searchBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('検索'));

    if (!searchBtn) {
      const inputs = Array.from(document.querySelectorAll('input[type="button"], input[type="submit"]'));
      searchBtn = inputs.find(i => i.value && i.value.includes('検索'));
    }

    if (searchBtn) {
      const notification = document.createElement('div');
      notification.innerHTML = `
            <div style="position: fixed; top: 10px; right: 10px; z-index: 99999; 
                        background: #27ae60; color: white; padding: 15px 20px; 
                        border-radius: 8px; box-shadow: 0 4px 12px rgba(0,0,0,0.3);
                        font-size: 14px; font-weight: bold;">
              🚀 検索を実行します...<br>
              ${typeLabel}: ${name}
            </div>
        `;
      document.body.appendChild(notification);

      setTimeout(() => {
        searchBtn.click();
        notification.remove();
      }, 1000); // Small delay to let user see it happening
    } else {
      console.warn('検索ボタンが見つかりませんでした。');
    }
  }
})();
