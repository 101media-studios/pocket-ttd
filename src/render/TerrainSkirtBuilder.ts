import * as THREE from 'three';
import { TerrainGrid, WATER_LEVEL } from '../core/world/TerrainGrid';

/** Floor Y level for the diorama cross-section base */
const SKIRT_BASE_Y = -0.85;
/** Thickness of the upper soil band beneath dry land */
const TOPSOIL_DEPTH = 0.28;

const SOIL_COLOR = new THREE.Color(0x5c4330);
const BEDROCK_COLOR = new THREE.Color(0x3a3532);
const SEABED_COLOR = new THREE.Color(0x2d3338);

export interface DioramaSkirtBundle {
  group: THREE.Group;
  dispose: () => void;
}

function pushColoredTriangle(
  positions: number[],
  colors: number[],
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  cx: number,
  cy: number,
  cz: number,
  color: THREE.Color
): void {
  positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
  colors.push(
    color.r, color.g, color.b,
    color.r, color.g, color.b,
    color.r, color.g, color.b
  );
}

/**
 * Push a vertical quad viewed from outside the map.
 * Left -> Right along the outer perimeter when facing the wall from outside:
 * (x0, z0) is left, (x1, z1) is right.
 */
function pushSkirtQuad(
  positions: number[],
  colors: number[],
  x0: number,
  z0: number,
  top0: number,
  bot0: number,
  x1: number,
  z1: number,
  top1: number,
  bot1: number,
  color: THREE.Color
): void {
  if (top0 <= bot0 + 1e-4 && top1 <= bot1 + 1e-4) return;

  pushColoredTriangle(
    positions,
    colors,
    x0, top0, z0,
    x0, bot0, z0,
    x1, bot1, z1,
    color
  );
  pushColoredTriangle(
    positions,
    colors,
    x0, top0, z0,
    x1, bot1, z1,
    x1, top1, z1,
    color
  );
}

function pushWaterSideSegment(
  positions: number[],
  x0: number,
  z0: number,
  h0: number,
  x1: number,
  z1: number,
  h1: number,
  waterY: number
): void {
  if (h0 >= waterY - 1e-4 && h1 >= waterY - 1e-4) return;

  // Both corners at or below water surface: full vertical water face
  if (h0 <= waterY + 1e-4 && h1 <= waterY + 1e-4) {
    const b0 = Math.min(waterY, h0);
    const b1 = Math.min(waterY, h1);
    positions.push(
      x0, waterY, z0,
      x0, b0, z0,
      x1, b1, z1,

      x0, waterY, z0,
      x1, b1, z1,
      x1, waterY, z1
    );
    return;
  }

  // Shoreline slope crossing waterY midway along this tile edge
  const t = (waterY - h0) / (h1 - h0);
  const mx = x0 + (x1 - x0) * t;
  const mz = z0 + (z1 - z0) * t;

  if (h0 < waterY) {
    // Left half is underwater triangle: (x0, waterY) -> (x0, h0) -> (mx, waterY)
    positions.push(
      x0, waterY, z0,
      x0, h0, z0,
      mx, waterY, mz
    );
  } else {
    // Right half is underwater triangle: (mx, waterY) -> (x1, h1) -> (x1, waterY)
    positions.push(
      mx, waterY, mz,
      x1, h1, z1,
      x1, waterY, z1
    );
  }
}

function appendPerimeterSegment(
  earthPos: number[],
  earthCol: number[],
  waterPos: number[],
  x0: number,
  z0: number,
  rawH0: number,
  x1: number,
  z1: number,
  rawH1: number,
  heightScale: number,
  waterY: number
): void {
  const y0 = rawH0 * heightScale;
  const y1 = rawH1 * heightScale;
  const isWet = rawH0 < WATER_LEVEL || rawH1 < WATER_LEVEL;

  if (isWet) {
    pushSkirtQuad(
      earthPos,
      earthCol,
      x0,
      z0,
      y0,
      SKIRT_BASE_Y,
      x1,
      z1,
      y1,
      SKIRT_BASE_Y,
      SEABED_COLOR
    );
    pushWaterSideSegment(waterPos, x0, z0, y0, x1, z1, y1, waterY);
    return;
  }

  const mid0 = Math.max(SKIRT_BASE_Y, y0 - TOPSOIL_DEPTH);
  const mid1 = Math.max(SKIRT_BASE_Y, y1 - TOPSOIL_DEPTH);

  // Upper warm soil layer
  pushSkirtQuad(earthPos, earthCol, x0, z0, y0, mid0, x1, z1, y1, mid1, SOIL_COLOR);
  // Lower dark bedrock layer down to diorama base
  pushSkirtQuad(
    earthPos,
    earthCol,
    x0,
    z0,
    mid0,
    SKIRT_BASE_Y,
    x1,
    z1,
    mid1,
    SKIRT_BASE_Y,
    BEDROCK_COLOR
  );
}

