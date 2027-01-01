import * as THREE from 'three';
import { TerrainGrid, WATER_LEVEL } from '../core/world/TerrainGrid';
import {
  buildDioramaSkirt,
  buildScopedWaterMesh,
  type DioramaSkirtBundle
} from './TerrainSkirtBuilder';

export const HEIGHT_SCALE = 0.55;

function pickTileColor(
  minH: number,
  maxH: number,
  tx: number,
  ty: number
): THREE.Color {
  const checker = ((tx + ty) & 1) === 0 ? 0.018 : -0.018;

  if (maxH <= WATER_LEVEL) {
    const c = new THREE.Color(minH === 0 ? 0x2b4c59 : 0x6e6a53);
    c.offsetHSL(0, 0, checker * 0.5);
    return c;
  }

  const steep = maxH - minH >= 2;
  const sloped = maxH > minH;

  let hex = 0x4d7c38;
  if (steep) {
    hex = maxH >= 7 ? 0x64686e : 0x6d4c34;
  } else if (minH <= WATER_LEVEL && maxH > WATER_LEVEL) {
    hex = 0x687b3e;
  } else if (maxH >= 9) {
    hex = 0xdbe2e8;
  } else if (maxH >= 7) {
    hex = 0x73777d;
  } else if (maxH >= 5) {
    hex = sloped ? 0x5c6e3b : 0x58763a;
  } else if (maxH >= 3) {
    hex = sloped ? 0x547837 : 0x4f7d38;
  }

  const color = new THREE.Color(hex);
  color.offsetHSL(0, 0, checker);
  return color;
}

export class TerrainMesh {
  public readonly group = new THREE.Group();
  public terrainSurface: THREE.Mesh;
  private gridLines: THREE.LineSegments;
  private waterMesh: THREE.Mesh;
  private skirtBundle: DioramaSkirtBundle;
  private cursorLines: THREE.LineLoop;
  private cornerMarker: THREE.Mesh;
  private grid: TerrainGrid;

  constructor(grid: TerrainGrid) {
    this.grid = grid;
    this.terrainSurface = this.buildSurface(grid);
    this.gridLines = this.buildGridLines(grid);
    this.waterMesh = buildScopedWaterMesh(grid, HEIGHT_SCALE);
    this.skirtBundle = buildDioramaSkirt(grid, HEIGHT_SCALE);
    this.cursorLines = this.buildCursor();
    this.cornerMarker = this.buildCornerMarker();

    this.group.add(
      this.terrainSurface,
      this.skirtBundle.group,
      this.gridLines,
      this.waterMesh,
      this.cursorLines,
      this.cornerMarker
    );
  }

  public rebuild(grid: TerrainGrid): void {
    const keepGridVisible = this.gridLines.visible;
    this.grid = grid;

    this.group.remove(
      this.terrainSurface,
      this.skirtBundle.group,
      this.gridLines,
      this.waterMesh
    );

    this.terrainSurface.geometry.dispose();
    (this.terrainSurface.material as THREE.Material).dispose();
    this.gridLines.geometry.dispose();
    (this.gridLines.material as THREE.Material).dispose();
    this.waterMesh.geometry.dispose();
    (this.waterMesh.material as THREE.Material).dispose();
    this.skirtBundle.dispose();

    this.terrainSurface = this.buildSurface(grid);
    this.gridLines = this.buildGridLines(grid);
    this.gridLines.visible = keepGridVisible;
    this.waterMesh = buildScopedWaterMesh(grid, HEIGHT_SCALE);
    this.skirtBundle = buildDioramaSkirt(grid, HEIGHT_SCALE);

    this.group.add(
      this.terrainSurface,
      this.skirtBundle.group,
      this.gridLines,
      this.waterMesh
    );
  }

  public dispose(): void {
    this.group.remove(
      this.terrainSurface,
      this.skirtBundle.group,
      this.gridLines,
      this.waterMesh,
      this.cursorLines,
      this.cornerMarker
    );

    this.terrainSurface.geometry.dispose();
    (this.terrainSurface.material as THREE.Material).dispose();
    this.gridLines.geometry.dispose();
    (this.gridLines.material as THREE.Material).dispose();
    this.waterMesh.geometry.dispose();
    (this.waterMesh.material as THREE.Material).dispose();
    this.skirtBundle.dispose();
    this.cursorLines.geometry.dispose();
    (this.cursorLines.material as THREE.Material).dispose();
    this.cornerMarker.geometry.dispose();
    (this.cornerMarker.material as THREE.Material).dispose();
  }

  public setGridVisible(visible: boolean): void {
    this.gridLines.visible = visible;
  }

  public isGridVisible(): boolean {
    return this.gridLines.visible;
  }

  public highlightTile(tx: number, ty: number): void {
    this.highlightArea(tx, ty, tx, ty, 0xfef08a);
  }

