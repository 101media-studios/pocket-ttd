import { MAX_HEIGHT, TerrainGrid } from './TerrainGrid';

type MapArchetype = 'archipelago' | 'coast' | 'delta' | 'highlands';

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

function fbm(x: number, y: number, seed: number, octaves = 4): number {
  let value = 0;
  let amp = 0.55;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    value += amp * valueNoise2D(x * freq, y * freq, seed + i * 97);
    norm += amp;
    freq *= 2.02;
    amp *= 0.48;
  }
  return value / norm;
}

function ridgedNoise(x: number, y: number, seed: number): number {
  const n = fbm(x, y, seed, 4);
  const ridge = 1 - Math.abs(n * 2 - 1);
  return ridge * ridge;
}

export function generateRiverValleyMap(width: number, height: number, seed: number): TerrainGrid {
  const grid = new TerrainGrid(width, height);
  const rng = mulberry32(seed);

  const archetypes: MapArchetype[] = ['archipelago', 'coast', 'delta', 'highlands'];
  const archetype = archetypes[Math.floor(rng() * archetypes.length)];

  const scale = 64 / Math.max(64, Math.min(width, height));
  const baseFreq = 0.042 * Math.sqrt(scale);
  const mountainFreq = 0.032 * Math.sqrt(scale);

  // Randomize orientation for coast and delta maps
  const angle = rng() * Math.PI * 2;
  const dirX = Math.cos(angle);
  const dirY = Math.sin(angle);
  const riverPhase = rng() * Math.PI * 2;

  for (let cy = 0; cy <= height; cy++) {
    const ny = cy / height; // 0..1
    for (let cx = 0; cx <= width; cx++) {
      const nx = cx / width; // 0..1

      const continent = fbm(cx * baseFreq, cy * baseFreq, seed + 11, 4);
      const detail = fbm(cx * baseFreq * 2.4, cy * baseFreq * 2.4, seed + 53, 3);
      const peaks = ridgedNoise(cx * mountainFreq, cy * mountainFreq, seed + 131);

      // Edge distance (0 at border, 0.5 at center)
      const edgeDist = Math.min(nx, 1 - nx, ny, 1 - ny);
      let waterBias = 0;

      if (archetype === 'archipelago') {
        // Wide navigable sea channels and outer ocean
        const borderFade = Math.min(1, edgeDist / 0.14);
        waterBias = -0.24 + (borderFade - 1) * 0.45;
      } else if (archetype === 'coast') {
        // Sea on one side with deep bays, rising toward inland mountains
        const grad = (nx - 0.5) * dirX + (ny - 0.5) * dirY; // -0.7..0.7
        waterBias = grad * 0.75 - 0.06;
      } else if (archetype === 'delta') {
        // Wide navigable river channel in a random direction + coastal sea at one end
        const along = (nx - 0.5) * dirX + (ny - 0.5) * dirY;
        const across = -(nx - 0.5) * dirY + (ny - 0.5) * dirX;
        const meander = Math.sin(along * Math.PI * 3.0 + riverPhase) * 0.14;
        const distToChannel = Math.abs(across - meander);
        const channelCarve = distToChannel < 0.085 ? -0.55 : distToChannel < 0.15 ? -0.22 : 0;
        const seaEnd = along < -0.28 ? -0.45 : 0;
        waterBias = channelCarve + seaEnd + 0.04;
      } else {
        // Highlands: large navigable central inland sea/lake + tall surrounding mountains
        const dx = nx - 0.5;
        const dy = ny - 0.5;
        const distCenter = Math.hypot(dx, dy);
        waterBias = distCenter < 0.22 ? -0.42 : (distCenter - 0.22) * 0.65;
      }

      const landMask = continent + waterBias + (detail - 0.5) * 0.22;

      let h = 0;
      if (landMask < 0.42) {
        h = 0; // Deep navigable water
      } else if (landMask < 0.48) {
        h = 1; // Shallow coastal water
      } else {
        // Land: 0..1 normalized elevation above sea level
        const landT = Math.min(1, (landMask - 0.48) / 0.52);
        // Combine gentle plains with dramatic mountain ridges up to MAX_HEIGHT (12)
        const baseLand = 2 + Math.pow(landT, 1.35) * 5.5;
        const mountainBoost = Math.pow(peaks, 1.9) * landT * 6.5;
        h = Math.round(baseLand + mountainBoost);
      }

      grid.setCorner(cx, cy, Math.max(0, Math.min(MAX_HEIGHT, h)));
    }
  }

  // Enforce TTD-style corner rule: adjacent corners may differ by at most 1
  for (let pass = 0; pass < MAX_HEIGHT; pass++) {
    let changed = false;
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
          changed = true;
        }
      }
    }
    if (!changed) break;
  }

  return grid;
}
