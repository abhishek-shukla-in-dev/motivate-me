import { expect, it } from 'vitest'
import { describeIdeaFunction } from '../../../src/test/ideaFunctionSuite'
import { bodyOf } from '../../../src/test/loadFunction'

describeIdeaFunction({
  label: 'step-ideas',
  load: () => import('./index.ts'),
  body: { goal: 'Write a book' },
  modelText: JSON.stringify({ steps: ['Open the document', 'Write one line', 'Save the file'] }),
  successBody: { steps: ['Open the document', 'Write one line', 'Save the file'] },
  badBodies: [null, {}, { goal: '' }, { goal: '   ' }, { goal: 42 }, { goal: 'x'.repeat(121) }],
  pausedText: /Step ideas are paused right now/,
  capText: /Step ideas are paused for today/,
  limitText: /You have used today's 10 step ideas/,
  extras: ({ call, sentToModel, modelSays }) => {
    it('sends the goal to the model as data, tidied', async () => {
      await call({ goal: '  Write   a   book  ' })
      expect(sentToModel().messages[0].content).toBe('<goal>Write a book</goal>')
      expect(sentToModel().max_tokens).toBe(400)
    })

    it('keeps only usable, distinct steps from the reply', async () => {
      modelSays('Here you go: {"steps": ["Open the doc", "open the doc", "", 7, "Type a line", "Save it", "Extra"]}')
      const response = await call()
      expect((await bodyOf(response)).steps).toEqual(['Open the doc', 'Type a line', 'Save it'])
    })
  },
})
