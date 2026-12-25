export function isRunningYear(year: number) {
  return year === new Date().getFullYear();
}

export function yearLabel(year: number) {
  return isRunningYear(year) ? `Your ${year} so far` : `Your ${year}`;
}
