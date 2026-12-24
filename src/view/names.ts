const ACRONYMS = /\b(api|csv|db|faq|ui|url)\b/gi;

/** `bot-api` becomes `Bot API`. */
export function displayName(id: string): string {
  const words = id.replace(/[-_]+/g, ' ').trim();
  return (words.charAt(0).toUpperCase() + words.slice(1)).replace(ACRONYMS, (word) => word.toUpperCase());
}
