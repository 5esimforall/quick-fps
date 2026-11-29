import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
import {createFPSPanel, PRESETS} from '../module/scripts/panel.mjs';

const cn = JSON.parse(await readFile(new URL('../module/lang/cn.json', import.meta.url)));
const template = '<section class="settings"><h4>游戏设置</h4><button data-app="configure">配置设定</button><button data-app="controls">操控设置</button></section>';
function fixture() {
  const dom = new JSDOM(`<main id="settings">${template}</main>`);
  const document = dom.window.document;
  const state = {fps: 60, available: true, maximum: false};
  const writes = [], errors = [], logs = [];
  const settings = {
    get: (ns, key) => { assert.equal(ns, 'core'); assert.equal(key, 'maxFPS'); return state.fps; },
    set: async (ns, key, fps) => { writes.push([ns, key, fps]); state.fps = fps; }
  };
  const panel = createFPSPanel({document, settings,
    localize: key => cn[key], format: (key, {fps}) => cn[key].replace('{fps}', fps),
    canApply: () => state.available, isMaximumMode: () => state.maximum,
    notifyError: message => errors.push(message), logError: error => logs.push(error)
  });
  const root = document.querySelector('main');
  panel.mount(root);
  return {dom, document, state, writes, errors, logs, settings, panel, root};
}

test('places an accessible stepped slider immediately below Configure Settings', () => {
  const {root} = fixture();
  const panel = root.querySelector('[data-app="configure"]').nextElementSibling;
  assert.equal(panel.className, 'quick-fps');
  assert.equal(panel.getAttribute('aria-label'), '帧率上限');
  const slider = panel.querySelector('input[type="range"]');
  assert.equal(slider.min, '10'); assert.equal(slider.max, '60'); assert.equal(slider.step, '10');
  assert.deepEqual([...panel.querySelectorAll('.quick-fps__ticks span')].map(b => Number(b.textContent)), PRESETS);
  assert.equal(slider.value, '60');
  assert.equal(slider.getAttribute('aria-label'), '帧率上限');
  assert.equal(panel.querySelectorAll('button').length, 0);
  assert.equal(panel.querySelector('.quick-fps__hint').hidden, true);
  assert.equal(panel.querySelector('.quick-fps__hint').textContent, '');
  assert.equal(panel.nextElementSibling.dataset.app, 'controls');
});

test('all presets persist exclusively through core.maxFPS; current preset is a no-op', async () => {
  const {panel, state, writes} = fixture();
  assert.equal(await panel.apply(60), true);
  assert.equal(writes.length, 0);
  for (const fps of PRESETS) {
    assert.equal(await panel.apply(fps), true);
    assert.equal(state.fps, fps);
  }
  assert.deepEqual(writes, PRESETS.map(fps => ['core', 'maxFPS', fps]));
});

test('drag previews without writes; release commits once without bubbling', async () => {
  const {root, dom, state, writes} = fixture();
  let bubbled = false;
  root.addEventListener('change', () => { bubbled = true; });
  const slider = root.querySelector('input[type="range"]');
  for (const fps of [50, 40, 30]) {
    slider.value = String(fps);
    slider.dispatchEvent(new dom.window.Event('input', {bubbles: true}));
  }
  assert.equal(writes.length, 0);
  assert.equal(state.fps, 60);
  assert.equal(root.querySelector('.quick-fps__current').textContent, '预览：30 FPS');
  assert.equal(slider.getAttribute('aria-valuetext'), '预览：30 FPS');
  slider.dispatchEvent(new dom.window.Event('change', {bubbles: true}));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(state.fps, 30);
  assert.equal(writes.length, 1);
  assert.equal(bubbled, false);
  assert.equal(slider.value, '30');
  assert.equal(root.querySelector('.quick-fps__current').textContent, '当前：30 FPS');
});

