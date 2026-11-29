import React from "react";
import { ListOrdered, Play, Trash2, X } from "lucide-react";
import type { Track } from "../types/music";
import { formatTime } from "./MemoTrackRow";
import { DEFAULT_COVER_IMAGE } from "../services/trackImporter";

interface QueuePanelProps {
  queue: Track[];
  queueIndex: number;
  onSelectIndex: (track: Track) => void;
  onRemoveIndex: (idx: number) => void;
  onClearQueue: () => void;
}

export const QueuePanel: React.FC<QueuePanelProps> = ({
  queue,
  queueIndex,
  onSelectIndex,
  onRemoveIndex,
  onClearQueue,
}) => {
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
        <div>
          <h3 className="text-sm font-bold text-white">Antrean Putar</h3>
          <p className="font-mono-tabular text-xs text-neutral-400">
            {queue.length} lagu dalam antrean
          </p>
        </div>
        {queue.length > 0 && (
          <button
            type="button"
            onClick={onClearQueue}
            className="inline-flex items-center gap-1 rounded-full bg-[#242424] px-3 py-1.5 text-xs font-medium text-neutral-300 hover:bg-rose-500/20 hover:text-rose-200 transition"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Kosongkan</span>
          </button>
        )}
      </div>

      <div className="aura-scroll mt-3 flex-1 space-y-1 overflow-y-auto pr-1">
        {queue.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <ListOrdered className="h-8 w-8 text-neutral-600" />
            <p className="mt-3 text-sm font-semibold text-neutral-300">Antrean masih kosong</p>
            <p className="mt-1 text-xs text-neutral-500">
              Putar lagu dari Home, Cari, Koleksi Kamu, atau AI DJ.
            </p>
          </div>
        ) : (
          queue.map((track, idx) => {
            const isCurrent = idx === queueIndex;
            return (
              <div
                key={`${track.id}_${idx}`}
                className={`group flex items-center gap-2.5 rounded-lg px-2.5 py-2 transition-colors ${
                  isCurrent ? "bg-[#282828]" : "hover:bg-[#232323]"
                }`}
              >
                <span className="font-mono-tabular w-5 text-center text-xs text-neutral-500">
                  {isCurrent ? (
                    <Play className="mx-auto h-3 w-3 fill-[#1DB954] text-[#1DB954]" />
                  ) : (
                    idx + 1
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => onSelectIndex(track)}
                  className="h-10 w-10 overflow-hidden rounded bg-[#282828] shrink-0"
                >
                  <img
                    src={track.coverUrl || DEFAULT_COVER_IMAGE}
                    alt={track.title}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).src = DEFAULT_COVER_IMAGE;
                    }}
                    className="h-full w-full object-cover"
                  />
                </button>
                <button
                  type="button"
                  onClick={() => onSelectIndex(track)}
                  className="min-w-0 flex-1 text-left"
                >
                  <p
                    className={`truncate text-xs font-semibold ${
                      isCurrent ? "text-[#1ED760]" : "text-white"
                    }`}
                  >
                    {track.title}
                  </p>
                  <p className="truncate text-[11px] text-neutral-400">
                    {track.artist}
                    <span className="font-mono-tabular">
                      {track.duration ? ` · ${formatTime(track.duration)}` : ""}
                    </span>
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => onRemoveIndex(idx)}
                  aria-label={`Hapus ${track.title} dari antrean`}
                  className="flex h-8 w-8 items-center justify-center rounded-full text-neutral-500 hover:bg-white/10 hover:text-rose-300"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
