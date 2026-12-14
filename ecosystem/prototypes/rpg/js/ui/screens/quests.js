// Quests: daily pick, weekly three, season path, claim. Progression checks every quest from
// logged and ticked data only; "Claim" just plays the reward moment (rule 28).

import { html, raw, icon, g1, localDate, localDay } from '../dom.js';
import { dailyOptions, evaluateDaily, weeklyQuests, evaluateWeekly, seasonPath, questPay } from '../../progression/quests.js';
import { QUESTS, HABITS } from '../../progression/config/progression-rules.js';
import { statName } from '../../progression/config/stat-keys.js';

const TODAY = (api) => api.clock().slice(0, 10);
const SIM_TICKS = [
  { task: 'water', label: 'Water' },
  ...HABITS.filter((h) => h.task !== 'sleep').map((h) => ({ task: h.task, label: h.label })),
];

export const title = () => 'Quests';

/** Today's and this week's data, the way the activity layer would hand it over. */
export function weekSoFar(api) {
  const today = TODAY(api);
  const days = api.ME_THIS_WEEK.days.map((d) => (d.day === today ? { ...d, ticks: [...new Set([...d.ticks, ...api.state.extraTicks])] } : d));
  const day = days.find((d) => d.day === today) || { day: today, sets: 0, bigLiftSets: 0, planned: false, ticks: [...api.state.extraTicks] };
  const habitTicks = {};
  days.forEach((d) => d.ticks.forEach((t) => { habitTicks[t] = (habitTicks[t] || 0) + 1; }));
  const week = {
    qualifyingWorkouts: days.filter((d) => d.sets >= 3).length,
    sets: days.reduce((a, d) => a + d.sets, 0),
    planDaysDone: days.filter((d) => d.planned && d.sets >= 3).length,
    restDays: days.filter((d) => d.day < today && d.sets === 0).length,
    habitTicks,
    liftBestBeaten: api.ME_THIS_WEEK.liftBestBeaten,
  };
  const isRestDay = !api.ME_THIS_WEEK.planDayList.includes(today);
  return { today, day, week, isRestDay };
}

export function questModel(api) {
  const { today, day, week, isRestDay } = weekSoFar(api);
  const claimed = api.state.claimed;
  const daily = dailyOptions(api.ME.id, today, isRestDay).map((q) => {
    const ev = evaluateDaily(q, day);
    const id = `${q.id}:${today}`;
    return { ...q, kind: 'daily', key: id, ...ev, picked: api.state.dailyPick === id, claimed: claimed.includes(id) };
  });
  const weekly = weeklyQuests(api.ME.id, api.SIM.weekStart, api.ME.planDays).map((q) => {
    const ev = evaluateWeekly(q, week);
    const id = `${q.id}:${api.SIM.weekStart}`;
    return { ...q, kind: 'weekly', key: id, ...ev, claimed: claimed.includes(id) };
  });
  const snap = api.me().snapshot;
  const path = seasonPath(api.SIM.seasonStart, api.clock(), snap.season.keptWeeks, claimed);
  const pickedDaily = daily.find((q) => q.picked);
  const doneCount = weekly.filter((q) => q.done).length + (pickedDaily?.done ? 1 : 0);
  const questGrowth = Math.min(QUESTS.weeklyCap, weekly.filter((q) => q.done).length * QUESTS.weeklyPay + (pickedDaily?.done ? QUESTS.dailyPay : 0));
  return { today, isRestDay, daily, weekly, path, pickedDaily, doneCount, questGrowth };
}

function progress(q) {
  return html`<div class="bar ${q.done ? 'ok' : ''}" role="progressbar" aria-label="${q.title}" aria-valuemin="0" aria-valuemax="${q.need}" aria-valuenow="${q.have}"><i style="--fill:${q.need ? q.have / q.need : 0}"></i></div>`;
}

function claimButton(q) {
  if (q.claimed) return html`<span class="chip chip-ok">${icon('check', 14)}Claimed</span>`;
  if (q.done) return html`<button type="button" class="btn btn-primary btn-sm" data-act="claim" data-key="${q.key}" data-stat="${q.stat}" data-kind="${q.kind}" data-title="${q.title}">Claim</button>`;
  return html`<span class="tiny muted">${q.have} of ${q.need}</span>`;
}

