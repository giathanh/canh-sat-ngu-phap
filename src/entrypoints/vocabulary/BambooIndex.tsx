import React from 'react';

const ALPHABET = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];

interface BambooIndexProps {
  /** Letters that have saved words. */
  available: Set<string>;
  active: string | null;
  onSelect: (letter: string) => void;
}

/** A–Z index drawn as a bamboo culm: one internode per letter, green where there are words. */
export function BambooIndex({ available, active, onSelect }: BambooIndexProps) {
  return (
    <nav className="culm" aria-label="Nhảy tới chữ cái">
      {ALPHABET.map((letter) => (
        <button
          key={letter}
          type="button"
          className="culm-segment"
          disabled={!available.has(letter)}
          aria-label={`Chữ ${letter}`}
          aria-current={active === letter ? 'true' : undefined}
          onClick={() => onSelect(letter)}
        >
          {letter}
          {active === letter && (
            <svg className="culm-leaf" viewBox="0 0 34 30" aria-hidden="true">
              <path d="M0 17C8 6 20 1 34 2C28 13 16 20 0 17Z" fill="#6ba257" />
              <path d="M0 18C10 16 19 19 26 28C15 30 5 27 0 18Z" fill="#3f7a3a" />
            </svg>
          )}
        </button>
      ))}
    </nav>
  );
}
