// Vibes Batch — Side Panel Controller (Manifest V3)
// Strictly sequential execution (1 pair at a time), fixed scene numbering,
// reactive pre-submit validation, editable delay, pause/resume/stop, and
// 1× automatic retry for transient upload/download/network failures.

const naturalCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

const state = {
  images: [], // [{ id, file, name, url, type }]
  promptsRaw: "",
  splitMode: "line",
  prefix: "",
  postfix: "",
  startNumber: 1,
  subfolder: "",
  delaySeconds: 15,
  autoRetryGen: 0, // 0 default (manual retry) or 1 (auto retry once)
  tab: { id: null, onVibes: false, projectId: null },
  runTab: null, // pinned { id, projectId } for active/recent batch run
  runStatus: "idle", // idle | running | paused | stopping | completed
  items: [], // snapshot during/after run preserving fixed sceneNumber
  runStartedAt: null,
  runElapsedMs: 0,
  pausedAccumMs: 0,
  pausedAt: null,
  activeIndex: -1,
  delayRemainingSec: 0,
  dragFromIndex: null,
  notice: "",
};

const els = {
  tabStatus: document.getElementById("tabStatus"),
  dropzone: document.getElementById("dropzone"),
  imageInput: document.getElementById("imageInput"),
  imageCountLabel: document.getElementById("imageCountLabel"),
  sortNatural: document.getElementById("sortNatural"),
  sortAZ: document.getElementById("sortAZ"),
  sortZA: document.getElementById("sortZA"),
  clearImages: document.getElementById("clearImages"),
  splitMode: document.getElementById("splitMode"),
  promptFileInput: document.getElementById("promptFileInput"),
  clearPrompts: document.getElementById("clearPrompts"),
  promptsInput: document.getElementById("promptsInput"),
  promptCountLabel: document.getElementById("promptCountLabel"),
  prefixInput: document.getElementById("prefixInput"),
  postfixInput: document.getElementById("postfixInput"),
  startNumberInput: document.getElementById("startNumberInput"),
  delayInput: document.getElementById("delayInput"),
  subfolderInput: document.getElementById("subfolderInput"),
  filenamePreview: document.getElementById("filenamePreview"),
  validationBox: document.getElementById("validationBox"),
  startBtn: document.getElementById("startBtn"),
  pauseBtn: document.getElementById("pauseBtn"),
  stopBtn: document.getElementById("stopBtn"),
  retryFailedBtn: document.getElementById("retryFailedBtn"),
  totalTimer: document.getElementById("totalTimer"),
  summaryText: document.getElementById("summaryText"),
  noticeBar: document.getElementById("noticeBar"),
  pairCountMeta: document.getElementById("pairCountMeta"),
  queueList: document.getElementById("queueList"),
};

let tickerInterval = null;
let pauseWaiters = [];

