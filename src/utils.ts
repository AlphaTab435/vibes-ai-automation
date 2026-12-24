import type { BatchImage, BatchSettings, SplitMode } from './types';

export const naturalCollator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base',
});

export function formatDuration(ms: number): string {
  const sec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function sanitizePart(str: string): string {
  return String(str || '')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .trim();
}

export function buildFilename(
  sceneNumber: number,
  settings: Pick<BatchSettings, 'prefix' | 'postfix' | 'subfolder'>
): string {
  const prefix = sanitizePart(settings.prefix);
  const postfix = sanitizePart(settings.postfix);
  const subfolder = sanitizePart(settings.subfolder).replace(/\.+/g, '');
  const base = `${prefix}${sceneNumber}${postfix}.mp4`;
  return subfolder ? `${subfolder}/${base}` : base;
}

export function parsePrompts(raw: string, mode: SplitMode): string[] {
  if (!raw.trim()) return [];
  if (mode === 'blank') {
    return raw
      .split(/\r?\n\s*\r?\n+/)
      .map((s) => s.replace(/\s+/g, ' ').trim())
      .filter(Boolean);
  }
  return raw
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function makeSceneSvgDataUrl(label: string, bgTop: string, bgBottom: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="180" height="320" viewBox="0 0 180 320">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${bgTop}" />
        <stop offset="100%" stop-color="${bgBottom}" />
      </linearGradient>
    </defs>
    <rect width="180" height="320" fill="url(#g)" />
    <rect x="24" y="68" width="132" height="168" rx="10" fill="#ffffff" fill-opacity="0.16" />
    <circle cx="90" cy="126" r="24" fill="#ffffff" fill-opacity="0.82" />
    <rect x="54" y="162" width="72" height="60" rx="18" fill="#ffffff" fill-opacity="0.68" />
    <text x="90" y="276" text-anchor="middle" fill="#ffffff" font-family="ui-monospace, monospace" font-size="14" font-weight="600">${label}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export const SAMPLE_IMAGES: BatchImage[] = [
  {
    id: 'sample-1',
    name: 'scene_1_desk.jpg',
    url: makeSceneSvgDataUrl('SCENE 01', '#334155', '#64748b'),
    isSample: true,
  },
  {
    id: 'sample-2',
    name: 'scene_2_hallway.jpg',
    url: makeSceneSvgDataUrl('SCENE 02', '#3f6212', '#65a30d'),
    isSample: true,
  },
  {
    id: 'sample-3',
    name: 'scene_3_office.jpg',
    url: makeSceneSvgDataUrl('SCENE 03', '#1e3a8a', '#3b82f6'),
    isSample: true,
  },
  {
    id: 'sample-4',
    name: 'scene_4_files.jpg',
    url: makeSceneSvgDataUrl('SCENE 04', '#475569', '#94a3b8'),
    isSample: true,
  },
  {
    id: 'sample-ref',
    name: 'character_reference_sheet.jpg',
    url: makeSceneSvgDataUrl('REF SHEET', '#7c2d12', '#b45309'),
    isSample: true,
  },
];

export const SAMPLE_PROMPTS = [
  'Slow push-in as the character leans forward at the desk; fluorescent lights hum and flicker gently.',
  'Steady tracking shot following the character down the narrow hallway toward the doorway.',
  'Subtle camera drift across the corner office window while the manager taps fingers on the desk.',
  'Handheld follow as the character balances a tall stack of folders between shelving aisles.',
].join('\n');
