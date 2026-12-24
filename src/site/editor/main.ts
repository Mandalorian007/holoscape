import './page.css';
import { parseAtlas } from '../../atlas/parse.ts';
import { mount } from '../../view/index.ts';
import { layoutSource } from './layout-source.ts';

const files = import.meta.glob<string>('/atlases/*.atlas', { query: '?raw', import: 'default', eager: true });
const atlases = new Map(Object.entries(files).map(([path, text]) => [path.replace(/^.*\/|\.atlas$/g, ''), text]));

const find = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const picker = find<HTMLSelectElement>('picker');
const editor = find<HTMLTextAreaElement>('editor');
const problems = find<HTMLOListElement>('problems');
const picture = find('picture');

let view = mount(picture);
let layoutScene = layoutSource();

function show(): void {
  const { atlas, problems: found } = parseAtlas(editor.value);
  view.update({ atlas, scene: layoutScene(atlas) });
  problems.replaceChildren(
    ...found.map(({ line, message }) => {
      const go = document.createElement('button');
      go.textContent = `Line ${line}: ${message}`;
      go.onclick = () => jumpTo(line);
      const entry = document.createElement('li');
      entry.append(go);
      return entry;
    }),
  );
}

function jumpTo(line: number): void {
  const lines = editor.value.split('\n');
  const start = lines.slice(0, line - 1).reduce((n, l) => n + l.length + 1, 0);
  editor.focus();
  editor.setSelectionRange(start, start + (lines[line - 1]?.length ?? 0));
}

function open(name: string): void {
  picker.value = name;
  editor.value = atlases.get(name) ?? '';
  history.replaceState(null, '', `#${name}`);
  // Another atlas is another picture, not an edit of this one.
  view.dispose();
  view = mount(picture);
  layoutScene = layoutSource();
  show();
}

let pause = 0;
editor.addEventListener('input', () => {
  clearTimeout(pause);
  pause = window.setTimeout(show, 300);
});
picker.append(...[...atlases.keys()].map((name) => new Option(name, name)));
picker.addEventListener('change', () => open(picker.value));

const asked = location.hash.slice(1);
open(atlases.has(asked) ? asked : 'food-delivery');
