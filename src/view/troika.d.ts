declare module 'troika-three-text' {
  import type { Material, Mesh } from 'three';

  export class Text extends Mesh {
    text: string;
    font: string;
    fontSize: number;
    anchorX: string;
    anchorY: string;
    color: string;
    fillOpacity: number;
    outlineWidth: number;
    outlineBlur: number;
    outlineColor: string;
    outlineOpacity: number;
    textRenderInfo: { blockBounds: [number, number, number, number] } | null;
    sync(done?: () => void): void;
    dispose(): void;
  }

  export class BatchedText extends Text {
    override material: Material;
    addText(text: Text): void;
    removeText(text: Text): void;
  }
}
