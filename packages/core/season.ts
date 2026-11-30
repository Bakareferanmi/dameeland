// One place decides when the Christmas cap shows. Dates use the device's own clock and timezone.
// Cap shows from 30 Nov 2026 and is gone from 00:00 on 31 Dec 2026 (months are 0-based: 10 = Nov, 11 = Dec).
// Apps/web/public/sw.js repeats these two dates, so change them there too.
export const christmasStart = new Date(2026, 10, 30)
export const christmasEnd = new Date(2026, 11, 31)
export const isChristmas = (now: Date = new Date()) => now >= christmasStart && now < christmasEnd
