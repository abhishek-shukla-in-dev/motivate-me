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
  {
    id: 'water-8',
    title: 'Drink 8 glasses of water',
    description: 'Keep count and finish eight glasses of water each day for a week.',
    durationDays: 7,
    xpReward: 80,
  },
  {
    id: 'stretch-10',
    title: 'Stretch for 10 minutes',
    description: 'Loosen up with ten minutes of gentle stretching every day for a week.',
    durationDays: 7,
    xpReward: 80,
  },
  {
    id: 'screens-off',
    title: 'Screens off before bed',
    description: 'Put screens away 30 minutes before bed every night for a week.',
    durationDays: 7,
    xpReward: 100,
  },
  {
    id: 'journal-3',
    title: 'Three lines in a journal',
    description: 'Write three honest lines about your day, every day for a week.',
    durationDays: 7,
    xpReward: 90,
  },
  {
    id: 'tidy-10',
    title: 'Tidy for 10 minutes',
    description: 'Spend ten minutes tidying one small area each day for a week.',
    durationDays: 7,
    xpReward: 80,
  },
  {
    id: 'learn-15',
    title: 'Learn something for 15 minutes',
    description: 'Spend fifteen minutes on a skill or topic you are curious about, every day for a week.',
    durationDays: 7,
    xpReward: 100,
  },
  {
    id: 'kind-act',
    title: 'One kind act a day',
    description: 'Do one small kind thing for someone each day for a week.',
    durationDays: 7,
    xpReward: 90,
  },
  {
    id: 'calm-5',
    title: 'Five calm minutes',
    description: 'Sit quietly or breathe slowly for five minutes every day for a week.',
    durationDays: 7,
    xpReward: 80,
  },
  {
    id: 'plan-tomorrow',
    title: 'Plan tomorrow tonight',
    description: 'Each evening, write down the one thing that matters most tomorrow, for a week.',
    durationDays: 7,
    xpReward: 90,
  },
]
