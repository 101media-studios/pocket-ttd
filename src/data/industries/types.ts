import type { CargoId } from '../cargos';

export type IndustryVisualKind =
  | 'forest_camp'
  | 'sawmill'
  | 'coal_mine'
  | 'power_plant'
  | 'coastal_fishery'
  | 'tuna_grounds'
  | 'whale_grounds'
  | 'oil_rig'
  | 'oil_refinery';

export type IndustryNameKey =
  | 'industries.forest'
  | 'industries.sawmill'
  | 'industries.coalMine'
  | 'industries.powerPlant'
  | 'industries.coastalFishery'
  | 'industries.tunaGrounds'
  | 'industries.whaleGrounds'
  | 'industries.oilRig'
  | 'industries.oilRefinery';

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
  /** True for offshore marine sites (fishing grounds, whale pods, oil rigs) */
  placementOnWater?: boolean;
  /** Minimum tile distance from dry land for deep-water marine sites */
  minShoreClearance?: number;
  /** Maximum tile distance from dry land for near-shore fishing banks */
  maxShoreDistance?: number;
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
