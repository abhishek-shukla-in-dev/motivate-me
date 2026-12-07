import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Goal } from '../data/types'
import { AddStepForm } from './AddStepForm'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function goal(id: string, title: string): Goal {
  return { id, title, archived: false, createdAt: '2026-12-06T00:00:00Z' }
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
    expect(onAdd).toHaveBeenCalledWith('g1', 'Drink water', true)
    expect(checkbox.checked).toBe(false)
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
})