function formatDuration(ms) {
  const sec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function sanitizePart(str) {
  return String(str || "").replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").trim();
}

function buildFilename(sceneNumber) {
  const prefix = sanitizePart(state.prefix);
  const postfix = sanitizePart(state.postfix);
  const subfolder = sanitizePart(state.subfolder).replace(/\.+/g, "");
  const base = `${prefix}${sceneNumber}${postfix}.mp4`;
  return subfolder ? `${subfolder}/${base}` : base;
}

function parsePrompts() {
  const raw = state.promptsRaw || "";
  if (!raw.trim()) return [];
  if (state.splitMode === "blank") {
    return raw
      .split(/\r?\n\s*\r?\n+/)
      .map((s) => s.replace(/\s+/g, " ").trim())
      .filter(Boolean);
  }
  return raw
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function persistSettings() {
  chrome.storage?.local?.set({
    vbSettings: {
      prefix: state.prefix,
      postfix: state.postfix,
      startNumber: state.startNumber,
      subfolder: state.subfolder,
      delaySeconds: state.delaySeconds,
      autoRetryGen: state.autoRetryGen,
      splitMode: state.splitMode,
    },
  });
}

function loadSettings() {
  return new Promise((resolve) => {
    if (!chrome.storage?.local) return resolve();
    chrome.storage.local.get(["vbSettings"], (data) => {
      const s = data?.vbSettings;
      if (s) {
        state.prefix = s.prefix || "";
        state.postfix = s.postfix || "";
        state.startNumber =
          Number.isInteger(s.startNumber) && s.startNumber >= 1 ? s.startNumber : 1;
        state.subfolder = s.subfolder || "";
        state.delaySeconds = Number.isFinite(s.delaySeconds) ? s.delaySeconds : 15;
        state.autoRetryGen = s.autoRetryGen === 1 ? 1 : 0;
        state.splitMode = s.splitMode === "blank" ? "blank" : "line";
      }
      els.prefixInput.value = state.prefix;
      els.postfixInput.value = state.postfix;
      els.startNumberInput.value = String(state.startNumber);
      els.subfolderInput.value = state.subfolder;
      els.delayInput.value = String(state.delaySeconds);
      els.splitMode.value = state.splitMode;
      document.querySelectorAll(".seg-btn").forEach((btn) => {
        btn.classList.toggle("active", Number(btn.dataset.retry) === state.autoRetryGen);
      });
      resolve();
    });
  });
}

function updateTabStatusUi() {
  const isLocked = state.runStatus === "running" || state.runStatus === "paused" || state.runStatus === "stopping";
  if (isLocked && state.runTab?.projectId) {
    els.tabStatus.dataset.ok = "true";
    els.tabStatus.textContent = `Running · ${state.runTab.projectId.slice(0, 8)}…`;
    return;
  }
  if (state.tab.projectId) {
    els.tabStatus.dataset.ok = "true";
    els.tabStatus.textContent = `Project ${state.tab.projectId.slice(0, 8)}…`;
  } else if (state.tab.onVibes) {
    els.tabStatus.dataset.ok = "false";
    els.tabStatus.textContent = "Open a project";
  } else {
    els.tabStatus.dataset.ok = "false";
    els.tabStatus.textContent = "Not on vibes.ai";
  }
}

function parseVibesTab(tab) {
  if (!tab || !tab.url) return { id: null, onVibes: false, projectId: null };
  try {
    const u = new URL(tab.url);
    const onVibes = u.hostname === "vibes.ai" || u.hostname.endsWith(".vibes.ai");
    const match = u.pathname.match(/\/projects\/([^/?#]+)/);
    return {
      id: tab.id,
      onVibes,
      projectId: onVibes && match ? match[1] : null,
    };
  } catch {
    return { id: null, onVibes: false, projectId: null };
  }
}

async function resolveTargetTab(preferPinned) {
  if (preferPinned && state.runTab?.id) {
    try {
      const existing = await chrome.tabs.get(state.runTab.id);
      const parsed = parseVibesTab(existing);
      if (parsed.projectId) return parsed;
    } catch {
      // Pinned tab was closed — fall through to active/open tabs
    }
  }
  await checkActiveTab();
  if (state.tab.projectId) return { id: state.tab.id, projectId: state.tab.projectId };
  try {
    const allTabs = await chrome.tabs.query({ url: "https://vibes.ai/projects/*" });
    for (const t of allTabs) {
      const parsed = parseVibesTab(t);
      if (parsed.projectId) return parsed;
    }
  } catch {
    // Ignore query failure
  }
  return null;
}

async function checkActiveTab() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    state.tab = parseVibesTab(tab);
  } catch {
    state.tab = { id: null, onVibes: false, projectId: null };
  }

  updateTabStatusUi();
  render();
}

function getDraftPairs() {
  const prompts = parsePrompts();
  const maxLen = Math.max(state.images.length, prompts.length);
  const pairs = [];
  for (let i = 0; i < maxLen; i++) {
    pairs.push({
      sceneNumber: state.startNumber + i,
      image: state.images[i] || null,
      prompt: prompts[i] || "",
      status: "waiting",
      error: "",
      startedAt: null,
      endedAt: null,
    });
  }
  return pairs;
}

function getValidationErrors() {
  const errors = [];
  const prompts = parsePrompts();

  if (!state.tab.projectId) {
    errors.push("Open a vibes.ai project tab (vibes.ai/projects/...) before starting.");
  }
  if (state.images.length === 0 && prompts.length === 0) {
    errors.push("Add at least one image and a matching prompt.");
    return errors;
  }
  if (state.images.length === 0) {
    errors.push("Add images for your prompts (one image per prompt is mandatory).");
  }
  if (prompts.length === 0) {
    errors.push("Paste or import at least one prompt.");
  }
  if (state.images.length > 0 && prompts.length > 0 && state.images.length !== prompts.length) {
    errors.push(
      `Count mismatch: ${state.images.length} image(s) and ${prompts.length} prompt(s). Match them 1-to-1 before starting.`
    );
  }
  const emptyPromptIndex = prompts.findIndex((p) => !p.trim());
  if (emptyPromptIndex >= 0) {
    errors.push(`Prompt #${emptyPromptIndex + 1} is empty.`);
  }
  if (state.delaySeconds < 0 || !Number.isFinite(state.delaySeconds)) {
    errors.push("Delay must be 0 seconds or higher.");
  }
  if (!Number.isInteger(state.startNumber) || state.startNumber < 1) {
    errors.push("Start # must be a whole number of 1 or higher.");
  }
  return errors;
}

function statusLabel(item) {
  switch (item.status) {
    case "uploading": return "Uploading";
    case "generating": return "Generating";
    case "downloading": return "Downloading";
    case "delay": return `Wait ${state.delayRemainingSec}s`;
    case "done": return "Done";
    case "failed": return "Failed";
    default: return "Waiting";
  }
}

function render() {
  const isLocked = state.runStatus === "running" || state.runStatus === "paused" || state.runStatus === "stopping";
  const prompts = parsePrompts();

  els.imageCountLabel.textContent = `${state.images.length} image(s) selected · JPG, PNG, WebP`;
  els.promptCountLabel.textContent = `${prompts.length} prompt(s)`;
  els.filenamePreview.textContent = [0, 1, 2]
    .map((offset) => buildFilename(state.startNumber + offset))
    .join(", ");

  const activeRows = isLocked || state.items.length > 0 ? state.items : getDraftPairs();
  const validationErrors = isLocked ? [] : getValidationErrors();

  if (validationErrors.length > 0 && (state.images.length > 0 || prompts.length > 0 || !state.tab.projectId)) {
    els.validationBox.classList.remove("hidden");
    els.validationBox.innerHTML =
      "<strong>Fix before starting:</strong><ul>" +
      validationErrors.map((e) => `<li>${escapeHtml(e)}</li>`).join("") +
      "</ul>";
  } else {
    els.validationBox.classList.add("hidden");
    els.validationBox.innerHTML = "";
  }

  // Controls visibility
  els.startBtn.disabled = isLocked || validationErrors.length > 0 || getDraftPairs().length === 0;
  els.startBtn.classList.toggle("hidden", isLocked);
  els.pauseBtn.classList.toggle("hidden", !(state.runStatus === "running" || state.runStatus === "paused"));
  els.pauseBtn.textContent = state.runStatus === "paused" ? "Resume" : "Pause";
  els.stopBtn.classList.toggle("hidden", !isLocked);

  const failedCount = state.items.filter((x) => x.status === "failed").length;
  els.retryFailedBtn.classList.toggle("hidden", isLocked || failedCount === 0);
  els.retryFailedBtn.textContent = `Retry Failed (${failedCount})`;

  // Notice bar
  if (state.notice) {
    els.noticeBar.classList.remove("hidden");
    els.noticeBar.textContent = state.notice;
  } else {
    els.noticeBar.classList.add("hidden");
  }

  // Summary counts & total timer
  const doneCount = activeRows.filter((x) => x.status === "done").length;
  const runCount = activeRows.filter((x) =>
    ["uploading", "generating", "downloading", "delay"].includes(x.status)
  ).length;
  const waitCount = activeRows.filter((x) => x.status === "waiting").length;
  els.summaryText.textContent =
    activeRows.length === 0
      ? "Ready"
      : `${doneCount} done · ${runCount} active · ${failedCount} failed · ${waitCount} waiting`;
  els.pairCountMeta.textContent = `${activeRows.length} pair(s)${isLocked ? " · locked while running" : " · drag # to reorder"}`;

  // Total elapsed time
  els.totalTimer.textContent = formatDuration(getTotalElapsedMs());

  // Render queue rows
  if (activeRows.length === 0) {
    els.queueList.innerHTML =
      '<div class="empty-state">Add your scene images and paste matching prompts to preview the paired queue.</div>';
    return;
  }

  els.queueList.innerHTML = "";
  activeRows.forEach((row, idx) => {
    const missingPair = !row.image || !row.prompt;
    const div = document.createElement("div");
    div.className = `row${missingPair ? " invalid" : ""}`;
    if (!isLocked && state.items.length === 0) {
      div.draggable = true;
      div.addEventListener("dragstart", () => {
        state.dragFromIndex = idx;
        div.classList.add("dragging");
      });
      div.addEventListener("dragend", () => {
        state.dragFromIndex = null;
        div.classList.remove("dragging");
      });
      div.addEventListener("dragover", (e) => e.preventDefault());
      div.addEventListener("drop", (e) => {
        e.preventDefault();
        const from = state.dragFromIndex;
        if (from === null || from === idx) return;
        const img = state.images[from];
        if (!img) return;
        const next = [...state.images];
        next.splice(from, 1);
        next.splice(Math.min(idx, next.length), 0, img);
        state.images = next;
        state.items = [];
        render();
      });
    }

    const rowElapsed = row.startedAt
      ? formatDuration((row.endedAt || Date.now()) - row.startedAt)
      : "—";

    const thumbHtml = row.image
      ? `<img class="thumb" src="${escapeHtml(row.image.url)}" alt="Scene ${row.sceneNumber}" />`
      : `<div class="thumb-missing">No img</div>`;

    const filename = buildFilename(row.sceneNumber);
    const imgName = row.image ? row.image.name : "Missing image";

    div.innerHTML = `
      <div class="row-num" title="Fixed scene number">${String(row.sceneNumber).padStart(2, "0")}</div>
      ${thumbHtml}
      <div class="row-body">
        <div class="row-target">
          <span class="filename">${escapeHtml(filename)}</span>
          <span class="sep">·</span>
          <span title="${escapeHtml(imgName)}">${escapeHtml(imgName)}</span>
        </div>
        <div class="row-prompt${row.prompt ? "" : " missing"}">${escapeHtml(
          row.prompt || "Missing prompt for this image"
        )}</div>
        ${row.error ? `<div class="row-error">${escapeHtml(row.error)}</div>` : ""}
      </div>
      <div class="row-side">
        <span class="status-label status-${row.status}">${escapeHtml(statusLabel(row))}</span>
        <span class="row-timer">${rowElapsed}</span>
        <div class="row-actions">
          ${
            !isLocked && row.status === "failed"
              ? `<button type="button" class="link-btn retry-one" data-idx="${idx}">Retry</button>`
              : ""
          }
          ${
            !isLocked && state.items.length === 0 && row.image
              ? `<button type="button" class="link-btn danger-link remove-one" data-id="${row.image.id}">Remove</button>`
              : ""
          }
        </div>
      </div>
    `;

    els.queueList.appendChild(div);
  });

  els.queueList.querySelectorAll(".remove-one").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.id;
      const target = state.images.find((x) => x.id === id);
      if (target) URL.revokeObjectURL(target.url);
      state.images = state.images.filter((x) => x.id !== id);
      state.items = [];
      render();
    });
  });

  els.queueList.querySelectorAll(".retry-one").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.idx);
      runBatch([idx]);
    });
  });
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function getTotalElapsedMs() {
  if (!state.runStartedAt) return state.runElapsedMs;
  if (state.runStatus === "paused" && state.pausedAt) {
    return state.pausedAt - state.runStartedAt - state.pausedAccumMs;
  }
  if (state.runStatus === "completed" || state.runStatus === "idle") {
    return state.runElapsedMs;
  }
  return Date.now() - state.runStartedAt - state.pausedAccumMs;
}

