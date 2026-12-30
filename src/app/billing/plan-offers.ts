/**
 * Where the web app offers plans: everywhere but inside the iPhone app. Apple's App Store lets an app sell a
 * subscription only with its in-app purchase, which the app doesn't have, and lets it lead to no other way to buy. So
 * there the billing pages offer nothing, and every button, link and sentence that leads to a plan is left out. What the
 * account already has is still said.
 */
import { inPhoneApp } from "@/app/phone/bridge";

export const offersPlans = !inPhoneApp;

/** A plan's page as the server's messages name it: the plans, Settings → Billing or a team's Billing page. */
const PLAN_ADDRESS = /\(https?:\/\/[^\s()]+\/(?:plans|settings\/billing|t\/[a-z0-9-]+\/billing)\)/;

/**
 * `text` without the offers of a plan in it. The server's refusals at a plan's limit end with
 * "…, or <offer> (<address>)." or add the sentence "Or <offer> (<address>).".
 */
export function withoutPlanOffers(text: string): string {
  let rest = text;
  for (let found = PLAN_ADDRESS.exec(rest); found; found = PLAN_ADDRESS.exec(rest)) {
    const before = rest.slice(0, found.index);
    const after = rest.slice(found.index + found[0].length);
    const sentence = before.lastIndexOf(". ") + 1;
    const clause = before.lastIndexOf(", or ");
    if (before.slice(sentence).trimStart().startsWith("Or ")) rest = `${before.slice(0, sentence)}${after.replace(/^\./, "")}`.trim();
    else rest = `${clause >= 0 ? before.slice(0, clause) : before.trimEnd()}${after}`;
  }
  return rest;
}

/** A message from the server as this page shows it: inside the iPhone app, without its offers of a plan. */
export const shownMessage = (text: string) => (offersPlans ? text : withoutPlanOffers(text));
