type Child = Node | string | null;
type Attributes = Record<string, string | number | boolean | null | undefined>;

/**
 * Makes an element. Text always goes in as text, never as HTML, so a message can't contain code.
 * The widget uses `innerHTML` nowhere.
 */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attributes: Attributes = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  setAttributes(element, attributes);
  element.append(...children.filter((child) => child !== null));
  return element;
}

export function setAttributes(element: Element, attributes: Attributes): void {
  for (const [name, value] of Object.entries(attributes)) {
    if (value === null || value === undefined || value === false) element.removeAttribute(name);
    else element.setAttribute(name, value === true ? '' : String(value));
  }
}

/** Avoids touching the page when nothing changed: screen readers may read a change out loud. */
export function setText(element: Element, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}
