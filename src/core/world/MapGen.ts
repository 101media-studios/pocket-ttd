import { MAX_HEIGHT, TerrainGrid } from './TerrainGrid';

type MapArchetype = 'archipelago' | 'coast' | 'delta' | 'highlands';

const TARGET_WATER_RATIO: Record<MapArchetype, number> = {
  archipelago: 0.42,
  coast: 0.34,
  delta: 0.24,
  highlands: 0.22
};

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

  const angle = rng() * Math.PI * 2;
  const dirX = Math.cos(angle);
  const dirY = Math.sin(angle);
  const riverPhase = rng() * Math.PI * 2;

  const totalCorners = (width + 1) * (height + 1);
  const landMasks = new Float32Array(totalCorners);
  const peakValues = new Float32Array(totalCorners);

  // Pass 1: compute raw land mask and mountain ridge values
  for (let cy = 0; cy <= height; cy++) {
    const ny = cy / height;
    for (let cx = 0; cx <= width; cx++) {
      const nx = cx / width;
      const idx = cy * (width + 1) + cx;

      const continent = fbm(cx * baseFreq, cy * baseFreq, seed + 11, 4);
      const detail = fbm(cx * baseFreq * 2.4, cy * baseFreq * 2.4, seed + 53, 3);
      const peaks = ridgedNoise(cx * mountainFreq, cy * mountainFreq, seed + 131);

      const edgeDist = Math.min(nx, 1 - nx, ny, 1 - ny);
      let waterBias = 0;

      if (archetype === 'archipelago') {
        const borderFade = Math.min(1, edgeDist / 0.12);
        waterBias = (borderFade - 1) * 0.35;
      } else if (archetype === 'coast') {
        const grad = (nx - 0.5) * dirX + (ny - 0.5) * dirY;
        waterBias = grad * 0.65;
      } else if (archetype === 'delta') {
        const along = (nx - 0.5) * dirX + (ny - 0.5) * dirY;
        const across = -(nx - 0.5) * dirY + (ny - 0.5) * dirX;
        const meander = Math.sin(along * Math.PI * 3.0 + riverPhase) * 0.14;
        const distToChannel = Math.abs(across - meander);
        const channelCarve = distToChannel < 0.075 ? -0.48 : distToChannel < 0.13 ? -0.18 : 0;
        const seaEnd = along < -0.32 ? -0.4 : 0;
        waterBias = channelCarve + seaEnd;
      } else {
        const distCenter = Math.hypot(nx - 0.5, ny - 0.5);
        waterBias = distCenter < 0.2 ? -0.4 : (distCenter - 0.2) * 0.55;
      }

      landMasks[idx] = continent + waterBias + (detail - 0.5) * 0.22;
      peakValues[idx] = peaks;
    }
  }

  // Pass 2: calibrate exact sea-level threshold using sampled quantiles
  const stride = Math.max(1, Math.floor(totalCorners / 4096));
  const samples: number[] = [];
  for (let i = 0; i < totalCorners; i += stride) {
    samples.push(landMasks[i]);
  }
  samples.sort((a, b) => a - b);

  const waterRatio = TARGET_WATER_RATIO[archetype];
  const deepIdx = Math.min(samples.length - 1, Math.floor(samples.length * (waterRatio * 0.72)));
  const seaIdx = Math.min(samples.length - 1, Math.floor(samples.length * waterRatio));
  const deepThreshold = samples[deepIdx];
  const seaThreshold = samples[seaIdx];
  const maxMask = samples[samples.length - 1];
  const landSpan = Math.max(0.15, maxMask - seaThreshold);

  // Pass 3: convert calibrated mask to discrete TTD corner heights (0..MAX_HEIGHT)
  for (let cy = 0; cy <= height; cy++) {
    for (let cx = 0; cx <= width; cx++) {
      const idx = cy * (width + 1) + cx;
      const mask = landMasks[idx];

      let h = 0;
      if (mask < deepThreshold) {
        h = 0; // Deep navigable water
      } else if (mask < seaThreshold) {
        h = 1; // Shallow coastal water
      } else {
        const landT = Math.min(1, (mask - seaThreshold) / landSpan);
        const baseLand = 2 + Math.pow(landT, 1.25) * 5.2;
        const mountainBoost = Math.pow(peakValues[idx], 1.8) * landT * 6.5;
        h = Math.round(baseLand + mountainBoost);
      }

      grid.setCorner(cx, cy, Math.max(0, Math.min(MAX_HEIGHT, h)));
    }
  }

  // Pass 4: enforce TTD-style corner rule (adjacent corners differ by at most 1)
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
