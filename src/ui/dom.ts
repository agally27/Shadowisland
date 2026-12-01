/** Tiny DOM construction helpers (no UI framework dependency). */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  text?: string,
  parent?: HTMLElement,
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
}

export function button(label: string, onClick: () => void, className = 'btn', parent?: HTMLElement): HTMLButtonElement {
  const b = el('button', className, label, parent);
  b.type = 'button';
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    onClick();
  });
  return b;
}

export function show(e: HTMLElement, visible: boolean): void {
  e.classList.toggle('hidden', !visible);
}
