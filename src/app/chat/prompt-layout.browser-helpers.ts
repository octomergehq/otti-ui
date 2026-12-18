import { expect } from "bun:test";
import type { Page } from "playwright-core";

/**
 * The composer's controls stay on one row, inside the composer and the page.
 * Shared by the narrow-panel test and the entry-point parity scenario
 * so both entry points are held to the same layout contract.
 */
export async function expectSingleActionRow(page: Page) {
  // Locate the real footer through its attachment control, without duplicating
  // production markup or CSS in the fixture.
  const footer = page.getByTitle("Attach files", { exact: true }).locator("../..");
  const boxes = await footer.locator("button:visible, [aria-label='Browser connected']:visible").evaluateAll((elements) =>
    elements.map((element) => {
      const rect = element.getBoundingClientRect();
      return {
        name: element.getAttribute("aria-label") ?? element.textContent,
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
      };
    }),
  );
  const row = (await footer.boundingBox())!;
  expect(boxes.length).toBeGreaterThanOrEqual(4);
  for (const box of boxes) {
    expect(box.y + box.height / 2, JSON.stringify(box)).toBeCloseTo(row.y + row.height / 2, 0);
    expect(box.x).toBeGreaterThanOrEqual(row.x);
    expect(box.x + box.width).toBeLessThanOrEqual(row.x + row.width + 1);
    expect(box.width, JSON.stringify({ box, boxes, row })).toBeGreaterThanOrEqual(24);
  }
  for (let i = 1; i < boxes.length; i++) {
    expect(boxes[i]!.x).toBeGreaterThanOrEqual(boxes[i - 1]!.x + boxes[i - 1]!.width);
  }
  expect(row.height).toBe(40);
  expect(await footer.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}
