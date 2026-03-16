// AtHome Scraper - athome_content.js
// Extracts property listings from AtHome (athome.co.jp) pages

console.log("AtHome Scraper Loaded");

// Run on athome mansion/buy pages OR Building Library
if (window.location.href.includes('athome.co.jp')) {

    // Check for Auto Search Request (Building Library)
    const urlParams = new URLSearchParams(window.location.search);
    const autoSearch = urlParams.get('auto_search');
    const buildingName = urlParams.get('building_name');

    if (autoSearch && buildingName) {
        console.log("[AtHome Auto-Search] Detected:", buildingName);

        // Wait for page to ready
        setTimeout(() => {
            const input = document.querySelector('input.free[name="word"]');

            if (input) {
                // Fill Input
                input.value = buildingName;
                input.dispatchEvent(new Event('input', { bubbles: true }));
                input.dispatchEvent(new Event('change', { bubbles: true }));
                console.log("[AtHome Auto-Search] Filled input:", input);

                // Click Search Button
                // Strategy: Find the submit button near the input
                // Usually it's in the same form or a sibling.
                // Based on common AtHome layout: <div class="search-box"> ... <input> ... <a class="btn-search"> or <input type="submit">

                // Try finding a submit button or link with "検索" text or class "btn-search"
                const form = input.closest('form');
                if (form) {
                    const submitBtn = form.querySelector('button, input[type="submit"], a.btn-search, a[href*="javascript:"]');
                    if (submitBtn) {
                        console.log("-> Clicking Search Button:", submitBtn);
                        submitBtn.click();
                    } else {
                        console.log("-> Submitting form directly");
                        form.submit();
                    }
                } else {
                    // Fallback: search for "検索" button globally if no form
                    const btns = Array.from(document.querySelectorAll('a, button, input[type="button"]'));
                    const searchBtn = btns.find(b => b.textContent && b.textContent.includes('検索'));
                    if (searchBtn) {
                        searchBtn.click();
                    }
                }

            } else {
                console.warn("[AtHome Auto-Search] Input field .free[name='word'] not found.");
            }
        }, 1000);

    } else {
        // Normal scraping mode
        setTimeout(() => {
            injectScrapeButton();
        }, 2000);
    }
}

function injectScrapeButton() {
    console.log("AtHome: Attempting to inject button...");

    // Check if there are property cards on the page
    const cards = document.querySelectorAll('.card-box-inner');
    if (cards.length === 0) {
        console.log("AtHome: No property cards found");
        return;
    }

    console.log(`AtHome: Found ${cards.length} property cards`);

    // Create floating button
    const container = document.createElement('div');
    container.style.cssText = `
        position: fixed;
        bottom: 20px;
        right: 20px;
        z-index: 9999;
    `;

    const btn = document.createElement('button');
    btn.textContent = '📥 物件データをダウンロード';
    btn.style.cssText = `
        padding: 12px 20px;
        background: #e74c3c;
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
    console.log("AtHome: Scrape button injected");
}

function scrapeAndDownload() {
    const cards = document.querySelectorAll('.card-box-inner');
    console.log(`AtHome: Scraping ${cards.length} cards...`);

    const data = [];

    cards.forEach((card, index) => {
        try {
            const item = scrapeCard(card);
            if (item) {
                // Debug Alert for first item only
                if (data.length === 0) {
                    console.log("Debug: First Item Address:", item.address);
                    // alert(`【デバッグ確認】\n最初の物件: ${item.building_name}\n住所: ${item.address}\n(東京都などが付いていれば成功です)`);
                }
                data.push(item);
            }
        } catch (e) {
            console.error(`AtHome: Error scraping card ${index}:`, e);
        }
    });

    if (data.length === 0) {
        alert('物件データが見つかりませんでした。');
        return;
    }

    const output = {
        source: "ATHOME",
        url: window.location.href,
        scraped_at: new Date().toISOString(),
        items: data
    };

    // Download JSON
    const blob = new Blob([JSON.stringify(output, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `athome_${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);

    alert(`${data.length}件の物件データをダウンロードしました！`);
}