test('returning to the saved value clears preview without writing', async () => {
  const {root, dom, panel, writes} = fixture();
  const slider = root.querySelector('input[type="range"]');
  slider.value = '60';
  slider.dispatchEvent(new dom.window.Event('input'));
  await panel.apply(60);
  assert.equal(writes.length, 0);
  assert.equal(root.querySelector('.quick-fps__current').textContent, '当前：60 FPS');
});

test('repeated renders are idempotent, including jQuery-wrapped input', () => {
  const {panel, root} = fixture();
  panel.mount(root); panel.mount([root]);
  assert.equal(root.querySelectorAll('.quick-fps').length, 1);
  assert.equal(panel.mount(null), false);
  assert.equal(panel.mount({}), false);
});

test('invalid values and unavailable canvas do not write settings', async () => {
  const {panel, state, writes, root} = fixture();
  for (const fps of [0, 15, 120, NaN, null, '30']) assert.equal(await panel.apply(fps), false);
  state.available = false;
  panel.refresh();
  assert.equal(await panel.apply(30), false);
  assert.equal(writes.length, 0);
  assert.ok([...root.querySelectorAll('input[type="range"]')].every(b => b.disabled));
  state.available = true; panel.refresh();
  assert.ok([...root.querySelectorAll('input[type="range"]')].every(b => !b.disabled));
});

test('serializes rapid changes and disables all visible panels while saving', async () => {
  const {panel, settings, state, document, root} = fixture();
  const popout = document.createElement('aside');
  popout.innerHTML = template; document.body.append(popout); panel.mount(popout);
  let finish;
  settings.set = () => new Promise(resolve => { finish = () => { state.fps = 20; resolve(20); }; });
  const first = panel.apply(20);
  assert.ok([...document.querySelectorAll('input[type="range"]')].every(b => b.disabled));
  assert.equal(await panel.apply(30), false);
  // A render while pending inherits the busy state.
  panel.mount(root);
  assert.equal(root.querySelector('.quick-fps').getAttribute('aria-busy'), 'true');
  finish(); await first;
  assert.equal(document.querySelectorAll('input[type="range"]').length, 2);
  assert.ok([...document.querySelectorAll('input[type="range"]')].every(input => input.value === '20'));
  assert.ok([...document.querySelectorAll('input[type="range"]')].every(b => !b.disabled));
});

test('setting errors are reported and do not leave controls stuck', async () => {
  const {panel, settings, errors, logs, root} = fixture();
  settings.set = async () => { throw new Error('storage denied'); };
  assert.equal(await panel.apply(20), false);
  assert.equal(errors.length, 1); assert.equal(logs.length, 1);
  assert.equal(root.querySelector('input[type="range"]').value, '60');
  assert.equal(root.querySelector('.quick-fps').getAttribute('aria-busy'), 'false');
  assert.ok([...root.querySelectorAll('input[type="range"]')].every(b => !b.disabled));
});

test('refresh reflects external edits and explains native Maximum-mode unlimited behavior', () => {
  const {panel, state, root} = fixture();
  state.fps = 40; panel.refresh();
  assert.equal(root.querySelector('input[type="range"]').value, '40');
  state.maximum = true; state.fps = 60; panel.refresh();
  assert.equal(root.querySelector('.quick-fps__current').textContent, '当前：不限帧率');
  assert.match(root.querySelector('input[type="range"]').getAttribute('aria-valuetext'), /不限帧率/);
  state.fps = 30; panel.refresh();
  assert.equal(root.querySelector('.quick-fps__current').textContent, '当前：30 FPS');
});

test('localizations contain identical keys and manifest references exist', async () => {
  const base = new URL('../module/', import.meta.url);
  const manifest = JSON.parse(await readFile(new URL('module.json', base)));
  const en = JSON.parse(await readFile(new URL('lang/en.json', base)));
  assert.deepEqual(Object.keys(cn).sort(), Object.keys(en).sort());
  for (const path of [...manifest.esmodules, ...manifest.styles, ...manifest.languages.map(l => l.path)]) {
    assert.ok((await readFile(new URL(path, base))).length);
  }
  assert.equal(manifest.id, 'quick-fps');
  assert.equal(manifest.compatibility.maximum, '13');
});

