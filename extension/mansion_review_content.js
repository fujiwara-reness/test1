
console.log("Mansion Review Scraper Loaded (Header Search Mode)");

function automateMansionReview() {
    const urlParams = new URLSearchParams(window.location.search);
    const autoSearch = urlParams.get('auto_search');
    const buildingName = urlParams.get('building_name');

    if (!autoSearch || !buildingName) return;

    console.log("[Mansion Review] Preparing Header Search for:", buildingName);

    let attempts = 0;
    const maxAttempts = 40;

    const pollInterval = setInterval(() => {
        attempts++;

        // Target Header Elements as specified by user
        const select = document.querySelector('select[name="js_gnavi_category"]');
        const searchBtn = document.querySelector('a.js_header_dynamic_form_button');

        // Try to find the input associated with this "header dynamic form"
        // It might still be mname, but let's look inside the same container if possible
        let input = null;
        if (select) {
            const form = select.closest('form');
            if (form) {
                input = form.querySelector('input[name="mname"]') || form.querySelector('input[type="text"]');
            }
        }
        // Fallback to global mname if not found in specific form
        if (!input) input = document.querySelector('input[name="mname"]');

        if (input && select && searchBtn) {
            clearInterval(pollInterval);
            console.log("[Mansion Review] Header Search elements found. Running sequence...");
            runHeaderSequence(input, select, searchBtn, buildingName);
        } else {
            if (attempts % 10 === 0) {
                console.log(`[Mansion Review] Waiting for Header elements... (Found Input: ${!!input}, Select: ${!!select}, Btn: ${!!searchBtn})`);
            }
            if (attempts >= maxAttempts) {
                console.warn("[Mansion Review] Header search elements not found within timeout.");
                clearInterval(pollInterval);
            }
        }
    }, 500);
}

async function runHeaderSequence(input, select, searchBtn, name) {
    // 1. Fill Name FIRST (Confirmed forceful method)
    console.log("-> 1. Filling Mansion Name:", name);
    forceFillNative(input, name);
    await sleep(500);

    // 2. Select Category (Header specific)
    console.log("-> 2. Selecting 中古マンション in Header...");
    select.focus();
    select.value = '2'; // 中古マンション
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(500);

    // 3. Double Check Name
    if (input.value !== name) {
        console.log("-> 3. Re-filling name...");
        forceFillNative(input, name);
        await sleep(300);
    }

    // 4. Click Search Button (Header specific)
    console.log("-> 4. Clicking Header Search Button...");
    searchBtn.click();
}

function forceFillNative(input, value) {
    try {
        input.focus();
        input.click();

        const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")?.set;
        if (nativeSetter) {
            nativeSetter.call(input, value);
        } else {
            input.value = value;
        }

        const opts = { bubbles: true, cancelable: true };
        input.dispatchEvent(new Event('input', opts));
        input.dispatchEvent(new Event('change', opts));

        console.log("   Value set to:", input.value);
    } catch (err) {
        console.error("Fill error:", err);
        input.value = value;
    }
}

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

// Start
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', automateMansionReview);
} else {
    automateMansionReview();
}
