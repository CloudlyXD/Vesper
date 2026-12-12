const LINES = {
  birthday: [
    'Happy birthday, {name}. Glad you’re here.',
    "It's your birthday. I'm free all day.",
  ],
  firstVisit: [
    'Hi {name}. Ask away.',
    'New here? Weird questions welcome.',
    'Welcome, {name}. Start anywhere.',
  ],
  longGone: [
    '{days} days, {name}. I was fine. Mostly.',
    '{days} days gone. No hard feelings.',
  ],
  comeback: [
    '{days} days. Not that I counted.',
    "Back after {days} days. I'm listening.",
  ],
  quickReturn: [
    'Back already. That was quick.',
    "Couldn't stay away, huh.",
    "Either it worked or it didn't.",
  ],
  streak: [
    "Day {streak}. We're basically coworkers.",
    '{streak} days straight. Slightly concerning.',
  ],
  monday: [
    "It's Monday. Sorry.",
    'Monday, {name}. Pick one thing.',
  ],
  friday: [
    'Friday. Finish it before Sunday.',
    "Almost the weekend. What's left?",
  ],
  weekend: [
    'Working weekends. Respect, or concern.',
    "Weekend, and you're here. Bold.",
  ],
  lateNight: [
    "It's {time}. I won't ask.",
    "{time}, {name}. Let's make it quick.",
    'Late hours. Best ideas, worst decisions.',
  ],
  earlyMorning: [
    'Early start. Disciplined or behind?',
    "Up early, {name}. What's the plan?",
  ],
  morning: [
    "Morning, {name}. What's first?",
    'Coffee first, then problems.',
  ],
  afternoon: [
    "Afternoon slump. Let's do something.",
    "Midday already. What's left?",
  ],
  evening: [
    "Evening, {name}. What's left?",
    "Wrapping up? What's still open?",
  ],
  night: [
    'One more thing before bed?',
    'Night, {name}. Last task?',
  ],
  fallback: ["Hey {name}. What's up?"],
} as const;

type LineKey = keyof typeof LINES;

const pick = (arr: readonly string[]): string =>
  arr[Math.floor(Math.random() * arr.length)] ?? arr[0];

export interface WelcomeOptions {
  name?: string;
  now?: Date;
  lastVisit?: Date | null;
  visitCount?: number;
  streak?: number;
  birthday?: string | null;
  fallbackName?: string;
}

export function getWelcome({
  name = '',
  now = new Date(),
  lastVisit = null,
  visitCount = 0,
  streak = 0,
  birthday = null,
  fallbackName = 'stranger',
}: WelcomeOptions = {}): string {
  const hour = now.getHours();
  const dow = now.getDay();
  const mmdd =
    String(now.getMonth() + 1).padStart(2, '0') +
    '-' +
    String(now.getDate()).padStart(2, '0');
  const hoursAway = lastVisit ? (now.getTime() - lastVisit.getTime()) / 3600000 : null;
  const daysAway = lastVisit && hoursAway !== null ? Math.floor(hoursAway / 24) : 0;

  let timeKey: LineKey = 'night';
  if (hour < 5) timeKey = 'lateNight';
  else if (hour < 9) timeKey = 'earlyMorning';
  else if (hour < 12) timeKey = 'morning';
  else if (hour < 17) timeKey = 'afternoon';
  else if (hour < 21) timeKey = 'evening';

  let dayKey: LineKey | null = null;
  if (dow === 0 || dow === 6) dayKey = 'weekend';
  else if (dow === 1 && hour < 12) dayKey = 'monday';
  else if (dow === 5 && hour >= 12) dayKey = 'friday';

  let key: LineKey;
  if (birthday && birthday === mmdd) key = 'birthday';
  else if (!lastVisit || visitCount === 0) key = 'firstVisit';
  else if (daysAway >= 14) key = 'longGone';
  else if (daysAway >= 3) key = 'comeback';
  else if (hoursAway !== null && hoursAway < 3) key = 'quickReturn';
  else if (streak >= 3) key = 'streak';
  else if (dayKey && Math.random() < 0.5) key = dayKey;
  else key = timeKey;

  const time = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return pick(LINES[key] || LINES.fallback)
    .replaceAll('{name}', name || fallbackName)
    .replaceAll('{time}', time)
    .replaceAll('{days}', String(daysAway))
    .replaceAll('{streak}', String(streak));
}

const VISIT_META_KEY = 'vesper.visitMeta.v1';

/**
 * /bdaytest — Flip to true to preview the birthday greeting + interactive gift box anytime.
 */
export const FORCE_BIRTHDAY_PREVIEW = false;

export function getTodayMmDd(now: Date = new Date()): string {
  return (
    String(now.getMonth() + 1).padStart(2, '0') +
    '-' +
    String(now.getDate()).padStart(2, '0')
  );
}

export function isTodayBirthday(birthday?: string | null, now: Date = new Date()): boolean {
  if (FORCE_BIRTHDAY_PREVIEW) return true;
  if (!birthday) return false;
  return birthday.trim() === getTodayMmDd(now);
}

interface VisitMeta {
  lastVisitIso: string;
  lastDayKey: string;
  visitCount: number;
  streak: number;
}

export function getDynamicWelcomeForSession(name?: string, birthday?: string | null): string {
  const now = new Date();
  const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  let lastVisit: Date | null = null;
  let visitCount = 0;
  let streak = 1;

  try {
    const raw = window.localStorage.getItem(VISIT_META_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<VisitMeta>;
      if (parsed.lastVisitIso) {
        const d = new Date(parsed.lastVisitIso);
        if (!Number.isNaN(d.getTime())) lastVisit = d;
      }
      visitCount = typeof parsed.visitCount === 'number' ? parsed.visitCount : 0;
      streak = typeof parsed.streak === 'number' ? parsed.streak : 1;

      if (parsed.lastDayKey && parsed.lastDayKey !== todayKey) {
        const prevDay = new Date(`${parsed.lastDayKey}T00:00:00`);
        const curDay = new Date(`${todayKey}T00:00:00`);
        const diffDays = Math.round((curDay.getTime() - prevDay.getTime()) / 86400000);
        streak = diffDays === 1 ? streak + 1 : 1;
      }
    }

    const nextMeta: VisitMeta = {
      lastVisitIso: now.toISOString(),
      lastDayKey: todayKey,
      visitCount: visitCount + 1,
      streak,
    };
    window.localStorage.setItem(VISIT_META_KEY, JSON.stringify(nextMeta));
  } catch {
    // Ignore storage errors
  }

  return getWelcome({
    name: name?.trim() || '',
    now,
    lastVisit,
    visitCount,
    streak,
    birthday: isTodayBirthday(birthday, now) ? getTodayMmDd(now) : null,
  });
}

export function getAllWelcomePreviews(name?: string): string[] {
  const displayName = name?.trim() || 'stranger';
  const time = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return Object.values(LINES)
    .flat()
    .map((line) =>
      line
        .replaceAll('{name}', displayName)
        .replaceAll('{time}', time)
        .replaceAll('{days}', '5')
        .replaceAll('{streak}', '4'),
    );
}
