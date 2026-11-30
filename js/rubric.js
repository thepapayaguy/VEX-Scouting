// The scouting rubric. compute() is copied unchanged from the first version of the
// app so old sheets and new sheets score the same way.

// The ten yes/no fields on a sheet (field names are stored in saved sheets, do not rename).
export const CHECKS = ['autoTwoGoals', 'autoToggle', 'autoWall', 'yellows', 'capping', 'loaders', 'died', 'tipped', 'broke', 'fouls'];

// s = the choice/number fields, c = the yes/no fields. Returns each part and the total out of 100.
export function compute(s, c) {
  let auto = Math.min(15, s.autoPins * 3) + (s.autoResult === 'clean' ? 3 : s.autoResult === 'partial' ? 1 : 0) + (c.autoTwoGoals && !c.autoWall ? 2 : 0);
  auto = Math.min(20, auto);
  let sc = Math.min(24, s.drivePins * 2) + (s.speed ? (Number(s.speed) - 1) * 2 : 0) + ({ tall: 2, top: 4 }[s.reach] || 0) + (c.yellows ? 2 : 0) + (c.capping ? 1 : 0) + (c.loaders ? 1 : 0);
  sc = Math.min(40, sc);
  const tog = Math.min(15, ({ 0: 0, 1: 3, 2: 7, 3: 10 }[s.toggle] || 0) + ({ 0: 0, 1: 2, 2: 5 }[s.defence] || 0));
  const end = Math.min(15, ({ yes: 8, pushed: 3 }[s.park] || 0) + ({ 1: 0, 2: 2, 3: 4 }[s.push] || 0) + (s.driver ? Math.round((Number(s.driver) - 1) * 0.75) : 0));
  const pen = (c.died ? 8 : 0) + (c.tipped ? 5 : 0) + (c.broke ? 4 : 0) + (c.fouls ? 4 : 0);
  return { auto, sc, tog, end, pen, total: Math.max(0, auto + sc + tog + end - pen) };
}

// Score tiers for a single sheet or a team's average. Labels match the notebook rating scale.
export const TIERS = [
  { min: 70, label: 'Competitor', note: 'A first pick at any SA event.' },
  { min: 50, label: 'Good', note: 'Strong partner.' },
  { min: 30, label: 'Mid', note: 'Useful second pick if reliable.' },
  { min: 15, label: 'Weak', note: 'Only if nobody better is left.' },
  { min: 0, label: 'Poor', note: 'Would not pick.' },
];
export const tierOf = s => TIERS.find(t => s >= t.min).label;

// Maximum for each part of the score, used for the profile bars.
export const PART_MAX = { auto: 20, sc: 40, tog: 15, end: 15 };

export const REACH = { alliance: 'alliance goal', short: 'short goal', tall: 'tall goal', top: 'top of a tall stack' };
export const INTAKE = { claw: 'claw', roller: 'roller intake', other: 'other intake' };
export const PICK = { first: 'First pick', maybe: 'Maybe', avoid: 'Avoid' };

// One-line summary of what a sheet recorded.
export function sheetDetails(e) {
  return [
    (e.autoPins || 0) + ' auto pins', (e.drivePins || 0) + ' driver pins',
    e.intake ? INTAKE[e.intake] : '', e.reach ? 'reaches ' + REACH[e.reach] : '',
    e.park === 'yes' ? 'parked' : '', e.died ? 'died' : '', e.tipped ? 'tipped' : '', e.broke ? 'broke' : '', e.fouls ? 'fouls' : '',
  ].filter(Boolean).join(' · ');
}

// Columns for the CSV export (same as the first version).
export const CSV_COLS = ['event', 'match', 'team', 'alliance', 'scout', 'score', 'autoPins', 'autoResult', 'drivePins', 'speed', 'reach', 'intake', 'toggle', 'defence', 'park', 'push', 'driver', 'pick', 'died', 'tipped', 'broke', 'fouls', 'notes', 'at'];
