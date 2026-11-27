import {createFPSPanel} from './panel.mjs';

let panel;
Hooks.once('ready', () => {
  panel = createFPSPanel({
    document,
    settings: game.settings,
    localize: key => game.i18n.localize(key),
    format: (key, data) => game.i18n.format(key, data),
    canApply: () => Boolean(globalThis.canvas?.app?.renderer),
    isMaximumMode: () => game.settings.get('core', 'performanceMode') === CONST.CANVAS_PERFORMANCE_MODES.MAX,
    notifyError: message => ui.notifications.error(message),
    logError: error => console.error('quick-fps | Failed to apply FPS setting', error)
  });
  // Settings may already have rendered before the ready hook.
  if (ui.settings?.element) panel.mount(ui.settings.element);
});

Hooks.on('renderSettings', (_app, html) => panel?.mount(html));
Hooks.on('clientSettingChanged', key => {
  if (key === 'core.maxFPS' || key === 'core.performanceMode') panel?.refresh();
});
Hooks.on('canvasReady', () => panel?.refresh());
Hooks.on('canvasTearDown', () => panel?.refresh());
