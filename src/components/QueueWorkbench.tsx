import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  GripVertical,
  Pause,
  Play,
  RotateCcw,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import type { BatchImage, BatchSettings, QueueRow, RowStatus, SortMode, SplitMode } from '../types';
import { OverviewFaqSection } from './OverviewFaqSection';
import {
  buildFilename,
  formatDuration,
  naturalCollator,
  parsePrompts,
  SAMPLE_IMAGES,
  SAMPLE_PROMPTS,
} from '../utils';

interface QueueWorkbenchProps {
  onDownloadZip: () => void;
}

const DEFAULT_SETTINGS: BatchSettings = {
  prefix: 'scene_',
  postfix: '',
  startNumber: 1,
  subfolder: '',
  delaySeconds: 15,
  autoRetryGen: 0,
  splitMode: 'line',
};

export function QueueWorkbench({ onDownloadZip }: QueueWorkbenchProps) {
  const [images, setImages] = useState<BatchImage[]>(() => SAMPLE_IMAGES.slice(0, 4));
  const [promptsRaw, setPromptsRaw] = useState<string>(SAMPLE_PROMPTS);
  const [settings, setSettings] = useState<BatchSettings>(DEFAULT_SETTINGS);
  const [simulateFailTwo, setSimulateFailTwo] = useState<boolean>(true);
  const [dragOverZone, setDragOverZone] = useState(false);
  const [dragFromIdx, setDragFromIdx] = useState<number | null>(null);

  const [runStatus, setRunStatus] = useState<'idle' | 'running' | 'paused' | 'completed'>('idle');
  const [runItems, setRunItems] = useState<QueueRow[]>([]);
  const [delayRemaining, setDelayRemaining] = useState(0);
  const [tickNow, setTickNow] = useState(Date.now());
  const [runStartedAt, setRunStartedAt] = useState<number | null>(null);
  const [runElapsedMs, setRunElapsedMs] = useState(0);
  const [resetArmed, setResetArmed] = useState(false);

  const stopRef = useRef(false);
  const pausedRef = useRef(false);
  const pausedAtRef = useRef<number | null>(null);
  const pausedAccumRef = useRef(0);
  const pauseResolversRef = useRef<Array<() => void>>([]);
  const resetTimerRef = useRef<number | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const promptFileRef = useRef<HTMLInputElement>(null);

  const isLocked = runStatus === 'running' || runStatus === 'paused';

  const prompts = useMemo(
    () => parsePrompts(promptsRaw, settings.splitMode),
    [promptsRaw, settings.splitMode]
  );

  const draftPairs = useMemo<QueueRow[]>(() => {
    const maxLen = Math.max(images.length, prompts.length);
    return Array.from({ length: maxLen }, (_, idx) => ({
      sceneNumber: settings.startNumber + idx,
      image: images[idx] || null,
      prompt: prompts[idx] || '',
      status: 'waiting',
      error: '',
      startedAt: null,
      endedAt: null,
    }));
  }, [images, prompts, settings.startNumber]);

  const activeRows = isLocked || runItems.length > 0 ? runItems : draftPairs;

  const validationErrors = useMemo(() => {
    const errs: string[] = [];
    if (images.length === 0 && prompts.length === 0) {
      errs.push('Add at least one image and a matching prompt.');
      return errs;
    }
    if (images.length === 0) errs.push('Add images (one image per prompt is mandatory).');
    if (prompts.length === 0) errs.push('Paste or import at least one prompt.');
    if (images.length > 0 && prompts.length > 0 && images.length !== prompts.length) {
      errs.push(
        `Count mismatch: ${images.length} image(s) paired with ${prompts.length} prompt(s). Remove extra items or add missing ones before starting.`
      );
    }
    if (settings.delaySeconds < 0 || !Number.isFinite(settings.delaySeconds)) {
      errs.push('Delay must be 0 seconds or greater.');
    }
    return errs;
  }, [images.length, prompts.length, settings.delaySeconds]);

  useEffect(() => {
    if (runStatus !== 'running') return;
    const id = setInterval(() => setTickNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [runStatus]);

  useEffect(() => {
    return () => {
      stopRef.current = true;
      pauseResolversRef.current.splice(0).forEach((fn) => fn());
      if (resetTimerRef.current) window.clearTimeout(resetTimerRef.current);
    };
  }, []);

  const totalTimerMs = useMemo(() => {
    if (!runStartedAt) return runElapsedMs;
    if (runStatus === 'paused' && pausedAtRef.current) {
      return pausedAtRef.current - runStartedAt - pausedAccumRef.current;
    }
    if (runStatus === 'completed' || runStatus === 'idle') {
      return runElapsedMs;
    }
    return tickNow - runStartedAt - pausedAccumRef.current;
  }, [runStartedAt, runStatus, runElapsedMs, tickNow]);

  const summary = useMemo(() => {
    const done = activeRows.filter((r) => r.status === 'done').length;
    const active = activeRows.filter((r) =>
      ['uploading', 'generating', 'downloading', 'delay'].includes(r.status)
    ).length;
    const failed = activeRows.filter((r) => r.status === 'failed').length;
    const waiting = activeRows.filter((r) => r.status === 'waiting').length;
    return { done, active, failed, waiting };
  }, [activeRows]);

  const addFiles = (files: FileList | null) => {
    if (!files || isLocked) return;
    const valid = Array.from(files).filter(
      (f) => /^image\/(jpeg|png|webp)$/i.test(f.type) || /\.(jpe?g|png|webp)$/i.test(f.name)
    );
    if (valid.length === 0) return;

    const added: BatchImage[] = valid.map((f) => ({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: f.name,
      url: URL.createObjectURL(f),
      sizeBytes: f.size,
    }));

    setImages((prev) =>
      [...prev, ...added].sort((a, b) => naturalCollator.compare(a.name, b.name))
    );
    setRunItems([]);
    setRunStatus('idle');
  };

  const applySort = (mode: SortMode) => {
    if (isLocked) return;
    setImages((prev) => {
      const next = [...prev];
      if (mode === 'natural') next.sort((a, b) => naturalCollator.compare(a.name, b.name));
      if (mode === 'az') next.sort((a, b) => a.name.localeCompare(b.name));
      if (mode === 'za') next.sort((a, b) => b.name.localeCompare(a.name));
      return next;
    });
    setRunItems([]);
  };

  const removeImage = (id: string) => {
    if (isLocked) return;
    setImages((prev) => {
      const target = prev.find((x) => x.id === id);
      if (target && !target.isSample) URL.revokeObjectURL(target.url);
      return prev.filter((x) => x.id !== id);
    });
    setRunItems([]);
  };

  const loadSampleWithRefSheet = () => {
    if (isLocked) return;
    setImages(SAMPLE_IMAGES);
    setPromptsRaw(SAMPLE_PROMPTS);
    setRunItems([]);
    setRunStatus('idle');
    setSimulateFailTwo(true);
  };

  const waitIfPaused = async () => {
    while (pausedRef.current && !stopRef.current) {
      await new Promise<void>((resolve) => {
        pauseResolversRef.current.push(resolve);
      });
    }
  };

  const sleepStep = async (ms: number) => {
    const slice = 100;
    let remaining = ms;
    while (remaining > 0 && !stopRef.current) {
      await waitIfPaused();
      if (stopRef.current) return;
      const step = Math.min(slice, remaining);
      await new Promise((r) => setTimeout(r, step));
      remaining -= step;
    }
  };

  const runDrySimulation = async (onlyIndices: number[] | null) => {
    stopRef.current = false;
    pausedRef.current = false;
    pausedAtRef.current = null;
    pausedAccumRef.current = 0;

    const baseRows: QueueRow[] = onlyIndices
      ? runItems.map((r) => ({ ...r }))
      : draftPairs.map((r) => ({ ...r, status: 'waiting', error: '', startedAt: null, endedAt: null }));

    const targets = onlyIndices ?? baseRows.map((_, i) => i);
    if (targets.length === 0) return;

    const startTs = Date.now();
    setRunItems(baseRows);
    setRunStartedAt(startTs);
    setRunElapsedMs(0);
    setTickNow(startTs);
    setRunStatus('running');

    const updateRow = (idx: number, patch: Partial<QueueRow>) => {
      setRunItems((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
    };

    for (let pos = 0; pos < targets.length; pos++) {
      const idx = targets[pos];
      if (stopRef.current) break;
      await waitIfPaused();
      if (stopRef.current) break;

      const row = baseRows[idx];
      const shouldFail =
        !onlyIndices && simulateFailTwo && idx === 1 && settings.autoRetryGen === 0;

      updateRow(idx, { status: 'uploading', error: '', startedAt: Date.now(), endedAt: null });
      await sleepStep(750);
      if (stopRef.current) break;

      updateRow(idx, { status: 'generating' });
      await sleepStep(1400);
      if (stopRef.current) break;

      if (shouldFail) {
        updateRow(idx, {
          status: 'failed',
          endedAt: Date.now(),
          error: `Simulated generation failure. ${buildFilename(row.sceneNumber, settings)} skipped.`,
        });
      } else {
        updateRow(idx, { status: 'downloading' });
        await sleepStep(650);
        if (stopRef.current) break;

        updateRow(idx, {
          status: 'done',
          endedAt: Date.now(),
          error: '',
        });
      }

      // Brief simulated delay countdown between prompts so dry run stays snappy
      if (pos < targets.length - 1 && settings.delaySeconds > 0 && !stopRef.current) {
        const nextIdx = targets[pos + 1];
        const previewDelaySec = Math.min(3, Math.ceil(settings.delaySeconds));
        updateRow(nextIdx, { status: 'delay' });
        for (let s = previewDelaySec; s > 0 && !stopRef.current; s--) {
          await waitIfPaused();
          setDelayRemaining(s);
          await sleepStep(700);
        }
        setDelayRemaining(0);
        if (!stopRef.current) updateRow(nextIdx, { status: 'waiting' });
      }
    }

    setRunElapsedMs(Date.now() - startTs - pausedAccumRef.current);
    setDelayRemaining(0);
    setRunStatus('completed');
  };

  const togglePause = () => {
    if (runStatus === 'running') {
      pausedRef.current = true;
      pausedAtRef.current = Date.now();
      setRunStatus('paused');
    } else if (runStatus === 'paused') {
      pausedRef.current = false;
      if (pausedAtRef.current) {
        pausedAccumRef.current += Date.now() - pausedAtRef.current;
        pausedAtRef.current = null;
      }
      setRunStatus('running');
      pauseResolversRef.current.splice(0).forEach((fn) => fn());
    }
  };

  const handleStop = () => {
    stopRef.current = true;
    pausedRef.current = false;
    pauseResolversRef.current.splice(0).forEach((fn) => fn());
  };

  const handleRetryFailed = () => {
    const failedIndices = runItems
      .map((item, idx) => (item.status === 'failed' ? idx : -1))
      .filter((idx) => idx >= 0);
    if (failedIndices.length > 0) runDrySimulation(failedIndices);
  };

  const handleImportPromptsFile = async (file: File | undefined) => {
    if (!file || isLocked) return;
    const text = await file.text();
    setPromptsRaw(text);
    setRunItems([]);
  };

  const renderStatus = (status: RowStatus) => {
    const labelMap: Record<RowStatus, string> = {
      waiting: 'Waiting',
      uploading: 'Uploading',
      generating: 'Generating',
      downloading: 'Downloading',
      delay: `Wait ${delayRemaining}s`,
      done: 'Done',
      failed: 'Failed',
    };
    const colorMap: Record<RowStatus, string> = {
      waiting: 'text-slate-500',
      uploading: 'text-blue-600',
      generating: 'text-blue-600',
      downloading: 'text-blue-600',
      delay: 'text-amber-700',
      done: 'text-emerald-700',
      failed: 'text-red-700',
    };
    return (
      <span className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${colorMap[status]}`}>
        {status === 'done' && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
        {status === 'failed' && <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
        <span>{labelMap[status]}</span>
      </span>
    );
  };

  return (
    <div className="mx-auto max-w-[1280px] px-6 py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 text-balance">
            Batch Queue Workbench
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Test your pairing, sorting, naming rules, and fixed scene numbering here — then grab the unpacked Chrome extension ZIP for live runs on vibes.ai.
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs text-slate-500 shrink-0">
          <span>720p</span>
          <span aria-hidden="true">·</span>
          <span>9:16</span>
          <span aria-hidden="true">·</span>
          <span>Clip #1 only</span>
          <span aria-hidden="true">·</span>
          <span>1 at a time</span>
        </div>
      </div>

      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-blue-200 border-l-4 border-l-blue-600 bg-white px-5 py-3.5">
        <div>
          <div className="text-sm font-bold text-slate-900">
            Built by{' '}
            <a
              href="https://muhammadtabish.vercel.app/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-blue-600 hover:underline"
            >
              Muhammad Tabish (AlphaTab435)
            </a>
          </div>
          <p className="mt-0.5 text-xs text-slate-600">
            Free &amp; open-source tool. Open for DevOps, backend &amp; automation work — star the repo or send feature requests.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="https://github.com/AlphaTab435/vibes-ai-automation"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap"
          >
            Star on GitHub
          </a>
          <a
            href="https://www.linkedin.com/in/muhammad-tabish-248535212/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center rounded-md border border-blue-600 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100 whitespace-nowrap"
          >
            Hire / LinkedIn
          </a>
          <a
            href="https://muhammadtabish.vercel.app/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
          >
            Portfolio
          </a>
          <a
            href="https://github.com/AlphaTab435/vibes-ai-automation/issues"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
          >
            Feedback / Issues
          </a>
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[360px_1fr]">
        {/* Left column: Batch Inputs & Output Settings */}
        <div className="space-y-5">
          <section className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold text-slate-900">Images</h2>
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <button
                  type="button"
                  onClick={() => applySort('natural')}
                  className="hover:text-slate-900 cursor-pointer whitespace-nowrap"
                >
                  Natural
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => applySort('az')}
                  className="hover:text-slate-900 cursor-pointer whitespace-nowrap"
                >
                  A–Z
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => applySort('za')}
                  className="hover:text-slate-900 cursor-pointer whitespace-nowrap"
                >
                  Z–A
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => {
                    if (isLocked) return;
                    images.forEach((i) => !i.isSample && URL.revokeObjectURL(i.url));
                    setImages([]);
                    setRunItems([]);
                    setRunStatus('idle');
                  }}
                  className="hover:text-red-700 cursor-pointer whitespace-nowrap"
                >
                  Clear
                </button>
              </div>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverZone(true);
              }}
              onDragLeave={() => setDragOverZone(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOverZone(false);
                addFiles(e.dataTransfer.files);
              }}
              onClick={() => !isLocked && imageInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if ((e.key === 'Enter' || e.key === ' ') && !isLocked) {
                  e.preventDefault();
                  imageInputRef.current?.click();
                }
              }}
              className={`flex cursor-pointer flex-col items-center justify-center rounded-md border border-dashed px-4 py-5 text-center transition-colors ${
                dragOverZone
                  ? 'border-blue-600 bg-blue-50'
                  : 'border-slate-300 bg-slate-50 hover:border-slate-400'
              }`}
            >
              <Upload className="mb-1.5 h-4 w-4 text-slate-400" aria-hidden="true" />
              <span className="text-xs font-semibold text-slate-800">
                Drop images or click to select
              </span>
              <span className="mt-0.5 text-xs text-slate-500 tabular-nums">
                {images.length} selected · JPG, PNG, WebP
              </span>
              <input
                ref={imageInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                className="hidden"
                onChange={(e) => {
                  addFiles(e.target.files);
                  e.target.value = '';
                }}
              />
            </div>

            <div className="mt-2.5 flex justify-end">
              <button
                type="button"
                onClick={loadSampleWithRefSheet}
                disabled={isLocked}
                className="text-xs font-medium text-blue-600 hover:underline disabled:opacity-50 cursor-pointer"
              >
                Load sample with extra reference sheet
              </button>
            </div>
          </section>

          <section className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold text-slate-900">Prompts</h2>
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <select
                  value={settings.splitMode}
                  onChange={(e) => {
                    setSettings((s) => ({ ...s, splitMode: e.target.value as SplitMode }));
                    setRunItems([]);
                  }}
                  disabled={isLocked}
                  aria-label="Prompt separator"
                  className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-xs text-slate-700"
                >
                  <option value="line">1 per line</option>
                  <option value="blank">Blank line</option>
                </select>
                <button
                  type="button"
                  onClick={() => !isLocked && promptFileRef.current?.click()}
                  className="hover:text-slate-900 cursor-pointer whitespace-nowrap"
                >
                  Import .txt
                </button>
                <input
                  ref={promptFileRef}
                  type="file"
                  accept=".txt,text/plain"
                  className="hidden"
                  onChange={(e) => {
                    handleImportPromptsFile(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => {
                    if (isLocked) return;
                    setPromptsRaw('');
                    setRunItems([]);
                  }}
                  className="hover:text-red-700 cursor-pointer whitespace-nowrap"
                >
                  Clear
                </button>
              </div>
            </div>

            <textarea
              value={promptsRaw}
              onChange={(e) => {
                setPromptsRaw(e.target.value);
                setRunItems([]);
              }}
              disabled={isLocked}
              rows={5}
              placeholder="Paste one motion prompt per line, matching your image order…"
              className="w-full resize-y rounded-md border border-slate-200 bg-white px-3 py-2 text-xs leading-relaxed text-slate-900 focus:border-blue-600 focus:outline-2 focus:outline-blue-100 disabled:bg-slate-50"
            />
            <div className="mt-1.5 text-xs text-slate-500 tabular-nums">
              {prompts.length} prompt(s) parsed
            </div>
          </section>

          <section className="rounded-lg border border-slate-200 bg-white p-4 space-y-3.5">
            <h2 className="text-xs font-semibold text-slate-900">Output &amp; Timing</h2>

            <div className="grid grid-cols-[1fr_1fr_76px] gap-2.5">
              <label className="block text-xs font-medium text-slate-600">
                Prefix
                <input
                  type="text"
                  value={settings.prefix}
                  onChange={(e) => setSettings((s) => ({ ...s, prefix: e.target.value }))}
                  placeholder="scene_"
                  className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-2 focus:outline-blue-100"
                />
              </label>
              <label className="block text-xs font-medium text-slate-600">
                Postfix
                <input
                  type="text"
                  value={settings.postfix}
                  onChange={(e) => setSettings((s) => ({ ...s, postfix: e.target.value }))}
                  placeholder="_v1"
                  className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-2 focus:outline-blue-100"
                />
              </label>
              <label className="block text-xs font-medium text-slate-600">
                Start #
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={settings.startNumber}
                  onChange={(e) => {
                    const parsed = Math.floor(Number(e.target.value));
                    setSettings((s) => ({
                      ...s,
                      startNumber: Number.isFinite(parsed) && parsed >= 1 ? parsed : 1,
                    }));
                    setRunItems([]);
                  }}
                  disabled={isLocked}
                  className="mt-1 w-full rounded-md border border-slate-200 px-2 py-1.5 font-mono text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-2 focus:outline-blue-100 disabled:bg-slate-50"
                />
              </label>
            </div>

            <div className="grid grid-cols-[1fr_76px] gap-2.5">
              <label className="block text-xs font-medium text-slate-600">
                Subfolder (optional)
                <input
                  type="text"
                  value={settings.subfolder}
                  onChange={(e) => setSettings((s) => ({ ...s, subfolder: e.target.value }))}
                  placeholder="my-project"
                  className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-2 focus:outline-blue-100"
                />
              </label>
              <label className="block text-xs font-medium text-slate-600">
                Delay (s)
                <input
                  type="number"
                  min={0}
                  max={600}
                  value={settings.delaySeconds}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      delaySeconds: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="mt-1 w-full rounded-md border border-slate-200 px-2 py-1.5 font-mono text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-2 focus:outline-blue-100"
                />
              </label>
            </div>

            <div className="text-xs font-medium text-slate-600">
              <span>Retry failed gen</span>
              <div className="mt-1 grid grid-cols-2 gap-1 rounded-md border border-slate-200 bg-slate-100 p-0.5">
                {([0, 1] as const).map((val) => {
                  const active = settings.autoRetryGen === val;
                  return (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setSettings((s) => ({ ...s, autoRetryGen: val }))}
                      className={`rounded py-1 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                        active
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {val === 0 ? '0× Manual' : '1× Auto'}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
              <span>Preview:</span>
              <span className="truncate font-mono text-slate-900">
                {[0, 1, 2]
                  .map((offset) => buildFilename(settings.startNumber + offset, settings))
                  .join(', ')}
              </span>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={simulateFailTwo}
                onChange={(e) => setSimulateFailTwo(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span>Simulate failure on #2 during dry run</span>
            </label>
          </section>
        </div>

        {/* Right column: Run Bar, Validation & Queue Table */}
        <div className="min-w-0 space-y-4">
          {validationErrors.length > 0 && !isLocked && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800"
            >
              <div className="font-semibold">Resolve before starting</div>
              <ul className="mt-1 list-disc pl-4 space-y-0.5">
                {validationErrors.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Run controls bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-200 bg-white px-4 py-3">
            <div className="flex items-center gap-2.5 flex-wrap">
              {!isLocked && (
                <button
                  type="button"
                  onClick={() => runDrySimulation(null)}
                  disabled={validationErrors.length > 0 || draftPairs.length === 0}
                  className="inline-flex items-center gap-2 rounded-md bg-blue-600 px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Start Dry Run</span>
                </button>
              )}

              {isLocked && (
                <>
                  <button
                    type="button"
                    onClick={togglePause}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {runStatus === 'paused' ? (
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>{runStatus === 'paused' ? 'Resume' : 'Pause'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleStop}
                    className="inline-flex items-center gap-1.5 rounded-md border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Square className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Stop</span>
                  </button>
                </>
              )}

              {!isLocked && summary.failed > 0 && (
                <button
                  type="button"
                  onClick={handleRetryFailed}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Retry Failed ({summary.failed})</span>
                </button>
              )}

              {!isLocked && (
                <button
                  type="button"
                  onClick={() => {
                    if (!resetArmed) {
                      setResetArmed(true);
                      if (resetTimerRef.current) window.clearTimeout(resetTimerRef.current);
                      resetTimerRef.current = window.setTimeout(() => setResetArmed(false), 4000);
                      return;
                    }
                    if (resetTimerRef.current) {
                      window.clearTimeout(resetTimerRef.current);
                      resetTimerRef.current = null;
                    }
                    setResetArmed(false);
                    images.forEach((img) => !img.isSample && URL.revokeObjectURL(img.url));
                    setImages([]);
                    setPromptsRaw('');
                    setSettings(DEFAULT_SETTINGS);
                    setRunItems([]);
                    setRunStatus('idle');
                    setRunStartedAt(null);
                    setRunElapsedMs(0);
                    setDelayRemaining(0);
                    setSimulateFailTwo(true);
                    pausedRef.current = false;
                    pausedAtRef.current = null;
                    pausedAccumRef.current = 0;
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    resetArmed
                      ? 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{resetArmed ? 'Confirm Reset?' : 'Reset'}</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2.5 text-xs text-slate-500 tabular-nums">
              <span className="font-mono font-semibold text-slate-900">
                {formatDuration(totalTimerMs)}
              </span>
              <span aria-hidden="true">·</span>
              <span>{summary.done} done</span>
              <span aria-hidden="true">·</span>
              <span>{summary.active} active</span>
              <span aria-hidden="true">·</span>
              <span className={summary.failed > 0 ? 'font-semibold text-red-700' : ''}>
                {summary.failed} failed
              </span>
              <span aria-hidden="true">·</span>
              <span>{summary.waiting} waiting</span>
            </div>
          </div>

          {/* Pairing & Execution Queue Table */}
          <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <h2 className="text-xs font-semibold text-slate-900">
                Paired Queue · {activeRows.length} item(s)
              </h2>
              <span className="text-xs text-slate-500">
                {isLocked
                  ? 'Queue locked while running'
                  : 'Drag handle to reorder · fixed scene numbers never shift on failure'}
              </span>
            </div>

            {activeRows.length === 0 ? (
              <div className="px-6 py-16 text-center">
                <p className="text-sm font-medium text-slate-700">Your queue is empty</p>
                <p className="mt-1 text-xs text-slate-500">
                  Drop your scene images and paste matching prompts on the left, or load the sample set.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                    <tr>
                      <th className="w-16 py-2.5 pl-4 pr-2 font-medium">#</th>
                      <th className="w-14 px-2 py-2.5 font-medium">Frame</th>
                      <th className="px-3 py-2.5 font-medium">Output File &amp; Prompt</th>
                      <th className="w-28 px-3 py-2.5 font-medium">Status</th>
                      <th className="w-20 px-3 py-2.5 text-right font-medium">Duration</th>
                      <th className="w-24 py-2.5 pl-2 pr-4 text-right font-medium">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeRows.map((row, idx) => {
                      const mismatch = !row.image || !row.prompt;
                      const elapsedText = row.startedAt
                        ? formatDuration((row.endedAt || tickNow) - row.startedAt)
                        : '—';
                      return (
                        <tr
                          key={`${row.sceneNumber}-${row.image?.id || 'empty'}`}
                          draggable={!isLocked && runItems.length === 0}
                          onDragStart={() => setDragFromIdx(idx)}
                          onDragEnd={() => setDragFromIdx(null)}
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={(e) => {
                            e.preventDefault();
                            if (dragFromIdx === null || dragFromIdx === idx || isLocked) return;
                            const next = [...images];
                            const moving = next[dragFromIdx];
                            if (!moving) return;
                            next.splice(dragFromIdx, 1);
                            next.splice(Math.min(idx, next.length), 0, moving);
                            setImages(next);
                            setRunItems([]);
                          }}
                          className={`transition-colors ${
                            mismatch
                              ? 'bg-red-50/70'
                              : row.status === 'failed'
                              ? 'bg-red-50/40'
                              : 'hover:bg-slate-50/70'
                          } ${dragFromIdx === idx ? 'opacity-45' : ''}`}
                        >
                          <td className="py-3 pl-4 pr-2 align-middle">
                            <div className="flex items-center gap-1 font-mono font-semibold text-slate-500 tabular-nums">
                              {!isLocked && runItems.length === 0 && (
                                <GripVertical
                                  className="h-3.5 w-3.5 cursor-grab text-slate-300"
                                  aria-hidden="true"
                                />
                              )}
                              <span>{String(row.sceneNumber).padStart(2, '0')}</span>
                            </div>
                          </td>
                          <td className="px-2 py-3 align-middle">
                            {row.image ? (
                              <img
                                src={row.image.url}
                                alt={row.image.name}
                                referrerPolicy="no-referrer"
                                className="h-14 w-9 rounded border border-slate-200 object-cover bg-slate-100"
                              />
                            ) : (
                              <div className="flex h-14 w-9 items-center justify-center rounded border border-dashed border-red-300 text-[10px] text-red-700">
                                None
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-3 align-middle">
                            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                              <span className="font-mono font-semibold text-slate-900">
                                {buildFilename(row.sceneNumber, settings)}
                              </span>
                              <span className="text-slate-300" aria-hidden="true">·</span>
                              <span className="text-slate-500 truncate max-w-[220px]">
                                {row.image ? row.image.name : 'Missing image'}
                              </span>
                            </div>
                            <p
                              className={`mt-1 line-clamp-2 leading-snug ${
                                row.prompt ? 'text-slate-600' : 'italic text-red-700'
                              }`}
                            >
                              {row.prompt || 'Missing matching prompt for this image'}
                            </p>
                            {row.error && (
                              <p className="mt-1 font-medium text-red-700">{row.error}</p>
                            )}
                          </td>
                          <td className="px-3 py-3 align-middle">{renderStatus(row.status)}</td>
                          <td className="px-3 py-3 text-right align-middle font-mono text-slate-600 tabular-nums">
                            {elapsedText}
                          </td>
                          <td className="py-3 pl-2 pr-4 text-right align-middle">
                            {!isLocked && row.status === 'failed' ? (
                              <button
                                type="button"
                                onClick={() => runDrySimulation([idx])}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline whitespace-nowrap cursor-pointer"
                              >
                                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                                <span>Retry</span>
                              </button>
                            ) : !isLocked && runItems.length === 0 && row.image ? (
                              <button
                                type="button"
                                onClick={() => removeImage(row.image!.id)}
                                title={`Remove ${row.image.name}`}
                                aria-label={`Remove ${row.image.name}`}
                                className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 hover:text-red-700 whitespace-nowrap cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Remove</span>
                              </button>
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs text-slate-500">
            <span>
              Dry run executes locally in your browser. Install the Chrome extension to run against your live vibes.ai session.
            </span>
            <button
              type="button"
              onClick={onDownloadZip}
              className="font-semibold text-blue-600 hover:underline whitespace-nowrap cursor-pointer"
            >
              Download Chrome Extension ZIP
            </button>
          </div>
        </div>
      </div>

      <OverviewFaqSection />
    </div>
  );
}
