# Vibes Batch

A lightweight Chrome extension (Manifest V3) that automates sequential **720p · 9:16** image-to-video generation and downloading on `https://vibes.ai/`.

> **Live Preview & ZIP Download:** https://alphatab435.github.io/vibes-ai-automation/

> **Folder to load in Chrome:** `public/extension/`

---

## Installation Guide

1. Clone or download this repository as a ZIP and extract it to a permanent folder.
2. Open `chrome://extensions/` in Chrome (also works in Edge and Brave).
3. Turn on **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select **`public/extension/`** (the folder containing `manifest.json`).
5. Click the puzzle icon in your toolbar and pin **Vibes Batch**.

---

## User Guide

### 1. Open a project
Sign in to `https://vibes.ai/` and open a project (`https://vibes.ai/projects/...`). Click the **Vibes Batch** toolbar icon to open the Side Panel. The top-right status displays `Project <id>…` in green once detected.

### 2. Add your images
- Drag and drop all scene images into the **Images** box, or click it to multi-select (`JPG`, `PNG`, `WebP`).
- Images sort **naturally** on import (`scene_1`, `scene_2` … `scene_10`).
- Use **Natural / A–Z / Z–A** to re-sort, drag any row's number (`01`, `02`, …) to reorder manually, or click **Remove** to exclude non-scene files (like reference sheets).

### 3. Add your prompts
- Paste all motion prompts into the **Prompts** box, or click **Import .txt**.
- Choose the separator:
  - **1 per line:** Each non-empty line pairs with one image.
  - **Blank line:** Each paragraph separated by a blank line pairs with one image.
- Prompts pair 1-to-1 with images from top to bottom. **Start Batch** stays disabled until the image and prompt counts match and no prompt is empty.

### 4. Configure Output & Timing
Output is fixed to **720p · 9:16 · Clip #1 only**, run **1 video at a time**. All settings save automatically:

| Option | Default | Description |
| :--- | :--- | :--- |
| **Prefix** | *(empty)* | Text added before the scene number (e.g. `scene_` → `scene_1.mp4`). |
| **Postfix** | *(empty)* | Text added after the scene number (e.g. `_v1` → `scene_1_v1.mp4`). |
| **Start #** | `1` | Starting number for output filenames (e.g. set to `4` for scenes 4–10 → `scene_4.mp4` … `scene_10.mp4`). |
| **Subfolder** | *(empty)* | Optional subfolder inside Chrome's Downloads folder (e.g. `my-video/scene_1.mp4`). |
| **Delay (s)** | `15` | Seconds to wait after one item finishes before starting the next. |
| **Retry failed gen** | `0× (Manual)` | `0×`: mark failed right away for manual retry. `1× Auto`: retry a failed generation once automatically. *(Transient upload, network, and download errors always retry once automatically.)* |

**Fixed scene numbering:** Filenames are locked to each pair's original slot. If pair `#1` succeeds (`scene_1.mp4`) and pair `#2` fails, pair `#2` is skipped and pair `#3` still saves as `scene_3.mp4`—never `scene_2.mp4`. Retrying pair `#2` later saves `scene_2.mp4`.

### 5. Run and monitor the queue
- Click **Start Batch**. You can safely switch to other tabs while it runs—just keep the `vibes.ai` tab and the Side Panel open until the queue finishes.
- Use **Pause / Resume** to temporarily halt, or **Stop** to end the run cleanly.
- The **total timer** tracks the full run time; each row shows its own **live timer** while active and freezes at the final duration when **Done** or **Failed**.
- Failed rows display the error reason with a **Retry** button. When paused or finished, **Retry Failed (N)** re-runs only failed pairs using their original scene numbers.
- Click **Reset** (twice to confirm) to clear loaded images, prompts, queue state, timers, and all saved settings from extension storage.
- If your session expires (`401`/`403`) or a rate/daily limit is hit (`429`), the queue stops automatically.

---

## Privacy & Security

- No API keys, passwords, cookies, or personal tokens are requested, stored, or hardcoded.
- All `vibes.ai` requests run same-origin inside your open tab using your existing Chrome session cookies (`credentials: "include"`).
- No analytics or external servers—the extension only talks to `https://vibes.ai/*` and `https://*.fbcdn.net/*`.

---

## Author

Built by **[Muhammad Tabish (AlphaTab435)](https://muhammadtabish.vercel.app/)** — free & open-source tool. Open for DevOps, backend & automation work.

- **GitHub:** https://github.com/AlphaTab435/vibes-ai-automation
- **Feedback / Issues:** https://github.com/AlphaTab435/vibes-ai-automation/issues
- **LinkedIn:** https://www.linkedin.com/in/muhammad-tabish-248535212/
- **Portfolio:** https://muhammadtabish.vercel.app/