test('V13 hooks mount existing and newly rendered settings, and sync native changes', async () => {
  const {document, root} = fixture();
  root.querySelector('.quick-fps').remove();
  const hooks = new Map();
  let fps = 50;
  const mocks = {
    document, Hooks: {once: (key, fn) => hooks.set(key, fn), on: (key, fn) => hooks.set(key, fn)},
    game: {settings: {get: (_ns, key) => key === 'maxFPS' ? fps : 2}, i18n: {
      localize: key => cn[key], format: (key, data) => cn[key].replace('{fps}', data.fps)
    }},
    ui: {settings: {element: root}, notifications: {error: assert.fail}},
    canvas: {app: {renderer: {}}}, CONST: {CANVAS_PERFORMANCE_MODES: {MAX: 3}}
  };
  const previous = new Map(Object.keys(mocks).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  try {
    for (const [key, value] of Object.entries(mocks)) Object.defineProperty(globalThis, key, {value, configurable: true});
    await import(`../module/scripts/main.mjs?test=${Date.now()}`);
    hooks.get('renderSettings')({}, root); // Before ready is harmless.
    hooks.get('ready')();
    assert.equal(root.querySelector('input[type="range"]').value, '50');
    fps = 20; hooks.get('clientSettingChanged')('core.maxFPS');
    assert.equal(root.querySelector('input[type="range"]').value, '20');
    hooks.get('renderSettings')({}, root);
    assert.equal(root.querySelectorAll('.quick-fps').length, 1);
    mocks.canvas.app = null; hooks.get('canvasTearDown')();
    assert.ok(root.querySelector('input[type="range"]').disabled);
    mocks.canvas.app = {renderer: {}}; hooks.get('canvasReady')();
    assert.ok(!root.querySelector('input[type="range"]').disabled);
  } finally {
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key];
    }
  }
});

test('main entrypoint stringifies format args, delegates settings.set, defaults null maxFPS, and tolerates missing canvas', async () => {
  const {dom, document, root} = fixture();
  root.querySelector('.quick-fps').remove();
  const hooks = new Map();
  const formatCalls = [], setCalls = [];
  let fps = null;
  const mocks = {
    document, Hooks: {once: (key, fn) => hooks.set(key, fn), on: (key, fn) => hooks.set(key, fn)},
    game: {
      settings: {
        get: (_ns, key) => key === 'maxFPS' ? fps : 3,
        set: async (ns, key, value) => { setCalls.push([ns, key, value]); fps = value; }
      },
      i18n: {
        localize: key => cn[key],
        format: (key, data) => { formatCalls.push([key, data]); return cn[key].replace('{fps}', data.fps); }
      }
    },
    ui: {settings: {element: root}, notifications: {error: assert.fail}},
    CONST: {CANVAS_PERFORMANCE_MODES: {MAX: 3}}
  };
  const previous = new Map([...Object.keys(mocks), 'canvas'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  try {
    delete globalThis.canvas;
    for (const [key, value] of Object.entries(mocks)) Object.defineProperty(globalThis, key, {value, configurable: true});
    await import(`../module/scripts/main.mjs?test=${Date.now()}-safe`);
    hooks.get('ready')();
    const slider = root.querySelector('input[type="range"]');
    assert.equal(slider.value, '60');
    assert.equal(slider.disabled, true);
    assert.deepEqual(formatCalls, []);
    Object.defineProperty(globalThis, 'canvas', {value: {app: {renderer: {}}}, configurable: true});
    fps = 30;
    hooks.get('canvasReady')();
    assert.equal(slider.disabled, false);
    assert.deepEqual(formatCalls.at(-1), ['QUICKFPS.Current', {fps: '30'}]);
    assert.equal(typeof formatCalls.at(-1)[1].fps, 'string');
    slider.value = '40';
    slider.dispatchEvent(new dom.window.Event('change', {bubbles: true}));
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(setCalls, [['core', 'maxFPS', 40]]);
  } finally {
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key];
    }
  }
});
