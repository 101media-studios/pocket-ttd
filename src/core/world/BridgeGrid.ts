export type BridgeMode = 'rail' | 'road';
export type BridgeAxis = 'x' | 'y';
export type BridgeEra = 'wood' | 'steel' | 'concrete';

export interface BridgeSpan {
  id: number;
  mode: BridgeMode;
  axis: BridgeAxis;
  era: BridgeEra;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  elevation: number;
}

export class BridgeGrid {
  public readonly width: number;
  public readonly height: number;
  private readonly spans = new Map<number, BridgeSpan>();
  private readonly tileToSpan: Int32Array;
  private nextId = 1;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.tileToSpan = new Int32Array(width * height);
  }

  public isValid(tx: number, ty: number): boolean {
    return tx >= 0 && ty >= 0 && tx < this.width && ty < this.height;
  }

  public getSpanAt(tx: number, ty: number): BridgeSpan | undefined {
    if (!this.isValid(tx, ty)) return undefined;
    const id = this.tileToSpan[ty * this.width + tx];
    return id > 0 ? this.spans.get(id) : undefined;
  }

  public hasBridgeAt(tx: number, ty: number): boolean {
    return this.getSpanAt(tx, ty) !== undefined;
  }

  public getAllSpans(): BridgeSpan[] {
    return Array.from(this.spans.values());
  }

  public addSpan(spanData: Omit<BridgeSpan, 'id'>): BridgeSpan {
    const id = this.nextId++;
    const span: BridgeSpan = { ...spanData, id };
    this.spans.set(id, span);

    const minX = Math.min(span.startX, span.endX);
    const maxX = Math.max(span.startX, span.endX);
    const minY = Math.min(span.startY, span.endY);
    const maxY = Math.max(span.startY, span.endY);

    for (let ty = minY; ty <= maxY; ty++) {
      for (let tx = minX; tx <= maxX; tx++) {
        if (this.isValid(tx, ty)) {
          this.tileToSpan[ty * this.width + tx] = id;
        }
      }
    }
    return span;
  }

  public removeSpan(id: number): boolean {
    const span = this.spans.get(id);
    if (!span) return false;
    this.spans.delete(id);

    const minX = Math.min(span.startX, span.endX);
    const maxX = Math.max(span.startX, span.endX);
    const minY = Math.min(span.startY, span.endY);
    const maxY = Math.max(span.startY, span.endY);

    for (let ty = minY; ty <= maxY; ty++) {
      for (let tx = minX; tx <= maxX; tx++) {
        if (this.isValid(tx, ty) && this.tileToSpan[ty * this.width + tx] === id) {
          this.tileToSpan[ty * this.width + tx] = 0;
        }
      }
    }
    return true;
  }

  public clear(): void {
    this.spans.clear();
    this.tileToSpan.fill(0);
    this.nextId = 1;
  }
}
