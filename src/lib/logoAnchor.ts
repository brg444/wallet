// Module-level ref registry for the desktop shell LogoIcon position.
// LoadingLogo reads this to calculate the fly-to-target exit animation destination.

let desktopLogoAnchorEl: HTMLDivElement | null = null
let bootAnimRunning = false
const listeners: Set<() => void> = new Set()

export function setDesktopLogoAnchor(el: HTMLDivElement | null) {
  desktopLogoAnchorEl = el
}

export function getLogoAnchor() {
  if (desktopLogoAnchorEl?.getClientRects().length) return desktopLogoAnchorEl
  return null
}

export function setBootAnimActive(active: boolean) {
  bootAnimRunning = active
  listeners.forEach((fn) => fn())
}

export function getBootAnimActive() {
  return bootAnimRunning
}

export function subscribeBootAnim(fn: () => void) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
