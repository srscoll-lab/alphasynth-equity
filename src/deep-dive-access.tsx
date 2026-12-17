import type { ButtonHTMLAttributes } from "react";

/**
 * The AI deep dive is hidden from visitors (owner, 17 Dec 2026): a test report stated something false about a company.
 * Set this to true to bring back every button, the research page and its share card. Check its claims against sources first.
 */
export const DEEP_DIVE_ON: boolean = false;

/** A button that leads to the deep dive. It shows nothing while the deep dive is hidden. */
export function DeepDiveButton(props: ButtonHTMLAttributes<HTMLButtonElement>) {
  return DEEP_DIVE_ON ? <button {...props} /> : null;
}
