// HOMES Archives Scraper - homes_content.js
// Extracts sales history from HOMES mansion detail pages

console.log("HOMES Archive Scraper Loaded");

// Run on all pages, but check URL for archive context
if (window.location.href.includes('/archive/b-') || window.location.href.includes('/archive/list/')) {
    // Wait for page to load
    setTimeout(() => {
        injectScrapeButton();
    }, 2000);
}

function injectScrapeButton() {
    console.log("HOMES: Attempting to inject button...");

    // Check if we're on a mansion detail page (has tbody with sales data)
    const tbody = document.querySelector('tbody');
    if (!tbody) {
        console.log("HOMES: No tbody found, might be search results page");
        return;
    }

    // Check if there's a table with sales data
    const rows = tbody.querySelectorAll('tr');
    if (rows.length === 0) {
        console.log("HOMES: No table rows found");
        return;
    }

    // Find a good place to inject the button (before the table or at top of page)
    const table = tbody.closest('table');
    if (!table) {
        console.log("HOMES: No table found");
        return;
    }

    // Create floating button
    const container = document.createElement('div');
    container.style.cssText = `
    position: fixed;
    bottom: 20px;
    right: 20px;
    z-index: 9999;
  `;

    const btn = document.createElement('button');
    btn.textContent = '📥 販売履歴をダウンロード';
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
    btn.onclick = scrapeAndDownload;

    container.appendChild(btn);
    document.body.appendChild(container);
    console.log("HOMES: Scrape button injected (floating)");
}

function scrapeAndDownload() {
    // Debug: Show what we're finding
    const allTbody = document.querySelectorAll('tbody');
    const tbody = document.querySelector('tbody');
    const rows = tbody ? tbody.querySelectorAll('tr') : [];
    const firstRowCells = rows[0] ? rows[0].querySelectorAll('td') : [];

    console.log("HOMES Debug:", {
        tbodyCount: allTbody.length,
        rowCount: rows.length,
        firstRowCellCount: firstRowCells.length,
        firstCellText: firstRowCells[0]?.textContent?.substring(0, 50)
    });

    const data = scrapeHistoryTable();

    if (data.length === 0) {
        alert(`販売履歴が見つかりませんでした。\n\nデバッグ:\n- tbody数: ${allTbody.length}\n- 行数: ${rows.length}\n- 最初の行セル数: ${firstRowCells.length}\n\nF12でコンソールを確認してください。`);
        return;
    }

    // Get building name from page
    const buildingName = getBuildingName();

    const output = {
        source: "HOMES",
        building_name: buildingName,
        url: window.location.href,
        scraped_at: new Date().toISOString(),
        history: data
    };

    // Download JSON
    const blob = new Blob([JSON.stringify(output, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `homes_${buildingName.replace(/[^a-zA-Z0-9ぁ-んァ-ン一-龠]/g, '_')}_${Date.now()}.json`;
    a.click();

    alert(`${data.length}件の販売履歴をダウンロードしました！\n\nこのJSONをREINS Mapperにドロップして使用できます。`);
}

function getBuildingName() {
    let candidate = "Unknown";

    // Strategy 1: Look for h1 containing specific span classes (User provided: text-2xl font-bold)
    // We iterate through ALL h1s because the first one might be a site logo (e.g. "不動産アーカイブ")
    const h1s = document.querySelectorAll('h1');
    for (const h1 of h1s) {
        // Check for the specific span structure
        const nameSpan = h1.querySelector('span.text-2xl, span.font-bold, span.name');
        if (nameSpan) {
            console.log("HOMES: Found name in h1 > span:", nameSpan.textContent);
            candidate = nameSpan.textContent.trim();
            if (candidate && candidate !== "不動産アーカイブ") return candidate;
        }

        // Check if h1 text itself contains the suffix
        if (h1.textContent.includes('賃貸・中古情報') || h1.textContent.includes('売買掲載履歴')) {
            console.log("HOMES: Found name via h1 text suffix");
            let text = h1.textContent.trim();
            return text
                .replace(/\s*の(賃貸|売買|中古|空室).*$/, '')
                .replace(/\s*の.*履歴.*$/, '')
                .trim();
        }
    }

    // Strategy 2: Breadcrumbs (Robust fallback)
    // Look for standard breadcrumb selectors
    const breadcrumbItems = document.querySelectorAll('.breadcrumb li, ul.topicPath li, ol li[itemprop="itemListElement"] span[itemprop="name"]');
    if (breadcrumbItems.length > 0) {
        // Last item is usually the page name
        const last = breadcrumbItems[breadcrumbItems.length - 1];
        const text = last.textContent.trim();
        console.log("HOMES: Found name via breadcrumb:", text);
        if (text && text !== "不動産アーカイブ" && !text.includes("ホーム")) return text;
    }

    // Strategy 3: Page Title Fallback
    const title = document.title;
    if (title) {
        return title
            .replace(/\s*の(賃貸|売買|空室).*$/, '')
            .replace(/の.*履歴.*$/, '')
            .replace(/\|.*$/, '')
            .replace(/LIFULL.*$/, '')
            .replace('不動産アーカイブ', '') // Explicitly remove site name if it remains
            .trim() || "Unknown";
    }

    return candidate;
}

function scrapeHistoryTable() {
    const results = [];

    // Find the correct tbody - sales history table has rows with 4 cells
    const allTbody = document.querySelectorAll('tbody');
    let targetTbody = null;

    for (const tbody of allTbody) {
        const rows = tbody.querySelectorAll('tr');
        if (rows.length > 0) {
            const firstRow = rows[0];
            const cells = firstRow.querySelectorAll('td');
            // Sales history table has 4 columns: period, price, area/layout, floor
            if (cells.length === 4) {
                targetTbody = tbody;
                console.log("HOMES: Found correct tbody with 4 columns, rows:", rows.length);
                break;
            }
        }
    }

    if (!targetTbody) {
        console.log("HOMES: Could not find tbody with 4 columns");
        return results;
    }

    const rows = targetTbody.querySelectorAll('tr');

    rows.forEach((row, idx) => {
        const cells = row.querySelectorAll('td');
        if (cells.length < 4) return;

        // Extract data from cells
        const periodCell = cells[0];
        const priceCell = cells[1];
        const areaLayoutCell = cells[2];
        const floorCell = cells[3];

        const period = periodCell.textContent.trim();
        const price = priceCell.textContent.trim();
        const areaLayoutText = areaLayoutCell.textContent.trim();
        const floor = floorCell.textContent.trim();

        // Skip if no real data
        if (!period || !price || price === '-') return;

        // Parse area and layout (they're separated by <br>)
        const parts = areaLayoutText.split(/\n/).map(s => s.trim()).filter(Boolean);
        let area = parts[0] || '-';
        let layout = parts[1] || '-';

        // Clean up area format
        if (area.includes('m²')) {
            area = area.replace('m²', '㎡');
        }

        results.push({
            period: period,
            price: price,
            area: area,
            layout: layout,
            floor: floor
        });
    });

    console.log(`HOMES: Scraped ${results.length} records`);
    return results;
}
