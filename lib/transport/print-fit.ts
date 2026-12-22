/** What a sheet holds of the printed bus list at full size, in CSS pixels: A4 inside its margins, less a safe edge. */
const SHEET = 1000;
const HEAD = 170;
/** The letters on a line of the three columns that wrap: student, point, parent. */
const LETTERS = 22;

/**
 * How far a trip's list is made smaller to print on one page (R9: one page for each trip), from the longest text of each
 * row. Never under 0.6, about 6 points: a longer list runs on to a second page with its headings.
 */
export function printFit(longest: number[]): number {
  for (let fit = 1; fit > 0.6; fit -= 0.05) {
    // smaller letters leave more of them on a line
    const lines = longest.reduce((n, letters) => n + Math.max(1, Math.ceil(letters / (LETTERS / fit))), 0);
    if ((HEAD + longest.length * 5 + lines * 17) * fit <= SHEET) return Number(fit.toFixed(2));
  }
  return 0.6;
}
