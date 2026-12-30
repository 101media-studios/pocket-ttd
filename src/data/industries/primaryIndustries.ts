import type { IndustryDef } from './types';

export const PRIMARY_INDUSTRIES: readonly IndustryDef[] = [
  {
    id: 'forest',
    category: 'primary',
    nameKey: 'industries.forest',
    icon: '🌲',
    introYear: 1900,
    width: 3,
    height: 3,
    produces: ['timber'],
    accepts: [],
    minElevation: 2,
    maxElevation: 6,
    visualKind: 'forest_camp',
    primaryColor: 0x355e3b,
    accentColor: 0x8b5a2b,
    indestructible: true,
    modelPath: 'models/industries/Industry_Forest_3x3.glb',
    modelAuthoredTiles: 3
  },
  {
    id: 'coal_mine',
    category: 'primary',
    nameKey: 'industries.coalMine',
    icon: '⛏️',
    introYear: 1900,
    width: 2,
    height: 3,
    produces: ['coal'],
    accepts: [],
    minElevation: 3,
    maxElevation: 8,
    visualKind: 'coal_mine',
    primaryColor: 0x3a3d42,
    accentColor: 0x70482c,
    indestructible: true,
    modelPath: 'models/industries/Industry_Coal_Mine_2x3.glb',
    modelAuthoredWidth: 2,
    modelAuthoredDepth: 3
  }
];
