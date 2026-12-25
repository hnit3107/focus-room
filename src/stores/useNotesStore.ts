import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { NoteColor, NoteTag, StickyNote } from '../types';

export const NOTE_TAG_LABELS: Record<NoteTag, string> = {
  study: 'Học bài',
  reading: 'Đọc sách',
  project: 'Dự án',
  personal: 'Cá nhân',
};

interface NotesState {
  notes: StickyNote[];
  scratchpad: string;
  addNote: (
    content: string,
    color: NoteColor,
    tag?: NoteTag,
    estimatedSessions?: number,
  ) => string;
  updateNote: (id: string, content: string) => void;
  updateNoteMeta: (
    id: string,
    patch: { tag?: NoteTag; estimatedSessions?: number },
  ) => void;
  incrementNoteSession: (
    id: string,
  ) => { completedGoal: boolean; content?: string; total?: number };
  changeColor: (id: string, color: NoteColor) => void;
  toggleComplete: (id: string) => void;
  deleteNote: (id: string) => void;
  reorderNotes: (fromIndex: number, toIndex: number) => void;
  setScratchpad: (text: string) => void;
  clearScratchpad: () => void;
}

const STORAGE_KEY = 'focus-room:notes';

function createNoteId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `note-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function randomTilt(): number {
  const value = Math.random() * 3 - 1.5;
  if (Math.abs(value) < 0.35) return value >= 0 ? 0.65 : -0.65;
  return Math.round(value * 100) / 100;
}

function hasPersistedNotes(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}

const STARTER_NOTES: StickyNote[] = [
  {
    id: 'starter-1',
    content: 'Đọc xong chương 3 và ghi lại 3 ý chính ra sổ tay',
    color: 'butter',
    tag: 'reading',
    estimatedSessions: 2,
    completedSessions: 0,
    completed: false,
    rotation: -1.1,
    createdAt: Date.now() - 3600_000,
    updatedAt: Date.now() - 3600_000,
  },
  {
    id: 'starter-2',
    content: 'Uống một ngụm nước ấm và thả lỏng vai sau mỗi phiên',
    color: 'sage',
    tag: 'personal',
    completed: false,
    rotation: 0.95,
    createdAt: Date.now() - 1800_000,
    updatedAt: Date.now() - 1800_000,
  },
];

export const useNotesStore = create<NotesState>()(
  persist(
    (set) => ({
      notes: hasPersistedNotes() ? [] : STARTER_NOTES,
      scratchpad: '',

      addNote: (content, color, tag, estimatedSessions) => {
        const trimmed = content.trim();
        const id = createNoteId();
        if (!trimmed) return id;
        const now = Date.now();
        const newNote: StickyNote = {
          id,
          content: trimmed,
          color,
          completed: false,
          rotation: randomTilt(),
          createdAt: now,
          updatedAt: now,
          ...(tag ? { tag } : {}),
          ...(estimatedSessions && estimatedSessions > 0
            ? { estimatedSessions: Math.min(8, Math.max(1, estimatedSessions)), completedSessions: 0 }
            : {}),
        };
        set((state) => ({ notes: [newNote, ...state.notes] }));
        return id;
      },

      updateNote: (id, content) =>
        set((state) => ({
          notes: state.notes.map((n) =>
            n.id === id ? { ...n, content, updatedAt: Date.now() } : n,
          ),
        })),

      updateNoteMeta: (id, patch) =>
        set((state) => ({
          notes: state.notes.map((n) =>
            n.id === id ? { ...n, ...patch, updatedAt: Date.now() } : n,
          ),
        })),

      incrementNoteSession: (id) => {
        let result: { completedGoal: boolean; content?: string; total?: number } = {
          completedGoal: false,
        };
        set((state) => ({
          notes: state.notes.map((n) => {
            if (n.id !== id) return n;
            const rawNext = (n.completedSessions ?? 0) + 1;
            if (n.estimatedSessions && rawNext >= n.estimatedSessions) {
              result = {
                completedGoal: true,
                content: n.content,
                total: n.estimatedSessions,
              };
              return {
                ...n,
                completedSessions: n.estimatedSessions,
                completed: true,
                updatedAt: Date.now(),
              };
            }
            return {
              ...n,
              completedSessions: rawNext,
              updatedAt: Date.now(),
            };
          }),
        }));
        return result;
      },

      changeColor: (id, color) =>
        set((state) => ({
          notes: state.notes.map((n) =>
            n.id === id ? { ...n, color, updatedAt: Date.now() } : n,
          ),
        })),

      toggleComplete: (id) =>
        set((state) => ({
          notes: state.notes.map((n) =>
            n.id === id ? { ...n, completed: !n.completed, updatedAt: Date.now() } : n,
          ),
        })),

      deleteNote: (id) =>
        set((state) => ({
          notes: state.notes.filter((n) => n.id !== id),
        })),

      reorderNotes: (fromIndex, toIndex) =>
        set((state) => {
          if (
            fromIndex === toIndex ||
            fromIndex < 0 ||
            toIndex < 0 ||
            fromIndex >= state.notes.length ||
            toIndex >= state.notes.length
          ) {
            return state;
          }
          const copy = [...state.notes];
          const [moved] = copy.splice(fromIndex, 1);
          copy.splice(toIndex, 0, moved);
          return { notes: copy };
        }),

      setScratchpad: (text) => set({ scratchpad: text }),

      clearScratchpad: () => set({ scratchpad: '' }),
    }),
    {
      name: STORAGE_KEY,
      storage: createJSONStorage(() => localStorage),
      version: 2,
      migrate: (persistedState) => persistedState as Partial<NotesState>,
      merge: (persisted, current) => {
        const saved = (persisted ?? {}) as Partial<NotesState>;
        return {
          ...current,
          ...saved,
          notes: Array.isArray(saved.notes) ? saved.notes : current.notes,
          scratchpad: typeof saved.scratchpad === 'string' ? saved.scratchpad : '',
        };
      },
    },
  ),
);
