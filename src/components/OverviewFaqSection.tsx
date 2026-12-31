import { ExternalLink } from 'lucide-react';

const GITHUB_URL = 'https://github.com/AlphaTab435/vibes-ai-automation';

const FAQS = [
  {
    q: 'Is Vibes Batch free and open source?',
    a: 'Yes. Vibes Batch is a free, open-source Manifest V3 Chrome extension with full source code available on GitHub and inside the Extension Files tab. You install it unpacked in Chrome with no subscription, license key, or account signup.',
  },
  {
    q: 'Does it require an API key or store my vibes.ai cookies?',
    a: 'No. Every request runs same-origin inside your open, signed-in vibes.ai project tab using your browser session cookies. No passwords, tokens, or API keys are ever requested, extracted, or sent to any third-party server.',
  },
  {
    q: 'How does fixed scene numbering work when a video fails?',
    a: 'Each downloaded MP4 filename locks to its starting queue position plus your Start #, prefix, and postfix (for example, scene_2.mp4). If scene #2 fails, it is skipped cleanly and scene #3 still saves as scene_3.mp4 so your timeline never shifts.',
  },
  {
    q: 'What happens if vibes.ai rate-limits or a download fails mid-batch?',
    a: 'Vibes Batch pauses briefly and retries transient or rate-limit (HTTP 429) responses once. If that scene still fails, it logs the readable error, marks only that row Failed, and continues to the next scene instead of halting the queue.',
  },
  {
    q: 'Are my images, prompts, and progress kept if I close the side panel?',
    a: 'Yes. Your selected images, pasted prompts, queue statuses, and settings persist locally in IndexedDB and Chrome storage so closing the side panel never wipes your work. Only clicking Reset twice clears everything.',
  },
  {
    q: 'Does it interfere with other Chrome download extensions?',
    a: 'No. Vibes Batch passes exact filenames directly to chrome.downloads.download() without registering a global onDeterminingFilename listener, so it stays completely isolated from other extensions.',
  },
];

export function OverviewFaqSection() {
  return (
    <section
      aria-labelledby="about-vibes-batch"
      className="mt-10 border-t border-slate-200 pt-8 pb-4"
    >
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <h2
            id="about-vibes-batch"
            className="font-display text-lg font-bold tracking-tight text-slate-900"
          >
            Free, open-source Meta Vibes (vibes.ai) batch automation
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Automate bulk 720p (9:16) image-to-video generation and batch downloads directly inside your authenticated vibes.ai project tab — with sequential queuing, Start # control, Retry Failed, Resume Remaining, and graceful Stop.
          </p>
        </div>
        <a
          href={GITHUB_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:underline whitespace-nowrap"
        >
          <span>View source on GitHub</span>
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      </div>

      <div className="grid grid-cols-1 gap-x-8 gap-y-5 md:grid-cols-2">
        {FAQS.map((item) => (
          <div key={item.q} className="space-y-1">
            <h3 className="text-xs font-semibold text-slate-900">{item.q}</h3>
            <p className="text-xs leading-relaxed text-slate-600">{item.a}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
