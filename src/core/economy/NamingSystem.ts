import type { IndustryDef } from '../../data/industries';
import type { Station } from '../rail/StationGrid';
import type { Locale } from '../../i18n';
import type { IndustryInstance } from './IndustrySystem';
import type { TownSystem } from './TownSystem';

function getCompassLabel(
  dx: number,
  dy: number,
  locale: Locale
): string {
  if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1) {
    return locale === 'fi' ? 'Keskusta' : 'Central';
  }
  if (Math.abs(dx) >= Math.abs(dy)) {
    if (dx > 0) return locale === 'fi' ? 'Itä' : 'East';
    return locale === 'fi' ? 'Länsi' : 'West';
  }
  if (dy > 0) return locale === 'fi' ? 'Etelä' : 'South';
  return locale === 'fi' ? 'Pohjoinen' : 'North';
}

function getIndustryShortLabel(defId: string, locale: Locale): string {
  if (locale === 'fi') {
    switch (defId) {
      case 'forest':
        return 'Metsä';
      case 'sawmill':
        return 'Saha';
      case 'coal_mine':
        return 'Kaivos';
      case 'power_plant':
        return 'Voimala';
      default:
        return defId;
    }
  }
  switch (defId) {
    case 'forest':
      return 'Forest';
    case 'sawmill':
      return 'Sawmill';
    case 'coal_mine':
      return 'Mine';
    case 'power_plant':
      return 'Plant';
    default:
      return defId;
  }
}

export function formatIndustryName(
  tx: number,
  ty: number,
  width: number,
  height: number,
  def: IndustryDef,
  townSystem: TownSystem,
  locale: Locale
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

  const shortLabel = getIndustryShortLabel(def.id, locale);
  if (!nearest) return shortLabel;
  return `${nearest.name} ${shortLabel}`;
}

export function formatStationName(
  station: Station,
  townSystem: TownSystem,
  industries: readonly IndustryInstance[],
  industryDefs: (id: string) => IndustryDef | undefined,
  existingNames: ReadonlySet<string>,
  locale: Locale
): string {
  const w = station.axis === 'x' ? station.length : station.platforms;
  const h = station.axis === 'y' ? station.length : station.platforms;
  const cx = station.startX + w * 0.5;
  const cy = station.startY + h * 0.5;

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

  const townName = nearestTown?.name ?? 'Valley';

  // If the station is right next to a processing/primary industry, include it
  let nearbyIndustryLabel: string | null = null;
  let bestIndDist = 7.5;
  for (const ind of industries) {
    const icx = ind.tx + ind.width * 0.5;
    const icy = ind.ty + ind.height * 0.5;
    const d = Math.hypot(icx - cx, icy - cy);
    if (d <= bestIndDist) {
      const def = industryDefs(ind.defId);
      if (def) {
        bestIndDist = d;
        nearbyIndustryLabel = getIndustryShortLabel(def.id, locale);
      }
    }
  }

  const suffix = locale === 'fi' ? 'asema' : 'Station';
  const baseName = nearbyIndustryLabel
    ? `${townName} ${nearbyIndustryLabel} ${suffix}`
    : `${townName} ${getCompassLabel(
        cx - (nearestTown?.centerX ?? cx),
        cy - (nearestTown?.centerY ?? cy),
        locale
      )} ${suffix}`;

  if (!existingNames.has(baseName)) return baseName;

  let n = 2;
  while (existingNames.has(`${baseName} ${n}`)) n++;
  return `${baseName} ${n}`;
}
