// When real calls may ring: the project's calling hours and days, in India time. Client-safe.

const IST_OFFSET_MIN = 330

/** "HH:MM" (00:00-23:59), or null. */
export function parseClock(value: string): number | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value.trim())
  return m ? Number(m[1]) * 60 + Number(m[2]) : null
}

/** Day (0 = Sunday) and minute of the day in IST. */
export function istNow(at: Date = new Date()): { day: number; minute: number } {
  const ist = new Date(at.getTime() + IST_OFFSET_MIN * 60_000)
  return { day: ist.getUTCDay(), minute: ist.getUTCHours() * 60 + ist.getUTCMinutes() }
}

/** Whether `at` falls inside the window. An end before the start never matches. */
export function insideCallWindow(
  window: { callWindowStart: string; callWindowEnd: string; callDays: readonly number[] },
  at: Date = new Date(),
): boolean {
  const start = parseClock(window.callWindowStart)
  const end = parseClock(window.callWindowEnd)
  if (start === null || end === null || end <= start) return false
  const { day, minute } = istNow(at)
  return window.callDays.includes(day) && minute >= start && minute < end
}