function startTicker() {
  stopTicker();
  tickerInterval = setInterval(() => {
    els.totalTimer.textContent = formatDuration(getTotalElapsedMs());
    if (state.activeIndex >= 0 && state.items[state.activeIndex]?.startedAt) {
      const row = state.items[state.activeIndex];
      const timerNodes = els.queueList.querySelectorAll(".row-timer");
      if (timerNodes[state.activeIndex]) {
        timerNodes[state.activeIndex].textContent = formatDuration(
          (row.endedAt || Date.now()) - row.startedAt
        );
      }
    }
  }, 1000);
}

function stopTicker() {
  if (tickerInterval) {
    clearInterval(tickerInterval);
    tickerInterval = null;
  }
}

function addFiles(fileList) {
  const valid = Array.from(fileList || []).filter((f) =>
    /^image\/(jpeg|png|webp)$/i.test(f.type) || /\.(jpe?g|png|webp)$/i.test(f.name)
  );
  if (valid.length === 0) return;

  const added = valid.map((file) => ({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    file,
    name: file.name,
    type: file.type || "image/jpeg",
    url: URL.createObjectURL(file),
  }));

  state.images = [...state.images, ...added].sort((a, b) =>
    naturalCollator.compare(a.name, b.name)
  );
  state.items = [];
  render();
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error(`Unable to read ${file.name}.`));
    reader.readAsDataURL(file);
  });
}

