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
  if (window.__vibesBatchRunner) return;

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

  function classifyHttpError(status, bodyText) {
    let message = "";
    try {
      const parsed = JSON.parse(bodyText);
      message = parsed.error || parsed.message || parsed.detail || "";
    } catch {
      message = (bodyText || "").slice(0, 180).trim();
    }

    if (status === 401 || status === 403) {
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
        fatal: true,
        transient: false,
        message: message || "Rate limit or daily cap reached on vibes.ai.",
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

  async function fetchJsonOrThrow(url, options, stepName) {
    let res;
    try {
      res = await fetch(url, { credentials: "include", ...options });
    } catch (err) {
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
    const blob = dataUrlToBlob(dataUrl, mimeType);
    const form = new FormData();
    form.append("file", blob, filename);
    form.append("filename", filename);

    const media = await fetchJsonOrThrow(
      "/api/upload-media",
      { method: "POST", body: form },
      "Upload media"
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
      "Attach to project"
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
  }

  // Step 3 + 4: Create batch placeholder and trigger 720p 9:16 video generation
  async function startGeneration({ projectId, prompt, uploaded }) {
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
      "Create batch"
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
      "Generate video"
    );

    if (genRes?.success === false) {
      const err = new Error(genRes.error || "Video generation request rejected.");
      err.code = "GENERATION";
      err.fatal = /limit|quota|credit/i.test(String(genRes.error || ""));
      throw err;
    }

    return {
      batchId: genRes.batchId || batchId,
      requestId,
      videoGenEntIds: Array.isArray(genRes.videoGenEntIds) ? genRes.videoGenEntIds : [],
    };
  }

  async function fetchBatchFromProject(projectId, batchId) {
    const data = await fetchJsonOrThrow(
      `/api/projects/${encodeURIComponent(projectId)}/batches?limit=15&offset=0`,
      { method: "GET" },
      "Fetch batches"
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
    const deadline = Date.now() + timeoutMs;
    let sseCompletedItems = null;
    let sseSawError = null;

    // Attempt SSE stream first (bounded to 120s so we always verify via /batches)
    const sseController = new AbortController();
    const sseTimer = setTimeout(() => sseController.abort(), Math.min(120000, timeoutMs));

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
                sseSawError = String(payload.error);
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
    } catch {
      // SSE disconnected or aborted — authoritative polling below handles recovery
    } finally {
      clearTimeout(sseTimer);
    }

    if (sseCompletedItems && sseCompletedItems.some((i) => i && i.videoUrl)) {
      await persistBatchCompletion(batchId, sseCompletedItems, uploaded, requestId);
    }

    // Authoritative check + polling fallback via /api/sync and /api/projects/{id}/batches
    let lastUpdatedAt = null;
    while (Date.now() < deadline) {
      try {
        // Lightweight sync check first
        try {
          const syncRes = await fetch(
            `/api/sync?entityType=project&entityId=${encodeURIComponent(projectId)}`,
            { credentials: "include" }
          );
          if (syncRes.ok) {
            const syncData = await syncRes.json();
            lastUpdatedAt = syncData?.updatedAt || lastUpdatedAt;
          }
        } catch {
          // Proceed directly to /batches
        }

        const batch = await fetchBatchFromProject(projectId, batchId);
        if (batch) {
          if (batch.hasError || batch.error) {
            const err = new Error(String(batch.error || "Video generation failed on vibes.ai."));
            err.code = "GENERATION";
            err.fatal = /limit|quota|daily/i.test(err.message);
            throw err;
          }

          const clip1 = extractClipOne(batch, batchId);
          if (batch.isComplete && clip1) {
            if (clip1.error && !clip1.videoUrl) {
              const err = new Error(`Clip #1 failed: ${clip1.error}`);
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
        if (err.code === "GENERATION" || err.fatal) throw err;
      }

      await new Promise((r) => setTimeout(r, 3500));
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
  }

  window.__vibesBatchRunner = {
    uploadAndAttach,
    startGeneration,
    waitForCompletion,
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
