/**
 * Starter goals for the guided first run. Each first step should take about
 * two minutes, so a new user can finish one in their first session.
 */
export interface StarterGoal {
  title: string
  firstStep: string
}

export const STARTER_GOALS: StarterGoal[] = [
  { title: 'Move more', firstStep: 'Stand up and stretch for one minute' },
  { title: 'Read more', firstStep: 'Read one page of anything' },
  { title: 'Write more', firstStep: 'Write one sentence about your day' },
  { title: 'Drink more water', firstStep: 'Fill a glass and drink half of it' },
  { title: 'Tidy up', firstStep: 'Put away five things' },
]
