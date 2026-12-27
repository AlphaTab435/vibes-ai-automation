// Vibes Batch — Background Service Worker (Manifest V3)
// Opens the Side Panel on toolbar click and enforces exact scene-numbered
// download filenames (overriding vibes.ai's Content-Disposition filename).

const pendingDownloadFilenames = new Map();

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

// Override server Content-Disposition filename only for downloads started by this extension
chrome.downloads.onDeterminingFilename.addListener((item, suggest) => {
  if (item.byExtensionId !== chrome.runtime.id) return;
  const mapped = pendingDownloadFilenames.get(item.id);
  if (!mapped) return;
  pendingDownloadFilenames.delete(item.id);
  suggest({ filename: mapped, conflictAction: "uniquify" });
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
        pendingDownloadFilenames.set(downloadId, filename);
        waitForDownload(downloadId)
          .then((result) => sendResponse(result))
          .catch((err) => {
            pendingDownloadFilenames.delete(downloadId);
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
      pendingDownloadFilenames.delete(downloadId);
      reject(new Error("Download timed out."));
    }, timeoutMs);

    const onChanged = (delta) => {
      if (delta.id !== downloadId || !delta.state) return;
      if (delta.state.current === "complete") {
        if (settled) return;
        settled = true;
        cleanup();
        pendingDownloadFilenames.delete(downloadId);
        resolve({ ok: true, downloadId });
      } else if (delta.state.current === "interrupted") {
        if (settled) return;
        settled = true;
        cleanup();
        pendingDownloadFilenames.delete(downloadId);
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
        pendingDownloadFilenames.delete(downloadId);
        resolve({ ok: true, downloadId });
      } else if (info.state === "interrupted") {
        settled = true;
        cleanup();
        pendingDownloadFilenames.delete(downloadId);
        reject(new Error(`Download interrupted (${info.error || "INTERRUPTED"}).`));
      }
    });
  });
}
