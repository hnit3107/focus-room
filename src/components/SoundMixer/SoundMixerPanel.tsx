import { useEffect, useRef, useState } from 'react';
import {
  BookmarkPlus,
  ChevronDown,
  ChevronUp,
  Clock,
  Music2,
  Play,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { SoundChannelId } from '../../types';
import { ambientAudioEngine, type AudioDiagnostics } from '../../audio/engine';
import { ALL_CHANNEL_IDS, SOUND_PRESETS, useAudioStore } from '../../stores/useAudioStore';
import { formatTimer } from '../../utils/format';
import { SoundChannelRow } from './SoundChannelRow';
import { YoutubeMusicTab } from './YoutubeMusicTab';
import { AnimatedList } from '../UI/AnimatedList';
import { GlidingHighlightGroup } from '../UI/GlidingHighlightGroup';

const CORE_CHANNELS: Array<{ id: SoundChannelId; label: string; hint: string }> = [
  { id: 'rain', label: 'Tiếng mưa', hint: 'Mưa bụi thoáng & hạt rơi ngẫu nhiên' },
  { id: 'cafe', label: 'Quán cà phê', hint: 'Phòng ấm, trò chuyện xa & tách sứ' },
  { id: 'keyboard', label: 'Gõ phím cơ', hint: 'Nhịp phím thocky tự nhiên' },
];

const EXTRA_CHANNELS: Array<{ id: SoundChannelId; label: string; hint: string }> = [
  { id: 'fireplace', label: 'Lò sưởi củi', hint: 'Than ấm & tiếng củi nổ lách tách' },
  { id: 'night', label: 'Đêm hè', hint: 'Gió đêm êm & tiếng dế xa dịu nhẹ' },
  { id: 'fan', label: 'Quạt bàn êm', hint: 'Làn gió đều ổn định, dịu tai' },
];

const SLEEP_OPTIONS = [null, 15, 30, 45, 60] as const;

export function SoundMixerPanel() {
  const channels = useAudioStore((s) => s.channels);
  const masterVolume = useAudioStore((s) => s.masterVolume);
  const isMuted = useAudioStore((s) => s.isMuted);
  const activePreset = useAudioStore((s) => s.activePreset);
  const customPresets = useAudioStore((s) => s.customPresets);
  const isEngineActive = useAudioStore((s) => s.isEngineActive);
  const sleepEndTime = useAudioStore((s) => s.sleepEndTime);
  const sleepMinutes = useAudioStore((s) => s.sleepMinutes);
  const playingYoutubeId = useAudioStore((s) => s.playingYoutubeId);
  const quickPlayTrack = useAudioStore((s) => s.quickPlayTrack);
  const youtubeMuted = useAudioStore((s) => s.youtubeMuted);
  const hasActiveMusic = Boolean(playingYoutubeId || quickPlayTrack);

  const toggleChannel = useAudioStore((s) => s.toggleChannel);
  const setChannelVolume = useAudioStore((s) => s.setChannelVolume);
  const setMasterVolume = useAudioStore((s) => s.setMasterVolume);
  const toggleMute = useAudioStore((s) => s.toggleMute);
  const toggleYoutubeMute = useAudioStore((s) => s.toggleYoutubeMute);
  const applyPreset = useAudioStore((s) => s.applyPreset);
  const saveCustomPreset = useAudioStore((s) => s.saveCustomPreset);
  const deleteCustomPreset = useAudioStore((s) => s.deleteCustomPreset);
  const applyCustomPreset = useAudioStore((s) => s.applyCustomPreset);
  const setSleepTimer = useAudioStore((s) => s.setSleepTimer);
  const checkSleepTimer = useAudioStore((s) => s.checkSleepTimer);
  const resumeSavedMix = useAudioStore((s) => s.resumeSavedMix);

  const [panelTab, setPanelTab] = useState<'ambient' | 'youtube'>('ambient');
  const [showExtras, setShowExtras] = useState(false);
  const [savingPreset, setSavingPreset] = useState(false);
  const [presetName, setPresetName] = useState('');
  const [sleepOpen, setSleepOpen] = useState(false);
  const [sleepRemainingMs, setSleepRemainingMs] = useState(0);

  const sleepBtnRef = useRef<HTMLButtonElement>(null);
  const sleepMenuRef = useRef<HTMLDivElement>(null);

  const masterPercent = Math.round(masterVolume * 100);
  const anyEnabled = ALL_CHANNEL_IDS.some((id) => channels[id]?.enabled);
  const extraActiveCount = EXTRA_CHANNELS.filter((c) => channels[c.id]?.enabled).length;
  const isPlayingLive = isEngineActive && !isMuted && anyEnabled && masterVolume > 0;
  const hasSavedActiveChannels = !isEngineActive && anyEnabled;

  // Live analog signal meter
  const [meter, setMeter] = useState<AudioDiagnostics>({ state: 'uninitialized', rms: 0, peak: 0 });
  const [peakHold, setPeakHold] = useState(0);

  useEffect(() => {
    if (!isPlayingLive) {
      setMeter(ambientAudioEngine.getDiagnostics());
      setPeakHold(0);
      return;
    }

    const update = () => {
      const diag = ambientAudioEngine.getDiagnostics();
      setMeter(diag);
      setPeakHold((prev) => Math.max(diag.peak, prev * 0.92));
    };

    update();
    const id = window.setInterval(update, 90);
    return () => window.clearInterval(id);
  }, [isPlayingLive]);

  // Sleep timer countdown ticker
  useEffect(() => {
    if (sleepEndTime === null) {
      setSleepRemainingMs(0);
      return;
    }
    const tick = () => {
      const left = Math.max(0, sleepEndTime - Date.now());
      setSleepRemainingMs(left);
      if (left <= 0) {
        checkSleepTimer();
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [sleepEndTime, checkSleepTimer]);

  // Close sleep popover on outside click / Escape
  useEffect(() => {
    if (!sleepOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSleepOpen(false);
        sleepBtnRef.current?.focus();
      }
    };
    const onOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        sleepMenuRef.current &&
        !sleepMenuRef.current.contains(target) &&
        sleepBtnRef.current &&
        !sleepBtnRef.current.contains(target)
      ) {
        setSleepOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onOutside);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onOutside);
    };
  }, [sleepOpen]);

  const handleSavePreset = (e: React.FormEvent) => {
    e.preventDefault();
    if (!presetName.trim()) return;
    saveCustomPreset(presetName);
    setPresetName('');
    setSavingPreset(false);
  };

  const meterPercent = Math.min(100, Math.round(Math.sqrt(meter.rms) * 200));
  const peakPercent = Math.min(100, Math.round(Math.sqrt(peakHold) * 145));

  return (
    <section aria-label="Bộ mix âm thanh nền" className="surface-card rounded-3xl p-5 sm:p-6 relative">
      {/* Header row */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-serif-display text-lg font-medium text-[var(--text-primary)]">
              Âm thanh nền
            </h2>
            {isPlayingLive && (
              <span
                role="status"
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent-secondary)]/40 bg-[var(--accent-secondary-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-secondary)]"
              >
                <span
                  className="h-1.5 w-1.5 rounded-full bg-[var(--accent-secondary)] animate-pulse"
                  aria-hidden="true"
                />
                Đang phát
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            Tổng hợp 100% offline • 6 kênh âm thanh
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 relative">
          {/* Sleep Timer trigger */}
          <button
            ref={sleepBtnRef}
            type="button"
            onClick={() => setSleepOpen((v) => !v)}
            aria-label="Hẹn giờ tắt âm thanh"
            aria-expanded={sleepOpen}
            title="Hẹn giờ tắt âm thanh"
            className={`inline-flex min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 sm:h-8 items-center justify-center gap-1 rounded-xl border px-2 text-xs font-medium transition-colors cursor-pointer ${
              sleepEndTime !== null
                ? 'border-[var(--accent-primary)]/45 bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            {sleepEndTime !== null && (
              <span className="font-mono-timer text-[11px]">{formatTimer(sleepRemainingMs)}</span>
            )}
          </button>

          {sleepOpen && (
            <div
              ref={sleepMenuRef}
              role="dialog"
              aria-label="Hẹn giờ tắt âm thanh"
              className="absolute right-0 top-10 z-30 w-44 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 shadow-[var(--shadow-popover)]"
            >
              <p className="px-2 pb-1.5 text-[11px] font-medium text-[var(--text-muted)]">
                Tự tắt tiếng sau
              </p>
              <div className="space-y-0.5">
                {SLEEP_OPTIONS.map((mins) => {
                  const selected = (mins === null && sleepEndTime === null) || sleepMinutes === mins;
                  return (
                    <button
                      key={mins ?? 'off'}
                      type="button"
                      onClick={() => {
                        setSleepTimer(mins);
                        setSleepOpen(false);
                      }}
                      className={`w-full rounded-xl px-2.5 py-1.5 text-left text-xs font-medium transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                          : 'text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
                      }`}
                    >
                      {mins === null ? 'Tắt hẹn giờ' : `${mins} phút`}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Independent Mute buttons: Ambient vs YouTube */}
          <button
            type="button"
            onClick={toggleMute}
            aria-label={isMuted ? 'Bật lại âm thanh nền' : 'Tắt âm thanh nền'}
            aria-pressed={isMuted}
            title={isMuted ? 'Bật lại âm thanh nền (M)' : 'Tắt âm thanh nền (M)'}
            className={`inline-flex min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 sm:h-8 shrink-0 items-center justify-center gap-1 rounded-xl border px-2 text-xs font-medium transition-colors cursor-pointer ${
              isMuted
                ? 'border-[var(--accent-danger)]/45 bg-[var(--accent-danger-soft)] text-[var(--accent-danger)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {isMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">Nền</span>
          </button>

          <button
            type="button"
            onClick={toggleYoutubeMute}
            aria-label={youtubeMuted ? 'Bật tiếng nhạc YouTube' : 'Tắt tiếng nhạc YouTube'}
            aria-pressed={youtubeMuted}
            title={youtubeMuted ? 'Bật tiếng nhạc YouTube' : 'Tắt tiếng nhạc YouTube'}
            className={`inline-flex min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 sm:h-8 shrink-0 items-center justify-center gap-1 rounded-xl border px-2 text-xs font-medium transition-colors cursor-pointer ${
              youtubeMuted
                ? 'border-[var(--accent-danger)]/45 bg-[var(--accent-danger-soft)] text-[var(--accent-danger)]'
                : hasActiveMusic
                  ? 'border-[var(--accent-primary)]/40 bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {youtubeMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Music2 className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">YT</span>
          </button>
        </div>
      </div>

      {/* In-card tab switcher: Ambient Mix vs YouTube Music */}
      <GlidingHighlightGroup
        role="tablist"
        ariaLabel="Chọn nguồn âm thanh"
        dataTestId="mixer-tabs-glider"
        className="mt-3.5 grid grid-cols-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-0.5"
      >
        <button
          type="button"
          role="tab"
          aria-selected={panelTab === 'ambient'}
          onClick={() => setPanelTab('ambient')}
          className={`inline-flex min-h-[44px] sm:min-h-0 items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
            panelTab === 'ambient'
              ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <span>Âm thanh nền</span>
          {isPlayingLive && (
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-secondary)]" aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={panelTab === 'youtube'}
          onClick={() => setPanelTab('youtube')}
          className={`inline-flex min-h-[44px] sm:min-h-0 items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
            panelTab === 'youtube'
              ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <span>Tìm &amp; phát nhạc</span>
          {hasActiveMusic && (
            <span
              className="h-1.5 w-1.5 rounded-full bg-[var(--accent-primary)] animate-pulse"
              aria-hidden="true"
            />
          )}
        </button>
      </GlidingHighlightGroup>

      {/* Ambient Sound Mixer Tab */}
      <div className={panelTab === 'ambient' ? 'block' : 'hidden'}>
      {/* Built-in Presets */}
      <GlidingHighlightGroup
        dataTestId="presets-glider"
        className="mt-4 flex flex-wrap gap-2 sm:grid sm:grid-cols-3"
      >
        {SOUND_PRESETS.map((preset) => {
          const active = activePreset === preset.id && isEngineActive && !isMuted;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => applyPreset(preset.id)}
              title={preset.description}
              className={`min-h-[44px] sm:min-h-0 flex-auto sm:flex-none rounded-xl border px-2.5 py-2 text-xs font-medium transition-all cursor-pointer whitespace-nowrap ${
                active
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-primary-contrast)] shadow-sm'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </GlidingHighlightGroup>

      {/* Custom saved presets */}
      {(customPresets.length > 0 || savingPreset) && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {customPresets.map((cp) => {
            const active = activePreset === cp.id && isEngineActive && !isMuted;
            return (
              <div
                key={cp.id}
                className={`inline-flex items-center rounded-xl border text-xs transition-colors ${
                  active
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]/70 text-[var(--text-primary)]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => applyCustomPreset(cp.id)}
                  className="px-2.5 py-1 font-medium cursor-pointer"
                >
                  {cp.label}
                </button>
                <button
                  type="button"
                  onClick={() => deleteCustomPreset(cp.id)}
                  aria-label={`Xóa preset ${cp.label}`}
                  className="pr-2 pl-0.5 py-1 opacity-60 hover:opacity-100 cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Inline Save Custom Mix form */}
      {savingPreset ? (
        <form onSubmit={handleSavePreset} className="mt-2.5 flex items-center gap-1.5">
          <input
            type="text"
            autoFocus
            value={presetName}
            maxLength={28}
            onChange={(e) => setPresetName(e.target.value)}
            placeholder="Tên mix (vd: Đêm ôn thi)..."
            aria-label="Tên preset âm thanh mới"
            className="h-8 flex-1 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
          />
          <button
            type="submit"
            disabled={!presetName.trim()}
            className="h-8 rounded-xl bg-[var(--accent-primary)] px-3 text-xs font-semibold text-[var(--accent-primary-contrast)] disabled:opacity-40 cursor-pointer"
          >
            Lưu
          </button>
          <button
            type="button"
            onClick={() => {
              setSavingPreset(false);
              setPresetName('');
            }}
            aria-label="Hủy lưu preset"
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </form>
      ) : (
        anyEnabled && (
          <button
            type="button"
            onClick={() => setSavingPreset(true)}
            className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--accent-primary)] transition-colors cursor-pointer"
          >
            <BookmarkPlus className="h-3.5 w-3.5" />
            <span>Lưu mix hiện tại thành preset riêng</span>
          </button>
        )
      )}

      {/* Autoplay-friendly resume banner */}
      {hasSavedActiveChannels && (
        <button
          type="button"
          onClick={resumeSavedMix}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--accent-primary-soft)] px-3 py-2 text-xs font-medium text-[var(--accent-primary)] hover:opacity-90 transition-opacity cursor-pointer"
        >
          <Play className="h-3.5 w-3.5 fill-current" />
          <span>Phát lại mix âm thanh đã lưu</span>
        </button>
      )}

      {/* 3 Core Channels (AnimatedList) */}
      <div className="mt-4">
        <AnimatedList
          dataTestId="sound-core-animated-list"
          items={CORE_CHANNELS}
          getKey={(ch) => ch.id}
          animation="slide"
          showGradients={false}
          enableArrowNavigation
          onItemSelect={(ch) => toggleChannel(ch.id)}
          ariaLabel="Danh sách kênh âm thanh chính"
          listClassName="space-y-2.5"
          renderItem={(ch, _i, isSelected) => (
            <div
              className={`rounded-2xl transition-shadow ${
                isSelected ? 'ring-1 ring-[var(--accent-primary)]/40' : ''
              }`}
            >
              <SoundChannelRow
                id={ch.id}
                label={ch.label}
                hint={ch.hint}
                enabled={channels[ch.id]?.enabled ?? false}
                volume={channels[ch.id]?.volume ?? 0.5}
                isMuted={isMuted}
                onToggle={() => toggleChannel(ch.id)}
                onVolumeChange={(v) => setChannelVolume(ch.id, v)}
              />
            </div>
          )}
        />
      </div>

      {/* Expandable 3 Extra Channels (clean analog compactness) */}
      <button
        type="button"
        onClick={() => setShowExtras((v) => !v)}
        aria-expanded={showExtras}
        className="mt-3 flex w-full items-center justify-between gap-2 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-elevated)]/35 px-3 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
      >
        <span className="truncate">
          {showExtras ? 'Thu gọn âm thanh mở rộng' : 'Thêm 3 âm thanh (Lò sưởi • Đêm hè • Quạt bàn)'}
        </span>
        <span className="flex items-center gap-1.5 shrink-0">
          {extraActiveCount > 0 && (
            <span className="rounded-full bg-[var(--accent-primary-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-primary)]">
              {extraActiveCount} đang bật
            </span>
          )}
          {showExtras ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </span>
      </button>

      {showExtras && (
        <div className="mt-2.5">
          <AnimatedList
            dataTestId="sound-extra-animated-list"
            items={EXTRA_CHANNELS}
            getKey={(ch) => ch.id}
            animation="slide"
            showGradients={false}
            enableArrowNavigation
            onItemSelect={(ch) => toggleChannel(ch.id)}
            ariaLabel="Danh sách kênh âm thanh mở rộng"
            listClassName="space-y-2.5"
            renderItem={(ch, _i, isSelected) => (
              <div
                className={`rounded-2xl transition-shadow ${
                  isSelected ? 'ring-1 ring-[var(--accent-primary)]/40' : ''
                }`}
              >
                <SoundChannelRow
                  id={ch.id}
                  label={ch.label}
                  hint={ch.hint}
                  enabled={channels[ch.id]?.enabled ?? false}
                  volume={channels[ch.id]?.volume ?? 0.5}
                  isMuted={isMuted}
                  onToggle={() => toggleChannel(ch.id)}
                  onVolumeChange={(v) => setChannelVolume(ch.id, v)}
                />
              </div>
            )}
          />
        </div>
      )}

      {/* Master volume + live analog signal meter */}
      <div className="mt-4 border-t border-[var(--border-subtle)] pt-3.5">
        <div className="flex items-center justify-between gap-3 text-xs mb-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="font-medium text-[var(--text-secondary)] whitespace-nowrap">
              Âm lượng tổng
            </span>
            {isPlayingLive && (
              <div
                aria-hidden="true"
                data-audio-state={meter.state}
                data-audio-rms={meter.rms.toFixed(4)}
                data-audio-peak={meter.peak.toFixed(4)}
                data-audio-peak-hold={peakHold.toFixed(4)}
                title={`Trạng thái Web Audio: ${meter.state}`}
                className="relative h-1.5 w-16 overflow-hidden rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)]"
              >
                <div
                  className="h-full rounded-full transition-[width] duration-75"
                  style={{
                    width: `${meterPercent}%`,
                    backgroundColor: 'var(--accent-secondary)',
                  }}
                />
                {peakHold > 0.005 && (
                  <span
                    className="absolute top-0 bottom-0 w-0.5 rounded-full bg-[var(--accent-primary)] transition-[left] duration-75"
                    style={{ left: `calc(${peakPercent}% - 1px)` }}
                  />
                )}
              </div>
            )}
          </div>
          <span className="font-mono-timer font-medium text-[var(--text-primary)]">
            {isMuted ? '0%' : `${masterPercent}%`}
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          value={isMuted ? 0 : masterPercent}
          aria-label="Âm lượng tổng"
          onChange={(e) => setMasterVolume(Number(e.target.value) / 100)}
          className="analog-slider"
        />
      </div>
      </div>

      {/* Always keep YoutubeMusicTab mounted (never display:none on iframe!) so music never suspends */}
      <YoutubeMusicTab isTabVisible={panelTab === 'youtube'} />
    </section>
  );
}
