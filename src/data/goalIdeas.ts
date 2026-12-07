/**
 * Goal ideas shown on the Goals page. Each first step takes about two minutes,
 * like the starter goals. Keep titles under 120 characters.
 */
export interface GoalIdea {
  title: string
  firstStep: string
}

export const GOAL_IDEAS: GoalIdea[] = [
  { title: 'Sleep better', firstStep: 'Set a phone alarm for your bedtime tonight' },
  { title: 'Learn a language', firstStep: 'Say hello in a language you want to learn' },
  { title: 'Save money', firstStep: 'Write down one thing you bought this week that you did not need' },
  { title: 'Declutter my space', firstStep: 'Pick one drawer and empty it onto the table' },
  { title: 'Practice an instrument', firstStep: 'Take your instrument out and play one note' },
  { title: 'Eat more vegetables', firstStep: 'Put one vegetable on your plate at the next meal' },
  { title: 'Get outside daily', firstStep: 'Step outside and take three slow breaths' },
  { title: 'Learn to cook', firstStep: 'Read through one simple recipe from start to finish' },
  { title: 'Stay in touch with friends', firstStep: 'Send one message to a friend you have not spoken to lately' },
  { title: 'Learn to code', firstStep: 'Open a free coding lesson and read its first page' },
  { title: 'Reduce screen time', firstStep: 'Put your phone in another room for the next hour' },
  { title: 'Meditate more', firstStep: 'Sit quietly and count ten slow breaths' },
  { title: 'Organize my finances', firstStep: 'Find one bill and check its due date' },
  { title: 'Write a journal', firstStep: 'Write the date and one line about how you feel' },
  { title: 'Improve my posture', firstStep: 'Sit tall and roll your shoulders back five times' },
]
