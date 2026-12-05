import { type PlanBlock } from '@club/shared';

/** Default exercise dictionary. In seeds the label equals the code; admins rename later. */
export const EXERCISE_SEED: ReadonlyArray<{
  code: string;
  minValue: number;
  pointsPerUnit: number;
}> = [
  { code: 'К-К', minValue: 20, pointsPerUnit: 5 },
  { code: 'ЖВШ', minValue: 100, pointsPerUnit: 1 },
  { code: 'РУС', minValue: 21, pointsPerUnit: 4 },
  { code: 'ПРТ', minValue: 35, pointsPerUnit: 3 },
  { code: 'ТХЖ', minValue: 2, pointsPerUnit: 50 },
  { code: 'ОРЗ', minValue: 1, pointsPerUnit: 50 },
  { code: 'КИНО', minValue: 30, pointsPerUnit: 2 },
  { code: 'МЗК', minValue: 21, pointsPerUnit: 5 },
  { code: 'АВБН', minValue: 3, pointsPerUnit: 15 },
  { code: 'КН', minValue: 1, pointsPerUnit: 50 },
  { code: 'АДБ', minValue: 30, pointsPerUnit: 2 },
  { code: 'ЖТО', minValue: 1, pointsPerUnit: 20 },
  { code: 'СБК', minValue: 5, pointsPerUnit: 20 },
];

/** Default items of the weekly plan, by block. */
export const PLAN_ITEM_SEED: ReadonlyArray<{ code: string; block: PlanBlock }> = [
  ...['СПТ', 'ЭМТ', 'КОС', 'ККК', 'ЭТД', 'ДС', 'ИН', 'ХДС'].map((code) => ({
    code,
    block: 'DAILY_CHECK' as const,
  })),
  ...['ФКТ', 'ДОС', 'ОКЧ'].map((code) => ({ code, block: 'WEEKLY_COUNT' as const })),
  ...['ЧАЙ', 'КИНО', 'ТЗЛ', 'БЗР'].map((code) => ({ code, block: 'WEEKLY_RESULT' as const })),
];
