/* The profile header as others would see it, wearing the equipped cosmetics.
   Used on Your profile and live on Customise. Cosmetic only: nothing here is scored. */

import { esc } from '../ui.js';
import { ME } from '../../data/people.js';
import { RANK_NAMES } from '../../data/catalogue.js';
import { RANK_IMG } from '../subjects.js';
import { allUnlocks, shelfHtml, nameplateColour } from './common.js';

/* Only what is unlocked is shown, even if storage says otherwise. */
export function effectiveLoadout(app) {
  const { engine, loadout } = app.store.get();
  const u = allUnlocks(engine, app.ctx);
  const has = (list, id) => list.some((x) => x.id === id);
  return {
    frame: has(u.frames, loadout.frame) ? loadout.frame : null,
    title: has(u.titles, loadout.title) ? u.titles.find((t) => t.id === loadout.title).name : null,
    banner: has(u.banners, loadout.banner) ? loadout.banner : null,
    plate: has(u.nameplates, loadout.plate) ? loadout.plate : null
  };
}

function statsHtml() {
  const row = (s) => '<li><span>' + esc(s.key) + '</span><i style="--v:' + s.value + '%"></i><b class="num">' + s.value + '</b></li>';
  const body = ME.character.stats.filter((s) => s.domain === 'body').map(row).join('');
  const life = ME.character.stats.filter((s) => s.domain === 'life').map(row).join('');
  return '<div class="pv-stats"><div><p class="eyebrow is-muted">Body</p><ul>' + body + '</ul></div><div><p class="eyebrow is-muted">Life</p><ul>' + life + '</ul></div></div>' +
    '<p class="pv-note">Level ' + ME.character.level + '. Stats come from Progression and are shown read-only. Cards never change them.</p>';
}

export function profilePreview(app, opts) {
  const o = opts || {};
  const l = effectiveLoadout(app);
  const plate = nameplateColour(l.plate);
  const banner = l.banner ? '<div class="pv-banner is-' + esc(l.banner) + '"><span>' + esc(l.banner.replace('banner-', '').replace('-', ' ')) + '</span></div>' : '<div class="pv-banner is-none"></div>';
  return '<section class="pv" aria-label="Profile preview">' + banner +
    '<div class="pv-id"><span class="pv-av frame-' + esc(l.frame || 'none') + '"><span class="face-btn" aria-hidden="true"></span></span>' +
    '<div class="pv-who"><b class="pv-name" style="' + (plate ? 'color:' + plate : '') + '">' + esc(ME.name) + '</b>' +
    '<span class="pv-title">' + esc(l.title || 'No title') + '</span>' +
    '<span class="pv-rank"><img src="' + RANK_IMG(ME.rank + '-sm') + '" alt="" width="20" height="20"> ' + esc(RANK_NAMES[ME.rank]) + ' · ' + esc(ME.handle) + '</span></div></div>' +
    '<p class="eyebrow is-muted pv-shelf-label">Shelf</p>' + shelfHtml(app, o.shelfWidth || 96) +
    (o.stats ? statsHtml() : '') + '</section>';
}