async function waitIfPaused() {
  while (state.runStatus === "paused") {
    await new Promise((resolve) => pauseWaiters.push(resolve));
  }
}

async function sleepWithCancel(seconds) {
  let remaining = Math.max(0, Math.round(seconds));
  while (remaining > 0) {
    if (state.runStatus === "stopping") return;
    await waitIfPaused();
    if (state.runStatus === "stopping") return;
    state.delayRemainingSec = remaining;
    render();
    await new Promise((r) => setTimeout(r, 1000));
    remaining -= 1;
  }
  state.delayRemainingSec = 0;
}

async function ensureRunnerInjected(tabId) {
  await chrome.scripting.executeScript({
    target: { tabId },
    files: ["vibes-runner.js"],
  });
}

async function runStepOnTab(tabId, method, arg) {
  const results = await chrome.scripting.executeScript({
    target: { tabId },
    func: async (fnName, payload) => {
      try {
        const res = await window.__vibesBatchRunner[fnName](payload);
        return { ok: true, data: res };
      } catch (err) {
        return {
          ok: false,
          error: err?.message || String(err),
          code: err?.code || "UNKNOWN",
          fatal: Boolean(err?.fatal),
          transient: Boolean(err?.transient),
        };
      }
    },
    args: [method, arg],
  });
  const out = results?.[0]?.result;
  if (!out) {
    const e = new Error("Unable to communicate with the vibes.ai tab.");
    e.transient = true;
    throw e;
  }
  if (!out.ok) {
    const e = new Error(out.error);
    e.code = out.code;
    e.fatal = out.fatal;
    e.transient = out.transient;
    throw e;
  }
  return out.data;
}

