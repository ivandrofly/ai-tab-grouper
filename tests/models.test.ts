import { describe, it, expect } from 'vitest';
import {
  BUILT_IN_MODELS, MODEL_CACHE_MS, isStale, newestOf, resolveModel, toEntries, type ApiModel,
} from '../src/lib/models';
import { DEFAULTS, fromSaved } from '../src/lib/settings';
import { readPlan } from '../src/lib/claude';

const api = (id: string, line: string | null, created: string, extra: Partial<ApiModel> = {}): ApiModel => ({
  id,
  display_name: id,
  line,
  lifecycle: 'active',
  created_at: created,
  allowed_fallback_models: ['other'],
  capabilities: { structured_outputs: { supported: true }, effort: { supported: true, low: { supported: true } } },
  ...extra,
});

describe('toEntries', () => {
  it('sorts newest first, whatever order the API used', () => {
    const list = toEntries([
      api('opus-old', 'opus', '2026-01-01T00:00:00Z'),
      api('opus-new', 'opus', '2026-12-01T00:00:00Z'),
      api('sonnet', 'sonnet', '2026-06-01T00:00:00Z'),
    ]);
    expect(list.map((m) => m.id)).toEqual(['opus-new', 'sonnet', 'opus-old']);
    expect(newestOf('opus', list)?.id).toBe('opus-new');
  });

  it('drops models that are not active or cannot take a grouping request', () => {
    const ok = { supported: true };
    const no = { supported: false };
    const date = '2026-01-01T00:00:00Z';
    expect(toEntries([
      api('deprecated', 'opus', date, { lifecycle: 'deprecated' }),
      api('unknown', 'opus', date, { capabilities: null }),
      api('no-schema', 'opus', date, { capabilities: { structured_outputs: no, effort: { supported: true, low: ok } } }),
      api('no-effort', 'haiku', date, { capabilities: { structured_outputs: ok, effort: { supported: false, low: no } } }),
    ])).toEqual([]);
  });

  it('reads fallback support, guessing from the line when the API does not say', () => {
    const date = '2026-01-01T00:00:00Z';
    expect(toEntries([
      api('a', 'opus', date),
      api('b', 'opus', date, { allowed_fallback_models: [] }),
      api('c', 'opus', date, { allowed_fallback_models: null }),
      api('d', 'haiku', date, { allowed_fallback_models: null }),
    ]).map((m) => m.fallbacks)).toEqual([true, false, true, false]);
  });
});

describe('resolveModel', () => {
  const models = toEntries([
    api('opus-9', 'opus', '2027-01-01T00:00:00Z'),
    api('opus-8', 'opus', '2026-01-01T00:00:00Z'),
  ]);

  it('follows the newest model of a line', () => {
    expect(resolveModel('latest:opus', models).id).toBe('opus-9');
  });

  it('uses the built-in model when the line is not listed', () => {
    expect(resolveModel('latest:haiku', models)).toMatchObject({ id: 'claude-haiku-5-5', fallbacks: false });
    expect(resolveModel(DEFAULTS.model, []).id).toBe('claude-opus-5-6');
  });

  it('keeps a pinned model, listed or not', () => {
    expect(resolveModel('opus-8', models).id).toBe('opus-8');
    expect(resolveModel('claude-opus-5-5', models)).toEqual({ id: 'claude-opus-5-5', fallbacks: true });
  });
});

describe('isStale', () => {
  it('is stale when missing, older than a day or dated in the future', () => {
    const at = 1_000_000_000;
    const cache = { at, models: BUILT_IN_MODELS };
    expect(isStale(undefined, at)).toBe(true);
    expect(isStale(cache, at + MODEL_CACHE_MS)).toBe(false);
    expect(isStale(cache, at + MODEL_CACHE_MS + 1)).toBe(true);
    expect(isStale(cache, at - 1)).toBe(true);
  });
});

describe('fromSaved', () => {
  it('defaults to the latest Opus', () => {
    expect(fromSaved(undefined)).toEqual(DEFAULTS);
    expect(DEFAULTS.model).toBe('latest:opus');
  });

  it('moves the models of old settings to "latest" and keeps the rest', () => {
    const s = fromSaved({ model: 'claude-sonnet-5-5', apiKey: 'k', minGroupSize: 4 });
    expect(s).toEqual({ ...DEFAULTS, model: 'latest:sonnet', apiKey: 'k', minGroupSize: 4 });
  });

  it('leaves the same model alone once it was pinned in the new version', () => {
    expect(fromSaved({ version: 2, model: 'claude-opus-5-5' }).model).toBe('claude-opus-5-5');
  });
});

describe('readPlan', () => {
  const answer = (stop_reason: string, text: string) => ({ stop_reason, content: [{ type: 'thinking' }, { type: 'text', text }] });

  it('reads a finished answer', () => {
    expect(readPlan(answer('end_turn', '{"groups":[]}'))).toEqual({ groups: [] });
  });

  it('explains a cut-off, refused or malformed answer', () => {
    expect(() => readPlan(answer('max_tokens', '{"gro'))).toThrow('Too many tabs');
    expect(() => readPlan(answer('refusal', ''))).toThrow('declined');
    expect(() => readPlan(answer('schema_enforcement_failed', '{"gro'))).toThrow('could not be read');
    expect(() => readPlan(answer('end_turn', '{"groups":1}'))).toThrow('could not be read');
    expect(() => readPlan({ stop_reason: 'end_turn', content: [] })).toThrow('could not be read');
  });
});
