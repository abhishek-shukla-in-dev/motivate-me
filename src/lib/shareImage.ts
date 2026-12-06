import { toBlob } from 'html-to-image'

export type ShareOutcome = 'shared' | 'downloaded' | 'cancelled'

/**
 * Renders an element to a PNG and shares it through the Web Share API when
 * files are supported; otherwise downloads it.
 */
export async function shareElementAsImage(
  element: HTMLElement,
  filename: string,
  title: string,
): Promise<ShareOutcome> {
  const blob = await toBlob(element, { cacheBust: true, pixelRatio: 2 })
  if (!blob) throw new Error('Could not create an image from this card.')

  const file = new File([blob], filename, { type: 'image/png' })
  if (typeof navigator !== 'undefined' && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title })
      return 'shared'
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled'
      throw error
    }
  }

  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
  return 'downloaded'
}
