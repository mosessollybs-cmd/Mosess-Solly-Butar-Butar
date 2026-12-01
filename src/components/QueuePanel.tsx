import React, { useRef, useState } from "react";
import { Infinity as InfinityIcon, ListOrdered, Play, Trash2, X } from "lucide-react";
import type { Track } from "../types/music";
import { formatTime } from "./MemoTrackRow";
import { DEFAULT_COVER_IMAGE } from "../services/trackImporter";

interface QueuePanelProps {
  queue: Track[];
  queueIndex: number;
  historyTracks?: Track[];
  campurMode?: boolean;
  onToggleCampurMode?: () => void;
  onSelectIndex: (track: Track) => void;
  onRemoveIndex: (idx: number) => void;
  onReorderQueue?: (fromIdx: number, toIdx: number) => void;
  onClearQueue: () => void;
  onClearHistory?: () => void;
}

const DragGripIcon: React.FC = () => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 16 16"
    fill="none"
    aria-hidden="true"
    className="opacity-65 group-hover:opacity-100"
  >
    <path
      d="M2.5 4.5H13.5M2.5 8H13.5M2.5 11.5H13.5"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
    />
  </svg>
);

export const QueuePanel: React.FC<QueuePanelProps> = ({
  queue,
  queueIndex,
  historyTracks = [],
  campurMode = false,
  onToggleCampurMode,
  onSelectIndex,
  onRemoveIndex,
  onReorderQueue,
  onClearQueue,
  onClearHistory,
}) => {
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const touchDragIdxRef = useRef<number | null>(null);

  const commitReorder = (from: number, to: number) => {
    if (from === to || !onReorderQueue) return;
    onReorderQueue(from, to);
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="aura-scroll flex-1 min-h-0 overflow-y-auto pr-1 space-y-5">
        {/* History Section */}
        {historyTracks.length > 0 && (
          <section className="space-y-1.5">
            <div className="flex items-center justify-between px-1">
              <h3 className="text-xs font-extrabold uppercase tracking-[0.12em] text-white/75">
                History
              </h3>
              {onClearHistory && (
                <button
                  type="button"
                  onClick={onClearHistory}
                  className="rounded-full px-2.5 py-1 text-[11px] font-bold text-[#FF6B35] hover:bg-white/[0.08] transition-colors"
                >
                  Clear
                </button>
              )}
            </div>

            <div className="divide-y divide-white/[0.06]">
              {historyTracks.slice(0, 8).map((track, i) => (
                <button
                  key={`hist_q_${track.id}_${i}`}
                  type="button"
                  onClick={() => onSelectIndex(track)}
                  className="flex w-full items-center gap-3 rounded-xl px-1.5 py-2 text-left transition-colors hover:bg-white/[0.08]"
                >
                  <img
                    src={track.coverUrl || DEFAULT_COVER_IMAGE}
                    alt={track.title}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).src = DEFAULT_COVER_IMAGE;
                    }}
                    className="h-10 w-10 rounded-md object-cover bg-white/10 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-[13px] font-semibold text-white/90">
                        {track.title}
                      </span>
                      {track.isExplicit && (
                        <span className="inline-flex h-[13px] min-w-[13px] shrink-0 items-center justify-center rounded-[3px] bg-white/15 px-1 text-[8px] font-bold leading-none text-neutral-300">
                          E
                        </span>
                      )}
                    </div>
                    <p className="truncate text-[11px] text-white/55">{track.artist}</p>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Continue Playing Section */}
        <section className="space-y-2">
          <div className="flex items-center justify-between gap-2 px-1">
            <div>
              <h3 className="text-sm font-extrabold tracking-tight text-[#FAFAFA]">
                Continue Playing
              </h3>
              <p className="text-[11px] text-white/55 tabular-nums">
                {queue.length} lagu dalam antrean
              </p>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {onToggleCampurMode && (
                <button
                  type="button"
                  onClick={onToggleCampurMode}
                  aria-pressed={campurMode}
                  aria-label="Toggle Autoplay Campur-Campur"
                  title={campurMode ? "Autoplay Campur-Campur Aktif" : "Aktifkan Autoplay Campur-Campur"}
                  className={`flex h-8 w-9 items-center justify-center rounded-full border transition-colors ${
                    campurMode
                      ? "bg-gradient-to-r from-[#FF6B35] to-[#F43F5E] border-transparent text-white shadow-md shadow-[#FF6B35]/25"
                      : "bg-white/[0.08] border-white/[0.1] text-white/70 hover:bg-white/[0.14] hover:text-white"
                  }`}
                >
                  <InfinityIcon className="h-4 w-4" />
                </button>
              )}

              {queue.length > 0 && (
                <button
                  type="button"
                  onClick={onClearQueue}
                  title="Kosongkan antrean"
                  aria-label="Kosongkan antrean"
                  className="inline-flex h-8 items-center gap-1 rounded-full bg-white/[0.08] px-2.5 text-[11px] font-semibold text-white/75 hover:bg-[#F43F5E]/20 hover:text-[#F43F5E] transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Clear</span>
                </button>
              )}
            </div>
          </div>

          {queue.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <ListOrdered className="h-8 w-8 text-white/25" />
              <p className="mt-3 text-sm font-semibold text-white/80">Antrean masih kosong</p>
              <p className="mt-1 text-xs text-white/50">
                Putar lagu dari Home, Cari, Koleksi Kamu, atau AI DJ.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {queue.map((track, idx) => {
                const isCurrent = idx === queueIndex;
                const isDropTarget = hoverIdx === idx && dragIdx !== null && dragIdx !== idx;
                return (
                  <div
                    key={`${track.id}_${idx}`}
                    data-queue-idx={idx}
                    draggable={Boolean(onReorderQueue)}
                    onDragStart={(e) => {
                      setDragIdx(idx);
                      e.dataTransfer.effectAllowed = "move";
                      try {
                        e.dataTransfer.setData("text/plain", String(idx));
                      } catch {
                        // ignore
                      }
                    }}
                    onDragOver={(e) => {
                      if (!onReorderQueue) return;
                      e.preventDefault();
                      if (hoverIdx !== idx) setHoverIdx(idx);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (dragIdx !== null) commitReorder(dragIdx, idx);
                      setDragIdx(null);
                      setHoverIdx(null);
                    }}
                    onDragEnd={() => {
                      setDragIdx(null);
                      setHoverIdx(null);
                    }}
                    className={`group flex items-center gap-2.5 rounded-xl px-1.5 py-2 transition-colors ${
                      isDropTarget
                        ? "bg-[#FF6B35]/20 ring-1 ring-[#FF6B35]/60"
                        : isCurrent
                        ? "bg-white/[0.12]"
                        : "hover:bg-white/[0.07]"
                    } ${dragIdx === idx ? "opacity-55" : "opacity-100"}`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectIndex(track)}
                      className="relative h-11 w-11 overflow-hidden rounded-md bg-white/10 shrink-0"
                    >
                      <img
                        src={track.coverUrl || DEFAULT_COVER_IMAGE}
                        alt={track.title}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).src = DEFAULT_COVER_IMAGE;
                        }}
                        className="h-full w-full object-cover object-center"
                      />
                      {isCurrent && (
                        <span className="absolute inset-0 flex items-center justify-center bg-black/50">
                          <Play className="h-3.5 w-3.5 fill-[#FF6B35] text-[#FF6B35]" />
                        </span>
                      )}
                    </button>

                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => onSelectIndex(track)}
                        className="flex max-w-full items-center gap-1.5 text-left"
                      >
                        <span
                          className={`truncate text-[13px] font-semibold ${
                            isCurrent ? "text-[#FF6B35]" : "text-[#FAFAFA]"
                          }`}
                        >
                          {track.title}
                        </span>
                        {track.isExplicit && (
                          <span className="inline-flex h-[13px] min-w-[13px] shrink-0 items-center justify-center rounded-[3px] bg-white/15 px-1 text-[8px] font-bold leading-none text-neutral-300">
                            E
                          </span>
                        )}
                      </button>
                      <p className="truncate text-[11px] text-white/55 tabular-nums">
                        {track.artist}
                        {track.duration ? ` · ${formatTime(track.duration)}` : ""}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => onRemoveIndex(idx)}
                      aria-label={`Hapus ${track.title} dari antrean`}
                      className="flex h-8 w-8 items-center justify-center rounded-full text-white/45 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 hover:bg-white/10 hover:text-[#F43F5E] transition"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>

                    {onReorderQueue && (
                      <div
                        role="button"
                        tabIndex={0}
                        aria-label={`Geser urutan ${track.title}`}
                        title="Tarik untuk ubah urutan"
                        onPointerDown={(e) => {
                          // Pointer touch drag reorder support for mobile & tablet
                          if (e.pointerType === "mouse") return;
                          e.currentTarget.setPointerCapture(e.pointerId);
                          touchDragIdxRef.current = idx;
                          setDragIdx(idx);
                          setHoverIdx(idx);
                        }}
                        onPointerMove={(e) => {
                          if (touchDragIdxRef.current === null) return;
                          const hit = document.elementFromPoint(e.clientX, e.clientY);
                          const row = hit?.closest("[data-queue-idx]");
                          const idxAttr = row?.getAttribute("data-queue-idx");
                          if (idxAttr !== null && idxAttr !== undefined) {
                            const parsed = Number(idxAttr);
                            if (Number.isInteger(parsed)) setHoverIdx(parsed);
                          }
                        }}
                        onPointerUp={() => {
                          if (touchDragIdxRef.current !== null && hoverIdx !== null) {
                            commitReorder(touchDragIdxRef.current, hoverIdx);
                          }
                          touchDragIdxRef.current = null;
                          setDragIdx(null);
                          setHoverIdx(null);
                        }}
                        onPointerCancel={() => {
                          touchDragIdxRef.current = null;
                          setDragIdx(null);
                          setHoverIdx(null);
                        }}
                        className="flex h-8 w-7 cursor-grab active:cursor-grabbing touch-none items-center justify-center rounded-lg text-white/55 hover:text-white"
                      >
                        <DragGripIcon />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
