export type TreeShape = 'conifer' | 'broadleaf';

export interface TreeSpecies {
  code: number;
  id: 'spruce' | 'pine' | 'birch';
  nameKey: string;
  shape: TreeShape;
  clearCost: number;
  minElev: number;
  maxElev: number;
  canopyColor: string;
  trunkColor: string;
}

export const TREE_SPECIES: readonly TreeSpecies[] = [
  {
    code: 1,
    id: 'spruce',
    nameKey: 'trees.spruce',
    shape: 'conifer',
    clearCost: 25,
    minElev: 2,
    maxElev: 7,
    canopyColor: '#2d5a34',
    trunkColor: '#5c4033'
  },
  {
    code: 2,
    id: 'pine',
    nameKey: 'trees.pine',
    shape: 'conifer',
    clearCost: 25,
    minElev: 2,
    maxElev: 6,
    canopyColor: '#3a6b35',
    trunkColor: '#6e4b3a'
  },
  {
    code: 3,
    id: 'birch',
    nameKey: 'trees.birch',
    shape: 'broadleaf',
    clearCost: 20,
    minElev: 2,
    maxElev: 5,
    canopyColor: '#5e9638',
    trunkColor: '#d9d4cc'
  }
];

export function getTreeSpeciesByCode(code: number): TreeSpecies | undefined {
  return TREE_SPECIES.find((s) => s.code === code);
}
