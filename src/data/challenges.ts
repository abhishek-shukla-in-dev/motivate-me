import type { Challenge } from './types'

/** Seeded 7-day challenges. Shared by local mode and the Supabase seed. */
export const CHALLENGES: Challenge[] = [
  {
    id: 'read-10',
    title: 'Read 10 pages a day',
    description: 'Read ten pages of anything you enjoy, every day for a week.',
    durationDays: 7,
    xpReward: 100,
  },
  {
    id: 'walk-20',
    title: 'Walk 20 minutes',
    description: 'Take a 20-minute walk every day for a week. Outside, inside, or around the block.',
    durationDays: 7,
    xpReward: 100,
  },
  {
    id: 'gratitude-1',
    title: 'One gratitude line',
    description: 'Write one specific thing you are grateful for each day for a week.',
    durationDays: 7,
    xpReward: 80,
  },
]
