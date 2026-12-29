import { Download, Loader2 } from 'lucide-react';

interface InstallGuideViewProps {
  onDownloadZip: () => void;
  isZipping: boolean;
}

const STEPS = [
  {
    num: '01',
    title: 'Download and extract the extension ZIP',
    detail:
      'Click Download ZIP above and unzip vibes-batch-extension to a permanent folder on your computer. Keep this folder in place so Chrome can continue loading it.',
  },
  {
    num: '02',
    title: 'Enable Developer mode in Chrome',
    detail:
      'Navigate to chrome://extensions in a new tab and toggle Developer mode on in the upper-right corner.',
  },
  {
    num: '03',
    title: 'Load the unpacked folder',
    detail:
      'Click Load unpacked and select the extracted vibes-batch-extension folder containing manifest.json. Pin Vibes Batch from the extensions puzzle menu for quick access.',
  },
  {
    num: '04',
    title: 'Open a vibes.ai project and run your batch',
    detail:
      'Open any project URL (vibes.ai/projects/...) while signed in, launch the Vibes Batch side panel, drop your scene images, paste matching prompts, and click Start Batch.',
  },
];

const API_SEQUENCE = [
  { step: '1', method: 'POST', path: '/api/upload-media', note: 'Uploads raw JPG/PNG/WebP image file and receives mediaEntId, cdnUrl, uploadToken.' },
  { step: '2', method: 'POST', path: '/api/projects/{projectId}/upload', note: 'Attaches the uploaded image to the project and reads source contentItemId.' },
  { step: '3', method: 'POST', path: '/api/generation-batches', note: 'Creates placeholder batch with resolution: "720p" and aspectRatio: "9:16".' },
  { step: '4', method: 'POST', path: '/api/generate/videos', note: 'Triggers 4-clip video generation using generationType: "t2v" as vibes.ai expects.' },
  { step: '5', method: 'GET', path: '/api/generation-batches/{batchId}/stream', note: 'Listens to SSE completion stream defensively (~55s typical).' },
  { step: '6', method: 'GET', path: '/api/sync + /api/projects/{id}/batches', note: 'Authoritative polling fallback. Avoids broken GET /api/sync/stream (HTTP 500).' },
  { step: '7', method: 'PUT', path: '/api/generation-batches', note: 'Persists completed state back to project with JSON-stringified data field.' },
  { step: '8', method: 'GET', path: '/api/download/video?id={contentItemId}', note: 'Saves clip #1 only via chrome.downloads, overriding filename to fixed scene number.' },
];

export function InstallGuideView({ onDownloadZip, isZipping }: InstallGuideViewProps) {
  return (
    <div className="mx-auto max-w-[1040px] px-6 py-8 space-y-10">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Install Vibes Batch in Chrome
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            No store approval needed. Load the complete Manifest V3 side panel in under a minute.
          </p>
        </div>
        <button
          type="button"
          onClick={onDownloadZip}
          disabled={isZipping}
          className="inline-flex items-center gap-2 rounded-md bg-blue-600 px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
        >
          {isZipping ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span>{isZipping ? 'Packaging…' : 'Download Extension ZIP'}</span>
        </button>
      </div>

      <section className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {STEPS.map((s) => (
          <div key={s.num} className="rounded-lg border border-slate-200 bg-white p-5">
            <div className="font-mono text-xs font-semibold text-blue-600">{s.num}</div>
            <h2 className="mt-1.5 font-display text-base font-semibold text-slate-900">
              {s.title}
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{s.detail}</p>
          </div>
        ))}
      </section>

      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-5 py-4">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Verified vibes.ai Request Sequence
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Runs same-origin with your existing Chrome session cookies. No API keys or cookie exports required.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
              <tr>
                <th className="py-2.5 pl-5 pr-3 font-medium">Step</th>
                <th className="px-3 py-2.5 font-medium">Method</th>
                <th className="px-3 py-2.5 font-medium">Endpoint</th>
                <th className="py-2.5 pl-3 pr-5 font-medium">Purpose</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {API_SEQUENCE.map((row) => (
                <tr key={row.step} className="hover:bg-slate-50/70">
                  <td className="py-2.5 pl-5 pr-3 font-mono text-slate-500 tabular-nums">
                    {row.step}
                  </td>
                  <td className="px-3 py-2.5 font-mono font-semibold text-slate-900">
                    {row.method}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-slate-700 whitespace-nowrap">
                    {row.path}
                  </td>
                  <td className="py-2.5 pl-3 pr-5 text-slate-600">{row.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 border-t border-slate-200 pt-6 md:grid-cols-3 text-sm">
        <div>
          <h3 className="font-semibold text-slate-900">Fixed Scene Numbering</h3>
          <p className="mt-1 text-slate-600">
            Output filenames lock to each pair&apos;s slot number. If pair #2 fails, pair #3 still saves as <span className="font-mono text-slate-900">3.mp4</span>.
          </p>
        </div>
        <div>
          <h3 className="font-semibold text-slate-900">Retry Policy</h3>
          <p className="mt-1 text-slate-600">
            Transient upload, network, and download errors retry automatically once. Failed generations default to <span className="font-mono text-slate-900">0×</span> (or toggle <span className="font-mono text-slate-900">1×</span>).
          </p>
        </div>
        <div>
          <h3 className="font-semibold text-slate-900">Conflict-Free Downloads</h3>
          <p className="mt-1 text-slate-600">
            Passes your prefix, scene number, and postfix directly to <span className="font-mono text-slate-900">chrome.downloads.download()</span> without a global filename listener, so it never collides with other extensions.
          </p>
        </div>
      </section>
    </div>
  );
}
