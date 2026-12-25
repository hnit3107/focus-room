import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Check, GripVertical, Pin, Trash2 } from 'lucide-react';
import type { NoteColor, StickyNote } from '../../types';
import { NOTE_TAG_LABELS, useNotesStore } from '../../stores/useNotesStore';

const NOTE_COLORS: Array<{ id: NoteColor; label: string }> = [
  { id: 'butter', label: 'Vàng kem' },
  { id: 'sage', label: 'Xanh lá rêu' },
  { id: 'blush', label: 'Hồng đất đào' },
  { id: 'mist', label: 'Xanh lam sương' },
];

interface StickyNoteCardProps {
  note: StickyNote;
  index: number;
  total: number;
  isPinned: boolean;
  isDragging: boolean;
  isDragOver: boolean;
  onUpdate: (content: string) => void;
  onChangeColor: (color: NoteColor) => void;
  onToggleComplete: () => void;
  onTogglePin: () => void;
  onDelete: () => void;
  onMove: (toIndex: number) => void;
  onDragStart: () => void;
  onDragEnter: () => void;
  onDragEnd: () => void;
}

export function StickyNoteCard({
  note,
  index,
  total,
  isPinned,
  isDragging,
  isDragOver,
  onUpdate,
  onChangeColor,
  onToggleComplete,
  onTogglePin,
  onDelete,
  onMove,
  onDragStart,
  onDragEnter,
  onDragEnd,
}: StickyNoteCardProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(note.content);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const updateNoteMeta = useNotesStore((s) => s.updateNoteMeta);

  const adjustEstimated = (delta: number) => {
    const base = note.estimatedSessions ?? 1;
    const next = Math.max(1, Math.min(8, base + delta));
    updateNoteMeta(note.id, { estimatedSessions: next });
  };

  useEffect(() => {
    setDraft(note.content);
  }, [note.content]);

  useEffect(() => {
    if (editing && textareaRef.current) {
      textareaRef.current.focus();
      const len = textareaRef.current.value.length;
      textareaRef.current.setSelectionRange(len, len);
    }
  }, [editing]);

  const commitEdit = () => {
    const trimmed = draft.trim();
    if (trimmed && trimmed !== note.content) {
      onUpdate(trimmed);
    } else {
      setDraft(note.content);
    }
    setEditing(false);
  };

  return (
    <article
      draggable={!editing}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', note.id);
        onDragStart();
      }}
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        onDragEnter();
      }}
      onDragEnd={onDragEnd}
      onDrop={(e) => {
        e.preventDefault();
        onDragEnd();
      }}
      className={`group relative rounded-lg border px-3.5 pb-3 pt-4 transition-all duration-200 ${
        isDragging ? 'scale-[0.98]' : ''
      } ${isDragOver ? 'ring-2 ring-[var(--accent-primary)] ring-offset-2 ring-offset-[var(--bg-surface)]' : ''} ${
        isPinned ? 'ring-1 ring-[var(--accent-primary)]/70' : ''
      }`}
      style={{
        backgroundColor: `var(--note-${note.color}-bg)`,
        borderColor: `var(--note-${note.color}-border)`,
        color: `var(--note-${note.color}-text)`,
        boxShadow: note.completed ? 'var(--shadow-note-done)' : 'var(--shadow-note)',
        transform: `rotate(${note.completed ? note.rotation * 0.35 : note.rotation}deg)`,
        opacity: isDragging ? 0.45 : note.completed ? 0.72 : 1,
      }}
    >
      {/* Translucent washi tape */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -top-2 left-1/2 h-4 w-12 -translate-x-1/2 -rotate-2 rounded-[2px] border border-black/5 backdrop-blur-[1px]"
        style={{ backgroundColor: `var(--note-${note.color}-tape)` }}
      />

      {/* Top row: complete checkbox, drag grip, pin, delete */}
      <div className="mb-2 flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleComplete}
            aria-label={note.completed ? 'Đánh dấu chưa xong' : 'Đánh dấu hoàn thành'}
            className="flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors cursor-pointer"
            style={{
              borderColor: `var(--note-${note.color}-muted)`,
              backgroundColor: note.completed ? `var(--note-${note.color}-dot)` : 'transparent',
              color: note.completed ? '#1A1410' : 'transparent',
            }}
          >
            <Check className="h-3.5 w-3.5" strokeWidth={2.6} />
          </button>

          <span
            aria-hidden="true"
            title="Kéo để sắp xếp"
            className="cursor-grab opacity-45 hover:opacity-85 active:cursor-grabbing"
          >
            <GripVertical className="h-3.5 w-3.5" />
          </span>
        </div>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={onTogglePin}
            aria-label={isPinned ? 'Bỏ ghim khỏi đồng hồ' : 'Ghim vào đồng hồ Pomodoro'}
            aria-pressed={isPinned}
            title={isPinned ? 'Bỏ ghim khỏi đồng hồ' : 'Ghim vào đồng hồ'}
            className={`rounded-md p-1 transition-all cursor-pointer ${
              isPinned ? 'opacity-100 bg-black/15' : 'opacity-60 hover:opacity-100 hover:bg-black/10'
            }`}
            style={{
              color: isPinned ? 'var(--accent-primary)' : `var(--note-${note.color}-text)`,
            }}
          >
            <Pin className={`h-3.5 w-3.5 ${isPinned ? 'fill-current' : ''}`} strokeWidth={1.9} />
          </button>

          <button
            type="button"
            onClick={onDelete}
            aria-label="Xóa giấy note"
            title="Xóa"
            className="rounded-md p-1 opacity-60 hover:opacity-100 hover:bg-black/10 transition-all cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.85} />
          </button>
        </div>
      </div>

      {/* Optional tag & Pomodoro session estimate badge */}
      {(note.tag || note.estimatedSessions) && (
        <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
          {note.tag && (
            <span className="rounded px-1.5 py-0.5 text-[10px] font-medium bg-black/10">
              {NOTE_TAG_LABELS[note.tag]}
            </span>
          )}
          {note.estimatedSessions ? (
            <span className="font-mono-timer inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[10px] font-medium bg-black/10">
              <button
                type="button"
                onClick={() => adjustEstimated(-1)}
                disabled={note.estimatedSessions <= 1}
                aria-label="Giảm số phiên dự kiến"
                className="flex h-3.5 w-3.5 items-center justify-center rounded hover:bg-black/15 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
              >
                −
              </button>
              <span className="px-0.5">
                {note.completedSessions ?? 0}/{note.estimatedSessions} phiên
              </span>
              <button
                type="button"
                onClick={() => adjustEstimated(1)}
                disabled={note.estimatedSessions >= 8}
                aria-label="Tăng số phiên dự kiến"
                className="flex h-3.5 w-3.5 items-center justify-center rounded hover:bg-black/15 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
              >
                +
              </button>
            </span>
          ) : null}
        </div>
      )}

      {/* Inline editable content */}
      {editing ? (
        <textarea
          ref={textareaRef}
          value={draft}
          rows={3}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commitEdit}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              commitEdit();
            } else if (e.key === 'Escape') {
              setDraft(note.content);
              setEditing(false);
            }
          }}
          aria-label="Chỉnh sửa nội dung giấy note"
          className="w-full resize-none rounded-md border border-black/15 bg-black/5 px-2 py-1 text-sm leading-relaxed focus:outline-none"
          style={{ color: `var(--note-${note.color}-text)` }}
        />
      ) : (
        <button
          type="button"
          onClick={() => setEditing(true)}
          title="Nhấp để chỉnh sửa"
          className={`block min-h-[48px] w-full text-left text-sm leading-relaxed break-words cursor-text transition-all ${
            note.completed ? 'line-through opacity-65' : ''
          }`}
        >
          {note.content}
        </button>
      )}

      {/* Footer: Color dots + keyboard/touch reorder buttons */}
      <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-black/10 pt-2">
        <div className="flex items-center gap-1.5" role="group" aria-label="Đổi màu giấy note">
          {NOTE_COLORS.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => onChangeColor(c.id)}
              aria-label={`Đổi màu sang ${c.label}`}
              aria-pressed={note.color === c.id}
              title={c.label}
              className={`h-3.5 w-3.5 rounded-full border transition-transform cursor-pointer ${
                note.color === c.id
                  ? 'scale-125 border-current'
                  : 'border-black/20 hover:scale-110 opacity-80'
              }`}
              style={{ backgroundColor: `var(--note-${c.id}-dot)` }}
            />
          ))}
        </div>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            disabled={index === 0}
            onClick={() => onMove(index - 1)}
            aria-label="Đưa note lên trước"
            title="Đưa lên"
            className="rounded p-0.5 opacity-55 hover:opacity-100 disabled:opacity-20 cursor-pointer disabled:cursor-not-allowed"
          >
            <ArrowUp className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={index === total - 1}
            onClick={() => onMove(index + 1)}
            aria-label="Đưa note xuống sau"
            title="Đưa xuống"
            className="rounded p-0.5 opacity-55 hover:opacity-100 disabled:opacity-20 cursor-pointer disabled:cursor-not-allowed"
          >
            <ArrowDown className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </article>
  );
}
