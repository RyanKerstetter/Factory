// A little to build the page with.

type Child = Node | string | number | undefined | false

// An element of a kind, with its class and what goes in it (nothing for undefined or false).
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', ...children: Child[]): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag)
  if (className) element.className = className
  for (const child of children) if (child !== undefined && child !== false) element.append(child instanceof Node ? child : String(child))
  return element
}

// A button that does something.
export function button(label: Child, onClick: (event: MouseEvent) => void, className = ''): HTMLButtonElement {
  const made = el('button', className, label)
  made.type = 'button'
  made.addEventListener('click', onClick)
  return made
}

// A number shown short: whole numbers as they are, others to two places.
export function short(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/\.?0+$/, '')
}
