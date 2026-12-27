import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type {
  CustomSoundPreset,
  SoundChannelId,
  SoundChannelState,
  SoundPreset,
  SoundPresetId,
  YoutubeTrack,
} from '../types';
import { ambientAudioEngine } from '../audio/engine';
import { parseYoutubeUrl, sanitizeYoutubeTracks } from '../utils/youtube';

export const ALL_CHANNEL_IDS: SoundChannelId[] = [
  'rain',
  'cafe',
  'keyboard',
  'fireplace',
  'night',
  'fan',
];

export const SOUND_PRESETS: SoundPreset[] = [
  {
    id: 'nightRain',
    label: 'Mưa đêm',
    description: 'Mưa rào êm và vài tiếng gõ phím khẽ',
    volumes: { rain: 0.72, cafe: 0, keyboard: 0.18, fireplace: 0, night: 0, fan: 0 },
  },
  {
    id: 'cozyCafe',
    label: 'Quán quen',
    description: 'Không gian quán cà phê ấm và mưa xa',
    volumes: { rain: 0.25, cafe: 0.68, keyboard: 0.22, fireplace: 0, night: 0, fan: 0 },
  },
  {
    id: 'deadline',
    label: 'Chạy deadline',
    description: 'Nhịp phím cơ đều tay giữa nền mưa dịu',
    volumes: { rain: 0.4, cafe: 0.3, keyboard: 0.65, fireplace: 0, night: 0, fan: 0 },
  },
];

export const DEFAULT_CHANNELS: Record<SoundChannelId, SoundChannelState> = {
  rain: { enabled: false, volume: 0.65 },
  cafe: { enabled: false, volume: 0.55 },
  keyboard: { enabled: false, volume: 0.5 },
  fireplace: { enabled: false, volume: 0.55 },
  night: { enabled: false, volume: 0.5 },
  fan: { enabled: false, volume: 0.45 },
};

export const DEFAULT_YOUTUBE_TRACKS: YoutubeTrack[] = [
  {
    id: 'starter-lofi-girl',
    title: 'Lofi Girl — Beats to relax/study to',
    url: 'https://www.youtube.com/watch?v=jfKfPfyJRdk',
    videoId: 'jfKfPfyJRdk',
    addedAt: 0,
  },
];

interface AudioStoreState {
  channels: Record<SoundChannelId, SoundChannelState>;
  masterVolume: number;
  isMuted: boolean;
  activePreset: string | null; // preset id or custom preset id
  customPresets: CustomSoundPreset[];
  rainVisualEnabled: boolean;
  youtubeTracks: YoutubeTrack[];
  youtubeMuted: boolean;
  youtubeVolume: number; // 0 to 100
  updatedAt: number;

  // Runtime-only flags (never persisted)
  isEngineActive: boolean;
  sleepEndTime: number | null;
  sleepMinutes: number | null;
  playingYoutubeId: string | null;
  quickPlayTrack: YoutubeTrack | null;

  toggleChannel: (id: SoundChannelId) => void;
  setChannelVolume: (id: SoundChannelId, volume: number) => void;
  setMasterVolume: (volume: number) => void;
  toggleMute: () => void;
  toggleYoutubeMute: () => void;
  setYoutubeVolume: (volume: number) => void;
  applyPreset: (presetId: SoundPresetId) => void;
  saveCustomPreset: (label: string) => void;
  deleteCustomPreset: (id: string) => void;
  applyCustomPreset: (id: string) => void;
  setSleepTimer: (minutes: number | null) => void;
  checkSleepTimer: () => void;
  toggleRainVisual: () => void;
  resumeSavedMix: () => void;
  hasAnyEnabledChannel: () => boolean;
  addYoutubeTrack: (
    url: string,
    customTitle?: string,
  ) => { ok: true; id: string; normalizedUrl: string } | { ok: false; error: string };
  updateYoutubeTrackTitle: (id: string, title: string) => void;
  removeYoutubeTrack: (id: string) => void;
  playYoutubeTrack: (id: string | null) => void;
  playQuickYoutubeTrack: (track: YoutubeTrack | null) => void;
}

function anyChannelEnabled(channels: Record<SoundChannelId, SoundChannelState>): boolean {
  return ALL_CHANNEL_IDS.some((id) => channels[id]?.enabled);
}