function downloadViaBackground(url, filename) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({ type: "VIBES_DOWNLOAD", url, filename }, (resp) => {
      if (chrome.runtime.lastError) {
        return reject(new Error(chrome.runtime.lastError.message));
      }
      if (!resp || !resp.ok) {
        return reject(new Error(resp?.error || "Download failed."));
      }
      resolve(resp);
    });
  });
}

async function runWithRetry(fn, maxRetries) {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err) {
      if (err.fatal || attempt >= maxRetries) throw err;
      attempt += 1;
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}

async function processSingleItem(item, tabId, projectId) {
  const filename = buildFilename(item.sceneNumber);
  item.error = "";
  item.startedAt = Date.now();
  item.endedAt = null;

  let genAttempt = 0;
  const maxGenRetries = state.autoRetryGen;

  while (true) {
    try {
      // 1. Upload + attach (1 auto-retry on transient failure)
      item.status = "uploading";
      render();
      const dataUrl = await fileToDataUrl(item.image.file);
      const uploaded = await runWithRetry(
        () =>
          runStepOnTab(tabId, "uploadAndAttach", {
            projectId,
            filename: item.image.name,
            dataUrl,
            mimeType: item.image.type,
          }),
        1
      );

      // 2. Start generation + wait for completion (720p, 9:16, clip #1)
      item.status = "generating";
      render();
      const started = await runStepOnTab(tabId, "startGeneration", {
        projectId,
        prompt: item.prompt,
        uploaded,
      });

      const completed = await runStepOnTab(tabId, "waitForCompletion", {
        projectId,
        batchId: started.batchId,
        requestId: started.requestId,
        uploaded,
      });

      // 3. Download clip #1 with fixed scene filename (1 auto-retry + fallback URL)
      item.status = "downloading";
      render();
      try {
        await runWithRetry(
          () => downloadViaBackground(completed.primaryDownloadUrl, filename),
          1
        );
      } catch {
        await runWithRetry(
          () => downloadViaBackground(completed.fallbackVideoUrl, filename),
          1
        );
      }

      item.status = "done";
      item.endedAt = Date.now();
      item.error = "";
      render();
      return;
    } catch (err) {
      if (err.fatal) throw err;
      if (genAttempt < maxGenRetries && state.runStatus !== "stopping") {
        genAttempt += 1;
        item.error = `Retrying once (${err.message})`;
        render();
        await new Promise((r) => setTimeout(r, 2500));
        continue;
      }
      item.status = "failed";
      item.endedAt = Date.now();
      item.error = err.message || "Generation failed.";
      render();
      return;
    }
  }
}

