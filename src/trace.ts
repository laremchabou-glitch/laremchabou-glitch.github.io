/** Small in-memory trail of the last steps (sync, saves), shown on the rescue panel and sent with a diagnostic report. */
const trail: string[] = [];
const t0 = Date.now();
export function trace(step: string) {
  trail.push(`${((Date.now() - t0) / 1000).toFixed(1)}s ${step}`);
  if (trail.length > 40) trail.shift();
}
export const traceLog = () => trail.slice();
export const lastStep = () => trail[trail.length - 1] || '';
