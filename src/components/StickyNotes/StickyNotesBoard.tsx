import { useMemo, useState } from 'react';
import { Check, Copy, Plus, Trash2 } from 'lucide-react';
import type { NoteColor, NoteTag } from '../../types';
import { NOTE_TAG_LABELS, useNotesStore } from '../../stores/useNotesStore';
import { usePomodoroStore } from '../../stores/usePomodoroStore';
import { StickyNoteCard } from './StickyNoteCard';
import { AnimatedList } from '../UI/AnimatedList';
import { GlidingHighlightGroup } from '../UI/GlidingHighlightGroup';

type BoardTab = 'notes' | 'scratchpad';
type NoteFilter = 'all' | 'active' | 'done';

const COLOR_OPTIONS: Array<{ id: NoteColor; label: string }> = [
  { id: 'butter', label: 'Vàng kem' },
  { id: 'sage', label: 'Xanh lá rêu' },
  { id: 'blush', label: 'Hồng đất đào' },
  { id: 'mist', label: 'Xanh lam sương' },
];

const TAG_OPTIONS: NoteTag[] = ['study', 'reading', 'project', 'personal'];

export function StickyNotesBoard() {
  const notes = useNotesStore((s) => s.notes);
  const scratchpad = useNotesStore((s) => s.scratchpad);
  const addNote = useNotesStore((s) => s.addNote);
  const updateNote = useNotesStore((s) => s.updateNote);
  const changeColor = useNotesStore((s) => s.changeColor);
  const toggleComplete = useNotesStore((s) => s.toggleComplete);
  const deleteNote = useNotesStore((s) => s.deleteNote);
  const reorderNotes = useNotesStore((s) => s.reorderNotes);
  const setScratchpad = useNotesStore((s) => s.setScratchpad);
  const clearScratchpad = useNotesStore((s) => s.clearScratchpad);

  const pinnedNoteId = usePomodoroStore((s) => s.pinnedNoteId);
  const setPinnedNoteId = usePomodoroStore((s) => s.setPinnedNoteId);
  const togglePinNote = usePomodoroStore((s) => s.togglePinNote);

  const [tab, setTab] = useState<BoardTab>('notes');
  const [filter, setFilter] = useState<NoteFilter>('all');
  const [draft, setDraft] = useState('');
  const [selectedColor, setSelectedColor] = useState<NoteColor>('butter');
  const [selectedTag, setSelectedTag] = useState<NoteTag | undefined>(undefined);
  const [estimatedSessions, setEstimatedSessions] = useState<number | undefined>(undefined);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);

  const completedCount = notes.filter((n) => n.completed).length;

  const filteredNotes = useMemo(() => {
    if (filter === 'active') return notes.filter((n) => !n.completed);
    if (filter === 'done') return notes.filter((n) => n.completed);
    return notes;
  }, [notes, filter]);

  const wordCount = useMemo(() => {
    const t = scratchpad.trim();
    return t ? t.split(/\s+/).length : 0;
  }, [scratchpad]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    addNote(trimmed, selectedColor, selectedTag, estimatedSessions);
    setDraft('');
    setSelectedTag(undefined);
    setEstimatedSessions(undefined);
  };

  const handleDelete = (id: string) => {
    deleteNote(id);
    if (pinnedNoteId === id) {
      setPinnedNoteId(null);
    }
  };

  const handleDragEnd = () => {
    if (dragIndex !== null && dragOverIndex !== null && dragIndex !== dragOverIndex) {
      reorderNotes(dragIndex, dragOverIndex);
    }
    setDragIndex(null);
    setDragOverIndex(null);
  };

  const handleCopyScratchpad = async () => {
    if (!scratchpad.trim()) return;
    try {
      await navigator.clipboard.writeText(scratchpad);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <section aria-label="Góc giấy note và sổ nháp" className="surface-card rounded-3xl p-5 sm:p-6">
      {/* Header with clean in-card tab switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <GlidingHighlightGroup
          role="tablist"
          ariaLabel="Chọn bảng ghi chú"
          dataTestId="notes-tabs-glider"
          className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-0.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'notes'}
            onClick={() => setTab('notes')}
            className={`min-h-[44px] sm:min-h-0 rounded-lg px-3 py-1.5 text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'notes'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Giấy note
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'scratchpad'}
            onClick={() => setTab('scratchpad')}
            className={`min-h-[44px] sm:min-h-0 rounded-lg px-3 py-1.5 text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'scratchpad'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Sổ nháp
          </button>
        </GlidingHighlightGroup>

        {tab === 'notes' ? (
          <span className="font-mono-timer text-xs text-[var(--text-muted)] shrink-0">
            {completedCount}/{notes.length} xong
          </span>
        ) : (
          <span className="font-mono-timer text-xs text-[var(--text-muted)] shrink-0">
            {wordCount} từ
          </span>
        )}
      </div>

      {tab === 'notes' ? (
        <>
          {/* Quick add note form */}
          <form
            onSubmit={handleSubmit}
            className="mt-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/70 p-3"
          >
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Viết nhanh việc cần làm..."
              aria-label="Nội dung giấy note mới"
              maxLength={160}
              className="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            />

            {/* Optional tags & session estimate */}
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {TAG_OPTIONS.map((tag) => {
                const active = selectedTag === tag;
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setSelectedTag(active ? undefined : tag)}
                    aria-pressed={active}
                    className={`rounded-lg border px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                      active
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {NOTE_TAG_LABELS[tag]}
                  </button>
                );
              })}

              <label className="ml-auto inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                <span>Phiên:</span>
                <select
                  aria-label="Số phiên dự kiến"
                  value={estimatedSessions ?? ''}
                  onChange={(e) =>
                    setEstimatedSessions(e.target.value ? Number(e.target.value) : undefined)
                  }
                  className="font-mono-timer rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[11px] text-[var(--text-primary)] focus:outline-none"
                >
                  <option value="">—</option>
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2.5">
              <div className="flex items-center gap-2" role="radiogroup" aria-label="Chọn màu giấy note">
                {COLOR_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={selectedColor === opt.id}
                    aria-label={`Chọn màu ${opt.label}`}
                    title={opt.label}
                    onClick={() => setSelectedColor(opt.id)}
                    className={`h-5 w-5 rounded-full border transition-transform cursor-pointer ${
                      selectedColor === opt.id
                        ? 'scale-115 border-[var(--text-primary)] ring-2 ring-[var(--accent-primary)]/40'
                        : 'border-black/15 opacity-75 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: `var(--note-${opt.id}-dot)` }}
                  />
                ))}
              </div>

              <button
                type="submit"
                disabled={!draft.trim()}
                className="inline-flex min-h-[44px] sm:min-h-0 sm:h-8 items-center gap-1 rounded-xl bg-[var(--accent-primary)] px-3 text-xs font-semibold text-[var(--accent-primary-contrast)] hover:opacity-90 disabled:opacity-40 transition-opacity cursor-pointer disabled:cursor-not-allowed"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={2.3} />
                <span>Thêm note</span>
              </button>
            </div>
          </form>

          {/* Compact filter pills */}
          {notes.length > 0 && (
            <GlidingHighlightGroup
              role="group"
              ariaLabel="Lọc giấy note"
              dataTestId="notes-filter-glider"
              className="mt-3 inline-flex items-center gap-1.5"
            >
              {(
                [
                  { id: 'all', label: 'Tất cả' },
                  { id: 'active', label: 'Chưa xong' },
                  { id: 'done', label: 'Đã xong' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={filter === f.id}
                  onClick={() => setFilter(f.id)}
                  className={`min-h-[40px] sm:min-h-0 rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    filter === f.id
                      ? 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                      : 'text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </GlidingHighlightGroup>
          )}

          {/* Notes grid inside React Bits AnimatedList */}
          {filteredNotes.length === 0 ? (
            <div className="mt-4 rounded-2xl border border-dashed border-[var(--border-strong)] px-4 py-8 text-center text-sm text-[var(--text-muted)]">
              {notes.length === 0
                ? 'Bàn học đang trống. Hãy dán một tờ giấy note mới nhé.'
                : 'Không có giấy note nào trong bộ lọc này.'}
            </div>
          ) : (
            <div className="mt-3">
              <AnimatedList
                dataTestId="notes-animated-list"
                items={filteredNotes}
                getKey={(note) => note.id}
                animation="pop"
                showGradients
                displayScrollbar={false}
                enableArrowNavigation
                maxHeightClassName="max-h-[430px]"
                listClassName="grid grid-cols-1 sm:grid-cols-2 gap-4 px-1 py-2.5"
                ariaLabel="Danh sách giấy note"
                onItemSelect={(note) => togglePinNote(note.id)}
                renderItem={(note) => {
                  const realIndex = notes.findIndex((n) => n.id === note.id);
                  return (
                    <StickyNoteCard
                      note={note}
                      index={realIndex}
                      total={notes.length}
                      isPinned={pinnedNoteId === note.id}
                      isDragging={dragIndex === realIndex}
                      isDragOver={
                        dragOverIndex === realIndex && dragIndex !== null && dragIndex !== realIndex
                      }
                      onUpdate={(content) => updateNote(note.id, content)}
                      onChangeColor={(color) => changeColor(note.id, color)}
                      onToggleComplete={() => toggleComplete(note.id)}
                      onTogglePin={() => togglePinNote(note.id)}
                      onDelete={() => handleDelete(note.id)}
                      onMove={(toIndex) => reorderNotes(realIndex, toIndex)}
                      onDragStart={() => setDragIndex(realIndex)}
                      onDragEnter={() => {
                        if (dragIndex !== null) setDragOverIndex(realIndex);
                      }}
                      onDragEnd={handleDragEnd}
                    />
                  );
                }}
              />
            </div>
          )}
        </>
      ) : (
        /* Analog Ruled-Paper Scratchpad */
        <div className="mt-4">
          <div
            className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/45 p-3.5"
            style={{
              backgroundImage:
                'repeating-linear-gradient(to bottom, transparent 0px, transparent 27px, var(--chart-grid) 27px, var(--chart-grid) 28px)',
              backgroundOrigin: 'content-box',
            }}
          >
            <textarea
              value={scratchpad}
              onChange={(e) => setScratchpad(e.target.value)}
              rows={9}
              placeholder="Ghi nháp ý tưởng, công thức, hoặc những việc chợt nhớ ra trong lúc tập trung..."
              aria-label="Sổ nháp giấy kẻ ngang"
              className="w-full resize-y bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none leading-[28px]"
            />
          </div>

          <div className="mt-2.5 flex items-center justify-between gap-2 text-xs">
            <span className="text-[var(--text-muted)]">Tự động lưu trên trình duyệt</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={!scratchpad.trim()}
                onClick={handleCopyScratchpad}
                className="inline-flex h-8 items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-40 cursor-pointer"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-[var(--accent-secondary)]" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copied ? 'Đã chép' : 'Sao chép'}</span>
              </button>
              <button
                type="button"
                disabled={!scratchpad.trim()}
                onClick={clearScratchpad}
                className="inline-flex h-8 items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs font-medium text-[var(--accent-danger)] hover:bg-[var(--accent-danger-soft)] disabled:opacity-40 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Xóa trắng</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
