import type { IndustryDef } from '../../data/industries';
import type { Station } from '../rail/StationGrid';
import type { RoadStop } from '../road/RoadStopGrid';
import type { IndustryInstance } from './IndustrySystem';
import type { TownSystem } from './TownSystem';

export type CompassDir = 'central' | 'north' | 'east' | 'south' | 'west';

export interface NamingFormatter {
  fallbackTown: () => string;
  compass: (dir: CompassDir) => string;
  industryShort: (def: IndustryDef) => string;
  formatIndustry: (town: string, industry: string) => string;
  formatStationIndustry: (town: string, industry: string) => string;
  formatStationCompass: (town: string, compass: string) => string;
}

function getCompassDir(dx: number, dy: number): CompassDir {
  if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1) return 'central';
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx > 0 ? 'east' : 'west';
  }
  return dy > 0 ? 'south' : 'north';
}

function formatPointStopName(
  cx: number,
  cy: number,
  allowIndustryName: boolean,
  townSystem: TownSystem,
  industries: readonly IndustryInstance[],
  industryDefs: (id: string) => IndustryDef | undefined,
  existingNames: ReadonlySet<string>,
  fmt: NamingFormatter
): string {
  const towns = townSystem.getAllTowns();
  let nearestTown = towns[0] ?? null;
  let bestTownDist = Infinity;
  for (const town of towns) {
    const d = Math.hypot(town.centerX - cx, town.centerY - cy);
    if (d < bestTownDist) {
      bestTownDist = d;
      nearestTown = town;
    }
  }

  const townName = nearestTown?.name ?? fmt.fallbackTown();

  let nearbyIndustryDef: IndustryDef | null = null;
  if (allowIndustryName) {
    let bestIndDist = 7.5;
    for (const ind of industries) {
      const icx = ind.tx + ind.width * 0.5;
      const icy = ind.ty + ind.height * 0.5;
      const d = Math.hypot(icx - cx, icy - cy);
      if (d <= bestIndDist) {
        const def = industryDefs(ind.defId);
        if (def) {
          bestIndDist = d;
          nearbyIndustryDef = def;
        }
      }
    }
  }

  const baseName = nearbyIndustryDef
    ? fmt.formatStationIndustry(townName, fmt.industryShort(nearbyIndustryDef))
    : fmt.formatStationCompass(
        townName,
        fmt.compass(
          getCompassDir(
            cx - (nearestTown?.centerX ?? cx),
            cy - (nearestTown?.centerY ?? cy)
          )
        )
      );

  if (!existingNames.has(baseName)) return baseName;

  let n = 2;
  while (existingNames.has(`${baseName} ${n}`)) n++;
  return `${baseName} ${n}`;
}

export function formatIndustryName(
  tx: number,
  ty: number,
  width: number,
  height: number,
  def: IndustryDef,
  townSystem: TownSystem,
  fmt: NamingFormatter
): string {
  const cx = tx + width * 0.5;
  const cy = ty + height * 0.5;
  const towns = townSystem.getAllTowns();

  let nearest = towns[0] ?? null;
  let bestDist = Infinity;
  for (const town of towns) {
    const d = Math.hypot(town.centerX - cx, town.centerY - cy);
    if (d < bestDist) {
      bestDist = d;
      nearest = town;
    }
  }

  const shortLabel = fmt.industryShort(def);
  if (!nearest) return shortLabel;
  return fmt.formatIndustry(nearest.name, shortLabel);
}

export function formatStationName(
  station: Station,
  townSystem: TownSystem,
  industries: readonly IndustryInstance[],
  industryDefs: (id: string) => IndustryDef | undefined,
  existingNames: ReadonlySet<string>,
  fmt: NamingFormatter
): string {
  const w = station.axis === 'x' ? station.length : station.platforms;
  const h = station.axis === 'y' ? station.length : station.platforms;
  const cx = station.startX + w * 0.5;
  const cy = station.startY + h * 0.5;

  return formatPointStopName(
    cx,
    cy,
    true,
    townSystem,
    industries,
    industryDefs,
    existingNames,
    fmt
  );
}

export function formatRoadStopName(
  stop: RoadStop,
  townSystem: TownSystem,
  industries: readonly IndustryInstance[],
  industryDefs: (id: string) => IndustryDef | undefined,
  existingNames: ReadonlySet<string>,
  fmt: NamingFormatter
): string {
  return formatPointStopName(
    stop.tx + 0.5,
    stop.ty + 0.5,
    stop.kind === 'freight_bay',
    townSystem,
    industries,
    industryDefs,
    existingNames,
    fmt
  );
}