function scrapeCard(card) {
    // Extract property ID from checkbox
    const checkbox = card.querySelector('input[type="checkbox"]');
    const id = checkbox ? checkbox.id || checkbox.value : null;

    // Extract title/building name
    const titleEl = card.querySelector('.title-wrap__title-text');
    const title = titleEl ? titleEl.textContent.trim() : '';

    // Check for "Renovated" icon
    const icons = card.querySelectorAll('.square-icon');
    let isRenovated = false;
    icons.forEach(icon => {
        if (icon.textContent.includes('リフォーム') || icon.textContent.includes('リノベーション')) {
            isRenovated = true;
        }
    });

    if (isRenovated) {
        console.log(`AtHome: Skipping renovated property ${id}`);
        return null;
    }

    // Extract price
    const priceEl = card.querySelector('.property-price');
    let price = '';
    if (priceEl) {
        // Get text content before the 万円 span
        price = priceEl.textContent.replace(/\s+/g, '').trim();
        // Clean up to get just the number + 万円
        const priceMatch = price.match(/[\d,]+万円/);
        price = priceMatch ? priceMatch[0] : price;
    }


    // Extract property details from table blocks
    const details = {};
    const blocks = card.querySelectorAll('.property-detail-table__block');
    blocks.forEach(block => {
        const label = block.querySelector('strong');
        const value = block.querySelector('span');
        if (label && value) {
            const key = label.textContent.trim();
            const val = value.textContent.trim();
            details[key] = val;
        }
    });

    // Extract company info
    const companyEl = card.querySelector('.estate-text-area__title-wrap a');
    const company = companyEl ? companyEl.textContent.trim() : '';

    // Extract detail link
    const detailLink = card.querySelector('a.select-link');
    const url = detailLink ? detailLink.href : '';

    // Parse floor info (e.g., "3階建 / 1階")
    const floorInfo = details['階建'] || '';
    let floor = '';
    let totalFloors = '';
    if (floorInfo) {
        const floorMatch = floorInfo.match(/(\d+)階建\s*\/\s*(\d+)階/);
        if (floorMatch) {
            totalFloors = floorMatch[1] + '階建';
            floor = floorMatch[2] + '階';
        } else {
            floor = floorInfo;
        }
    }

    // Parse station info (e.g., "東武東上線 「中板橋」駅 徒歩5分")
    const stationInfo = details['交通'] || '';
    let station = '';
    let walkMinutes = '';
    if (stationInfo) {
        station = stationInfo;
        const walkMatch = stationInfo.match(/徒歩(\d+)分/);
        if (walkMatch) {
            walkMinutes = walkMatch[1] + '分';
        }
    }

    // Parse built year (e.g., "1975年12月（築50年3ヶ月）")
    const builtInfo = details['築年月'] || '';
    let builtYear = '';
    if (builtInfo) {
        const yearMatch = builtInfo.match(/(\d{4})年/);
        if (yearMatch) {
            builtYear = yearMatch[1] + '年';
        }
    }

    // Extract Prefecture from URL (Robust)
    // URL format: https://www.athome.co.jp/mansion/chuko/tokyo/list/...
    let prefecture = '';
    const urlPath = window.location.pathname;

    const prefMap = {
        '/tokyo/': '東京都',
        '/kanagawa/': '神奈川県',
        '/saitama/': '埼玉県',
        '/chiba/': '千葉県',
        '/ibaraki/': '茨城県',
        '/tochigi/': '栃木県',
        '/gunma/': '群馬県',
        '/yamanashi/': '山梨県',
        '/nagano/': '長野県',
        // Kanto & Major Areas
        '/aichi/': '愛知県',
        '/osaka/': '大阪府',
        '/kyoto/': '京都府',
        '/hyogo/': '兵庫県',
        '/fukuoka/': '福岡県',
        '/hokkaido/': '北海道'
    };

    // Check URL for prefecture slug
    for (const [slug, name] of Object.entries(prefMap)) {
        if (urlPath.includes(slug)) {
            prefecture = name;
            break;
        }
    }

    // Fallback: User-suggested element (span.red-text)
    if (!prefecture) {
        const redSpans = document.querySelectorAll('span.red-text');
        for (const span of redSpans) {
            const text = span.textContent.trim();
            if (['都', '道', '府', '県'].some(suffix => text.endsWith(suffix)) && text.length <= 4) {
                prefecture = text;
                break;
            }
        }
    }

    // Fallback: Check Breadcrumbs
    if (!prefecture) {
        const breadcrumbs = document.querySelectorAll('.breadcrumb-list__item');
        breadcrumbs.forEach(li => {
            const text = li.textContent.trim();
            if (text.endsWith('都') || text.endsWith('県') || text.endsWith('府') || text.endsWith('道')) {
                prefecture = text;
            }
        });
    }

    // Fix Address: Prepend prefecture if missing and we found one
    let fullAddress = details['所在地'] || '';
    if (prefecture && fullAddress && !fullAddress.startsWith(prefecture)) {
        fullAddress = prefecture + fullAddress;
    }

    return {
        id: id,
        building_name: title.split(/\s+/)[0] || title, // First part is usually building name
        title: title,
        price: price,
        area: details['専有面積'] || '',
        layout: details['間取り'] || '',
        floor: floor,
        total_floors: totalFloors,
        structure: details['構造'] || '',
        built_year: builtYear,
        built_info: builtInfo,
        address: fullAddress, // Updated with Prefecture
        station: station,
        walk_minutes: walkMinutes,
        company: company,
        url: url
    };
}
