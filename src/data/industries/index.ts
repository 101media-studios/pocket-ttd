import { PRIMARY_INDUSTRIES } from './primaryIndustries';
import { PROCESSING_INDUSTRIES } from './processingIndustries';
import type { IndustryDef } from './types';

export * from './types';

export const ALL_INDUSTRIES: readonly IndustryDef[] = [
  ...PRIMARY_INDUSTRIES,
  ...PROCESSING_INDUSTRIES
];

const INDUSTRY_BY_ID = new Map<string, IndustryDef>(ALL_INDUSTRIES.map((ind) => [ind.id, ind]));

export function getIndustryDef(id: string): IndustryDef | undefined {
  return INDUSTRY_BY_ID.get(id);
}

export function getAvailableIndustries(year: number): IndustryDef[] {
  return ALL_INDUSTRIES.filter((ind) => year >= ind.introYear);
}
