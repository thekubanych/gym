import { z } from 'zod';
import { DEFAULT_TIME_ZONE } from './dates';

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone });
    return true;
  } catch {
    return false;
  }
}

const timeOfDay = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'HH:mm');

/** Club-wide settings, stored as key/value rows. */
export const clubSettingsSchema = z.object({
  clubName: z.string().trim().min(1).max(40),
  timeZone: z.string().refine(isValidTimeZone, 'Unknown time zone'),
  reminderFirstTime: timeOfDay,
  reminderSecondTime: timeOfDay,
  /** How many past weeks (besides the current one) a captain may still edit. */
  editDepthWeeks: z.number().int().min(0).max(52),
  /** Days of the cleanliness checks: 1 = Monday … 7 = Sunday. */
  cleanlinessDays: z
    .array(z.number().int().min(1).max(7))
    .max(7)
    .transform((days) => [...new Set(days)].sort((a, b) => a - b)),
  /**
   * Captain's final score = weight% of the team's result + (100 - weight)% of the cleanliness
   * grade of the inspector. Without grades in the period the team result counts fully.
   */
  ratingTeamWeight: z.number().int().min(0).max(100).default(70),
});

export type ClubSettings = z.infer<typeof clubSettingsSchema>;
export type ClubSettingKey = keyof ClubSettings;

export const DEFAULT_SETTINGS: ClubSettings = {
  clubName: 'Клуб',
  timeZone: DEFAULT_TIME_ZONE,
  reminderFirstTime: '20:00',
  reminderSecondTime: '22:00',
  editDepthWeeks: 1,
  cleanlinessDays: [1, 4],
  ratingTeamWeight: 70,
};

export const CLUB_SETTING_KEYS = Object.keys(DEFAULT_SETTINGS) as ClubSettingKey[];
