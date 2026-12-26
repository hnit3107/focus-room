export type ThemeMode = 'dark' | 'light';

export type PomodoroMode = 'focus' | 'shortBreak' | 'longBreak';

export type PomodoroStatus = 'idle' | 'running' | 'paused';

export type ChimeStyle = 'bowl' | 'piano' | 'wood';

export interface PomodoroDurations {
  focus: number;
  shortBreak: number;
  longBreak: number;
}

export type SoundChannelId =
  | 'rain'
  | 'cafe'
  | 'keyboard'
  | 'fireplace'
  | 'night'
  | 'fan';

export type SoundPresetId = 'nightRain' | 'cozyCafe' | 'deadline';

export interface SoundChannelState {
  enabled: boolean;
  volume: number; // 0 to 1
}

export interface SoundPreset {
  id: SoundPresetId;
  label: string;
  description: string;
  volumes: Record<SoundChannelId, number>;
}

export interface CustomSoundPreset {
  id: string;
  label: string;
  volumes: Record<SoundChannelId, number>;
}

export interface YoutubeTrack {
  id: string;
  title: string;
  url: string;
  videoId?: string;
  playlistId?: string;
  addedAt: number;
}

export type NoteColor = 'butter' | 'sage' | 'blush' | 'mist';

export type NoteTag = 'study' | 'reading' | 'project' | 'personal';

export interface StickyNote {
  id: string;
  content: string;
  color: NoteColor;
  completed: boolean;
  rotation: number; // -1.5 to +1.5 degrees
  orderIndex?: number;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number | null;
  tag?: NoteTag;
  estimatedSessions?: number;
  completedSessions?: number;
}

export interface DailyFocusRecord {
  minutes: number;
  sessions: number;
}

export type ChartRange = 7 | 30;

export type HistoryViewMode = 'chart' | 'calendar' | 'heatmap';
