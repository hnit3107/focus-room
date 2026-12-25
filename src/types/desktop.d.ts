import type { PomodoroMode, PomodoroStatus, ThemeMode } from './index';

export type MiniTimerCommand = 'stopAlarm' | 'togglePlay' | 'reset';

export interface DesktopTimerSnapshot {
  timeText: string;
  mode: PomodoroMode;
  modeLabel: string;
  status: PomodoroStatus;
  progress: number;
  alarmRinging: boolean;
  alarmMessage: string | null;
  theme: ThemeMode;
}

export interface DesktopAppBridge {
  isDesktop: boolean;
  platform: string;
  syncTimerState?: (state: DesktopTimerSnapshot) => void;
  enterBackgroundMiniMode?: () => void;
  setMinimizeToMiniTimer?: (enabled: boolean) => void;
  onMiniCommand?: (callback: (command: MiniTimerCommand) => void) => () => void;
}

interface DocumentPictureInPictureAPI {
  requestWindow: (options?: { width?: number; height?: number }) => Promise<Window>;
}

declare global {
  interface Window {
    desktopApp?: DesktopAppBridge;
    documentPictureInPicture?: DocumentPictureInPictureAPI;
  }
}
