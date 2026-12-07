import { expect, it } from 'vitest'
import { describeIdeaFunction } from '../../../src/test/ideaFunctionSuite'
import { bodyOf, request } from '../../../src/test/loadFunction'

const modelText = JSON.stringify({
  goals: [
    { title: 'Read more', firstStep: 'Open a book' },
    { title: 'Walk daily', firstStep: 'Put on your shoes' },
  ],
})

describeIdeaFunction({
  label: 'goal-ideas',
  load: () => import('./index.ts'),
  body: { goals: [] },
  modelText,
  successBody: {
    ideas: [
      { title: 'Read more', firstStep: 'Open a book' },
      { title: 'Walk daily', firstStep: 'Put on your shoes' },
    ],
  },
  pausedText: /Goal ideas are paused right now/,
  capText: /Goal ideas are paused for today/,
  limitText: /You have used today's 10 ideas/,
  extras: ({ call, handler, sentToModel }) => {
    it('sends the existing goal titles to the model as data, tidied and limited to usable ones', async () => {
      await call({ goals: ['  Read   more  ', 42, '', 'Sleep better'] })
      expect(sentToModel().messages[0].content).toBe('<existing_goals>\n- Read more\n- Sleep better\n</existing_goals>')
      expect(sentToModel().max_tokens).toBe(700)
    })

    it('sends "(none)" when no goals, a bad body, or a non-list is given', async () => {
      await call({ goals: 'Read more' })
      expect(sentToModel().messages[0].content).toBe('<existing_goals>\n(none)\n</existing_goals>')
    })

    it('still works when the body is not JSON at all', async () => {
      const response = await handler()(request(null, { rawBody: 'oops' }))
      expect(response.status).toBe(200)
      expect(sentToModel().messages[0].content).toContain('(none)')
    })

    it('leaves out ideas that repeat a goal the person already has', async () => {
      const response = await call({ goals: ['read MORE'] })
      expect((await bodyOf(response)).ideas).toEqual([{ title: 'Walk daily', firstStep: 'Put on your shoes' }])
    })
  },
})
