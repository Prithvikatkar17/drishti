import {
  AskCitationItem,
  AskRepoRequest,
  ExplainCodeRequest,
} from '@/types';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

export interface SseCallbacks<TMeta, TDone> {
  onMetadata?: (meta: TMeta) => void;
  onToken?: (delta: string) => void;
  onDone?: (done: TDone) => void;
  onError?: (detail: string, statusCode?: number) => void;
}

export interface AskStreamMetadata {
  owner: string;
  repo: string;
  sources: AskCitationItem[];
  model: string;
}

export interface ExplainStreamMetadata {
  owner: string;
  repo: string;
  file_path: string;
  language: string;
  symbol_name?: string | null;
  symbol_kind?: string | null;
  start_line: number;
  end_line: number;
  detail_level: string;
  model: string;
}

export interface StreamDonePayload {
  latency_ms: number;
  model: string;
}

async function readSseStream<TMeta, TDone>(
  url: string,
  body: unknown,
  callbacks: SseCallbacks<TMeta, TDone>,
  signal?: AbortSignal
): Promise<void> {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    });

    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      callbacks.onError?.(
        errJson.detail || `Request failed with HTTP ${res.status}`,
        res.status
      );
      return;
    }

    if (!res.body) {
      callbacks.onError?.('Streaming response body is unavailable.');
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    const processBlock = (rawBlock: string) => {
      const lines = rawBlock.split('\n');
      let eventName = 'message';
      const dataLines: string[] = [];

      for (const line of lines) {
        if (line.startsWith('event:')) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          dataLines.push(line.slice(5).trim());
        }
      }

      if (dataLines.length === 0) return;
      const rawData = dataLines.join('\n');

      let parsed: Record<string, unknown> = {};
      try {
        parsed = JSON.parse(rawData) as Record<string, unknown>;
      } catch {
        return;
      }

      if (eventName === 'metadata') {
        callbacks.onMetadata?.(parsed as unknown as TMeta);
      } else if (eventName === 'token') {
        const text = typeof parsed.text === 'string' ? parsed.text : '';
        if (text) callbacks.onToken?.(text);
      } else if (eventName === 'done') {
        callbacks.onDone?.(parsed as unknown as TDone);
      } else if (eventName === 'error') {
        const detail =
          typeof parsed.detail === 'string'
            ? parsed.detail
            : 'Streaming error occurred.';
        const statusCode =
          typeof parsed.status_code === 'number' ? parsed.status_code : undefined;
        callbacks.onError?.(detail, statusCode);
      }
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');

      let boundary = buffer.indexOf('\n\n');
      while (boundary !== -1) {
        const block = buffer.slice(0, boundary).trim();
        buffer = buffer.slice(boundary + 2);
        if (block) {
          processBlock(block);
        }
        boundary = buffer.indexOf('\n\n');
      }
    }

    const remaining = buffer.trim();
    if (remaining) {
      processBlock(remaining);
    }
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return;
    }
    const msg =
      err instanceof Error ? err.message : `Could not reach backend at ${API_BASE}.`;
    callbacks.onError?.(msg);
  }
}

export async function streamRepositoryQuestion(
  payload: AskRepoRequest,
  callbacks: SseCallbacks<AskStreamMetadata, StreamDonePayload>,
  signal?: AbortSignal
): Promise<void> {
  return readSseStream<AskStreamMetadata, StreamDonePayload>(
    `${API_BASE}/api/repositories/ask/stream`,
    payload,
    callbacks,
    signal
  );
}

export async function streamCodeExplanation(
  payload: ExplainCodeRequest,
  callbacks: SseCallbacks<ExplainStreamMetadata, StreamDonePayload>,
  signal?: AbortSignal
): Promise<void> {
  return readSseStream<ExplainStreamMetadata, StreamDonePayload>(
    `${API_BASE}/api/repositories/explain/stream`,
    payload,
    callbacks,
    signal
  );
}
