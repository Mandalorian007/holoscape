const ACRONYMS = /\b(2d|3d|ai|api|cli|css|csv|db|e2e|faq|gltf|hud|npc|pdf|pwa|sdk|sql|ui|url|vr|xr)\b/gi;

/** `bot-api` becomes `Bot API`. */
export function displayName(id: string): string {
  const words = id.replace(/[-_]+/g, ' ').trim();
  return (words.charAt(0).toUpperCase() + words.slice(1)).replace(ACRONYMS, (word) => word.toUpperCase()).replace(/\bI18n\b/, 'i18n');
}
