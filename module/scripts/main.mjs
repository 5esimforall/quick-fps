// @ts-check
import {createFPSPanel} from './panel.mjs';

/** @typedef {import('../../types/panel.d.ts').FPSPanel} FPSPanel */

/**
 * Convert panel format placeholders to string values required by Localization#format.
 * @param {Record<string, unknown> | undefined} data
 * @returns {Record<string, string> | undefined}
 */
function formatData(data) {
  if (!data) return undefined;
  /** @type {Record<string, string>} */
  const formatted = {};
  for (const [key, value] of Object.entries(data)) {
    if (value !== undefined) formatted[key] = String(value);
  }
  return formatted;
}

/** @type {FPSPanel | undefined} */
let panel;
Hooks.once('ready', () => {
  const settings = typeof game !== 'undefined' ? game.settings : undefined;
  const i18n = typeof game !== 'undefined' ? game.i18n : undefined;
  if (!settings || !i18n) return;
  panel = createFPSPanel({
    document,
    settings: {
      get: (namespace, key) => settings.get(namespace, key) ?? 60,
      set: (namespace, key, value) => settings.set(namespace, key, value)
    },
    localize: key => i18n.localize(key),
    format: (key, data) => i18n.format(key, formatData(data)),
    canApply: () => Boolean(typeof canvas !== 'undefined' && canvas?.app?.renderer),
    isMaximumMode: () => typeof CONST !== 'undefined'
      && settings.get('core', 'performanceMode') === CONST.CANVAS_PERFORMANCE_MODES.MAX,
    notifyError: message => {
      if (typeof ui !== 'undefined') ui.notifications?.error(message);
    },
    logError: error => console.error('quick-fps | Failed to apply FPS setting', error)
  });
  // Settings may already have rendered before the ready hook.
  if (typeof ui !== 'undefined' && ui.settings?.element) panel.mount(ui.settings.element);
});

Hooks.on('renderSettings', (_app, html) => panel?.mount(html));
Hooks.on('clientSettingChanged', key => {
  if (key === 'core.maxFPS' || key === 'core.performanceMode') panel?.refresh();
});
Hooks.on('canvasReady', () => panel?.refresh());
Hooks.on('canvasTearDown', () => panel?.refresh());
