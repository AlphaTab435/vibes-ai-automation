export type RowStatus =
  | 'waiting'
  | 'uploading'
  | 'generating'
  | 'downloading'
  | 'delay'
  | 'done'
  | 'failed';

export type SortMode = 'natural' | 'az' | 'za';

export type SplitMode = 'line' | 'blank';

export interface BatchImage {
  id: string;
  name: string;
  url: string;
  sizeBytes?: number;
  isSample?: boolean;
}

export interface QueueRow {
  sceneNumber: number;
  image: BatchImage | null;
  prompt: string;
  status: RowStatus;
  error: string;
  startedAt: number | null;
  endedAt: number | null;
}

export interface BatchSettings {
  prefix: string;
  postfix: string;
  startNumber: number;
  subfolder: string;
  delaySeconds: number;
  autoRetryGen: 0 | 1;
  splitMode: SplitMode;
}

export type AppTab = 'queue' | 'files' | 'install';

export interface ExtensionFileEntry {
  path: string;
  label: string;
  language: 'json' | 'javascript' | 'html' | 'css' | 'markdown';
  description: string;
}
