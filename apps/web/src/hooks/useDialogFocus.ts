import { useEffect, type RefObject } from 'react'

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * Focus for a modal dialog: moves focus into it when it opens, keeps Tab and Shift+Tab inside it, and gives
 * focus back to where it was when the dialog closes (keyboard and screen reader users keep their place).
 */
export function useDialogFocus(ref: RefObject<HTMLElement>, active = true) {
  useEffect(() => {
    const dialog = ref.current
    if (!active || !dialog) return
    const before = document.activeElement as HTMLElement | null
    const focusables = () => [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null || el === document.activeElement)
    if (!dialog.contains(document.activeElement)) {
      const first = dialog.querySelector<HTMLElement>('[autofocus]') ?? focusables()[0]
      if (first) first.focus()
      else {
        if (!dialog.hasAttribute('tabindex')) dialog.setAttribute('tabindex', '-1')
        dialog.focus()
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return
      const list = focusables()
      if (list.length === 0) {
        e.preventDefault()
        return
      }
      const first = list[0]!
      const last = list[list.length - 1]!
      if (e.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }
    dialog.addEventListener('keydown', onKeyDown)
    return () => {
      dialog.removeEventListener('keydown', onKeyDown)
      // Back to where the user was, if that is still on the page
      if (before && document.contains(before)) before.focus()
    }
  }, [ref, active])
}
