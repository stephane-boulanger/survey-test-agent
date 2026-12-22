type Child = Node | string | null | undefined | false;

/** One element with its attributes and children. False and undefined attributes are left out. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, attributes: Record<string, string | boolean | undefined> = {}, ...children: Child[]) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) if (value !== undefined && value !== false) node.setAttribute(name, value === true ? "" : value);
  node.append(...children.filter((c): c is Node | string => c !== null && c !== undefined && c !== false));
  return node;
}

export function button(text: string, className: string, onClick: (click: MouseEvent) => void, attributes: Record<string, string | boolean | undefined> = {}) {
  const node = el("button", { type: "button", class: className, ...attributes }, text);
  node.addEventListener("click", onClick);
  return node;
}
