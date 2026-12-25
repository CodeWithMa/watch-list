export interface Period {
  start: Date;
  end: Date;
}

export function isWithin({ start, end }: Period, date: string) {
  const time = Date.parse(date);
  return time >= start.getTime() && time <= end.getTime();
}
