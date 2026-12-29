// Vibes Batch — Background Service Worker (Manifest V3)
// Opens the Side Panel on toolbar click and runs native chrome.downloads.download()
// with the exact scene-numbered filename — intentionally WITHOUT registering
// chrome.downloads.onDeterminingFilename so it can never conflict with other extensions.

chrome.runtime.onInstalled.addListener(() => {
  if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  }
});

chrome.action.onClicked.addListener(async (tab) => {
  try {
    if (chrome.sidePanel && tab?.id) {
      await chrome.sidePanel.open({ tabId: tab.id });
    }
  } catch (err) {
    console.warn("Unable to open side panel:", err);
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || !message.type) return false;

  if (message.type === "VIBES_DOWNLOAD") {
    const { url, filename } = message;
    if (!url || !filename) {
      sendResponse({ ok: false, error: "Missing download URL or filename." });
      return false;
    }

    chrome.downloads.download(
      {
        url,
        filename,
        conflictAction: "uniquify",
        saveAs: false,
      },
      (downloadId) => {
        if (chrome.runtime.lastError || !downloadId) {
          sendResponse({
            ok: false,
            error: chrome.runtime.lastError?.message || "Failed to start download.",
          });
          return;
        }
        waitForDownload(downloadId)
          .then((result) => sendResponse(result))
          .catch((err) => {
            sendResponse({ ok: false, error: err?.message || "Download failed." });
          });
      }
    );
    return true; // keep message channel open
  }

  return false;
});

function waitForDownload(downloadId, timeoutMs = 180000) {
  return new Promise((resolve, reject) => {
    let settled = false;

    const cleanup = () => {
      clearTimeout(timer);
      chrome.downloads.onChanged.removeListener(onChanged);
    };

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error("Download timed out."));
    }, timeoutMs);

    const onChanged = (delta) => {
      if (delta.id !== downloadId || !delta.state) return;
      if (delta.state.current === "complete") {
        if (settled) return;
        settled = true;
        cleanup();
        resolve({ ok: true, downloadId });
      } else if (delta.state.current === "interrupted") {
        if (settled) return;
        settled = true;
        cleanup();
        const reason = delta.error?.current || "INTERRUPTED";
        reject(new Error(`Download interrupted (${reason}).`));
      }
    };

    chrome.downloads.onChanged.addListener(onChanged);

    // Handle race where download completed immediately
    chrome.downloads.search({ id: downloadId }, (items) => {
      const info = items && items[0];
      if (!info || settled) return;
      if (info.state === "complete") {
        settled = true;
        cleanup();
        resolve({ ok: true, downloadId });
      } else if (info.state === "interrupted") {
        settled = true;
        cleanup();
        reject(new Error(`Download interrupted (${info.error || "INTERRUPTED"}).`));
      }
    });
  });
}
