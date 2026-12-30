import type { CargoId } from '../cargos';

export type IndustryVisualKind = 'forest_camp' | 'sawmill' | 'coal_mine' | 'power_plant';

export type IndustryNameKey =
  | 'industries.forest'
  | 'industries.sawmill'
  | 'industries.coalMine'
  | 'industries.powerPlant';

export interface IndustryDef {
  id: string;
  category: 'primary' | 'processing';
  nameKey: IndustryNameKey;
  icon: string;
  introYear: number;
  width: number;
  height: number;
  produces: readonly CargoId[];
  accepts: readonly CargoId[];
  minElevation: number;
  maxElevation: number;
  visualKind: IndustryVisualKind;
  primaryColor: number;
  accentColor: number;
  indestructible: true;
  modelPath?: string;
  modelAuthoredTiles?: number;
  modelAuthoredWidth?: number;
  modelAuthoredDepth?: number;
  modelScale?: number;
  modelRotationDeg?: number;
}