export function render(api) {
  const m = questModel(api);
  const step = m.path.find((s) => s.open && !s.done) || m.path.filter((s) => s.done).pop();
  const nextLocked = m.path.find((s) => !s.open);
  const ticksLeft = SIM_TICKS.filter((t) => !weekSoFar(api).day.ticks.includes(t.task)).slice(0, 4);

  const dailyBlock = m.pickedDaily
    ? html`<div class="group"><div class="quest is-picked ${m.pickedDaily.done ? 'is-done' : ''}"><div><div class="q-title">${m.pickedDaily.title}</div><div class="q-meta">+${g1(questPay('daily'))} ${statName(m.pickedDaily.stat)}${m.pickedDaily.rest ? ', rest quest' : ''}</div></div>${raw(claimButton(m.pickedDaily))}${raw(progress(m.pickedDaily))}</div></div>`
    : html`<div class="quest-pick" role="group" aria-label="Pick one daily quest">${raw(m.daily.map((q) => html`<div class="quest"><div><div class="q-title">${q.title}</div><div class="q-meta">+${g1(questPay('daily'))} ${statName(q.stat)}${q.rest ? ', rest quest' : ''}</div></div><button type="button" class="btn btn-secondary btn-sm" data-act="pick" data-key="${q.key}">Pick</button></div>`).join(''))}</div>`;

  return html`
  <header class="screen-head">
    <h1>Quests</h1>
    <p><span class="num you-text" style="font-size:28px">${m.doneCount}</span> done this week. Quests check your logs and ticks by themselves.</p>
  </header>
  <div class="cols">
    <div>
      <section class="section" aria-labelledby="daily-h">
        <div class="section-head"><h2 id="daily-h">Today</h2><span class="label">${localDay(m.today)}${m.isRestDay ? ', a rest day in your plan' : ''}</span></div>
        ${raw(dailyBlock)}
        <p class="tiny muted" style="margin-top:8px">${m.pickedDaily ? 'One pick a day. A new set of three comes tomorrow.' : `Pick 1 of 3. ${m.isRestDay ? 'On rest days one option is always a rest quest.' : 'Rest quests only show on your rest days.'}`}</p>
        ${raw(ticksLeft.length ? html`<div class="panel" style="margin-top:12px"><p class="label" style="margin-bottom:8px">Simulate the app: tick a task today</p><div class="btn-row">${raw(ticksLeft.map((t) => html`<button type="button" class="btn btn-secondary btn-sm" data-act="tick" data-task="${t.task}">${t.label}</button>`).join(''))}</div></div>` : '')}
      </section>

      <section class="section" aria-labelledby="weekly-h">
        <div class="section-head"><h2 id="weekly-h">This week</h2><span class="label">Set on Monday</span></div>
        <div class="group">${raw(m.weekly.map((q) => html`<div class="quest ${q.done ? 'is-done' : ''}"><div><div class="q-title">${q.title}</div><div class="q-meta">+${g1(questPay('weekly'))} ${statName(q.stat)}</div></div>${raw(claimButton(q))}${raw(progress(q))}</div>`).join(''))}</div>
        <div class="note" style="margin-top:12px">${icon('info')}<span>Quest growth this week: <b>+${g1(m.questGrowth)}</b> of the ${g1(QUESTS.weeklyCap)} cap. Missing a claim loses nothing: it is paid at the end of the week anyway. No quest asks for more training days than your plan.</span></div>
      </section>
    </div>

    <div>
      <section class="section" aria-labelledby="season-h">
        <div class="section-head"><h2 id="season-h">Season path</h2><span class="label">8 steps, one every 6 weeks</span></div>
        <ol class="path" aria-label="Season path">
          ${raw(m.path.map((s) => html`<li class="${s.done ? 'done' : s.open ? 'open' : 'locked'}" aria-label="Step ${s.step}: ${s.done ? 'done' : s.open ? 'open' : `opens ${localDate(s.opensOn)}`}">${s.step}${raw(s.open ? '' : icon('lock', 12).html)}</li>`).join(''))}
        </ol>
        ${raw(step ? html`<div class="group" style="margin-top:12px"><div class="quest ${step.done ? 'is-done' : ''}"><div><div class="q-title">Step ${step.step}: keep ${step.need} weeks this season</div><div class="q-meta">+${g1(questPay('season'))} ${statName(step.stat)}${step.title ? ', plus a title' : ''}</div></div>${raw(step.done ? html`<span class="chip chip-ok">${icon('check', 14)}Paid</span>` : html`<span class="tiny muted">${step.have} of ${step.need}</span>`)}${raw(progress(step))}</div></div>` : '')}
        <p class="tiny muted" style="margin-top:8px">${nextLocked ? `Step ${nextLocked.step} opens ${localDate(nextLocked.opensOn)}.` : 'Every step is open.'} Step 8 pays the title Path Walker ${api.SIM.seasonId}.</p>
      </section>
      <section class="section">
        <div class="note">${icon('flag')}<span><b>How quests pay.</b> Daily +0.2, weekly +0.5, a season step +1.0, into one stat each. Quest growth has its own cap of +2.0 a week, on top of the weekly stat caps. Quests never pay RP.</span></div>
      </section>
    </div>
  </div>`;
}

export const actions = {
  pick: (el, api, ctx) => ctx.run('pickDaily', { questId: el.dataset.key }, el),
  tick: (el, api, ctx) => ctx.run('tick', { task: el.dataset.task }, el),
  claim: async (el, api, ctx) => {
    const { key, stat, kind, title: t } = el.dataset;
    const m = questModel(api);
    const quest = [...m.daily, ...m.weekly].find((q) => q.key === key);
    const res = await ctx.run('claim', { questId: key, done: Boolean(quest?.done) }, el);
    if (res.ok) ctx.moment({ kicker: `${kind === 'daily' ? 'Daily' : 'Weekly'} quest: ${t}`, number: `+${g1(questPay(kind))}`, stat: statName(stat), line: 'Raw growth into your sheet. Paid at the end of the week either way.' });
  },
};
