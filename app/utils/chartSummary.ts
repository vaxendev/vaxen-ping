export const getResponseTimeSummary = (values: number[]) =>
    `Response time between ${Math.min(...values)} and ${Math.max(...values)} ms, latest ${values.at(-1)} ms`