async function runBatch(onlyIndices = null) {
  const targetTab = await resolveTargetTab(Boolean(onlyIndices));
  if (!targetTab || !targetTab.projectId) {
    state.notice = "Open a vibes.ai project page first.";
    render();
    return;
  }

  state.runTab = { id: targetTab.id, projectId: targetTab.projectId };
  state.notice = "";
  if (!onlyIndices) {
    state.items = getDraftPairs();
  }

  const targetIndices = onlyIndices || state.items.map((_, i) => i);
  if (targetIndices.length === 0) return;

  state.runStatus = "running";
  state.runStartedAt = Date.now();
  state.pausedAccumMs = 0;
  state.pausedAt = null;
  state.runElapsedMs = 0;
  updateTabStatusUi();
  startTicker();
  render();

  // Prevent Chrome Memory Saver from discarding the background vibes.ai tab mid-run
  try {
    await chrome.tabs.update(targetTab.id, { autoDiscardable: false });
  } catch {
    // Non-fatal if browser ignores autoDiscardable
  }

  try {
    await ensureRunnerInjected(targetTab.id);
  } catch (err) {
    try {
      await chrome.tabs.update(targetTab.id, { autoDiscardable: true });
    } catch {}
    state.runStatus = "completed";
    state.runElapsedMs = getTotalElapsedMs();
    stopTicker();
    state.notice = `Could not access the vibes.ai tab: ${err.message}`;
    updateTabStatusUi();
    render();
    return;
  }

  for (let pos = 0; pos < targetIndices.length; pos++) {
    const idx = targetIndices[pos];
    const item = state.items[idx];
    if (!item) continue;

    if (state.runStatus === "stopping") break;
    await waitIfPaused();
    if (state.runStatus === "stopping") break;

    state.activeIndex = idx;
    try {
      await processSingleItem(item, targetTab.id, targetTab.projectId);
    } catch (fatalErr) {
      item.status = "failed";
      item.endedAt = Date.now();
      item.error = fatalErr.message;
      state.notice = `Stopped: ${fatalErr.message}`;
      break;
    }

    // Configurable delay before next prompt (skip after last item)
    if (pos < targetIndices.length - 1 && state.delaySeconds > 0 && state.runStatus !== "stopping") {
      const prevStatus = item.status;
      if (prevStatus !== "failed") item.status = "done";
      const nextItem = state.items[targetIndices[pos + 1]];
      if (nextItem) nextItem.status = "delay";
      state.activeIndex = targetIndices[pos + 1];
      await sleepWithCancel(state.delaySeconds);
      if (nextItem && nextItem.status === "delay") nextItem.status = "waiting";
    }
  }

  try {
    await chrome.tabs.update(targetTab.id, { autoDiscardable: true });
  } catch {}

  state.runElapsedMs = getTotalElapsedMs();
  state.activeIndex = -1;
  state.delayRemainingSec = 0;
  state.runStatus = "completed";
  stopTicker();
  updateTabStatusUi();
  render();
}

// Event bindings
els.imageInput.addEventListener("change", (e) => {
  addFiles(e.target.files);
  e.target.value = "";
});

