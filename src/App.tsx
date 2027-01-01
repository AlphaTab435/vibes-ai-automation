import { useState } from 'react';
import { TopBar } from './components/TopBar';
import { QueueWorkbench } from './components/QueueWorkbench';
import { ExtensionFilesView } from './components/ExtensionFilesView';
import { InstallGuideView } from './components/InstallGuideView';
import { buildExtensionZipBlob, triggerBlobDownload } from './extensionFiles';
import type { AppTab } from './types';

const AUTHOR_PORTFOLIO = 'https://muhammadtabish.vercel.app/';
const AUTHOR_LINKEDIN = 'https://www.linkedin.com/in/muhammad-tabish-248535212/';
const GITHUB_REPO = 'https://github.com/AlphaTab435/vibes-ai-automation';
const GITHUB_ISSUES = 'https://github.com/AlphaTab435/vibes-ai-automation/issues';

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('queue');
  const [isZipping, setIsZipping] = useState(false);
  const [zipError, setZipError] = useState('');

  const handleDownloadZip = async () => {
    setIsZipping(true);
    setZipError('');
    try {
      const blob = await buildExtensionZipBlob();
      triggerBlobDownload(blob, 'vibes-batch-extension.zip');
    } catch (err) {
      setZipError(err instanceof Error ? err.message : 'Unable to package extension ZIP.');
    } finally {
      setIsZipping(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onDownloadZip={handleDownloadZip}
        isZipping={isZipping}
      />

      {zipError && (
        <div
          role="alert"
          className="mx-auto mt-4 w-full max-w-[1280px] px-6"
        >
          <div className="rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
            {zipError}
          </div>
        </div>
      )}

      <main className="flex-1">
        {activeTab === 'queue' && <QueueWorkbench onDownloadZip={handleDownloadZip} />}
        {activeTab === 'files' && <ExtensionFilesView />}
        {activeTab === 'install' && (
          <InstallGuideView onDownloadZip={handleDownloadZip} isZipping={isZipping} />
        )}
      </main>

      <footer className="mt-8 border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-3 px-6 py-4 text-xs text-slate-500">
          <span>
            Built by{' '}
            <a
              href={AUTHOR_PORTFOLIO}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-slate-800 hover:text-blue-600 hover:underline"
            >
              Muhammad Tabish (AlphaTab435)
            </a>
            {' · '}
            <span className="text-slate-400">Free &amp; open-source</span>
          </span>

          <nav className="flex flex-wrap items-center gap-4" aria-label="Author and project links">
            <a
              href={GITHUB_REPO}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-slate-900 hover:underline"
            >
              GitHub
            </a>
            <a
              href={GITHUB_ISSUES}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-slate-900 hover:underline"
            >
              Feedback / Issues
            </a>
            <a
              href={AUTHOR_LINKEDIN}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-slate-900 hover:underline"
            >
              LinkedIn
            </a>
            <a
              href={AUTHOR_PORTFOLIO}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-slate-900 hover:underline"
            >
              Portfolio
            </a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