  public highlightArea(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    colorHex = 0xf87171
  ): void {
    const minX = Math.max(0, Math.min(x0, x1));
    const maxX = Math.min(this.grid.width - 1, Math.max(x0, x1));
    const minY = Math.max(0, Math.min(y0, y1));
    const maxY = Math.min(this.grid.height - 1, Math.max(y0, y1));

    if (minX > maxX || minY > maxY) {
      this.cursorLines.visible = false;
      return;
    }

    const lift = 0.045;
    const pts: number[] = [];
    const pushCorner = (cx: number, cy: number): void => {
      pts.push(cx, this.grid.getCorner(cx, cy) * HEIGHT_SCALE + lift, cy);
    };

    for (let cx = minX; cx <= maxX + 1; cx++) pushCorner(cx, minY);
    for (let cy = minY + 1; cy <= maxY + 1; cy++) pushCorner(maxX + 1, cy);
    for (let cx = maxX; cx >= minX; cx--) pushCorner(cx, maxY + 1);
    for (let cy = maxY; cy > minY; cy--) pushCorner(minX, cy);

    this.cursorLines.geometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(pts, 3)
    );
    this.cursorLines.geometry.computeBoundingSphere();
    (this.cursorLines.material as THREE.LineBasicMaterial).color.setHex(colorHex);
    this.cursorLines.visible = true;
  }

  public clearTileHighlight(): void {
    this.cursorLines.visible = false;
  }

  public highlightCorner(cx: number, cy: number, affordable = true): void {
    if (!this.grid.isValidCorner(cx, cy)) {
      this.cornerMarker.visible = false;
      return;
    }

    const h = this.grid.getCorner(cx, cy) * HEIGHT_SCALE;
    this.cornerMarker.position.set(cx, h + 0.08, cy);
    (this.cornerMarker.material as THREE.MeshBasicMaterial).color.setHex(
      affordable ? 0x38bdf8 : 0xef4444
    );
    this.cornerMarker.visible = true;
  }

  public clearCornerHighlight(): void {
    this.cornerMarker.visible = false;
  }

  private buildSurface(grid: TerrainGrid): THREE.Mesh {
    const tileCount = grid.width * grid.height;
    const positions = new Float32Array(tileCount * 18);
    const colors = new Float32Array(tileCount * 18);
    let ptr = 0;

    const pushVert = (x: number, y: number, z: number, c: THREE.Color): void => {
      positions[ptr] = x;
      positions[ptr + 1] = y;
      positions[ptr + 2] = z;
      colors[ptr] = c.r;
      colors[ptr + 1] = c.g;
      colors[ptr + 2] = c.b;
      ptr += 3;
    };

    for (let ty = 0; ty < grid.height; ty++) {
      for (let tx = 0; tx < grid.width; tx++) {
        const { nw, ne, se, sw } = grid.getTileCorners(tx, ty);
        const minH = Math.min(nw, ne, se, sw);
        const maxH = Math.max(nw, ne, se, sw);
        const col = pickTileColor(minH, maxH, tx, ty);

        const yNW = nw * HEIGHT_SCALE;
        const yNE = ne * HEIGHT_SCALE;
        const ySE = se * HEIGHT_SCALE;
        const ySW = sw * HEIGHT_SCALE;

        const splitDiagNWSE = Math.abs(nw - se) <= Math.abs(ne - sw);

        if (splitDiagNWSE) {
          pushVert(tx, yNW, ty, col);
          pushVert(tx, ySW, ty + 1, col);
          pushVert(tx + 1, ySE, ty + 1, col);

          pushVert(tx, yNW, ty, col);
          pushVert(tx + 1, ySE, ty + 1, col);
          pushVert(tx + 1, yNE, ty, col);
        } else {
          pushVert(tx, yNW, ty, col);
          pushVert(tx, ySW, ty + 1, col);
          pushVert(tx + 1, yNE, ty, col);

          pushVert(tx + 1, yNE, ty, col);
          pushVert(tx, ySW, ty + 1, col);
          pushVert(tx + 1, ySE, ty + 1, col);
        }
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.computeVertexNormals();

    const material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.92,
      metalness: 0.02
    });

    return new THREE.Mesh(geometry, material);
  }

  private buildGridLines(grid: TerrainGrid): THREE.LineSegments {
    const coords: number[] = [];
    const lift = 0.014;

    for (let cy = 0; cy <= grid.height; cy++) {
      for (let cx = 0; cx < grid.width; cx++) {
        const h0 = grid.getCorner(cx, cy);
        const h1 = grid.getCorner(cx + 1, cy);
        if (h0 <= WATER_LEVEL && h1 <= WATER_LEVEL) continue;
        coords.push(
          cx, h0 * HEIGHT_SCALE + lift, cy,
          cx + 1, h1 * HEIGHT_SCALE + lift, cy
        );
      }
    }

    for (let cx = 0; cx <= grid.width; cx++) {
      for (let cy = 0; cy < grid.height; cy++) {
        const h0 = grid.getCorner(cx, cy);
        const h1 = grid.getCorner(cx, cy + 1);
        if (h0 <= WATER_LEVEL && h1 <= WATER_LEVEL) continue;
        coords.push(
          cx, h0 * HEIGHT_SCALE + lift, cy,
          cx, h1 * HEIGHT_SCALE + lift, cy + 1
        );
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(coords, 3));

    const material = new THREE.LineBasicMaterial({
      color: 0x1f2e1c,
      transparent: true,
      opacity: 0.24
    });

    return new THREE.LineSegments(geometry, material);
  }

  private buildCursor(): THREE.LineLoop {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(12), 3)
    );
    const material = new THREE.LineBasicMaterial({ color: 0xfef08a });
    const loop = new THREE.LineLoop(geometry, material);
    loop.visible = false;
    return loop;
  }

  private buildCornerMarker(): THREE.Mesh {
    const geometry = new THREE.OctahedronGeometry(0.16, 0);
    const material = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.9
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.visible = false;
    return mesh;
  }
}
