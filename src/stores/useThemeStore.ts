import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { ThemeMode } from '../types';

interface ThemeState {
  theme: ThemeMode;
  blobCursorEnabled: boolean;
  toggleTheme: () => void;
  setTheme: (theme: ThemeMode) => void;
  toggleBlobCursor: () => void;
}

export const useThemeStore = create<ThemeState>()(
  persist(
    (set) => ({
      theme: 'dark',
      blobCursorEnabled: true,
      toggleTheme: () =>
        set((state) => {
          const next: ThemeMode = state.theme === 'dark' ? 'light' : 'dark';
          return { theme: next };
        }),
      setTheme: (theme) => set({ theme }),
      toggleBlobCursor: () =>
        set((state) => ({ blobCursorEnabled: !state.blobCursorEnabled })),
    }),
    {
      name: 'focus-room:theme',
      storage: createJSONStorage(() => localStorage),
      version: 2,
      migrate: (persisted) => persisted as Partial<ThemeState>,
      merge: (persisted, current) => {
        const saved = (persisted ?? {}) as Partial<ThemeState>;
        return {
          ...current,
          ...saved,
          blobCursorEnabled:
            typeof saved.blobCursorEnabled === 'boolean' ? saved.blobCursorEnabled : true,
        };
      },
    },
  ),
);
