const statusDiv = document.getElementById('status');
const backendUrlInput = document.getElementById('backendUrl');

// Load saved backend URL
chrome.storage.local.get(['backend_url'], (result) => {
  backendUrlInput.value = result.backend_url || 'http://localhost:9090';
});

// Save backend URL on change
backendUrlInput.addEventListener('change', () => {
  chrome.storage.local.set({ backend_url: backendUrlInput.value.trim() });
});

// Send to backend button
document.getElementById('sendBtn').addEventListener('click', async () => {
  const backendUrl = backendUrlInput.value.trim() || 'http://localhost:9090';
  chrome.storage.local.set({ backend_url: backendUrl });

  statusDiv.textContent = "送信中...";
  statusDiv.style.color = '#666';

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

  chrome.tabs.sendMessage(tab.id, { action: "scrape_and_post" }, (response) => {
    if (chrome.runtime.lastError) {
      statusDiv.textContent = "エラー: ページをリロードしてください";
      statusDiv.style.color = 'red';
      return;
    }
    if (response && response.status === "success") {
      statusDiv.textContent = `✅ 送信完了 (${response.count}件)`;
      statusDiv.style.color = 'green';
    } else if (response && response.status === "empty") {
      statusDiv.textContent = "物件データが見つかりません";
      statusDiv.style.color = 'orange';
    } else {
      statusDiv.textContent = response ? response.message : "送信失敗";
      statusDiv.style.color = 'red';
    }
  });
});

// JSON download button (existing flow)
document.getElementById('exportBtn').addEventListener('click', async () => {
  statusDiv.textContent = "抽出中...";
  statusDiv.style.color = '#666';

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

  chrome.tabs.sendMessage(tab.id, { action: "scrape_and_download" }, (response) => {
    if (chrome.runtime.lastError) {
      statusDiv.textContent = "エラー: ページをリロードしてください";
      statusDiv.style.color = 'red';
      return;
    }

    if (response && response.status === "success") {
      statusDiv.textContent = "ダウンロード開始...";

      const blob = new Blob([JSON.stringify(response.data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);

      chrome.downloads.download({
        url: url,
        filename: response.filename,
        saveAs: true
      });

      statusDiv.textContent = `完了 (${response.data.length}件)`;
      statusDiv.style.color = 'green';
    } else {
      statusDiv.textContent = response ? response.message : "失敗しました";
      statusDiv.style.color = 'red';
    }
  });
});
