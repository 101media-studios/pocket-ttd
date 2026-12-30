import type { IndustryDef } from './types';

export const PROCESSING_INDUSTRIES: readonly IndustryDef[] = [
  {
    id: 'sawmill',
    category: 'processing',
    nameKey: 'industries.sawmill',
    icon: '🪚',
    introYear: 1900,
    width: 3,
    height: 2,
    produces: ['goods'],
    accepts: ['timber'],
    minElevation: 2,
    maxElevation: 5,
    visualKind: 'sawmill',
    primaryColor: 0x8f5b34,
    accentColor: 0x475259,
    indestructible: true,
    modelPath: 'public/models/industries/Industry_Sawmill_3x2.glb',
    modelAuthoredWidth: 3,
    modelAuthoredDepth: 2
  },
  {
    id: 'power_plant',
    category: 'processing',
    nameKey: 'industries.powerPlant',
    icon: '⚡',
    introYear: 1900,
    width: 3,
    height: 3,
    produces: [],
    accepts: ['coal'],
    minElevation: 2,
    maxElevation: 5,
    visualKind: 'power_plant',
    primaryColor: 0x9b4433,
    accentColor: 0x3d434a,
    indestructible: true,
    modelPath: 'public/models/industries/Industry_Coal_Power_Plant_3x3.glb',
    modelAuthoredWidth: 3,
    modelAuthoredDepth: 3
  }
];
