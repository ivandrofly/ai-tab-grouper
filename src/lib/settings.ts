// Settings live in chrome.storage.local (never sync) so the API key stays on this device.

import { latestChoice, type ModelCache, type ModelEntry } from './models';

export interface Settings {
  apiKey: string;
  /** `latest:<line>` or a model id. */
  model: string;
  minGroupSize: number;
  stripQuery: boolean;
  collapseNew: boolean;
}

export const DEFAULTS: Settings = {
  apiKey: '',
  model: latestChoice('opus'),
  minGroupSize: 2,
  stripQuery: true,
  collapseNew: false,
};

const KEY = 'settings';
const MODELS_KEY = 'models';

/** Bumped when saved settings need converting. Absent up to extension version 0.2.0. */
const VERSION = 2;

// The only models offered up to 0.2.0, each the newest of its line at the time.
const OLD_MODELS: Record<string, string> = {
  'claude-opus-5-5': latestChoice('opus'),
  'claude-sonnet-5-5': latestChoice('sonnet'),
  'claude-haiku-5-5': latestChoice('haiku'),
};

type Saved = Partial<Settings> & { version?: number };

/** Fills in defaults and converts settings saved by an older version. */
export function fromSaved(saved: Saved | undefined): Settings {
  const { version = 1, ...rest } = saved ?? {};
  const settings = { ...DEFAULTS, ...rest };
  if (version < 2) settings.model = OLD_MODELS[settings.model] ?? settings.model;
  return settings;
}

export async function loadSettings(): Promise<Settings> {
  const { [KEY]: saved } = await chrome.storage.local.get(KEY);
  return fromSaved(saved as Saved | undefined);
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = { ...(await loadSettings()), ...patch };
  await chrome.storage.local.set({ [KEY]: { ...next, version: VERSION } });
  return next;
}

export function onSettingsChanged(listener: (settings: Settings) => void): void {
  chrome.storage.local.onChanged.addListener((changes) => {
    if (KEY in changes) listener(fromSaved(changes[KEY]?.newValue as Saved | undefined));
  });
}

export async function loadModelCache(): Promise<ModelCache | undefined> {
  const { [MODELS_KEY]: cache } = await chrome.storage.local.get(MODELS_KEY);
  return cache as ModelCache | undefined;
}

export async function saveModelCache(models: ModelEntry[]): Promise<void> {
  const cache: ModelCache = { at: Date.now(), models };
  await chrome.storage.local.set({ [MODELS_KEY]: cache });
}
