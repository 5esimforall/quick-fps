export type FPSPreset = 10 | 20 | 30 | 40 | 50 | 60;

export interface FPSPanelSettings {
  get(namespace: 'core', key: 'maxFPS'): number;
  set(namespace: 'core', key: 'maxFPS', value: FPSPreset): Promise<unknown>;
}

export interface FPSPanelOptions {
  document: Document;
  settings: FPSPanelSettings;
  localize: (key: string) => string;
  format: (key: string, data?: Record<string, unknown>) => string;
  canApply: () => boolean;
  isMaximumMode: () => boolean;
  notifyError: (message: string) => void;
  logError: (error: unknown) => void;
}

export interface MountTargetLike {
  querySelector?(selectors: string): Element | null;
  [index: number]: ParentNode | undefined;
}

export type MountTarget = ParentNode | MountTargetLike | null | undefined;

export interface FPSPanel {
  mount(html: MountTarget): boolean;
  refresh(): void;
  apply(fps: number): Promise<boolean>;
}
