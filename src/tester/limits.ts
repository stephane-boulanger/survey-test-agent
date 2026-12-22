/** What one test may use. The agent is told the first three. */
export const LIMITS = {
  modelCalls: 100,
  steps: 600,
  reports: 12,
  /** How many times finish answers with what has not been tried. */
  reminders: 2,
  /** How many times a reply that cannot be used is asked again. */
  retries: 2,
};
