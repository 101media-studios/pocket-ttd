import * as THREE from 'three';
import { TerrainGrid, WATER_LEVEL } from '../core/world/TerrainGrid';

export const HEIGHT_SCALE = 0.55;

export class TerrainMesh {
  public readonly group = new THREE.Group();
  public terrainSurface: THREE.Mesh;
  private gridLines: THREE.LineSegments;
  private waterMesh: THREE.Mesh;
  private cursorLines: THREE.LineLoop;
  private cornerMarker: THREE.Mesh;
  private grid: TerrainGrid;

  constructor(grid: TerrainGrid) {
    this.grid = grid;
    this.terrainSurface = this.buildSurface(grid);
    this.gridLines = this.buildGridLines(grid);
    this.waterMesh = this.buildWater(grid);
    this.cursorLines = this.buildCursor();
    this.cornerMarker = this.buildCornerMarker();

    this.group.add(
      this.terrainSurface,
      this.gridLines,
      this.waterMesh,
      this.cursorLines,
      this.cornerMarker
    );
  }

  public rebuild(grid: TerrainGrid): void {
    const keepGridVisible = this.gridLines.visible;
    this.grid = grid;

    this.group.remove(this.terrainSurface, this.gridLines);
    this.terrainSurface.geometry.dispose();
    (this.terrainSurface.material as THREE.Material).dispose();
    this.gridLines.geometry.dispose();
    (this.gridLines.material as THREE.Material).dispose();

    this.terrainSurface = this.buildSurface(grid);
    this.gridLines = this.buildGridLines(grid);
    this.gridLines.visible = keepGridVisible;

    this.group.add(this.terrainSurface, this.gridLines);
  }

  public setGridVisible(visible: boolean): void {
    this.gridLines.visible = visible;
  }

  public isGridVisible(): boolean {
    return this.gridLines.visible;
  }

  public highlightTile(tx: number, ty: number): void {
    if (!this.grid.isValidTile(tx, ty)) {
      this.cursorLines.visible = false;
      return;
    }

    const { nw, ne, se, sw } = this.grid.getTileCorners(tx, ty);
    const lift = 0.04;
    const positions = new Float32Array([
      tx, nw * HEIGHT_SCALE + lift, ty,
      tx + 1, ne * HEIGHT_SCALE + lift, ty,
      tx + 1, se * HEIGHT_SCALE + lift, ty + 1,
      tx, sw * HEIGHT_SCALE + lift, ty + 1
    ]);

    this.cursorLines.geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.cursorLines.geometry.computeBoundingSphere();
    this.cursorLines.visible = true;
  }

  public clearTileHighlight(): void {
    this.cursorLines.visible = false;
  }

  public highlightCorner(cx: number, cy: number, valid: boolean): void {
    if (!this.grid.isValidCorner(cx, cy)) {
      this.cornerMarker.visible = false;
      return;
    }
    const y = this.grid.getCorner(cx, cy) * HEIGHT_SCALE + 0.12;
    this.cornerMarker.position.set(cx, y, cy);
    const mat = this.cornerMarker.material as THREE.MeshBasicMaterial;
    mat.color.setHex(valid ? 0x38bdf8 : 0xef4444);
    this.cornerMarker.visible = true;
  }

  public clearCornerHighlight(): void {
    this.cornerMarker.visible = false;
  }

  public dispose(): void {
    this.terrainSurface.geometry.dispose();
    (this.terrainSurface.material as THREE.Material).dispose();
    this.gridLines.geometry.dispose();
    (this.gridLines.material as THREE.Material).dispose();
    this.waterMesh.geometry.dispose();
    (this.waterMesh.material as THREE.Material).dispose();
    this.cursorLines.geometry.dispose();
    (this.cursorLines.material as THREE.Material).dispose();
    this.cornerMarker.geometry.dispose();
    (this.cornerMarker.material as THREE.Material).dispose();
  }

