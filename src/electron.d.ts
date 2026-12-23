import type { CutbeamAPI } from '../electron/preload';

declare global {
  interface Window {
    cutbeam: CutbeamAPI;
  }
}

export {};
