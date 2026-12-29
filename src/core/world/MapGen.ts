import { MAX_HEIGHT, TerrainGrid } from './TerrainGrid';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2D(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function valueNoise2D(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const a = hash2D(ix, iy, seed);
  const b = hash2D(ix + 1, iy, seed);
  const c = hash2D(ix, iy + 1, seed);
  const d = hash2D(ix + 1, iy + 1, seed);

  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x: number, y: number, seed: number): number {
  let value = 0;
  let amp = 0.55;
  let freq = 1;
  for (let i = 0; i < 4; i++) {
    value += amp * valueNoise2D(x * freq, y * freq, seed + i * 97);
    freq *= 2.02;
    amp *= 0.48;
  }
  return value;
}

export function generateRiverValleyMap(width: number, height: number, seed: number): TerrainGrid {
  const grid = new TerrainGrid(width, height);
  const rng = mulberry32(seed);
  const riverPhase = rng() * Math.PI * 2;
  const riverAmp = width * 0.14;

  for (let cy = 0; cy <= height; cy++) {
    const riverCenterX =
      width * 0.5 +
      Math.sin((cy / height) * Math.PI * 2.2 + riverPhase) * riverAmp +
      Math.cos((cy / height) * Math.PI * 4.5 + riverPhase) * (width * 0.04);

    for (let cx = 0; cx <= width; cx++) {
      const n = fbm(cx * 0.055, cy * 0.055, seed);
      const distToRiver = Math.abs(cx - riverCenterX);

      // Carve a scenic river valley through the center with rolling hills on the sides
      let h = 1.6 + n * 6.2;
      if (distToRiver < 3.2) {
        h = 0;
      } else if (distToRiver < 9) {
        const blend = (distToRiver - 3.2) / 5.8;
        h = Math.min(h, 1.2 + blend * 3.8);
      } else {
        h += Math.min(2.5, (distToRiver - 9) * 0.12);
      }

      grid.setCorner(cx, cy, Math.max(0, Math.min(MAX_HEIGHT, Math.round(h))));
    }
  }

  // Enforce TTD-style corner rule: adjacent corners may differ by at most 1
  for (let pass = 0; pass < 6; pass++) {
    for (let cy = 0; cy <= height; cy++) {
      for (let cx = 0; cx <= width; cx++) {
        const cur = grid.getCorner(cx, cy);
        const minNeighbor = Math.min(
          grid.getCorner(cx - 1, cy),
          grid.getCorner(cx + 1, cy),
          grid.getCorner(cx, cy - 1),
          grid.getCorner(cx, cy + 1)
        );
        if (cur > minNeighbor + 1) {
          grid.setCorner(cx, cy, minNeighbor + 1);
        }
      }
    }
  }

  return grid;
}
