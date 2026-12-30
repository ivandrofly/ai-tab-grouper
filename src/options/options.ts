import { DEFAULTS, loadModelCache, loadSettings, saveSettings, type Settings } from '../lib/settings';
import { BUILT_IN_MODELS, LATEST_LINES, latestChoice, newestOf, type ModelEntry } from '../lib/models';
import { send } from '../lib/messages';

const SAVED_MS = 2000;

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const els = {
  form: $<HTMLFormElement>('#form'),
  apiKey: $<HTMLInputElement>('#apiKey'),
  reveal: $<HTMLButtonElement>('#reveal'),
  test: $<HTMLButtonElement>('#test'),
  testResult: $('#test-result'),
  model: $<HTMLSelectElement>('#model'),
  modelStatus: $('#model-status'),
  minGroupSize: $<HTMLInputElement>('#minGroupSize'),
  stripQuery: $<HTMLInputElement>('#stripQuery'),
  collapseNew: $<HTMLInputElement>('#collapseNew'),
  saved: $('#saved'),
};

function optgroup(label: string, options: HTMLOptionElement[]): HTMLOptGroupElement {
  const group = document.createElement('optgroup');
  group.label = label;
  group.append(...options);
  return group;
}

function showModels(models: ModelEntry[], selected = els.model.value) {
  const latest = LATEST_LINES.flatMap((line) => {
    const m = newestOf(line, models);
    const title = line[0]!.toUpperCase() + line.slice(1);
    return m ? [new Option(`Latest ${title} (${m.name})`, latestChoice(line))] : [];
  });
  els.model.replaceChildren(
    optgroup('Latest (updates automatically)', latest),
    optgroup('Specific version', models.map((m) => new Option(m.name, m.id))),
  );
  selectModel(selected);
}

function selectModel(choice: string) {
  // Keep a choice that is no longer listed selectable.
  if (![...els.model.options].some((o) => o.value === choice)) els.model.append(new Option(choice, choice));
  els.model.value = choice;
}

async function refreshModels() {
  const apiKey = els.apiKey.value.trim();
  if (!apiKey) return;
  try {
    const { models } = await send({ type: 'refreshModels', apiKey });
    showModels(models);
    els.modelStatus.textContent = '';
  } catch {
    els.modelStatus.textContent = 'Could not refresh the model list, so it may be out of date.';
  }
}

function fill(s: Settings) {
  els.apiKey.value = s.apiKey;
  selectModel(s.model);
  els.minGroupSize.value = String(s.minGroupSize);
  els.stripQuery.checked = s.stripQuery;
  els.collapseNew.checked = s.collapseNew;
}

function read(): Settings {
  const min = Math.round(Number(els.minGroupSize.value));
  return {
    apiKey: els.apiKey.value.trim(),
    model: els.model.value,
    minGroupSize: Number.isFinite(min) ? Math.min(10, Math.max(1, min)) : DEFAULTS.minGroupSize,
    stripQuery: els.stripQuery.checked,
    collapseNew: els.collapseNew.checked,
  };
}

let savedTimer: ReturnType<typeof setTimeout> | undefined;
async function save() {
  fill(await saveSettings(read()));
  els.saved.textContent = 'Saved.';
  clearTimeout(savedTimer);
  savedTimer = setTimeout(() => { els.saved.textContent = ''; }, SAVED_MS);
}

async function testKey() {
  const { apiKey, model } = read();
  if (!apiKey) {
    showResult('Enter an API key first.', false);
    return;
  }
  els.test.disabled = true;
  showResult('Checking…', null);
  try {
    const { name, models } = await send({ type: 'testKey', apiKey, model });
    showModels(models);
    els.modelStatus.textContent = '';
    showResult(`Key works with ${name}.`, true);
  } catch (err) {
    showResult((err as Error).message, false);
  } finally {
    els.test.disabled = false;
  }
}

function showResult(text: string, ok: boolean | null) {
  els.testResult.textContent = text;
  els.testResult.classList.toggle('ok', ok === true);
  els.testResult.classList.toggle('error', ok === false);
}

els.form.addEventListener('change', async (e) => {
  await save();
  if (e.target === els.apiKey) await refreshModels();
});
els.form.addEventListener('submit', (e) => {
  e.preventDefault();
  save();
});
els.test.addEventListener('click', testKey);
els.reveal.addEventListener('click', () => {
  const hidden = els.apiKey.type === 'password';
  els.apiKey.type = hidden ? 'text' : 'password';
  els.reveal.textContent = hidden ? 'Hide' : 'Show';
});

async function init() {
  const [settings, cache] = await Promise.all([loadSettings(), loadModelCache()]);
  showModels(cache?.models ?? BUILT_IN_MODELS, settings.model);
  fill(settings);
  await refreshModels();
}
init();
