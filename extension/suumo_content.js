
console.log("SUUMO Scraper Loaded");

// Run on suumo library pages
if (window.location.href.includes('suumo.jp/library')) {

    // Check for Auto Search Request
    const urlParams = new URLSearchParams(window.location.search);
    const autoSearch = urlParams.get('auto_search');
    const buildingName = urlParams.get('building_name');

    if (autoSearch && buildingName) {
        console.log("[SUUMO Auto-Search] Detected:", buildingName);

        // Wait for page to ready
        setTimeout(() => {
            // Target input: <input name="kns" id="knstop" type="text" ...>
            const input = document.getElementById('knstop');

            if (input) {
                // Fill Input
                input.value = buildingName;
                input.dispatchEvent(new Event('input', { bubbles: true }));
                input.dispatchEvent(new Event('change', { bubbles: true }));
                console.log("[SUUMO Auto-Search] Filled input:", input);

                // Click Search Button
                // User requirement: <a href="javascript:void(0)" class="b btKensakuM" title="検索" onclick="searchButton();return false;">検索</a>
                const form = input.closest('form');
                if (form) {
                    const submitBtn = form.querySelector('a.btKensakuM, a[onclick*="searchButton"]');

                    if (submitBtn) {
                        console.log("-> Clicking Search Button (Targeted):", submitBtn);
                        submitBtn.click();
                    } else {
                        console.warn("-> Specific button .btKensakuM not found inside form. Trying generic submit.");
                        const anySubmit = form.querySelector('input[type="submit"], button');
                        if (anySubmit) anySubmit.click();
                        else form.submit();
                    }
                } else {
                    // Fallback: Check globally for the specific class
                    const globalBtn = document.querySelector('a.btKensakuM');
                    if (globalBtn) {
                        console.log("-> Clicking Global Search Button:", globalBtn);
                        globalBtn.click();
                    } else {
                        console.warn("[SUUMO Auto-Search] Form or .btKensakuM button not found");
                    }
                }

            } else {
                console.warn("[SUUMO Auto-Search] Input field #knstop not found.");
            }
        }, 1000);
    }
}
