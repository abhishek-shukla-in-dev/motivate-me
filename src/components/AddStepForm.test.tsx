import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Goal } from '../data/types'
import { AddStepForm } from './AddStepForm'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function goal(id: string, title: string): Goal {
  return { id, title, archived: false, createdAt: '2026-12-06T00:00:00Z', targetDay: null, completedAt: null }
}

describe('AddStepForm', () => {
  let root: Root
  let container: HTMLDivElement

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  async function render(goals: Goal[], onAdd: (goalId: string, text: string, repeat: boolean) => Promise<boolean>) {
    await act(async () => {
      root.render(<AddStepForm goals={goals} onAdd={onAdd} />)
    })
  }

  async function typeStep(value: string) {
    const input = container.querySelector<HTMLInputElement>('#step-text')!
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    await act(async () => {
      setter.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }

  async function submit() {
    const button = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Add for today')!
    await act(async () => {
      button.click()
    })
  }

  it('adds to the first goal even when goals load after the form first renders', async () => {
    const onAdd = vi.fn().mockResolvedValue(true)

    // The Today page mounts this form before its goals have loaded.
    await render([], onAdd)
    await render([goal('g1', 'Read more'), goal('g2', 'Write more')], onAdd)

    await typeStep('Read one page')
    await submit()

    expect(onAdd).toHaveBeenCalledWith('g1', 'Read one page', false)
  })

  it('adds to the goal the user picks from the list', async () => {
    const onAdd = vi.fn().mockResolvedValue(true)
    await render([goal('g1', 'Read more'), goal('g2', 'Write more')], onAdd)

    const select = container.querySelector<HTMLSelectElement>('#step-goal')!
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!
    await act(async () => {
      setter.call(select, 'g2')
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })

    await typeStep('Write one sentence')
    await submit()

    expect(onAdd).toHaveBeenCalledWith('g2', 'Write one sentence', false)
  })

  it('falls back to the first goal when the picked goal disappears', async () => {
    const onAdd = vi.fn().mockResolvedValue(true)
    await render([goal('g1', 'Read more'), goal('g2', 'Write more')], onAdd)

    const select = container.querySelector<HTMLSelectElement>('#step-goal')!
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!
    await act(async () => {
      setter.call(select, 'g2')
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })

    // g2 is archived and drops out of the list.
    await render([goal('g1', 'Read more')], onAdd)
    await typeStep('Read one page')
    await submit()

    expect(onAdd).toHaveBeenCalledWith('g1', 'Read one page', false)
  })

  it('clears the text after adding', async () => {
    const onAdd = vi.fn().mockResolvedValue(true)
    await render([goal('g1', 'Read more')], onAdd)
    await typeStep('Read one page')
    await submit()
    expect(container.querySelector<HTMLInputElement>('#step-text')!.value).toBe('')
  })

  it('keeps the typed text when adding fails, so the user can retry', async () => {
    const onAdd = vi.fn().mockResolvedValue(false)
    await render([goal('g1', 'Read more')], onAdd)
    await typeStep('Read one page')
    await submit()
    expect(container.querySelector<HTMLInputElement>('#step-text')!.value).toBe('Read one page')
    // The button is usable again for a retry.
    const button = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Add for today')!
    expect(button.disabled).toBe(false)
  })

  it('passes the repeat choice along and resets it after a successful add', async () => {
    const onAdd = vi.fn().mockResolvedValue(true)
    await render([goal('g1', 'Read more')], onAdd)
    const checkbox = container.querySelector<HTMLInputElement>('input[type="checkbox"]')!
    await act(async () => {
      checkbox.click()
    })
    await typeStep('Drink water')
    await submit()
    expect(onAdd).toHaveBeenCalledWith('g1', 'Drink water', true, [1, 2, 3, 4, 5, 6, 7])
    expect(checkbox.checked).toBe(false)
  })

  it('lets the user pick a preset or toggle individual weekdays, and keeps at least one day', async () => {
    const onAdd = vi.fn().mockResolvedValue(true)
    await render([goal('g1', 'Read more')], onAdd)
    const checkbox = container.querySelector<HTMLInputElement>('input[type="checkbox"]')!
    await act(async () => {
      checkbox.click()
    })
    const btn = (name: string) =>
      [...container.querySelectorAll('button')].find(
        (b) => b.getAttribute('aria-label') === name || b.textContent?.trim() === name,
      )!

    // Quick preset: Weekends -> [6, 7], then uncheck Sunday -> [6], then clicking Saturday does not leave 0 days.
    await act(async () => btn('Weekends').click())
    await act(async () => btn('Sunday').click())
    await act(async () => btn('Saturday').click())
    await act(async () => btn('Monday').click())

    await typeStep('Long walk')
    await submit()
    expect(onAdd).toHaveBeenCalledWith('g1', 'Long walk', true, [1, 6])
  })

  it('keeps the repeat choice when adding fails', async () => {
    const onAdd = vi.fn().mockResolvedValue(false)
    await render([goal('g1', 'Read more')], onAdd)
    const checkbox = container.querySelector<HTMLInputElement>('input[type="checkbox"]')!
    await act(async () => {
      checkbox.click()
    })
    await typeStep('Drink water')
    await submit()
    expect(checkbox.checked).toBe(true)
  })

  describe('step ideas', () => {
    async function clickByText(text: string) {
      const button = [...container.querySelectorAll('button')].find((b) => b.textContent === text)!
      await act(async () => {
        button.click()
      })
    }

    it('is not offered when no suggestion source is provided', async () => {
      await render([goal('g1', 'Read more')], vi.fn().mockResolvedValue(true))
      expect(container.textContent).not.toContain('Get step ideas')
    })

    it('asks for ideas for the chosen goal and fills the text box when one is clicked', async () => {
      const onSuggest = vi.fn().mockResolvedValue(['Open the book', 'Read one line'])
      const onAdd = vi.fn().mockResolvedValue(true)
      await act(async () => {
        root.render(<AddStepForm goals={[goal('g1', 'Read more')]} onAdd={onAdd} onSuggest={onSuggest} />)
      })

      await clickByText('Get step ideas')
      expect(onSuggest).toHaveBeenCalledWith('Read more')
      expect(container.querySelector('[aria-label="Suggested steps"]')!.textContent).toContain('Open the book')

      await act(async () => {
        container.querySelector<HTMLButtonElement>('[aria-label="Suggested steps"] button')!.click()
      })
      expect(container.querySelector<HTMLInputElement>('#step-text')!.value).toBe('Open the book')
      // Filling the box does not save anything.
      expect(onAdd).not.toHaveBeenCalled()
    })

    it('shows the reason when ideas fail, and keeps what the user typed', async () => {
      const onSuggest = vi.fn().mockRejectedValue(new Error('Step ideas are unavailable right now.'))
      await act(async () => {
        root.render(
          <AddStepForm goals={[goal('g1', 'Read more')]} onAdd={vi.fn().mockResolvedValue(true)} onSuggest={onSuggest} />,
        )
      })
      await act(async () => {
        const input = container.querySelector<HTMLInputElement>('#step-text')!
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
        setter.call(input, 'My own step')
        input.dispatchEvent(new Event('input', { bubbles: true }))
      })

      await clickByText('Get step ideas')
      expect(container.querySelector('[role="status"]')!.textContent).toContain('unavailable')
      expect(container.querySelector<HTMLInputElement>('#step-text')!.value).toBe('My own step')
    })

    it('hides ideas made for a different goal after switching goals', async () => {
      const onSuggest = vi.fn().mockResolvedValue(['Open the book'])
      await act(async () => {
        root.render(
          <AddStepForm
            goals={[goal('g1', 'Read more'), goal('g2', 'Write more')]}
            onAdd={vi.fn().mockResolvedValue(true)}
            onSuggest={onSuggest}
          />,
        )
      })
      await clickByText('Get step ideas')
      expect(container.querySelector('[aria-label="Suggested steps"]')).not.toBeNull()

      const select = container.querySelector<HTMLSelectElement>('#step-goal')!
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!
      await act(async () => {
        setter.call(select, 'g2')
        select.dispatchEvent(new Event('change', { bubbles: true }))
      })
      expect(container.querySelector('[aria-label="Suggested steps"]')).toBeNull()
    })
  })
})
