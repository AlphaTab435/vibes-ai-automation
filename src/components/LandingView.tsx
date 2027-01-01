import { ChevronDown, Download, Loader2, Play, Star } from 'lucide-react';
import { OverviewFaqSection } from './OverviewFaqSection';

const AUTHOR_PORTFOLIO = 'https://muhammadtabish.vercel.app/';
const AUTHOR_LINKEDIN = 'https://www.linkedin.com/in/muhammad-tabish-248535212/';
const GITHUB_REPO = 'https://github.com/AlphaTab435/vibes-ai-automation';
const GITHUB_ISSUES = 'https://github.com/AlphaTab435/vibes-ai-automation/issues';

interface LandingViewProps {
  onDownloadZip: () => void;
  onOpenPreview: () => void;
  isZipping: boolean;
}

const HIGHLIGHTS = [
  {
    title: 'Fixed scene numbering',
    detail:
      'Every output locks to its queue slot plus your Start #, prefix, and postfix. If scene #2 fails, scene #3 still saves as scene_3.mp4 so your edit timeline never shifts.',
  },
  {
    title: 'Resilient queue & resume',
    detail:
      'Transient and HTTP 429 rate-limit errors pause and retry once before moving on. Includes Retry Failed, Resume Remaining, graceful Stop, and local IndexedDB autosave.',
  },
  {
    title: 'Private & conflict-free',
    detail:
      'Runs same-origin inside your signed-in vibes.ai tab with no API key or cookie export. Calls chrome.downloads.download() directly without a global filename listener.',
  },
];

const INSTALL_STEPS = [
  {
    num: '01',
    title: 'Download and extract the ZIP',
    detail:
      'Download vibes-batch-extension.zip and extract it to a permanent folder on your computer so Chrome can keep loading it.',
  },
  {
    num: '02',
    title: 'Turn on Developer mode',
    detail:
      'Open chrome://extensions in a new tab and switch Developer mode on in the top-right corner.',
  },
  {
    num: '03',
    title: 'Load the unpacked folder',
    detail:
      'Click Load unpacked and pick the extracted folder containing manifest.json. Pin Vibes Batch for quick side-panel access.',
  },
  {
    num: '04',
    title: 'Run on a vibes.ai project',
    detail:
      'Open any vibes.ai/projects/... page while signed in, launch the side panel, add images and prompts, and click Start Batch.',
  },
];

const API_SEQUENCE = [
  { step: '1', method: 'POST', path: '/api/upload-media', note: 'Uploads JPG, PNG, or WebP frame and receives mediaEntId, cdnUrl, and uploadToken.' },
  { step: '2', method: 'POST', path: '/api/projects/{projectId}/upload', note: 'Attaches the image to the project and reads source contentItemId.' },
  { step: '3', method: 'POST', path: '/api/generation-batches', note: 'Creates placeholder batch with resolution: "720p" and aspectRatio: "9:16".' },
  { step: '4', method: 'POST', path: '/api/generate/videos', note: 'Triggers video generation using generationType: "t2v" as vibes.ai expects.' },
  { step: '5', method: 'GET', path: '/api/generation-batches/{batchId}/stream', note: 'Listens to SSE completion stream defensively (~55s typical).' },
  { step: '6', method: 'GET', path: '/api/sync + /api/projects/{id}/batches', note: 'Authoritative polling fallback avoiding broken /api/sync/stream (HTTP 500).' },
  { step: '7', method: 'PUT', path: '/api/generation-batches', note: 'Persists completed state back to the project with JSON-stringified data.' },
  { step: '8', method: 'GET', path: '/api/download/video?id={contentItemId}', note: 'Saves Clip #1 only via chrome.downloads with fixed scene numbering.' },
];

