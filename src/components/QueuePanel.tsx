import React from "react";
import { ListOrdered, Play, Trash2, X } from "lucide-react";
import type { Track } from "../types/music";
import { formatTime } from "./MemoTrackRow";
import { DEFAULT_COVER_IMAGE } from "../services/trackImporter";
import { ArtistLinks } from "./ArtistLinks";

interface QueuePanelProps {
  queue: Track[];
  queueIndex: number;
  onSelectIndex: (track: Track) => void;
  onRemoveIndex: (idx: number) => void;
  onClearQueue: () => void;
  onSelectArtist?: (artistName: string) => void;
}

export const QueuePanel: React.FC<QueuePanelProps> = ({
  queue,
  queueIndex,
  onSelectIndex,
  onRemoveIndex,
  onClearQueue,
  onSelectArtist,
}) => {
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between pb-3 border-b border-white/10">
        <div>
          <h3 className="text-sm font-bold text-white">Antrean Putar</h3>
          <p className="font-mono-tabular text-xs text-[#8E8E93]">
            {queue.length} lagu dalam antrean
          </p>
        </div>
        {queue.length > 0 && (
          <button
            type="button"
            onClick={onClearQueue}
            className="inline-flex items-center gap-1 rounded-full bg-[#2C2C2E] px-3 py-1.5 text-xs font-medium text-neutral-300 hover:bg-[#FA243C]/20 hover:text-[#FF453A] transition"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Kosongkan</span>
          </button>
        )}
      </div>

      <div className="aura-scroll mt-2 flex-1 overflow-y-auto pr-1">
        {queue.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <ListOrdered className="h-8 w-8 text-neutral-600" />
            <p className="mt-3 text-sm font-semibold text-neutral-300">Antrean masih kosong</p>
            <p className="mt-1 text-xs text-[#8E8E93]">
              Putar lagu dari Home, Cari, Koleksi Kamu, atau AI DJ.
            </p>
          </div>
        ) : (
          queue.map((track, idx) => {
            const isCurrent = idx === queueIndex;
            return (
              <div
                key={`${track.id}_${idx}`}
                className={`group flex items-center gap-2.5 border-b border-white/10 last:border-b-0 rounded-lg px-2 py-2.5 transition-colors ${
                  isCurrent ? "bg-[#1C1C1E]/95" : "hover:bg-[#1C1C1E]/65"
                }`}
              >
                <span className="font-mono-tabular w-5 text-center text-xs text-[#8E8E93]">
                  {isCurrent ? (
                    <Play className="mx-auto h-3 w-3 fill-[#FA243C] text-[#FA243C]" />
                  ) : (
                    idx + 1
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => onSelectIndex(track)}
                  className="h-11 w-11 overflow-hidden rounded-lg bg-[#1C1C1E] ring-1 ring-white/[0.08] shrink-0"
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
                </button>
                <div className="min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => onSelectIndex(track)}
                    className="flex max-w-full items-center gap-1.5 text-left"
                  >
                    <span
                      className={`truncate text-xs font-semibold ${
                        isCurrent ? "text-[#FA243C]" : "text-white"
                      }`}
                    >
                      {track.title}
                    </span>
                    {track.isExplicit && (
                      <span className="inline-flex h-[13px] min-w-[13px] shrink-0 items-center justify-center rounded-[3px] bg-white/20 px-1 text-[8px] font-bold leading-none text-neutral-300">
                        E
                      </span>
                    )}
                  </button>
                  <div className="truncate text-[11px] text-[#8E8E93]">
                    <ArtistLinks artist={track.artist} onSelectArtist={onSelectArtist} />
                    <span className="font-mono-tabular">
                      {track.duration ? ` · ${formatTime(track.duration)}` : ""}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onRemoveIndex(idx)}
                  aria-label={`Hapus ${track.title} dari antrean`}
                  className="flex h-8 w-8 items-center justify-center rounded-full text-[#8E8E93] hover:bg-white/10 hover:text-[#FF453A]"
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
