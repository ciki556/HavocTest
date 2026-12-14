// First Run (Council top 2): a free path from walking to 30 minutes of easy running.
// Pure, no DOM. The step counter checks that you MOVED (active minutes), never how fast.
// No time limit, no "behind schedule". Repeating a stage is normal.

const W = (min) => Object.freeze({ kind: 'walk', ms: min * 60000 });
const R = (min) => Object.freeze({ kind: 'run', ms: min * 60000 });
const repeat = (times, parts) => Array.from({ length: times }, () => parts).flat();

const WARM = W(5);
const COOL = W(3);

// Our own made-up plan for the mock. Not advice: the copy says "go easy, walk whenever you need".
export const STAGES = Object.freeze([
  { id: 1, name: 'Walk it', blocks: [W(20)] },
  { id: 2, name: 'First steps', blocks: [WARM, ...repeat(6, [R(1), W(2)]), COOL] },
  { id: 3, name: 'Longer bits', blocks: [WARM, ...repeat(6, [R(1.5), W(2)]), COOL] },
  { id: 4, name: 'Two minutes', blocks: [WARM, ...repeat(5, [R(2), W(2)]), COOL] },
  { id: 5, name: 'Three minutes', blocks: [WARM, ...repeat(4, [R(3), W(2)]), COOL] },
  { id: 6, name: 'Five minutes', blocks: [WARM, ...repeat(3, [R(5), W(2)]), COOL] },
  { id: 7, name: 'Eight minutes', blocks: [WARM, ...repeat(2, [R(8), W(2)]), COOL] },
  { id: 8, name: 'Fifteen', blocks: [WARM, R(15), W(3), R(5), COOL] },
  { id: 9, name: 'Thirty', blocks: [WARM, R(30), COOL] },
].map((s) => Object.freeze({ ...s, blocks: Object.freeze(s.blocks) })));

export const FIRST_RUN_RULES = Object.freeze({
  sessionsPerStage: 3,
  followShare: 0.7,   // MOCK: active minutes must reach 70% of the plan's minutes
});

export const stageById = (id) => STAGES.find((s) => s.id === id) || STAGES[0];

export const planMs = (stage) => stage.blocks.reduce((s, b) => s + b.ms, 0);

export const runMinutesIn = (stage) => stage.blocks.filter((b) => b.kind === 'run').reduce((s, b) => s + b.ms, 0) / 60000;

/** Where you are in the plan: the block now, time left in it, what comes next. */
export function planAt(stage, elapsedMs) {
  let start = 0;
  for (let i = 0; i < stage.blocks.length; i += 1) {
    const block = stage.blocks[i];
    if (elapsedMs < start + block.ms) {
      const next = stage.blocks[i + 1];
      return Object.freeze({ index: i, kind: block.kind, leftMs: start + block.ms - elapsedMs, next: next ? next.kind : null, done: false, count: stage.blocks.length });
    }
    start += block.ms;
  }
  return Object.freeze({ index: stage.blocks.length, kind: 'done', leftMs: 0, next: null, done: true, count: stage.blocks.length });
}

/** Did this session follow the stage well enough to count as one of its 3? */
export function followed(stage, summary) {
  const planMinutes = planMs(stage) / 60000;
  return summary.durationMs >= planMs(stage) * 0.95 && summary.activeMinutes >= planMinutes * FIRST_RUN_RULES.followShare;
}

/**
 * The path from your saved sessions. sessions carry { mode: 'firstrun', stage, followed }.
 * chosen = the stage you picked to work on (you may skip ahead; skipped stages give no card).
 */
export function pathProgress(sessions, chosen = 1) {
  const doneCount = (id) => sessions.filter((s) => s.mode === 'firstrun' && s.stage === id && s.followed).length;
  const stages = STAGES.map((st) => {
    const count = Math.min(FIRST_RUN_RULES.sessionsPerStage, doneCount(st.id));
    return Object.freeze({ id: st.id, name: st.name, count, done: count >= FIRST_RUN_RULES.sessionsPerStage, card: count >= FIRST_RUN_RULES.sessionsPerStage });
  });
  const current = stageById(Math.max(1, Math.min(STAGES.length, chosen)));
  const finished = stages.every((s) => s.done);
  return Object.freeze({
    stages: Object.freeze(stages), current: current.id, finished,
    cards: stages.filter((s) => s.card).length,
    title: finished ? 'Runner' : null,
  });
}

/** The stage to suggest next after a session: move on when a stage is done. */
export function nextStage(progress) {
  const cur = progress.stages.find((s) => s.id === progress.current);
  if (!cur || !cur.done) return progress.current;
  const later = progress.stages.find((s) => s.id > cur.id && !s.done);
  return later ? later.id : progress.current;
}
