export type AttendanceInterval = { checkedInAt: string | null; checkedOutAt: string | null };

export function elapsedSeconds(interval: AttendanceInterval, now?: number): number | null;
export function totalElapsedSeconds(intervals: AttendanceInterval[], now?: number): number;
export function formatElapsedSeconds(seconds: number): string;
