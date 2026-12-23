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
  const CLOSE = new Set(["close", "fermer"]);

  const isVisible = (element: Element) => {
    const style = win.getComputedStyle(element);
    return style.display !== "none" && style.visibility !== "hidden" && Number(style.opacity) > 0 && element.getClientRects().length > 0;
  };

  /** The visible label of a radio button or checkbox that the page draws itself: the real control is there, but transparent. */
  const drawnLabel = (element: Element): HTMLElement | undefined =>
    element.matches("input[type=radio], input[type=checkbox]") && !isVisible(element) ? [...((element as HTMLInputElement).labels ?? [])].find(isVisible) : undefined;
  /** A window that covers the page: nothing behind it can be used until it is closed. */
  const cover = () => [...doc.querySelectorAll("[aria-modal=true]")].find(isVisible);
  const isShown = (element: Element) => isVisible(element) || drawnLabel(element) !== undefined;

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
      if (!isShown(element) || element.matches("script, style, [aria-hidden=true]")) return;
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
      if (label && drawnLabel(label)) return; // Already read as the name of its control.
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
  const find = (step: Step): { element: HTMLElement; role: Role; name: string; option?: string } | { error: string } => {
    const over = cover();
    const all = [...(over ?? doc).querySelectorAll<HTMLElement>(CONTROLS)].filter(isShown).map((element) => ({ element, role: roleOf(element), name: nameOf(element) }));
    if (over && !(step.do === "press" && all.some((c) => c.role === "button" && plain(c.name) === plain(step.target))))
      return { error: `A message covers the page. Press one of its buttons first: ${[...new Set(all.map((c) => c.name))].join(", ")}.` };
    const usable = <T extends { element: HTMLElement; name: string }>(c: T, control: Element = c.element) => (control.matches(":disabled") ? { error: `"${c.name}" is greyed out on this page: it cannot be used now.` } : c);
    if (step.do === "write") {
      const fields = all.filter((c) => c.role === "field");
      return fields.length === 1 ? usable(fields[0]!) : { error: fields.length ? "This page has several text fields." : "This page has no text field." };
    }
    const wanted = plain(step.target);
    if (step.do === "press") {
      const buttons = all.filter((c) => c.role === "button");
      const matches = buttons.filter((c) => plain(c.name) === wanted);
      // The cross of a window and its button both close it. Any other pair of buttons with one name stays ambiguous.
      if (matches.length === 1 || (over && matches.length && CLOSE.has(wanted))) return usable(matches[0]!);
      return { error: `${matches.length ? "Several buttons are" : "No button is"} named "${step.target}". Buttons here: ${buttons.map((c) => c.name).join(", ") || "none"}.` };
    }
    const answers = all.flatMap((c) => {
      if (c.role === "radio" || c.role === "checkbox") return [{ ...c, control: c.element, element: drawnLabel(c.element) ?? c.element }];
      if (c.role === "menu") return menuOptions(c.element as HTMLSelectElement).map((o) => ({ ...c, control: c.element, name: clean(o.textContent), option: o.value }));
      return [];
    });
    const matches = answers.filter((a) => plain(a.name) === wanted);
    if (matches.length === 1) return usable(matches[0]!, matches[0]!.control);
    return { error: `${matches.length ? "Several answers are" : "No answer is"} named "${step.target}". Answers here: ${answers.map((a) => a.name).join(", ") || "none"}.` };
  };

  return { read, find };
}
