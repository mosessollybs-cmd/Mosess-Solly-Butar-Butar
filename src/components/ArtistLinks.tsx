import React from "react";
import { splitArtistCredits } from "../data/artistProfiles";

interface ArtistLinksProps {
  artist: string;
  onSelectArtist?: (artistName: string) => void;
  className?: string;
  linkClassName?: string;
}

export const ArtistLinks: React.FC<ArtistLinksProps> = ({
  artist,
  onSelectArtist,
  className = "",
  linkClassName = "",
}) => {
  const credits = splitArtistCredits(artist);

  if (!onSelectArtist) {
    return <span className={className}>{artist}</span>;
  }

  return (
    <span className={className}>
      {credits.map((name, idx) => (
        <React.Fragment key={`${name}_${idx}`}>
          {idx > 0 && <span aria-hidden="true">, </span>}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelectArtist(name);
            }}
            className={`inline text-left hover:underline hover:text-white transition-colors cursor-pointer ${linkClassName}`}
          >
            {name}
          </button>
        </React.Fragment>
      ))}
    </span>
  );
};
