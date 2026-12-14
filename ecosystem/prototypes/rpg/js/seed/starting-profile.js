// Stand-in for System 1 (the Stat Builder's startingProfile()). It belongs to the Assessment
// side, not to Progression: Progression only ever sees the seed this returns.
// It turns havoc.stat-assessment/1 results into one havoc.starting-profile/1 seed
// (ARCHITECTURE.md ruling 1: the first saved run whose answer check is not "low").

const KEYS = ['STR', 'END', 'MOB', 'AGI', 'REC', 'DIS', 'GRT', 'LOG', 'CHA', 'CRE'];

export function startingProfile(results) {
  const runs = (Array.isArray(results) ? results : [results])
    .filter((r) => r && r.schema === 'havoc.stat-assessment/1')
    .sort((a, b) => Date.parse(a.completedAt) - Date.parse(b.completedAt));
  const first = runs.find((r) => r.calibration?.level !== 'low');
  if (!first) return null;
  const stats = {};
  for (const key of KEYS) {
    const s = first.stats[key];
    stats[key] = { score: Number.isInteger(s?.score) ? s.score : null, confidence: s?.confidence || 'thin' };
  }
  return {
    schema: 'havoc.starting-profile/1',
    assessmentId: first.assessmentId,
    createdAt: first.completedAt,
    bankVersion: first.bankVersion,
    scoringVersion: first.scoringVersion,
    calibrated: first.calibrated,
    selfReported: true,
    stats,
  };
}
