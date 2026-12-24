import { useEffect, useState } from 'react';
import { Check, Copy, Download, FileCode2 } from 'lucide-react';
import {
  EXTENSION_TEXT_FILES,
  fetchExtensionTextFile,
  triggerBlobDownload,
} from '../extensionFiles';

export function ExtensionFilesView() {
  const [selectedPath, setSelectedPath] = useState(EXTENSION_TEXT_FILES[0].path);
  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const selectedEntry =
    EXTENSION_TEXT_FILES.find((f) => f.path === selectedPath) || EXTENSION_TEXT_FILES[0];

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setCopied(false);

    fetchExtensionTextFile(selectedPath)
      .then((text) => {
        if (!active) return;
        setContent(text);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load file.');
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [selectedPath]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('Clipboard access blocked. Use the Download button instead.');
    }
  };

  const handleDownloadSingle = () => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    triggerBlobDownload(blob, selectedEntry.path);
  };

  return (
    <div className="mx-auto max-w-[1280px] px-6 py-8">
      <div className="mb-6">
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          Chrome Extension Source
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Inspect every Manifest V3 file included in the unpacked download package.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[280px_1fr]">
        <aside className="rounded-lg border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-4 py-3 text-xs font-semibold text-slate-700">
            Package files · 7 source + 3 icons
          </div>
          <ul className="divide-y divide-slate-100">
            {EXTENSION_TEXT_FILES.map((file) => {
              const active = file.path === selectedPath;
              return (
                <li key={file.path}>
                  <button
                    type="button"
                    onClick={() => setSelectedPath(file.path)}
                    className={`flex w-full items-start gap-2.5 px-4 py-3 text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-blue-50/70 text-blue-700'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <FileCode2
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        active ? 'text-blue-600' : 'text-slate-400'
                      }`}
                      aria-hidden="true"
                    />
                    <span className="min-w-0">
                      <span className="block font-mono text-xs font-semibold">
                        {file.label}
                      </span>
                      <span className="mt-0.5 block text-xs text-slate-500">
                        {file.description}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>

        <section className="flex min-w-0 flex-col rounded-lg border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
            <div className="min-w-0">
              <div className="font-mono text-xs font-semibold text-slate-900">
                vibes-batch-extension/{selectedEntry.path}
              </div>
              <div className="mt-0.5 text-xs text-slate-500">
                {selectedEntry.description}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopy}
                disabled={loading || !content}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadSingle}
                disabled={loading || !content}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Download file</span>
              </button>
            </div>
          </div>

          <div className="overflow-auto bg-slate-950 p-4 text-slate-100 rounded-b-lg max-h-[620px]">
            {loading ? (
              <div className="py-12 text-center font-mono text-xs text-slate-400">
                Loading {selectedEntry.path}…
              </div>
            ) : error ? (
              <div className="py-12 text-center text-xs text-red-400">{error}</div>
            ) : (
              <pre className="font-mono text-xs leading-relaxed whitespace-pre">
                <code>{content}</code>
              </pre>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
