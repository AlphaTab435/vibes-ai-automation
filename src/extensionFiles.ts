import JSZip from 'jszip';
import type { ExtensionFileEntry } from './types';

export const EXTENSION_TEXT_FILES: ExtensionFileEntry[] = [
  {
    path: 'manifest.json',
    label: 'manifest.json',
    language: 'json',
    description: 'Manifest V3 configuration, side panel binding, and minimal permissions.',
  },
  {
    path: 'background.js',
    label: 'background.js',
    language: 'javascript',
    description: 'Service worker opening the side panel and running conflict-free downloads.',
  },
  {
    path: 'vibes-runner.js',
    label: 'vibes-runner.js',
    language: 'javascript',
    description: 'Same-origin vibes.ai API runner (upload, 720p generation, SSE + polling).',
  },
  {
    path: 'sidepanel.html',
    label: 'sidepanel.html',
    language: 'html',
    description: 'Extension side panel markup for batch inputs, settings, and queue table.',
  },
  {
    path: 'sidepanel.css',
    label: 'sidepanel.css',
    language: 'css',
    description: 'Clean minimal side panel styling with tabular figures and clear status labels.',
  },
  {
    path: 'sidepanel.js',
    label: 'sidepanel.js',
    language: 'javascript',
    description: 'Sequential queue engine with fixed scene numbering, validation, and retries.',
  },
  {
    path: 'README.md',
    label: 'README.md',
    language: 'markdown',
    description: 'Unpacked installation steps and verified vibes.ai API sequence.',
  },
];

const EXTENSION_BINARY_FILES = [
  'icons/icon16.png',
  'icons/icon32.png',
  'icons/icon48.png',
  'icons/icon128.png',
];

export async function fetchExtensionTextFile(filePath: string): Promise<string> {
  const res = await fetch(`./extension/${filePath}`, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`Unable to load ${filePath} (HTTP ${res.status}).`);
  }
  return res.text();
}

export async function buildExtensionZipBlob(): Promise<Blob> {
  const zip = new JSZip();
  const root = zip.folder('vibes-batch-extension');
  if (!root) throw new Error('Unable to initialize ZIP archive.');

  await Promise.all([
    ...EXTENSION_TEXT_FILES.map(async (entry) => {
      const content = await fetchExtensionTextFile(entry.path);
      root.file(entry.path, content);
    }),
    ...EXTENSION_BINARY_FILES.map(async (binPath) => {
      const res = await fetch(`./extension/${binPath}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`Missing icon asset: ${binPath}`);
      const buf = await res.arrayBuffer();
      root.file(binPath, buf);
    }),
  ]);

  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
