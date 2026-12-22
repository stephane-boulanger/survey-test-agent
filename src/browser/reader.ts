// Reads a page and finds the control a step names. Written once and used twice: Playwright runs it inside the tested
// page, and the demo runs it on the survey shown in the visitor's browser.
//
// The function must stay self-contained, because Playwright sends its source to the page.

import type { Line, Role, Step, View } from "./view.ts";

export function pageReader(doc: Document = document) {
  const win = doc.defaultView!;
  const clean = (text: string | null | undefined) => (text ?? "").replace(/[\s\u00a0\u202f]+/g, " ").trim();
  const plain = (text: string) =>
    clean(text)
      .replace(/[‘’]/g, "'")
      .replace(/[“”«»]/g, '"')
      .toLowerCase();
  const CONTROLS = "input, select, textarea, button, a[href]";

  const isVisible = (element: Element) => {
    const style = win.getComputedStyle(element);
    return style.display !== "none" && style.visibility !== "hidden" && Number(style.opacity) > 0 && element.getClientRects().length > 0;
  };

  const nameOf = (element: Element): string => {
    const byId = (element.getAttribute("aria-labelledby") ?? "").split(/\s+/).filter(Boolean).map((id) => clean(doc.getElementById(id)?.textContent)).join(" ");
    if (byId) return byId;
    const label = element.getAttribute("aria-label");
    if (label) return clean(label);
    const labels = (element as HTMLInputElement).labels;
    if (labels?.length) return clean([...labels].map((l) => l.textContent).join(" "));
    return clean(element.textContent) || clean(element.getAttribute("title"));
  };

  const roleOf = (element: Element): Role => {
    if (element.matches("input[type=radio]")) return "radio";
    if (element.matches("input[type=checkbox]")) return "checkbox";
    if (element.matches("select")) return "menu";
    if (element.matches("button, a[href], input[type=button], input[type=submit]")) return "button";
    return "field";
  };

  const menuOptions = (menu: HTMLSelectElement) => [...menu.options].filter((o) => o.value !== "");

  const read = (): View => {
    const lines: Line[] = [];
    const visit = (element: Element) => {
      if (!isVisible(element) || element.matches("script, style, [aria-hidden=true]")) return;
      if (element.matches(CONTROLS)) {
        const role = roleOf(element);
        const name = nameOf(element);
        if (role === "radio" || role === "checkbox") lines.push({ kind: "control", role, name, selected: (element as HTMLInputElement).checked });
        else if (role === "menu") {
          const menu = element as HTMLSelectElement;
          lines.push({ kind: "control", role, name, value: menu.value ? clean(menu.selectedOptions[0]?.textContent) : "", options: menuOptions(menu).map((o) => clean(o.textContent)) });
        } else if (role === "field") lines.push({ kind: "control", role, name, value: (element as HTMLInputElement).value });
        else lines.push({ kind: "control", role, name });
        return;
      }
      const label = element.matches("label") ? (element as HTMLLabelElement).control : null;
      if (label && element.contains(label)) return visit(label);
      const children = [...element.children];
      const holdsBlocks = element.querySelector(CONTROLS) !== null || children.some((child) => !win.getComputedStyle(child).display.startsWith("inline"));
      if (holdsBlocks) return children.forEach(visit);
      const text = clean(element.textContent);
      if (text) lines.push({ kind: "text", text });
    };
    visit(doc.body);
    return { lines };
  };

  /** The element a step acts on, or why there is none. `option` is the value to pick in a menu. */
  const find = (step: Step): { element: HTMLElement; role: Role; option?: string } | { error: string } => {
    const all = [...doc.querySelectorAll<HTMLElement>(CONTROLS)].filter(isVisible).map((element) => ({ element, role: roleOf(element) }));
    if (step.do === "write") {
      const fields = all.filter((c) => c.role === "field");
      return fields.length === 1 ? fields[0]! : { error: fields.length ? "This page has several text fields." : "This page has no text field." };
    }
    const wanted = plain(step.target);
    if (step.do === "press") {
      const buttons = all.filter((c) => c.role === "button");
      const matches = buttons.filter((c) => plain(nameOf(c.element)) === wanted);
      if (matches.length === 1) return matches[0]!;
      return { error: `${matches.length ? "Several buttons are" : "No button is"} named "${step.target}". Buttons here: ${buttons.map((c) => nameOf(c.element)).join(", ") || "none"}.` };
    }
    const answers = all.flatMap((c) => {
      if (c.role === "radio" || c.role === "checkbox") return [{ ...c, name: nameOf(c.element) }];
      if (c.role === "menu") return menuOptions(c.element as HTMLSelectElement).map((o) => ({ ...c, name: clean(o.textContent), option: o.value }));
      return [];
    });
    const matches = answers.filter((a) => plain(a.name) === wanted);
    if (matches.length === 1) return matches[0]!;
    return { error: `${matches.length ? "Several answers are" : "No answer is"} named "${step.target}". Answers here: ${answers.map((a) => a.name).join(", ") || "none"}.` };
  };

  return { read, find };
}
