/**
 * No-op заглушка для `@kesha-antonov/react-native-background-downloader`.
 * В HDrezka Air скачивание видео отключено по п. 1 и п. 3 правил сервиса HDrezka
 * (docs/SERVICE_RULES.md), а нативный модуль и разрешение MANAGE_EXTERNAL_STORAGE
 * удалены из сборки. Заглушка сохраняет совместимость с upstream Lumen.
 */

export type DownloadTaskState = 'PENDING' | 'DOWNLOADING' | 'PAUSED' | 'DONE' | 'FAILED' | 'STOPPED';

export interface DownloadTask {
  id: string;
  state: DownloadTaskState;
  bytesDownloaded: number;
  bytesTotal: number;
  metadata?: Record<string, unknown>;
  begin: (handler: (data: { expectedBytes: number; headers?: Record<string, string> }) => void) => DownloadTask;
  progress: (handler: (data: { bytesDownloaded: number; bytesTotal: number }) => void) => DownloadTask;
  done: (handler: (data: { bytesDownloaded: number; bytesTotal: number; location?: string }) => void) => DownloadTask;
  error: (handler: (data: { error: string; errorCode?: number }) => void) => DownloadTask;
  start: () => void;
  pause: () => Promise<void>;
  resume: () => Promise<void>;
  stop: () => Promise<void>;
}

export interface CreateDownloadTaskOptions {
  id: string;
  url: string;
  destination: string;
  headers?: Record<string, string>;
  metadata?: Record<string, unknown>;
}

export const directories = {
  documents: '',
};

export function setConfig(_config: Record<string, unknown>): void {
  // No-op
}

export function completeHandler(_jobId: string): void {
  // No-op
}

export async function getExistingDownloadTasks(): Promise<DownloadTask[]> {
  return [];
}

export function createDownloadTask(options: CreateDownloadTaskOptions): DownloadTask {
  let errorHandler: ((data: { error: string; errorCode?: number }) => void) | undefined;

  const task: DownloadTask = {
    id: options.id,
    state: 'STOPPED',
    bytesDownloaded: 0,
    bytesTotal: 0,
    metadata: options.metadata,
    begin: () => task,
    progress: () => task,
    done: () => task,
    error: (handler) => {
      errorHandler = handler;

      return task;
    },
    start: () => {
      errorHandler?.({
        error: 'Video downloads are disabled in HDrezka Air per service rules',
        errorCode: -1,
      });
    },
    pause: async () => undefined,
    resume: async () => undefined,
    stop: async () => undefined,
  };

  return task;
}