export function LandingView({ onDownloadZip, onOpenPreview, isZipping }: LandingViewProps) {
  return (
    <div className="mx-auto max-w-[1120px] px-6 py-10">
      {/* Hero */}
      <section className="flex flex-wrap items-end justify-between gap-6 pb-8">
        <div className="max-w-2xl">
          <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900 text-balance sm:text-4xl">
            Free, open-source vibes.ai batch video extension
          </h1>
          <p className="mt-3 text-base leading-relaxed text-slate-600">
            Queue image-to-video scenes sequentially in your signed-in Chrome tab, save 720p · 9:16 MP4s (Clip #1) with fixed scene numbering, and resume anytime — no API key, no signup, and no paywall.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenPreview}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 whitespace-nowrap transition-colors hover:bg-slate-50 cursor-pointer"
          >
            <Play className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Preview queue</span>
          </button>
          <a
            href="#install"
            className="inline-flex items-center rounded-md border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 whitespace-nowrap transition-colors hover:bg-slate-50"
          >
            Install steps
          </a>
          <button
            type="button"
            onClick={onDownloadZip}
            disabled={isZipping}
            className="inline-flex items-center gap-2 rounded-md bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
          >
            {isZipping ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{isZipping ? 'Packaging…' : 'Download ZIP'}</span>
          </button>
        </div>
      </section>

      {/* At-a-glance specs */}
      <dl className="mb-6 grid grid-cols-2 gap-x-6 gap-y-4 border-y border-slate-200 py-5 sm:grid-cols-4">
        <div>
          <dt className="text-xs text-slate-500">Pricing &amp; license</dt>
          <dd className="mt-1 text-sm font-semibold text-slate-900">Free · Open source</dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">Extension limits</dt>
          <dd className="mt-1 text-sm font-semibold text-slate-900">None · Local queue</dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">Output &amp; mode</dt>
          <dd className="mt-1 text-sm font-semibold text-slate-900 tabular-nums">720p · 9:16 · Clip #1</dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">Version &amp; privacy</dt>
          <dd className="mt-1 text-sm font-semibold text-slate-900 tabular-nums">v1.0.9 · No API key</dd>
        </div>
      </dl>

      {/* Author promotion card */}
      <section
        aria-label="Author and repository links"
        className="mb-10 rounded-lg border border-slate-200 border-l-4 border-l-blue-600 bg-white px-5 py-4"
      >
        <div>
          <div className="text-sm font-bold text-slate-900">
            Built by{' '}
            <a
              href={AUTHOR_PORTFOLIO}
              target="_blank"
              rel="noopener noreferrer"
              className="text-blue-600 hover:underline"
            >
              Muhammad Tabish (AlphaTab435)
            </a>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            Free &amp; open-source tool. Open for DevOps, backend &amp; automation work — star the repo or send feature requests.
          </p>
        </div>

        <div className="mt-3.5 flex flex-wrap items-center gap-2.5">
          <a
            href={GITHUB_REPO}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap"
          >
            <Star className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Star on GitHub</span>
          </a>
          <a
            href={AUTHOR_LINKEDIN}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center rounded-md border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-700 transition-colors hover:border-blue-300 hover:bg-blue-100 whitespace-nowrap"
          >
            Hire / LinkedIn
          </a>
          <a
            href={AUTHOR_PORTFOLIO}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
          >
            Portfolio
          </a>
          <a
            href={GITHUB_ISSUES}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
          >
            Feedback / Issues
          </a>
        </div>
      </section>

      {/* Core highlights */}
      <section aria-labelledby="why-vibes-batch" className="mb-12">
        <h2 id="why-vibes-batch" className="sr-only">
          Key capabilities
        </h2>
        <div className="grid grid-cols-1 gap-8 md:grid-cols-3">
          {HIGHLIGHTS.map((item) => (
            <div key={item.title}>
              <h3 className="text-sm font-semibold text-slate-900">{item.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{item.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Install guide directly on main page */}
      <section
        id="install"
        aria-labelledby="install-heading"
        className="scroll-mt-20 border-t border-slate-200 pt-10"
      >
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2
              id="install-heading"
              className="font-display text-xl font-bold tracking-tight text-slate-900"
            >
              Install in Chrome in under a minute
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Unpacked Manifest V3 side panel — no Chrome Web Store approval or setup scripts needed.
            </p>
          </div>
          <button
            type="button"
            onClick={onDownloadZip}
            disabled={isZipping}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:underline whitespace-nowrap cursor-pointer disabled:opacity-60"
          >
            <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{isZipping ? 'Packaging…' : 'Download vibes-batch-extension.zip'}</span>
          </button>
        </div>

        <ol className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          {INSTALL_STEPS.map((step) => (
            <li key={step.num} className="rounded-lg border border-slate-200 bg-white p-5">
              <div className="font-mono text-xs font-semibold text-blue-600 tabular-nums">
                {step.num}
              </div>
              <h3 className="mt-1.5 text-sm font-semibold text-slate-900">{step.title}</h3>
              <p className="mt-1 text-sm leading-relaxed text-slate-600">{step.detail}</p>
            </li>
          ))}
        </ol>

        <details className="group mt-6 rounded-lg border border-slate-200 bg-white">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-3.5 text-xs font-semibold text-slate-700 hover:text-slate-900">
            <span>View verified same-origin vibes.ai request sequence (8 steps)</span>
            <ChevronDown
              className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-open:rotate-180"
              aria-hidden="true"
            />
          </summary>
          <div className="overflow-x-auto border-t border-slate-200">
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
                  <tr key={row.step}>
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
        </details>
      </section>

      <OverviewFaqSection />
    </div>
  );
}
