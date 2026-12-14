// Standing: the three anti-cheat tiers for you, why a result is under review, and the
// "Ask for a review" flow. Proportional and private: logs only, never device data or GPS.

import { html, raw, icon, localDate, localDayTime } from '../dom.js';
import { APPEAL_REASONS, APPEAL_NOTE_MAX, FLAG_REASONS } from '../../progression/eligibility.js';
import { ELIGIBILITY } from '../../progression/config/progression-rules.js';

export const title = () => 'Standing';

export function render(api) {
  const { character: c } = api.me();
  const e = c.eligibility;
  const appeal = [...api.state.appeals].reverse()[0];
  const ageDays = Math.floor((Date.parse(api.clock()) - Date.parse(api.ME.accountCreated)) / 86400000);
  const clears = new Date(Date.parse(api.clock()) + e.clearsInDays * 86400000).toISOString();
  const tier = (on, hold, n, name, what, need) => html`<li><span class="tier-dot ${on ? 'on' : hold ? 'hold' : ''}">${n}</span><div class="row-text"><b>${name}</b><span>${what}</span><span class="tiny">${need}</span></div>${raw(on ? '<span class="chip chip-ok">On</span>' : hold ? '<span class="chip chip-warn">Under review</span>' : '<span class="chip">Not yet</span>')}</li>`;

  return html`
  <a class="back-link" href="#/character" style="margin-left:12px">${icon('back', 18)}Character</a>
  <header class="screen-head"><h1>Standing</h1><p>What you can take part in. The more a result is worth, the more we check it. Checks use your logs only.</p></header>
  <div class="cols">
    <div>
      ${raw(e.underReview ? html`<section class="section"><div class="review-card" role="status">
        <h2>Under review</h2>
        <p style="margin-top:8px">Some of your logs look unusual, so we are taking a second look. This is not a ban, and your sheet, quests and habits keep working.</p>
        <ul>${raw(e.reasons.map((r) => html`<li>${r}</li>`).join(''))}</ul>
        <p class="small muted" style="margin-top:12px">Until it clears you are hidden from the Region, Global and Guild boards, and you are out of both sides of your guild's war count. It clears by itself after 28 clean days: <b style="color:var(--text)">${localDate(clears)}</b>.</p>
        <div style="margin-top:14px">${raw(appeal ? html`<div class="note">${icon('clock')}<span>Review asked for on ${localDayTime(appeal.sentAt)}. An admin answers by <b>${localDayTime(appeal.answerBy)}</b>. Every step goes in the admin audit log.</span></div>` : html`<button type="button" class="btn btn-primary btn-block" data-act="appeal-open">Ask for a review</button>`)}</div>
      </div></section>` : '')}
      <section class="section" aria-labelledby="tiers-h">
        <div class="section-head"><h2 id="tiers-h">Your tiers</h2><span class="label">Account ${ageDays} days old</span></div>
        <ul class="tiers">
          ${raw(tier(e.casual, false, 1, 'Casual', 'Character sheet, quests, habits, your guild\'s weekly objective', 'Today\'s guards: logs on the day, 300 sets a day, server clock, weekly caps'))}
          ${raw(tier(e.competitive, e.underReview, 2, 'Competitive', 'Region, Global and Guild boards, guild wars', `Account ${ELIGIBILITY.competitiveAccountDays}+ days, placed in Ranked, no review open`))}
          ${raw(tier(e.valuable, false, 3, 'Valuable', 'Season top 100, Olympian, any future real prize', `Account ${ELIGIBILITY.valuableAccountDays}+ days and an admin check of your log history. The reward waits until then.`))}
        </ul>
        ${raw(e.blockers.length && !e.underReview ? html`<p class="tiny muted" style="margin-top:8px">${e.blockers.join(' ')}</p>` : '')}
      </section>
    </div>
    <div>
      <section class="section" aria-labelledby="look-h">
        <div class="section-head"><h2 id="look-h">What raises a review</h2><span class="label">From logs only</span></div>
        <ul class="lines">${raw(Object.values(FLAG_REASONS).map((r) => html`<li>${r}</li>`).join(''))}</ul>
        <p class="tiny muted" style="margin-top:8px">If half or more of a guild's counted roster is under review in a week, that war is void and the other side wins.</p>
      </section>
      <section class="section" aria-labelledby="never-h">
        <div class="section-head"><h2 id="never-h">Never collected</h2></div>
        <div class="never"><span class="chip">Device fingerprints</span><span class="chip">GPS</span><span class="chip">ID documents</span><span class="chip">Lift videos</span><span class="chip">Bodyweight on boards</span></div>
        <p class="tiny muted" style="margin-top:8px">Your pace bar is built from age, sex and bodyweight. It stays private and never shows to anyone else.</p>
      </section>
      ${raw(api.prefs.viewAs !== 'review' ? html`<section class="section"><div class="note">${icon('sliders')}<span>To see the review flow, open Demo controls and pick View as: Under review.</span></div></section>` : '')}
    </div>
  </div>`;
}

export const actions = {
  'appeal-open': (el, api, ctx) => ctx.openSheet('Ask for a review', html`<form class="form" data-form="appeal" style="gap:16px" novalidate>
    <p class="small muted">An admin looks at your logs and answers within ${ELIGIBILITY.appealAnswerDays} days. You do not need to send anything else.</p>
    <fieldset class="field"><legend>What happened?</legend><div class="choice">${raw(Object.entries(APPEAL_REASONS).map(([k, l], i) => html`<label><input type="radio" name="reason" value="${k}" ${raw(i === 0 ? 'checked' : '')}><span>${l}</span></label>`).join(''))}</div></fieldset>
    <div class="field"><label for="ap-note">Anything to add <span class="muted">(optional)</span></label><textarea id="ap-note" name="note" maxlength="${APPEAL_NOTE_MAX + 20}"></textarea><span class="hint"><span>No links, photos or ID needed</span><span>Up to ${APPEAL_NOTE_MAX} characters</span></span><span class="err" id="ap-err" hidden></span></div>
    <button type="submit" class="btn btn-primary btn-block">Send to the admins</button></form>`),
};

export const forms = {
  appeal: async (form, api, ctx) => {
    const fd = new FormData(form);
    const note = String(fd.get('note') || '');
    if (note.trim().length > APPEAL_NOTE_MAX) {
      const err = form.querySelector('#ap-err');
      err.hidden = false;
      err.textContent = `Keep it under ${APPEAL_NOTE_MAX} characters. You have ${note.trim().length}.`;
      return;
    }
    ctx.closeSheet(true);
    await ctx.run('appeal', { reason: String(fd.get('reason')), note });
  },
};
