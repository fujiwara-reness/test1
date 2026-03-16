// Background Script to capture download URLs safely
chrome.downloads.onCreated.addListener((item) => {
    console.log("Download started:", item.url);

    // Check if it looks like a REINS download
    // Check if it looks like a REINS download
    if (item.url && item.url.includes('downloadZmnPdfFile')) {
        console.log("🎯 REINS PDF Detected!");

        // Extract ID from URL
        // URL format: ...?bkknId=12345...
        const match = item.url.match(/bkknId=(\d+)/);
        if (match) {
            const bkknId = match[1];
            console.log(`Associated with ID: ${bkknId}`);

            // Save to Storage
            chrome.storage.local.get(['pdf_map'], (result) => {
                const map = result.pdf_map || {};
                map[bkknId] = item.url;
                chrome.storage.local.set({ pdf_map: map }, () => {
                    console.log("Saved URL to storage for ID:", bkknId);
                });
            });
        }

        // Broadcast this URL to the popup or content script
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            if (tabs[0]) {
                chrome.tabs.sendMessage(tabs[0].id, {
                    action: "CAPTURED_PDF_URL",
                    url: item.url,
                    bkknId: match ? match[1] : null
                });
            }
        });
    }
});
