import { useMemo, useRef } from "react";
import type { AlbumMatch, LastFmReader, TrackMatch } from "@rescrobble/core";
import { SUGGEST_MIN_CHARS } from "./suggestions.ts";

const SHOWN = 8;

/**
 * The options whose name contains `query`, names starting with it first, each group in Last.fm's
 * most-played order. An empty query keeps the first ones as they are.
 */
export function matching<T>(options: T[], query: string, name: (option: T) => string): T[] {
  const wanted = query.trim().toLocaleLowerCase();
  const starts: T[] = [];
  const contains: T[] = [];
  for (const option of options) {
    const at = name(option).toLocaleLowerCase().indexOf(wanted);
    if (at === 0) starts.push(option);
    else if (at > 0) contains.push(option);
  }
  return [...starts, ...contains].slice(0, SHOWN);
}

/**
 * An artist's most-played tracks and albums, fetched once per artist while the form is open. A lookup
 * that fails is forgotten, so the next one tries again.
 */
export function useArtistLists(reader: LastFmReader | null) {
  const tracks = useRef(new Map<string, Promise<TrackMatch[]>>());
  const albums = useRef(new Map<string, Promise<AlbumMatch[]>>());

  return useMemo(() => {
    function cached<T>(cache: Map<string, Promise<T[]>>, artist: string, load: (artist: string) => Promise<T[]>): Promise<T[]> {
      const key = artist.trim().toLocaleLowerCase();
      let found = cache.get(key);
      if (!found) {
        // Not tied to one search's AbortSignal: a later search for the same artist reuses the answer.
        found = load(artist.trim()).catch(() => {
          cache.delete(key);
          return [];
        });
        cache.set(key, found);
      }
      return found;
    }
    return {
      tracks: (artist: string) => (reader ? cached(tracks.current, artist, (a) => reader.getTopTracks(a)) : Promise.resolve([])),
      albums: (artist: string) => (reader ? cached(albums.current, artist, (a) => reader.getTopAlbums(a)) : Promise.resolve([])),
    };
  }, [reader]);
}

export type ArtistLists = ReturnType<typeof useArtistLists>;

/**
 * Album suggestions. With an artist entered, its own albums come first. Otherwise, or when none match,
 * Last.fm's album search, which can't be narrowed to an artist, so its results are filtered here.
 */
export async function searchArtistAlbums(reader: LastFmReader, lists: ArtistLists, artist: string, query: string, signal: AbortSignal): Promise<AlbumMatch[]> {
  if (artist) {
    const own = matching(await lists.albums(artist), query, (m) => m.album);
    if (own.length > 0 || query.trim().length < SUGGEST_MIN_CHARS) return own;
  }
  const matches = await reader.searchAlbums(query, { signal });
  const wanted = artist.toLowerCase();
  return wanted ? matches.filter((m) => m.artist.toLowerCase().includes(wanted)) : matches;
}