function syncAudioEngine(
  state: Pick<AudioStoreState, 'channels' | 'masterVolume' | 'isMuted' | 'isEngineActive'>,
) {
  ambientAudioEngine.sync({
    channels: state.channels,
    masterVolume: state.masterVolume,
    isMuted: state.isMuted,
    engineActive: state.isEngineActive,
  });
}

function createCustomPresetId(): string {
  return `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

type AudioPrefsDirtyListener = () => void;
const audioDirtyListeners = new Set<AudioPrefsDirtyListener>();

export function onAudioPrefsDirty(listener: AudioPrefsDirtyListener): () => void {
  audioDirtyListeners.add(listener);
  return () => {
    audioDirtyListeners.delete(listener);
  };
}

function emitAudioDirty() {
  audioDirtyListeners.forEach((fn) => fn());
}

export const useAudioStore = create<AudioStoreState>()(
  persist(
    (set, get) => ({
      channels: DEFAULT_CHANNELS,
      masterVolume: 0.65,
      isMuted: false,
      activePreset: null,
      customPresets: [],
      rainVisualEnabled: true,
      youtubeTracks: DEFAULT_YOUTUBE_TRACKS,
      youtubeMuted: false,
      youtubeVolume: 75,
      updatedAt: 0,

      isEngineActive: false,
      sleepEndTime: null,
      sleepMinutes: null,
      playingYoutubeId: null,
      quickPlayTrack: null,

      toggleChannel: (id) => {
        const current = get();
        const prevCh = current.channels[id] ?? DEFAULT_CHANNELS[id];
        const nextEnabled = !prevCh.enabled;
        const nextVolume = nextEnabled && prevCh.volume === 0 ? 0.6 : prevCh.volume;
        const nextState = {
          channels: {
            ...current.channels,
            [id]: { enabled: nextEnabled, volume: nextVolume },
          },
          isMuted: nextEnabled ? false : current.isMuted,
          masterVolume: nextEnabled && current.masterVolume === 0 ? 0.65 : current.masterVolume,
          activePreset: null,
          isEngineActive: nextEnabled ? true : current.isEngineActive,
        };
        set(nextState);
        syncAudioEngine({ ...current, ...nextState });
      },

      setChannelVolume: (id, volume) => {
        const clamped = Math.max(0, Math.min(1, volume));
        const current = get();
        const prevCh = current.channels[id] ?? DEFAULT_CHANNELS[id];
        const shouldActivate = clamped > 0;
        const nextState = {
          channels: {
            ...current.channels,
            [id]: {
              enabled: shouldActivate ? true : prevCh.enabled,
              volume: clamped,
            },
          },
          activePreset: null,
          isEngineActive: shouldActivate ? true : current.isEngineActive,
          isMuted: shouldActivate ? false : current.isMuted,
          masterVolume: shouldActivate && current.masterVolume === 0 ? 0.65 : current.masterVolume,
        };
        set(nextState);
        syncAudioEngine({ ...current, ...nextState });
      },

      setMasterVolume: (volume) => {
        const clamped = Math.max(0, Math.min(1, volume));
        const current = get();
        const hasEnabled = anyChannelEnabled(current.channels);
        const shouldActivate = clamped > 0 && hasEnabled;
        const nextState = {
          masterVolume: clamped,
          isMuted: clamped === 0 ? true : shouldActivate ? false : current.isMuted,
          isEngineActive: shouldActivate ? true : current.isEngineActive,
        };
        set(nextState);
        syncAudioEngine({ ...current, ...nextState });
      },

      toggleMute: () => {
        const current = get();
        const nextMuted = !current.isMuted;
        const hasEnabled = anyChannelEnabled(current.channels);
        const nextState = {
          isMuted: nextMuted,
          masterVolume: !nextMuted && current.masterVolume === 0 ? 0.65 : current.masterVolume,
          isEngineActive: !nextMuted && hasEnabled ? true : current.isEngineActive,
        };
        set(nextState);
        syncAudioEngine({ ...current, ...nextState });
      },

      toggleYoutubeMute: () =>
        set((state) => ({
          youtubeMuted: !state.youtubeMuted,
          youtubeVolume: state.youtubeMuted && state.youtubeVolume === 0 ? 60 : state.youtubeVolume,
        })),

      setYoutubeVolume: (volume) => {
        const clamped = Math.max(0, Math.min(100, Math.round(volume)));
        set({
          youtubeVolume: clamped,
          youtubeMuted: clamped === 0,
        });
      },

      applyPreset: (presetId) => {
        const preset = SOUND_PRESETS.find((p) => p.id === presetId);
        if (!preset) return;
        const current = get();
        const nextChannels = {} as Record<SoundChannelId, SoundChannelState>;
        ALL_CHANNEL_IDS.forEach((id) => {
          const v = preset.volumes[id] ?? 0;
          nextChannels[id] = { enabled: v > 0, volume: v };
        });
        const nextState = {
          channels: nextChannels,
          isMuted: false,
          masterVolume: current.masterVolume === 0 ? 0.65 : current.masterVolume,
          activePreset: presetId,
          isEngineActive: true,
        };
        set(nextState);
        syncAudioEngine({ ...current, ...nextState });
      },

      saveCustomPreset: (label) => {
        const trimmed = label.trim();
        if (!trimmed) return;
        const current = get();
        const volumes = {} as Record<SoundChannelId, number>;
        ALL_CHANNEL_IDS.forEach((id) => {
          const ch = current.channels[id];
          volumes[id] = ch?.enabled ? ch.volume : 0;
        });
        const id = createCustomPresetId();
        const newPreset: CustomSoundPreset = { id, label: trimmed, volumes };
        set({
          customPresets: [...current.customPresets, newPreset],
          activePreset: id,
          updatedAt: Date.now(),
        });
        emitAudioDirty();
      },

      deleteCustomPreset: (id) => {
        const current = get();
        set({
          customPresets: current.customPresets.filter((p) => p.id !== id),
          activePreset: current.activePreset === id ? null : current.activePreset,
          updatedAt: Date.now(),
        });
        emitAudioDirty();
      },

      applyCustomPreset: (id) => {
        const current = get();
        const preset = current.customPresets.find((p) => p.id === id);
        if (!preset) return;
        const nextChannels = {} as Record<SoundChannelId, SoundChannelState>;
        ALL_CHANNEL_IDS.forEach((chId) => {
          const v = preset.volumes[chId] ?? 0;
          nextChannels[chId] = { enabled: v > 0, volume: v };
        });
        const nextState = {
          channels: nextChannels,
          isMuted: false,
          masterVolume: current.masterVolume === 0 ? 0.65 : current.masterVolume,
          activePreset: id,
          isEngineActive: true,
        };
        set(nextState);
        syncAudioEngine({ ...current, ...nextState });
      },

      setSleepTimer: (minutes) => {
        if (minutes === null || minutes <= 0) {
          set({ sleepEndTime: null, sleepMinutes: null });
          return;
        }
        set({
          sleepMinutes: minutes,
          sleepEndTime: Date.now() + minutes * 60_000,
        });
      },

      checkSleepTimer: () => {
        const current = get();
        if (current.sleepEndTime === null) return;
        if (Date.now() >= current.sleepEndTime) {
          const nextState = {
            isMuted: true,
            youtubeMuted: true,
            sleepEndTime: null,
            sleepMinutes: null,
          };
          set(nextState);
          syncAudioEngine({ ...current, ...nextState });
        }
      },

      toggleRainVisual: () => {
        set((state) => ({ rainVisualEnabled: !state.rainVisualEnabled, updatedAt: Date.now() }));
        emitAudioDirty();
      },

      resumeSavedMix: () => {
        const current = get();
        const nextState = {
          isEngineActive: true,
          isMuted: false,
          masterVolume: current.masterVolume === 0 ? 0.65 : current.masterVolume,
        };
        set(nextState);
        syncAudioEngine({ ...current, ...nextState });
      },

      hasAnyEnabledChannel: () => anyChannelEnabled(get().channels),

      addYoutubeTrack: (rawUrl, customTitle) => {
        const parsed = parseYoutubeUrl(rawUrl);
        if (!parsed) {
          return {
            ok: false,
            error: 'Link YouTube chưa hợp lệ. Hỗ trợ youtube.com, youtu.be, music.youtube.com và playlist.',
          };
        }
        const current = get();
        const existing = current.youtubeTracks.find(
          (t) =>
            (parsed.videoId && t.videoId === parsed.videoId && !parsed.playlistId && !t.playlistId) ||
            (parsed.playlistId && t.playlistId === parsed.playlistId && !parsed.videoId && !t.videoId),
        );
        if (existing) {
          set({ playingYoutubeId: existing.id, quickPlayTrack: null });
          return { ok: true, id: existing.id, normalizedUrl: existing.url };
        }

        const id = `yt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const fallbackTitle = parsed.playlistId
          ? `Playlist YouTube (${parsed.playlistId.slice(0, 6)})`
          : `Nhạc YouTube (${parsed.videoId})`;
        const track: YoutubeTrack = {
          id,
          title: customTitle?.trim() || fallbackTitle,
          url: parsed.normalizedUrl,
          videoId: parsed.videoId,
          playlistId: parsed.playlistId,
          addedAt: Date.now(),
        };
        set({
          youtubeTracks: [track, ...current.youtubeTracks],
          playingYoutubeId: id,
          quickPlayTrack: null,
          updatedAt: Date.now(),
        });
        emitAudioDirty();
        return { ok: true, id, normalizedUrl: track.url };
      },

      updateYoutubeTrackTitle: (id, title) => {
        const trimmed = title.trim();
        if (!trimmed) return;
        set((state) => ({
          youtubeTracks: state.youtubeTracks.map((t) =>
            t.id === id ? { ...t, title: trimmed } : t,
          ),
          updatedAt: Date.now(),
        }));
        emitAudioDirty();
      },

      removeYoutubeTrack: (id) => {
        set((state) => ({
          youtubeTracks: state.youtubeTracks.filter((t) => t.id !== id),
          playingYoutubeId: state.playingYoutubeId === id ? null : state.playingYoutubeId,
          updatedAt: Date.now(),
        }));
        emitAudioDirty();
      },

      playYoutubeTrack: (id) => set({ playingYoutubeId: id, quickPlayTrack: null }),

      playQuickYoutubeTrack: (track) => {
        if (!track) {
          set({ quickPlayTrack: null });
          return;
        }
        const existing = get().youtubeTracks.find(
          (t) => track.videoId && t.videoId === track.videoId && !t.playlistId,
        );
        if (existing) {
          set({ playingYoutubeId: existing.id, quickPlayTrack: null });
          return;
        }
        set({ playingYoutubeId: null, quickPlayTrack: track });
      },
    }),
    {
      name: 'focus-room:audio',
      storage: createJSONStorage(() => localStorage),
      version: 3,
      migrate: (persistedState) => persistedState as Partial<AudioStoreState>,
      partialize: (state) => ({
        channels: state.channels,
        masterVolume: state.masterVolume,
        isMuted: state.isMuted,
        activePreset: state.activePreset,
        customPresets: state.customPresets,
        rainVisualEnabled: state.rainVisualEnabled,
        youtubeTracks: state.youtubeTracks,
        youtubeMuted: state.youtubeMuted,
        youtubeVolume: state.youtubeVolume,
        updatedAt: state.updatedAt,
      }),
      // Safe backward-compatible merge for v1/v2 localStorage
      merge: (persistedState, currentState) => {
        const saved = (persistedState ?? {}) as Partial<AudioStoreState>;
        const mergedChannels = { ...DEFAULT_CHANNELS };
        if (saved.channels) {
          ALL_CHANNEL_IDS.forEach((id) => {
            if (saved.channels?.[id]) {
              mergedChannels[id] = {
                ...DEFAULT_CHANNELS[id],
                ...saved.channels[id],
              };
            }
          });
        }
        return {
          ...currentState,
          ...saved,
          channels: mergedChannels,
          customPresets: Array.isArray(saved.customPresets) ? saved.customPresets : [],
          rainVisualEnabled:
            typeof saved.rainVisualEnabled === 'boolean' ? saved.rainVisualEnabled : true,
          youtubeTracks: Array.isArray(saved.youtubeTracks)
            ? sanitizeYoutubeTracks(saved.youtubeTracks)
            : DEFAULT_YOUTUBE_TRACKS,
          youtubeMuted: typeof saved.youtubeMuted === 'boolean' ? saved.youtubeMuted : false,
          youtubeVolume:
            typeof saved.youtubeVolume === 'number'
              ? Math.max(0, Math.min(100, saved.youtubeVolume))
              : 75,
          updatedAt: typeof saved.updatedAt === 'number' ? saved.updatedAt : 0,
          // Never force audio active on initial page load
          isEngineActive: false,
          sleepEndTime: null,
          sleepMinutes: null,
          playingYoutubeId: null,
          quickPlayTrack: null,
        };
      },
    },
  ),
);
