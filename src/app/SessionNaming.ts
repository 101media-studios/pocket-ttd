import { getIndustryDef, type IndustryDef } from '../data/industries';
import {
  formatIndustryName,
  formatRoadStopName,
  formatStationName,
  type CompassDir,
  type NamingFormatter
} from '../core/economy/NamingSystem';
import { WATER_DOCK_REF_OFFSET } from '../core/economy/TerminalRegistry';
import { t } from '../i18n';
import type { GameSession } from './GameSession';

function getCompassLabel(dir: CompassDir): string {
  switch (dir) {
    case 'central':
      return t('naming.compassCentral');
    case 'north':
      return t('naming.compassNorth');
    case 'east':
      return t('naming.compassEast');
    case 'south':
      return t('naming.compassSouth');
    case 'west':
      return t('naming.compassWest');
  }
}

function getIndustryShortLabel(def: IndustryDef): string {
  switch (def.id) {
    case 'forest':
      return t('naming.shortForest');
    case 'sawmill':
      return t('naming.shortSawmill');
    case 'coal_mine':
      return t('naming.shortCoalMine');
    case 'power_plant':
      return t('naming.shortPowerPlant');
    default:
      return t(def.nameKey);
  }
}

export const namingFormatter: NamingFormatter = {
  fallbackTown: () => t('naming.fallbackTown'),
  compass: getCompassLabel,
  industryShort: getIndustryShortLabel,
  formatIndustry: (town, industry) => t('naming.industryPattern', { town, industry }),
  formatStationIndustry: (town, industry) =>
    t('naming.stationIndustryPattern', { town, industry }),
  formatStationCompass: (town, compass) =>
    t('naming.stationCompassPattern', { town, compass })
};

export function refreshSessionNamesAndCatchments(s: GameSession): void {
  s.stationCargo.refreshCatchments(
    s.stationGrid,
    s.industrySystem,
    s.townSystem,
    s.roadStopGrid
  );

  const industries = s.industrySystem.getAllIndustries();
  for (const ind of industries) {
    const def = getIndustryDef(ind.defId);
    if (!def) continue;
    s.industrySystem.setIndustryName(
      ind.id,
      formatIndustryName(
        ind.tx,
        ind.ty,
        ind.width,
        ind.height,
        def,
        s.townSystem,
        namingFormatter
      )
    );
  }

  const usedStopNames = new Set<string>();
  const clusterNames = new Map<number, string>();

  for (const st of s.stationGrid.getAllStations()) {
    const poolId = s.stationCargo.getCanonicalPoolId(st.id);
    const existingClusterName = clusterNames.get(poolId);
    if (existingClusterName) {
      s.stationGrid.setStationName(st.id, existingClusterName);
      continue;
    }
    const name = formatStationName(
      st,
      s.townSystem,
      industries,
      getIndustryDef,
      usedStopNames,
      namingFormatter
    );
    usedStopNames.add(name);
    clusterNames.set(poolId, name);
    s.stationGrid.setStationName(st.id, name);
  }

  for (const sp of s.roadStopGrid.getAllStops()) {
    const poolId = s.stationCargo.getCanonicalPoolId(-sp.id);
    const existingClusterName = clusterNames.get(poolId);
    if (existingClusterName) {
      s.roadStopGrid.setStopName(sp.id, existingClusterName);
      continue;
    }
    const name = formatRoadStopName(
      sp,
      s.townSystem,
      industries,
      getIndustryDef,
      usedStopNames,
      namingFormatter
    );
    usedStopNames.add(name);
    clusterNames.set(poolId, name);
    s.roadStopGrid.setStopName(sp.id, name);
  }

  for (const dock of s.waterGrid.getAllDocks()) {
    const refId = WATER_DOCK_REF_OFFSET + dock.id;
    const poolId = s.stationCargo.getCanonicalPoolId(refId);
    const existingClusterName = clusterNames.get(poolId);
    if (existingClusterName) {
      s.waterGrid.setDockName(dock.id, existingClusterName);
      continue;
    }
    const name = formatStationName(
      {
        id: dock.id,
        name: dock.name,
        startX: dock.shoreX,
        startY: dock.shoreY,
        axis: 'x',
        platforms: 1,
        length: 1,
        elevation: dock.elevation
      },
      s.townSystem,
      industries,
      getIndustryDef,
      usedStopNames,
      namingFormatter
    );
    usedStopNames.add(name);
    clusterNames.set(poolId, name);
    s.waterGrid.setDockName(dock.id, name);
  }
}
