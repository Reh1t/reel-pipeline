/**
 * Where reusable assets live inside public/: library/sfx, library/music, library/backgrounds…
 * Scripts written before the library existed say "sfx/pop.wav" or "music/launch-120bpm.wav";
 * those still resolve to the library copy.
 */
export function libraryPath(file: string): string {
  return file
    .trim()
    .replace(/^\/+/, "")
    .replace(/^(sfx|music)\//, "library/$1/");
}