  private buildSurface(grid: TerrainGrid): THREE.Mesh {
    const tileCount = grid.width * grid.height;
    const positions = new Float32Array(tileCount * 6 * 3);
    const colors = new Float32Array(tileCount * 6 * 3);

    const grassLow = new THREE.Color('#6ba347');
    const grassMid = new THREE.Color('#5c943c');
    const grassHigh = new THREE.Color('#497b32');
    const cliffBrown = new THREE.Color('#7c5a3f');
    const alpineRock = new THREE.Color('#757068');
    const snowPeak = new THREE.Color('#d8e2e6');
    const deepBed = new THREE.Color('#234c66');
    const shallowBed = new THREE.Color('#346a82');
    const tmp = new THREE.Color();

    let pIdx = 0;
    let cIdx = 0;

    const pushTri = (
      ax: number, ay: number, az: number,
      bx: number, by: number, bz: number,
      cx: number, cy: number, cz: number,
      color: THREE.Color
    ): void => {
      positions[pIdx++] = ax; positions[pIdx++] = ay; positions[pIdx++] = az;
      positions[pIdx++] = bx; positions[pIdx++] = by; positions[pIdx++] = bz;
      positions[pIdx++] = cx; positions[pIdx++] = cy; positions[pIdx++] = cz;

      for (let i = 0; i < 3; i++) {
        colors[cIdx++] = color.r;
        colors[cIdx++] = color.g;
        colors[cIdx++] = color.b;
      }
    };

    for (let ty = 0; ty < grid.height; ty++) {
      for (let tx = 0; tx < grid.width; tx++) {
        const { nw, ne, se, sw } = grid.getTileCorners(tx, ty);
        const minH = Math.min(nw, ne, se, sw);
        const maxH = Math.max(nw, ne, se, sw);
        const avgH = (nw + ne + se + sw) * 0.25;
        const diff = maxH - minH;
        const checker = (tx + ty) % 2 === 0 ? 0.014 : -0.014;

        if (maxH <= WATER_LEVEL) {
          tmp.copy(minH === 0 ? deepBed : shallowBed);
        } else if (minH <= WATER_LEVEL) {
          // Green grassy riverbank rising cleanly out of the water
          tmp.copy(grassMid);
        } else if (avgH >= 9.5) {
          tmp.copy(snowPeak);
        } else if (avgH >= 7.5) {
          tmp.copy(alpineRock);
        } else if (diff >= 2) {
          tmp.copy(maxH >= 6 ? alpineRock : cliffBrown);
        } else if (diff === 1) {
          tmp.copy(avgH >= 5 ? grassHigh : grassMid).lerp(cliffBrown, 0.12);
        } else if (minH >= 5) {
          tmp.copy(grassHigh);
        } else if (minH >= 3) {
          tmp.copy(grassMid);
        } else {
          tmp.copy(grassLow);
        }
        tmp.offsetHSL(0, 0, checker);

        const yNW = nw * HEIGHT_SCALE;
        const yNE = ne * HEIGHT_SCALE;
        const ySE = se * HEIGHT_SCALE;
        const ySW = sw * HEIGHT_SCALE;

        if (Math.abs(nw - se) <= Math.abs(ne - sw)) {
          pushTri(tx, yNW, ty, tx, ySW, ty + 1, tx + 1, ySE, ty + 1, tmp);
          pushTri(tx, yNW, ty, tx + 1, ySE, ty + 1, tx + 1, yNE, ty, tmp);
        } else {
          pushTri(tx, yNW, ty, tx, ySW, ty + 1, tx + 1, yNE, ty, tmp);
          pushTri(tx + 1, yNE, ty, tx, ySW, ty + 1, tx + 1, ySE, ty + 1, tmp);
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
      roughness: 0.88,
      metalness: 0.04
    });

    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    return mesh;
  }

  private buildGridLines(grid: TerrainGrid): THREE.LineSegments {
    const segCount = (grid.height + 1) * grid.width + (grid.width + 1) * grid.height;
    const positions = new Float32Array(segCount * 6);
    const lift = 0.015;
    let idx = 0;

    for (let cy = 0; cy <= grid.height; cy++) {
      for (let cx = 0; cx < grid.width; cx++) {
        positions[idx++] = cx;
        positions[idx++] = grid.getCorner(cx, cy) * HEIGHT_SCALE + lift;
        positions[idx++] = cy;
        positions[idx++] = cx + 1;
        positions[idx++] = grid.getCorner(cx + 1, cy) * HEIGHT_SCALE + lift;
        positions[idx++] = cy;
      }
    }
    for (let cx = 0; cx <= grid.width; cx++) {
      for (let cy = 0; cy < grid.height; cy++) {
        positions[idx++] = cx;
        positions[idx++] = grid.getCorner(cx, cy) * HEIGHT_SCALE + lift;
        positions[idx++] = cy;
        positions[idx++] = cx;
        positions[idx++] = grid.getCorner(cx, cy + 1) * HEIGHT_SCALE + lift;
        positions[idx++] = cy + 1;
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const material = new THREE.LineBasicMaterial({
      color: 0x1b2b18,
      transparent: true,
      opacity: 0.22
    });

    return new THREE.LineSegments(geometry, material);
  }

  private buildWater(grid: TerrainGrid): THREE.Mesh {
    const geometry = new THREE.PlaneGeometry(grid.width, grid.height, 1, 1);
    geometry.rotateX(-Math.PI / 2);
    const material = new THREE.MeshStandardMaterial({
      color: 0x3b8ec2,
      roughness: 0.24,
      metalness: 0.1,
      transparent: true,
      opacity: 0.84
    });

    const water = new THREE.Mesh(geometry, material);
    // Placed above WATER_LEVEL (0.55) so all h <= 1 tiles are cleanly submerged,
    // while dry land at h = 2 (1.10) sits cleanly above the shoreline.
    water.position.set(
      grid.width * 0.5,
      WATER_LEVEL * HEIGHT_SCALE + 0.14,
      grid.height * 0.5
    );
    return water;
  }

  private buildCursor(): THREE.LineLoop {
    const geometry = new THREE.BufferGeometry();
    const material = new THREE.LineBasicMaterial({ color: 0x38bdf8 });
    const loop = new THREE.LineLoop(geometry, material);
    loop.visible = false;
    return loop;
  }

  private buildCornerMarker(): THREE.Mesh {
    const geometry = new THREE.OctahedronGeometry(0.24, 0);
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
