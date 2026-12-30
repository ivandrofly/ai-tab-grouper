// Pure: which Claude models can be used, and what a "latest" choice means today.

export interface ModelEntry {
  id: string;
  name: string;
  /** Model line reported by the API, such as `opus`. Null when it belongs to none. */
  line: string | null;
  /** Release date (RFC 3339). */
  createdAt: string;
  /** Whether a refused request can be retried on another model by the API. */
  fallbacks: boolean;
}

/** The fields of the Models API's answer that are used here. */
export interface ApiModel {
  id: string;
  display_name: string;
  line: string | null;
  lifecycle: string;
  created_at: string;
  allowed_fallback_models?: string[] | null;
  capabilities: {
    structured_outputs: { supported: boolean };
    effort: { supported: boolean; low: { supported: boolean } };
  } | null;
}

export interface ModelCache {
  at: number;
  models: ModelEntry[];
}

export const MODEL_CACHE_MS = 24 * 60 * 60 * 1000;

/** Lines offered as "Latest …", in menu order. */
export const LATEST_LINES = ['opus', 'sonnet', 'haiku', 'fable'] as const;

const LATEST_PREFIX = 'latest:';
export const latestChoice = (line: string) => `${LATEST_PREFIX}${line}`;
export const isLatest = (choice: string) => choice.startsWith(LATEST_PREFIX);

/** Used until the list has been fetched with the user's key. */
export const BUILT_IN_MODELS: ModelEntry[] = [
  { id: 'claude-opus-5-6', name: 'Claude Opus 5.6', line: 'opus', createdAt: '', fallbacks: true },
  { id: 'claude-sonnet-5-6', name: 'Claude Sonnet 5.6', line: 'sonnet', createdAt: '', fallbacks: true },
  { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5', line: 'haiku', createdAt: '', fallbacks: false },
  { id: 'claude-fable-5-2', name: 'Claude Fable 5.2', line: 'fable', createdAt: '', fallbacks: true },
];

/** Keeps active models that accept what a grouping request sends, newest first. */
export function toEntries(models: ApiModel[]): ModelEntry[] {
  return models
    .filter((m) => m.lifecycle === 'active'
      && m.capabilities?.structured_outputs.supported
      && m.capabilities.effort.supported
      && m.capabilities.effort.low.supported)
    .map((m) => ({
      id: m.id,
      name: m.display_name,
      line: m.line,
      createdAt: m.created_at,
      fallbacks: m.allowed_fallback_models ? m.allowed_fallback_models.length > 0 : m.line !== 'haiku',
    }))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

/** Newest model of a line. Expects the order toEntries() returns. */
export function newestOf(line: string, models: ModelEntry[]): ModelEntry | undefined {
  return models.find((m) => m.line === line);
}

/** Turns a saved choice (`latest:opus` or a model id) into the model to call. */
export function resolveModel(choice: string, models: ModelEntry[]): Pick<ModelEntry, 'id' | 'fallbacks'> {
  if (isLatest(choice)) {
    const line = choice.slice(LATEST_PREFIX.length);
    return newestOf(line, models) ?? newestOf(line, BUILT_IN_MODELS) ?? BUILT_IN_MODELS[0]!;
  }
  return [...models, ...BUILT_IN_MODELS].find((m) => m.id === choice)
    ?? { id: choice, fallbacks: !choice.startsWith('claude-haiku') };
}

export function isStale(cache: ModelCache | undefined, now: number): boolean {
  return !cache || now - cache.at > MODEL_CACHE_MS || cache.at > now;
}
