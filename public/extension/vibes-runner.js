// Vibes Batch — Same-Origin API Runner (injected into active vibes.ai tab)
// Runs inside the authenticated vibes.ai project page so session cookies apply
// automatically without extracting tokens or secrets.
//
// Mapped endpoints:
//   1. POST /api/upload-media
//   2. POST /api/projects/{projectId}/upload
//   3. POST /api/generation-batches            (resolution: "720p", aspectRatio: "9:16")
//   4. POST /api/generate/videos               (generationType: "t2v", resolution: "720p")
//   5. GET  /api/generation-batches/{id}/stream (SSE primary)
//   6. GET  /api/sync + GET /api/projects/{projectId}/batches (polling fallback)
//   7. PUT  /api/generation-batches            (persist completion if needed)
//   8. Download: GET /api/download/video?id={contentItemId} (clip #1 fallback: videoUrl)
//
// Intentionally NEVER calls GET /api/sync/stream (consistently returns HTTP 500).

(function () {
  const RUNNER_VERSION = "1.0.4";
  if (window.__vibesBatchRunner && window.__vibesBatchRunnerVersion === RUNNER_VERSION) return;

  let cancelRequested = false;
  let activeAbortController = null;
  let activeSleepWaiters = [];

  function makeCancelledError() {
    const err = new Error("Stopped by user.");
    err.code = "CANCELLED";
    err.cancelled = true;
    err.fatal = false;
    err.transient = false;
    return err;
  }

  function assertNotCancelled() {
    if (cancelRequested) throw makeCancelledError();
  }

  function beginCancelScope() {
    assertNotCancelled();
    if (activeAbortController) {
      try {
        activeAbortController.abort();
      } catch {}
    }
    activeAbortController = new AbortController();
    return activeAbortController.signal;
  }

  function endCancelScope(signal) {
    if (activeAbortController && activeAbortController.signal === signal) {
      activeAbortController = null;
    }
  }

  function sleepAbortable(ms, signal) {
    if (cancelRequested || signal?.aborted) return Promise.reject(makeCancelledError());
    return new Promise((resolve, reject) => {
      const done = (fn) => {
        clearTimeout(timer);
        activeSleepWaiters = activeSleepWaiters.filter((w) => w !== onCancel);
        fn();
      };
      const onCancel = () => done(() => reject(makeCancelledError()));
      const timer = setTimeout(() => done(resolve), ms);
      activeSleepWaiters.push(onCancel);
    });
  }

  function cancel() {
    cancelRequested = true;
    if (activeAbortController) {
      try {
        activeAbortController.abort();
      } catch {}
      activeAbortController = null;
    }
    const waiters = activeSleepWaiters.splice(0);
    waiters.forEach((fn) => fn());
    return { cancelled: true };
  }

  function clearCancel() {
    cancelRequested = false;
    return { cleared: true };
  }

  function makeUuid() {
    if (crypto && crypto.randomUUID) return crypto.randomUUID();
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === "x" ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  function dataUrlToBlob(dataUrl, fallbackType) {
    const comma = dataUrl.indexOf(",");
    const header = comma >= 0 ? dataUrl.slice(0, comma) : "";
    const base64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
    const match = header.match(/data:([^;]+)/i);
    const mime = match ? match[1] : fallbackType || "image/jpeg";
    const binary = atob(base64);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  }

  function formatErrorValue(val) {
    if (val === null || val === undefined) return "";
    if (typeof val === "string") return val.trim();
    if (typeof val === "number" || typeof val === "boolean") return String(val);
    if (Array.isArray(val)) {
      const joined = val.map(formatErrorValue).filter(Boolean).join("; ");
      return joined.length > 220 ? `${joined.slice(0, 220)}…` : joined;
    }
    if (typeof val === "object") {
      const nested =
        val.message ||
        val.error ||
        val.detail ||
        val.reason ||
        val.description ||
        val.msg;
      if (nested && nested !== val) {
        const text = formatErrorValue(nested);
        if (text) return val.code && !text.includes(String(val.code)) ? `${text} (${val.code})` : text;
      }
      try {
        const json = JSON.stringify(val);
        return json.length > 220 ? `${json.slice(0, 220)}…` : json;
      } catch {
        return "Unknown error details";
      }
    }
    return String(val);
  }

  function classifyHttpError(status, bodyText) {
    let message = "";
    try {
      const parsed = JSON.parse(bodyText);
      message = formatErrorValue(
        parsed?.error ?? parsed?.message ?? parsed?.detail ?? parsed?.errors ?? parsed
      );
    } catch {
      message = (bodyText || "").slice(0, 220).trim();
    }

    if (status === 401 || (status === 403 && /auth|login|sign\s*in|session|expired|unauth/i.test(message))) {
      return {
        code: "AUTH",
        fatal: true,
        transient: false,
        message: message || "Session expired. Please sign back in on vibes.ai.",
      };
    }
    if (status === 429) {
      return {
        code: "RATE_LIMIT",
        fatal: false,
        transient: true,
        message: message || "Rate limit hit on vibes.ai (HTTP 429).",
      };
    }
    if (status >= 500 || status === 408) {
      return {
        code: "SERVER",
        fatal: false,
        transient: true,
        message: message || `Server error (HTTP ${status}).`,
      };
    }
    return {
      code: "HTTP",
      fatal: false,
      transient: false,
      message: message || `Request failed (HTTP ${status}).`,
    };
  }

  async function fetchJsonOrThrow(url, options, stepName, signal) {
    assertNotCancelled();
    let res;
    try {
      res = await fetch(url, { credentials: "include", ...options, signal: signal || options?.signal });
    } catch (err) {
      if (cancelRequested || err?.name === "AbortError") throw makeCancelledError();
      const error = new Error(`${stepName}: Network error (${err?.message || "offline"}).`);
      error.transient = true;
      error.code = "NETWORK";
      throw error;
    }

    const text = await res.text();
    if (!res.ok) {
      const info = classifyHttpError(res.status, text);
      const error = new Error(`${stepName}: ${info.message}`);
      error.code = info.code;
      error.fatal = info.fatal;
      error.transient = info.transient;
      error.status = res.status;
      throw error;
    }

    try {
      return text ? JSON.parse(text) : {};
    } catch {
      const error = new Error(`${stepName}: Unexpected non-JSON response.`);
      error.transient = true;
      error.code = "PARSE";
      throw error;
    }
  }

  // Step 1 + 2: Upload raw image and attach it to the project
  async function uploadAndAttach({ projectId, filename, dataUrl, mimeType }) {
    const signal = beginCancelScope();
    try {
      const blob = dataUrlToBlob(dataUrl, mimeType);
      const form = new FormData();
      form.append("file", blob, filename);
      form.append("filename", filename);

      const media = await fetchJsonOrThrow(
        "/api/upload-media",
        { method: "POST", body: form },
        "Upload media",
        signal
      );

      if (!media.mediaEntId || !media.cdnUrl || !media.uploadToken) {
        const err = new Error("Upload media: Missing required upload fields in response.");
        err.transient = true;
        throw err;
      }

      const attachPayload = {
        files: [
          {
            mediaEntId: media.mediaEntId,
            uploadToken: media.uploadToken,
            cdnUrl: media.cdnUrl,
            filename,
            dimensions: media.dimensions || { width: 720, height: 1280 },
            aspectRatio: media.aspectRatio || "9:16",
          },
        ],
      };

      const attached = await fetchJsonOrThrow(
        `/api/projects/${encodeURIComponent(projectId)}/upload`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(attachPayload),
        },
        "Attach to project",
        signal
      );

      const contentItemId = attached?.contentItems?.[0]?.id;
      if (!contentItemId) {
        const err = new Error("Attach to project: Missing contentItemId in response.");
        err.transient = true;
        throw err;
      }

      return {
        mediaEntId: String(media.mediaEntId),
        cdnUrl: media.cdnUrl,
        contentItemId: String(contentItemId),
      };
    } finally {
      endCancelScope(signal);
    }
  }

  // Step 3 + 4: Create batch placeholder and trigger 720p 9:16 video generation
  async function startGeneration({ projectId, prompt, uploaded }) {
    const signal = beginCancelScope();
    try {
      const batchId = `batch-${makeUuid()}`;
      const requestId = `www-${makeUuid()}`;
      const nowIso = new Date().toISOString();

      const baseConfig = {
        directGeneration: true,
        promptModel: "gemini-2.5-flash",
        aspectRatio: "9:16",
        imageModel: "midjen-base",
        videoModel: "midjen-short",
        resolution: "720p",
        batchVariation: true,
        sourceContentItemIds: [{ id: uploaded.contentItemId, source: "start_frame" }],
        directPromptImageHandle: {
          image_url: uploaded.cdnUrl,
          image_ent_id: uploaded.mediaEntId,
          source: "asset",
        },
      };

      const batchBody = {
        id: batchId,
        type: "videos",
        prompt,
        timestamp: nowIso,
        content: [0, 1, 2, 3].map((idx) => ({
          id: `${batchId}-content-${idx}`,
          type: "videos",
          isLoading: true,
        })),
        isComplete: false,
        config: baseConfig,
        promptModel: "gemini-2.5-flash",
        imageModel: "midjen-base",
        videoModel: "midjen-short",
        generationStartTime: nowIso,
        isDirectGeneration: true,
        projectId,
      };

      await fetchJsonOrThrow(
        "/api/generation-batches",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(batchBody),
        },
        "Create batch",
        signal
      );

      const genBody = {
        inputs: [0, 1, 2, 3].map(() => ({
          type: "image",
          imageUrl: uploaded.cdnUrl,
          imageEntId: uploaded.mediaEntId,
          prompt,
          originalPrompt: prompt,
          config: baseConfig,
        })),
        // vibes.ai sends "t2v" here even for start_frame image-to-video
        config: { ...baseConfig, generationType: "t2v" },
        batchId,
        mg_request_id: requestId,
        projectId,
      };

      const genRes = await fetchJsonOrThrow(
        "/api/generate/videos",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(genBody),
        },
        "Generate video",
        signal
      );

      if (genRes?.success === false) {
        const msg = formatErrorValue(genRes.error) || "Video generation request rejected.";
        const err = new Error(msg);
        err.code = /rate|limit|quota|credit/i.test(msg) ? "RATE_LIMIT" : "GENERATION";
        err.fatal = false;
        err.transient = /rate|busy|try again/i.test(msg);
        throw err;
      }

      return {
        batchId: genRes.batchId || batchId,
        requestId,
        videoGenEntIds: Array.isArray(genRes.videoGenEntIds) ? genRes.videoGenEntIds : [],
      };
    } finally {
      endCancelScope(signal);
    }
  }

  async function fetchBatchFromProject(projectId, batchId, signal) {
    const data = await fetchJsonOrThrow(
      `/api/projects/${encodeURIComponent(projectId)}/batches?limit=15&offset=0`,
      { method: "GET" },
      "Fetch batches",
      signal
    );
    const list = Array.isArray(data?.batches) ? data.batches : [];
    return list.find((b) => b.id === batchId) || null;
  }

  async function persistBatchCompletion(batchId, items, uploaded, requestId) {
    if (!Array.isArray(items) || items.length === 0) return;
    const content = items.slice(0, 4).map((item, idx) => {
      const matchStable =
        typeof item.id === "string"
          ? item.id.match(/^(batch-[a-f0-9-]+-content-\d+)/i)
          : null;
      const stableId =
        item.contentItemId ||
        (matchStable ? matchStable[1] : `${batchId}-content-${idx}`);
      const videoGenEntId =
        item.videoGenEntId || item.mediaEntId || item.data?.videoGenEntId || null;
      return {
        id: stableId,
        type: "videos",
        isLoading: false,
        videoUrl: item.videoUrl || null,
        videoHandle: null,
        imageUrl: item.imageUrl || uploaded.cdnUrl,
        imageHandle: null,
        data: JSON.stringify({
          videoGenEntId,
          requestId,
          imageEntId: uploaded.mediaEntId,
        }),
        error: item.error || null,
      };
    });

    try {
      await fetch("/api/generation-batches", {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: batchId,
          content,
          isComplete: true,
          generationEndTime: new Date().toISOString(),
        }),
      });
    } catch {
      // Non-fatal: authoritative state comes from GET /api/projects/{id}/batches
    }
  }

  function extractClipOne(batch, batchId) {
    const items = Array.isArray(batch?.content) ? batch.content : [];
    if (items.length === 0) return null;

    const clip0 =
      items.find((c) => c.orderIndex === 0) ||
      items.find((c) => typeof c.contentItemId === "string" && c.contentItemId.endsWith("-content-0")) ||
      items.find((c) => typeof c.id === "string" && c.id.endsWith("-content-0")) ||
      items[0];

    if (!clip0) return null;

    const contentItemId = clip0.contentItemId || `${batchId}-content-0`;
    return {
      contentItemId,
      videoUrl: clip0.videoUrl || null,
      error: clip0.error || null,
      isLoading: Boolean(clip0.isLoading),
    };
  }

  // Step 5 + 6: Listen to SSE stream defensively, falling back to /api/sync + /batches
  async function waitForCompletion({ projectId, batchId, requestId, uploaded, timeoutMs = 240000 }) {
    const cancelSignal = beginCancelScope();
    const deadline = Date.now() + timeoutMs;
    let sseCompletedItems = null;
    let sseSawError = null;

    // Attempt SSE stream first (bounded to 120s so we always verify via /batches)
    const sseController = new AbortController();
    const onGlobalAbort = () => sseController.abort();
    cancelSignal.addEventListener("abort", onGlobalAbort, { once: true });
    const sseTimer = setTimeout(() => sseController.abort(), Math.min(120000, timeoutMs));

    try {
      try {
        const res = await fetch(`/api/generation-batches/${encodeURIComponent(batchId)}/stream`, {
          method: "GET",
          credentials: "include",
          headers: { Accept: "text/event-stream" },
          signal: sseController.signal,
        });

        if (res.ok && res.body) {
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = "";

          while (Date.now() < deadline) {
            assertNotCancelled();
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split(/\r?\n/);
            buffer = lines.pop() || "";

            for (const line of lines) {
              if (!line.startsWith("data:")) continue;
              const raw = line.slice(5).trim();
              if (!raw || raw === "[DONE]") continue;
              try {
                const payload = JSON.parse(raw);
                if (payload?.error) {
                  sseSawError = formatErrorValue(payload.error);
                }
                const items =
                  payload?.content || payload?.items || payload?.batch?.content || null;
                if (Array.isArray(items) && items.some((i) => i && i.videoUrl && !i.isLoading)) {
                  sseCompletedItems = items;
                }
                if (
                  payload?.isComplete === true ||
                  payload?.done === true ||
                  payload?.status === "complete" ||
                  payload?.status === "completed" ||
                  payload?.type === "complete"
                ) {
                  if (Array.isArray(items) && items.length > 0) {
                    sseCompletedItems = items;
                  }
                  break;
                }
              } catch {
                // Ignore non-JSON heartbeat lines
              }
            }
            if (sseCompletedItems && sseCompletedItems.some((i) => i.videoUrl)) break;
          }
        }
      } catch (err) {
        if (cancelRequested || err?.code === "CANCELLED") throw makeCancelledError();
        // SSE disconnected or aborted — authoritative polling below handles recovery
      } finally {
        clearTimeout(sseTimer);
        cancelSignal.removeEventListener("abort", onGlobalAbort);
      }

      assertNotCancelled();

      if (sseCompletedItems && sseCompletedItems.some((i) => i && i.videoUrl)) {
        await persistBatchCompletion(batchId, sseCompletedItems, uploaded, requestId);
      }

      // Authoritative check + polling fallback via /api/sync and /api/projects/{id}/batches
      let lastUpdatedAt = null;
      while (Date.now() < deadline) {
        assertNotCancelled();
        try {
          // Lightweight sync check first
          try {
            const syncRes = await fetch(
              `/api/sync?entityType=project&entityId=${encodeURIComponent(projectId)}`,
              { credentials: "include", signal: cancelSignal }
            );
            if (syncRes.ok) {
              const syncData = await syncRes.json();
              lastUpdatedAt = syncData?.updatedAt || lastUpdatedAt;
            }
          } catch (syncErr) {
            if (cancelRequested || syncErr?.name === "AbortError") throw makeCancelledError();
            // Proceed directly to /batches
          }

          const batch = await fetchBatchFromProject(projectId, batchId, cancelSignal);
          if (batch) {
            if (batch.hasError || batch.error) {
              const msg = formatErrorValue(batch.error) || "Video generation failed on vibes.ai.";
              const err = new Error(msg);
              err.code = /rate|limit|quota|daily/i.test(msg) ? "RATE_LIMIT" : "GENERATION";
              err.fatal = false;
              err.fromBatch = true;
              throw err;
            }

            const clip1 = extractClipOne(batch, batchId);
            if (batch.isComplete && clip1) {
              if (clip1.error && !clip1.videoUrl) {
                const err = new Error(`Clip #1 failed: ${formatErrorValue(clip1.error)}`);
                err.code = "GENERATION";
                throw err;
              }
              if (clip1.videoUrl) {
                return {
                  batchId,
                  contentItemId: clip1.contentItemId,
                  primaryDownloadUrl: `https://vibes.ai/api/download/video?id=${encodeURIComponent(
                    clip1.contentItemId
                  )}`,
                  fallbackVideoUrl: clip1.videoUrl,
                };
              }
            }

            // Some batches finish individual clips before top-level flag flips
            if (clip1 && !clip1.isLoading && clip1.videoUrl) {
              return {
                batchId,
                contentItemId: clip1.contentItemId,
                primaryDownloadUrl: `https://vibes.ai/api/download/video?id=${encodeURIComponent(
                  clip1.contentItemId
                )}`,
                fallbackVideoUrl: clip1.videoUrl,
              };
            }
          }
        } catch (err) {
          if (cancelRequested || err?.code === "CANCELLED" || err?.name === "AbortError") {
            throw makeCancelledError();
          }
          if (err.code === "GENERATION" || err.fromBatch || err.fatal) throw err;
        }

        await sleepAbortable(3500, cancelSignal);
      }

      // If SSE already delivered clip #1 videoUrl even though /batches timed out
      if (sseCompletedItems && sseCompletedItems[0]?.videoUrl) {
        const contentItemId = `${batchId}-content-0`;
        return {
          batchId,
          contentItemId,
          primaryDownloadUrl: `https://vibes.ai/api/download/video?id=${encodeURIComponent(
            contentItemId
          )}`,
          fallbackVideoUrl: sseCompletedItems[0].videoUrl,
        };
      }

      const err = new Error(sseSawError || "Timed out waiting for vibes.ai to finish generating.");
      err.code = "TIMEOUT";
      throw err;
    } finally {
      endCancelScope(cancelSignal);
    }
  }

  window.__vibesBatchRunnerVersion = RUNNER_VERSION;
  window.__vibesBatchRunner = {
    uploadAndAttach,
    startGeneration,
    waitForCompletion,
    cancel,
    clearCancel,
    getProjectInfo() {
      const match = location.pathname.match(/\/projects\/([^/?#]+)/);
      return {
        onVibes: location.hostname === "vibes.ai" || location.hostname.endsWith(".vibes.ai"),
        projectId: match ? match[1] : null,
        url: location.href,
      };
    },
  };
})();
