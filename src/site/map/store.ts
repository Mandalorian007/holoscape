// A browser can refuse to store anything. Everything then starts the same way every time.
export function remembered(name: string): string | null {
  try {
    return localStorage.getItem(`holoscape.${name}`);
  } catch {
    return null;
  }
}

export function remember(name: string, choice: string): void {
  try {
    localStorage.setItem(`holoscape.${name}`, choice);
  } catch {}
}
