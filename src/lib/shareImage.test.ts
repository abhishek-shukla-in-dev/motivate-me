import { toBlob } from 'html-to-image'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { shareElementAsImage } from './shareImage'

vi.mock('html-to-image', () => ({ toBlob: vi.fn() }))

describe('shareElementAsImage', () => {
  const card = document.createElement('div')
  const png = new Blob(['png-bytes'], { type: 'image/png' })

  beforeEach(() => {
    vi.mocked(toBlob).mockResolvedValue(png)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('draws the card at twice the size with the cache busted', async () => {
    vi.stubGlobal('navigator', { canShare: () => true, share: vi.fn(async () => {}) })
    await shareElementAsImage(card, 'recap.png', 'My week')
    expect(toBlob).toHaveBeenCalledWith(card, { cacheBust: true, pixelRatio: 2 })
  })

  it('fails with a clear message when the card cannot be drawn', async () => {
    vi.mocked(toBlob).mockResolvedValue(null)
    await expect(shareElementAsImage(card, 'recap.png', 'My week')).rejects.toThrow(
      'Could not create an image from this card.',
    )
  })

  describe('where the browser can share files', () => {
    it('shares the image as a PNG file with the title', async () => {
      const share = vi.fn(async () => {})
      const canShare = vi.fn(() => true)
      vi.stubGlobal('navigator', { canShare, share })

      const outcome = await shareElementAsImage(card, 'recap.png', 'My week')

      expect(outcome).toBe('shared')
      const shared = (share.mock.calls[0] as unknown as [{ files: File[]; title: string }])[0]
      expect(shared.title).toBe('My week')
      expect(shared.files).toHaveLength(1)
      expect(shared.files[0].name).toBe('recap.png')
      expect(shared.files[0].type).toBe('image/png')
      expect(canShare).toHaveBeenCalledWith({ files: shared.files })
    })

    it('reports "cancelled" when the person closes the share sheet', async () => {
      const share = vi.fn(async () => {
        throw new DOMException('closed', 'AbortError')
      })
      vi.stubGlobal('navigator', { canShare: () => true, share })

      expect(await shareElementAsImage(card, 'recap.png', 'My week')).toBe('cancelled')
    })

    it('passes on any other sharing error', async () => {
      const share = vi.fn(async () => {
        throw new DOMException('not allowed', 'NotAllowedError')
      })
      vi.stubGlobal('navigator', { canShare: () => true, share })

      await expect(shareElementAsImage(card, 'recap.png', 'My week')).rejects.toThrow('not allowed')
    })

    it('passes on an error that is not a DOMException', async () => {
      const share = vi.fn(async () => {
        throw new Error('boom')
      })
      vi.stubGlobal('navigator', { canShare: () => true, share })

      await expect(shareElementAsImage(card, 'recap.png', 'My week')).rejects.toThrow('boom')
    })
  })

  describe('where the browser cannot share files', () => {
    let clicked: HTMLAnchorElement[]
    let createObjectURL: ReturnType<typeof vi.fn>
    let revokeObjectURL: ReturnType<typeof vi.fn>

    beforeEach(() => {
      clicked = []
      createObjectURL = vi.fn(() => 'blob:recap')
      revokeObjectURL = vi.fn()
      vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL }))
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
        clicked.push(this)
      })
    })

    it('downloads the file when the browser has no share support at all', async () => {
      vi.stubGlobal('navigator', {})

      const outcome = await shareElementAsImage(card, 'recap.png', 'My week')

      expect(outcome).toBe('downloaded')
      expect(clicked).toHaveLength(1)
      expect(clicked[0].download).toBe('recap.png')
      expect(clicked[0].href).toBe('blob:recap')
      expect(createObjectURL).toHaveBeenCalledWith(png)
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:recap')
    })

    it('downloads the file when the browser says it cannot share this file', async () => {
      const share = vi.fn()
      vi.stubGlobal('navigator', { canShare: () => false, share })

      expect(await shareElementAsImage(card, 'recap.png', 'My week')).toBe('downloaded')
      expect(share).not.toHaveBeenCalled()
    })

    it('downloads the file when there is no navigator at all', async () => {
      vi.stubGlobal('navigator', undefined)
      expect(await shareElementAsImage(card, 'recap.png', 'My week')).toBe('downloaded')
    })
  })
})
