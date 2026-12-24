/**
 * Draws HTML onto a canvas, for the words that lie over the picture. It knows only what those use:
 * boxes with a background, border, glow and rounding, images, and lines of text.
 */
export function paint(context: CanvasRenderingContext2D, element: HTMLElement, origin: { x: number; y: number }): void {
  const style = getComputedStyle(element);
  const opacity = Number(style.opacity);
  const box = element.getBoundingClientRect();
  if (style.display === 'none' || style.visibility === 'hidden' || !opacity || !box.width || !box.height) return;
  const [x, y] = [box.x - origin.x, box.y - origin.y];
  context.save();
  context.globalAlpha *= opacity;

  const radius = Math.min(parseFloat(style.borderTopLeftRadius) || 0, box.width / 2, box.height / 2);
  const glow = /^(\S+\(.*?\)) 0px 0px (\d+)px/.exec(style.boxShadow);
  context.save();
  if (glow) {
    context.shadowColor = glow[1]!;
    // A canvas does not scale its shadows along with everything else.
    context.shadowBlur = Number(glow[2]) * context.getTransform().a;
  }
  context.fillStyle = style.backgroundColor;
  context.beginPath();
  context.roundRect(x, y, box.width, box.height, radius);
  context.fill();
  context.restore();
  const line = parseFloat(style.borderTopWidth);
  if (line && style.borderTopStyle !== 'none') {
    context.strokeStyle = style.borderTopColor;
    context.lineWidth = line;
    context.beginPath();
    context.roundRect(x + line / 2, y + line / 2, box.width - line, box.height - line, Math.max(0, radius - line / 2));
    context.stroke();
  }
  if (element instanceof HTMLImageElement) context.drawImage(element, x, y, box.width, box.height);

  if (style.overflowX === 'hidden') {
    context.beginPath();
    context.rect(x, y, box.width, box.height);
    context.clip();
  }
  for (const child of element.childNodes) {
    if (child instanceof HTMLElement) paint(context, child, origin);
    else if (child instanceof Text) {
      context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      context.fillStyle = style.color;
      const cut = style.textOverflow === 'ellipsis' && element.scrollWidth > element.clientWidth;
      for (const { words, left, top } of linesOf(child)) {
        const { fontBoundingBoxAscent } = context.measureText(words);
        context.fillText(cut ? shorten(context, words, box.width) : words, left - origin.x, top - origin.y + fontBoundingBoxAscent);
      }
    }
  }
  context.restore();
}

/** The text as the browser broke it into lines. */
function linesOf(node: Text): { words: string; left: number; top: number }[] {
  const lines: { words: string; left: number; top: number }[] = [];
  const range = document.createRange();
  for (const { 0: word, index } of node.data.matchAll(/\S+\s*/g)) {
    range.setStart(node, index);
    range.setEnd(node, index + word.trimEnd().length);
    const { left, top, width } = range.getBoundingClientRect();
    if (!width) continue;
    const line = lines.at(-1);
    if (line && Math.abs(line.top - top) < 2) line.words += word;
    else lines.push({ words: word, left, top });
  }
  return lines;
}

/** Cuts words off with an ellipsis where they no longer fit. */
export function shorten(context: CanvasRenderingContext2D, words: string, width: number): string {
  if (context.measureText(words).width <= width) return words;
  let [fits, not] = [0, words.length];
  while (not - fits > 1) {
    const middle = (fits + not) >> 1;
    if (context.measureText(`${words.slice(0, middle).trimEnd()}…`).width <= width) fits = middle;
    else not = middle;
  }
  return `${words.slice(0, fits).trimEnd()}…`;
}
