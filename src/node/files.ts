import { renameSync, writeFileSync } from 'node:fs';

/** Writes a file aside and then moves it into place, so that nobody ever reads half of it. */
export function put(file: string, content: string): void {
  writeFileSync(`${file}.new`, content);
  renameSync(`${file}.new`, file);
}
