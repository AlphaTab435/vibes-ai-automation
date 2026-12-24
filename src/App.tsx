import { useState } from 'react';
import { TopBar } from './components/TopBar';
import { QueueWorkbench } from './components/QueueWorkbench';
import { ExtensionFilesView } from './components/ExtensionFilesView';
import { InstallGuideView } from './components/InstallGuideView';
import { buildExtensionZipBlob, triggerBlobDownload } from './extensionFiles';
import type { AppTab } from './types';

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
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onDownloadZip={handleDownloadZip}
        isZipping={isZipping}
      />

      {zipError && (
        <div
          role="alert"
          className="mx-auto mt-4 max-w-[1280px] px-6"
        >
          <div className="rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
            {zipError}
          </div>
        </div>
      )}

      <main>
        {activeTab === 'queue' && <QueueWorkbench onDownloadZip={handleDownloadZip} />}
        {activeTab === 'files' && <ExtensionFilesView />}
        {activeTab === 'install' && (
          <InstallGuideView onDownloadZip={handleDownloadZip} isZipping={isZipping} />
        )}
      </main>
    </div>
  );
}