els.dropzone.addEventListener("dragover", (e) => {
  e.preventDefault();
  els.dropzone.classList.add("dragover");
});
els.dropzone.addEventListener("dragleave", () => {
  els.dropzone.classList.remove("dragover");
});
els.dropzone.addEventListener("drop", (e) => {
  e.preventDefault();
  els.dropzone.classList.remove("dragover");
  addFiles(e.dataTransfer.files);
});

els.sortNatural.addEventListener("click", () => {
  state.images = [...state.images].sort((a, b) => naturalCollator.compare(a.name, b.name));
  state.items = [];
  render();
});
els.sortAZ.addEventListener("click", () => {
  state.images = [...state.images].sort((a, b) => a.name.localeCompare(b.name));
  state.items = [];
  render();
});
els.sortZA.addEventListener("click", () => {
  state.images = [...state.images].sort((a, b) => b.name.localeCompare(a.name));
  state.items = [];
  render();
});
els.clearImages.addEventListener("click", () => {
  state.images.forEach((img) => URL.revokeObjectURL(img.url));
  state.images = [];
  state.items = [];
  render();
});

els.promptsInput.addEventListener("input", () => {
  state.promptsRaw = els.promptsInput.value;
  state.items = [];
  render();
});
els.splitMode.addEventListener("change", () => {
  state.splitMode = els.splitMode.value;
  state.items = [];
  persistSettings();
  render();
});
els.promptFileInput.addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const text = await file.text();
  els.promptsInput.value = text;
  state.promptsRaw = text;
  state.items = [];
  e.target.value = "";
  render();
});
els.clearPrompts.addEventListener("click", () => {
  els.promptsInput.value = "";
  state.promptsRaw = "";
  state.items = [];
  render();
});

els.prefixInput.addEventListener("input", () => {
  state.prefix = els.prefixInput.value;
  persistSettings();
  render();
});
els.postfixInput.addEventListener("input", () => {
  state.postfix = els.postfixInput.value;
  persistSettings();
  render();
});
els.startNumberInput.addEventListener("input", () => {
  const parsed = Math.floor(Number(els.startNumberInput.value));
  state.startNumber = Number.isFinite(parsed) && parsed >= 1 ? parsed : 1;
  state.items = [];
  persistSettings();
  render();
});
els.subfolderInput.addEventListener("input", () => {
  state.subfolder = els.subfolderInput.value;
  persistSettings();
  render();
});
els.delayInput.addEventListener("input", () => {
  state.delaySeconds = Math.max(0, Number(els.delayInput.value) || 0);
  persistSettings();
  render();
});
document.querySelectorAll(".seg-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.autoRetryGen = Number(btn.dataset.retry) === 1 ? 1 : 0;
    document.querySelectorAll(".seg-btn").forEach((b) =>
      b.classList.toggle("active", b === btn)
    );
    persistSettings();
  });
});

els.startBtn.addEventListener("click", () => runBatch(null));
els.pauseBtn.addEventListener("click", () => {
  if (state.runStatus === "running") {
    state.runStatus = "paused";
    state.pausedAt = Date.now();
  } else if (state.runStatus === "paused") {
    state.pausedAccumMs += Date.now() - (state.pausedAt || Date.now());
    state.pausedAt = null;
    state.runStatus = "running";
    const waiters = pauseWaiters.splice(0);
    waiters.forEach((fn) => fn());
  }
  render();
});
els.stopBtn.addEventListener("click", () => {
  state.runStatus = "stopping";
  const waiters = pauseWaiters.splice(0);
  waiters.forEach((fn) => fn());
  render();
});
els.retryFailedBtn.addEventListener("click", () => {
  const indices = state.items
    .map((item, idx) => (item.status === "failed" ? idx : -1))
    .filter((i) => i >= 0);
  if (indices.length > 0) runBatch(indices);
});

// Listen for active tab changes
if (chrome.tabs?.onActivated) {
  chrome.tabs.onActivated.addListener(checkActiveTab);
}
if (chrome.tabs?.onUpdated) {
  chrome.tabs.onUpdated.addListener((_tabId, info) => {
    if (info.url || info.status === "complete") checkActiveTab();
  });
}

(async function init() {
  await loadSettings();
  await checkActiveTab();
  render();
})();
