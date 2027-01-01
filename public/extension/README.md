# Vibes Batch — Chrome Extension (Manifest V3)

Hands-free sequential **720p · 9:16** image-to-video automation for `https://vibes.ai/`.

## Features
- **Batch upload images** (multi-select or drag-and-drop) with Natural, A–Z, and Z–A sorting, manual drag-to-reorder, and one-click remove.
- **Batch add prompts** via paste box or `.txt` file import (line-by-line or blank-line split).
- **Reactive validation** before Start is enabled (checks active `vibes.ai/projects/...` tab, image-to-prompt count parity, and empty prompts).
- **Fixed scene numbering**: Pair #2 failing skips `2.mp4` and Pair #3 still saves as `3.mp4`. Supports custom prefix, postfix, and download subfolder.
- **Clip #1 only** at **720p · 9:16**, processed strictly sequentially with editable delay between prompts (default `15s`).
- **Auto-retry policy**: `1` automatic retry for transient upload/network/download glitches; `0` (default) or `1` toggle for failed video generations.
- **Full live controls**: Pause / Resume / Stop, total elapsed run timer, per-row live/final duration timer, visible error reason, per-row **Retry**, and **Retry Failed**.

## Install Unpacked in Chrome
1. Unzip this folder somewhere permanent (do not delete it after loading).
2. Open `chrome://extensions/` in Chrome.
3. Enable **Developer mode** (top right).
4. Click **Load unpacked** and select this folder (containing `manifest.json`).
5. Pin **Vibes Batch** in the toolbar, open a project at `https://vibes.ai/projects/...`, and click the extension icon to open the Side Panel.

## Verified `vibes.ai` Flow
1. `POST /api/upload-media`
2. `POST /api/projects/{projectId}/upload`
3. `POST /api/generation-batches` (`resolution: "720p"`, `aspectRatio: "9:16"`)
4. `POST /api/generate/videos` (`generationType: "t2v"`, `resolution: "720p"`, `aspectRatio: "9:16"`)
5. `GET /api/generation-batches/{batchId}/stream` (SSE primary) with `GET /api/sync` + `GET /api/projects/{projectId}/batches` fallback
6. `PUT /api/generation-batches` (persists completion back to project)
7. `GET /api/download/video?id={contentItemId}` (Clip #1 primary, raw `videoUrl` fallback)

## Author

Built by **[Muhammad Tabish (AlphaTab435)](https://muhammadtabish.vercel.app/)** — free & open-source tool. Open for DevOps, backend & automation work.

- **GitHub:** https://github.com/AlphaTab435/vibes-ai-automation
- **Feedback / Issues:** https://github.com/AlphaTab435/vibes-ai-automation/issues
- **LinkedIn:** https://www.linkedin.com/in/muhammad-tabish-248535212/
- **Portfolio:** https://muhammadtabish.vercel.app/