/**
 * Builds water surface triangles ONLY for tiles that actually dip to or below WATER_LEVEL,
 * preventing a global blue plane from peeking or shimmering under elevated dry land.
 */
export function buildScopedWaterMesh(grid: TerrainGrid, heightScale: number): THREE.Mesh {
  const waterY = (WATER_LEVEL + 0.35) * heightScale;
  const positions: number[] = [];

  for (let ty = 0; ty < grid.height; ty++) {
    for (let tx = 0; tx < grid.width; tx++) {
      const { nw, ne, se, sw } = grid.getTileCorners(tx, ty);
      const minH = Math.min(nw, ne, se, sw);
      if (minH > WATER_LEVEL) continue;

      const x0 = tx;
      const x1 = tx + 1;
      const z0 = ty;
      const z1 = ty + 1;

      positions.push(
        x0, waterY, z0,
        x0, waterY, z1,
        x1, waterY, z1,

        x0, waterY, z0,
        x1, waterY, z1,
        x1, waterY, z0
      );
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();

  const material = new THREE.MeshStandardMaterial({
    color: 0x2b6e91,
    roughness: 0.28,
    metalness: 0.1,
    flatShading: true,
    transparent: true,
    opacity: 0.86
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = 1;
  return mesh;
}

/**
 * Builds the 4-sided TTD-style diorama cross-section (soil/bedrock walls + water end-caps)
 * around the outer border of the map.
 */
export function buildDioramaSkirt(grid: TerrainGrid, heightScale: number): DioramaSkirtBundle {
  const group = new THREE.Group();
  const waterY = (WATER_LEVEL + 0.35) * heightScale;

  const earthPos: number[] = [];
  const earthCol: number[] = [];
  const waterPos: number[] = [];

  const w = grid.width;
  const h = grid.height;

  // South border (z = h): facing +Z, left -> right is x: 0 -> w
  for (let tx = 0; tx < w; tx++) {
    appendPerimeterSegment(
      earthPos,
      earthCol,
      waterPos,
      tx,
      h,
      grid.getCorner(tx, h),
      tx + 1,
      h,
      grid.getCorner(tx + 1, h),
      heightScale,
      waterY
    );
  }

  // East border (x = w): facing +X, left -> right is z: h -> 0
  for (let ty = h - 1; ty >= 0; ty--) {
    appendPerimeterSegment(
      earthPos,
      earthCol,
      waterPos,
      w,
      ty + 1,
      grid.getCorner(w, ty + 1),
      w,
      ty,
      grid.getCorner(w, ty),
      heightScale,
      waterY
    );
  }

  // North border (z = 0): facing -Z, left -> right is x: w -> 0
  for (let tx = w - 1; tx >= 0; tx--) {
    appendPerimeterSegment(
      earthPos,
      earthCol,
      waterPos,
      tx + 1,
      0,
      grid.getCorner(tx + 1, 0),
      tx,
      0,
      grid.getCorner(tx, 0),
      heightScale,
      waterY
    );
  }

  // West border (x = 0): facing -X, left -> right is z: 0 -> h
  for (let ty = 0; ty < h; ty++) {
    appendPerimeterSegment(
      earthPos,
      earthCol,
      waterPos,
      0,
      ty,
      grid.getCorner(0, ty),
      0,
      ty + 1,
      grid.getCorner(0, ty + 1),
      heightScale,
      waterY
    );
  }

  const earthGeo = new THREE.BufferGeometry();
  earthGeo.setAttribute('position', new THREE.Float32BufferAttribute(earthPos, 3));
  earthGeo.setAttribute('color', new THREE.Float32BufferAttribute(earthCol, 3));
  earthGeo.computeVertexNormals();

  const earthMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.94,
    metalness: 0.02,
    side: THREE.DoubleSide
  });
  const earthMesh = new THREE.Mesh(earthGeo, earthMat);
  group.add(earthMesh);

  let waterSideGeo: THREE.BufferGeometry | null = null;
  let waterSideMat: THREE.MeshStandardMaterial | null = null;

  if (waterPos.length > 0) {
    waterSideGeo = new THREE.BufferGeometry();
    waterSideGeo.setAttribute('position', new THREE.Float32BufferAttribute(waterPos, 3));
    waterSideGeo.computeVertexNormals();

    waterSideMat = new THREE.MeshStandardMaterial({
      color: 0x215875,
      roughness: 0.35,
      metalness: 0.08,
      flatShading: true,
      transparent: true,
      opacity: 0.84,
      side: THREE.DoubleSide
    });
    const waterSideMesh = new THREE.Mesh(waterSideGeo, waterSideMat);
    waterSideMesh.renderOrder = 1;
    group.add(waterSideMesh);
  }

  return {
    group,
    dispose: () => {
      earthGeo.dispose();
      earthMat.dispose();
      waterSideGeo?.dispose();
      waterSideMat?.dispose();
    }
  };
}
