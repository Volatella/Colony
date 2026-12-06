// Panels for the late game: the calendar, the council of houses, wonders, the colony's tales
// of the Director, temple dedication and the epilogue.
import { BUILDINGS } from '../sim/defs.js';
import { describe, SWAY_COST } from '../sim/council.js';
import { WONDERS, INSPIRE_COST, wonderOptions, wondersUnlocked, lateGame } from '../sim/wonders.js';
import { upcoming, directorView, mythById, epilogue, DEDICATE_COST } from '../sim/lore.js';
import { TEMPERS, followers, rivalShrine, answerCost, STRIKE_COST } from '../sim/rival.js';
import { POWER_BY_ID } from '../sim/powers.js';
import { campedBands, bandMembers, INVITE_COST } from '../sim/nomads.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const when = (d) => (d === 0 ? 'today' : d === 1 ? 'tomorrow' : `in ${d} days`);

/** Colony-tab sections. */
export function lateColonyHtml(sim) {
  const { world } = sim;
  let html = '';
  // the calendar
  const days = upcoming(sim, 3);
  html += '<h4>Calendar</h4>';
  if (!lateGame(sim)) html += '<div class="small muted">Festivals and holy days are kept from the second year, once the colony has seen a full turn of the seasons.</div>';
  else html += days.map((d) => `<div class="list-row"><span class="nm">${d.kind === 'holy' ? '✟' : '♫'} ${esc(d.name)}</span><span class="small muted">${when(d.in)}</span></div>`).join('') || '<div class="small muted">Nothing to mark.</div>';
  // the council
  const C = sim.council;
  if (C?.seated || C?.decisions.length) {
    html += '<h4>Council of houses</h4>';
    if (C.seated) {
      html += '<div class="grid2 small">' + C.seats.map((s) => {
        const e = world.getPawn(s.elder);
        return `<div>House ${esc(s.house)}</div><div>${e ? `<span class="list-row" style="display:inline;padding:0" data-action="select-pawn" data-pawn="${e.id}">${esc(e.first)}</span>` : '—'}</div>`;
      }).join('') + '</div>';
    } else html += '<div class="small muted">Too few houses remain to fill the council.</div>';
    const prop = C.proposal;
    if (prop) {
      const voteIn = Math.max(0, 5 - sim.dayOfSeason);
      html += `<div class="proposal"><b>House ${esc(prop.house)}</b> proposes ${esc(describe(sim, prop))}. <span class="muted">The vote is ${when(voteIn)}.</span>
        <div class="row-btns"><button data-action="sway" data-dir="1" ${prop.sway === 1 ? 'disabled' : ''}>Sway for <span class="muted">${SWAY_COST}</span></button>
        <button data-action="sway" data-dir="-1" ${prop.sway === -1 ? 'disabled' : ''}>Sway against <span class="muted">${SWAY_COST}</span></button></div>
        ${prop.sway ? `<div class="small divine">You have leaned ${prop.sway > 0 ? 'for' : 'against'} it.</div>` : ''}</div>`;
    }
    for (const d of C.decisions.slice(-3).reverse()) html += `<div class="small ${d.passed ? 'pos' : 'muted'}">${d.passed ? '✓' : '✗'} ${esc(d.text)} (${esc(d.tally)})</div>`;
    for (const f of C.feuds) html += `<div class="small neg">House ${esc(f.a)} and House ${esc(f.b)} are at feud. A marriage between them would end it.</div>`;
  }
  // travellers
  for (const band of campedBands(sim)) {
    const m = bandMembers(sim, band);
    const mood = band.welcome >= 50 ? 'they seem ready to stay' : band.welcome >= 25 ? 'they are warming to the colony' : band.welcome >= 0 ? 'they watch the colony warily' : 'they are not happy here';
    html += `<h4>Travellers</h4><div class="list-row" data-action="select-pawn" data-pawn="${m[0]?.id ?? ''}"><span class="nm">⛺ ${esc(band.name)} (${m.length})</span><span class="small muted">${band.god === 'rival' && sim.rival ? `follow ${esc(sim.rival.name)}` : 'know the Director'}</span></div>
      <div class="small muted">Camped by the water for a few days; ${mood}. A full larder, a feast, a kind council or a sign from above may win them.</div>
      <button class="small" data-action="invite-band" ${band.invited || (sim.director.favor < INVITE_COST && !sim.director.unlimited) ? 'disabled' : ''}>Send their elders a dream <span class="muted">${INVITE_COST}</span></button>`;
  }
  // wonders
  const built = WONDERS.filter((w) => world.buildingsOf(w).length);
  if (wondersUnlocked(sim) || built.length) {
    html += '<h4>Wonders</h4>';
    for (const w of wonderOptions(sim)) {
      const done = world.buildingsOf(w).length > 0;
      const site = world.buildingsOf(w, false).find((b) => !b.built);
      const chosen = sim.lore.wonderChoice === w;
      const state = done ? '<span class="pos">stands</span>' : site ? `<span class="pos">rising (${Math.round((site.progress / BUILDINGS[w].work) * 100)}%)</span>` : chosen ? '<span class="divine">next to be raised</span>' : '';
      html += `<div class="list-row" data-tip="${esc(BUILDINGS[w].desc)}"><span class="nm">♖ ${esc(BUILDINGS[w].name)}</span>${state || `<button class="small" data-action="inspire" data-wonder="${w}" ${sim.director.favor < INSPIRE_COST && !sim.director.unlimited ? 'disabled' : ''}>Inspire <span class="muted">${INSPIRE_COST}</span></button>`}</div>`;
    }
  }
  // tales
  const myths = sim.lore?.myths ?? [];
  if (myths.length) {
    const told = myths.filter((m) => m.tellings > 0);
    html += `<h4>Tales of the Director (${myths.length})</h4>`;
    html += [...myths].sort((a, b) => b.tellings - a.tellings || b.id - a.id).slice(0, 5)
      .map((m) => `<div class="list-row" data-tip="${esc(m.text)}"><span class="nm">${m.kind === 'wrath' ? '☄' : m.kind === 'hero' ? '⚔' : m.kind === 'rival' ? '☾' : m.kind === 'triumph' ? '☀' : '✧'} ${esc(m.title)}</span><span class="small muted">${m.tellings ? `told ${m.tellings}×` : 'not yet told'}</span></div>`).join('');
    if (!told.length) html += `<div class="small muted">${lateGame(sim) ? 'Every few evenings someone tells a tale by the fire, once the deed is a season old.' : 'A deed must grow old before it becomes a tale: they are told by the fire from the second year.'}</div>`;
  }
  return html;
}

/** A settler's beliefs, for the inspector. */
export function pawnLoreHtml(sim, p) {
  if (p.kind !== 'human' || p.faction !== 'colony') return '';
  const view = directorView(p);
  const believed = (p.myths ?? []).map((id) => mythById(sim, id)).filter(Boolean);
  let html = `<div class="small">Sees the Director as <b>${view}</b>.</div>`;
  const R = sim.rival;
  if (R && !R.departed && !p.child) html += `<div class="small rival">${p.cultist ? `Follows ${esc(R.name)}` : `Hears ${esc(R.name)}`} (${Math.round(p.rivalFaith ?? 0)}).</div>`;
  if (believed.length) html += `<div class="small muted">Believes ${believed.slice(-3).map((m) => `“${esc(m.title)}”`).join(', ')}${believed.length > 3 ? ` and ${believed.length - 3} more` : ''}.</div>`;
  return html;
}

/** Dedication for a finished temple. */
export function templeHtml(sim, b) {
  const d = BUILDINGS[b.type];
  if (!b.built || !d.worship || b.type === 'shrine') return '';
  const myth = b.myth ? mythById(sim, b.myth) : null;
  let html = `<h4>Dedication</h4><div class="small">${myth ? `Dedicated to “${esc(myth.title)}” (worship ×${myth.kind === 'triumph' ? '1.3' : '1.15'}).` : 'Not dedicated to any tale.'}</div>`;
  const options = (sim.lore?.myths ?? []).filter((m) => m.kind !== 'hero' && m.kind !== 'rival' && m.id !== b.myth).slice(-4);
  for (const m of options) html += `<div class="list-row"><span class="nm small">${esc(m.title)}</span><button class="small" data-action="dedicate" data-building="${b.id}" data-myth="${m.id}">Dedicate <span class="muted">${DEDICATE_COST}</span></button></div>`;
  if (!options.length && !myth) html += '<div class="small muted">Act in the world, and the settlers will have tales to dedicate it to.</div>';
  return html;
}

/** The rival god, for the Goals panel. */
export function rivalHtml(sim) {
  const R = sim.rival;
  if (!R) return '';
  const name = esc(R.name[0].toUpperCase() + R.name.slice(1));
  if (R.departed) return `<h4>The other god</h4><div class="small pos">${name} has left. There is one god here now.</div>`;
  const n = followers(sim).length;
  const adults = sim.world.colonists().filter((p) => !p.child).length;
  const shrine = rivalShrine(sim);
  let html = `<h4>☾ ${name}</h4><div class="small muted">${esc(TEMPERS[R.temper].name)}. ${esc(TEMPERS[R.temper].desc)}</div>`;
  html += `<div class="grid2 small"><div>Its Favor</div><div>${Math.round(R.favor)}</div><div>Followers</div><div class="${n * 2 > adults ? 'neg' : ''}">${n} of ${adults}</div>
    <div>Its shrine</div><div>${shrine ? (shrine.built ? 'stands' : 'rising') : 'none'}</div><div>Acts answered</div><div>${R.answered} of ${R.acts}</div></div>`;
  if (R.answer && sim.tick <= R.answer.until) {
    const mins = R.answer.until - sim.tick;
    html += `<div class="proposal rival">It has sent ${esc(POWER_BY_ID[R.answer.act].name)}. <span class="muted">${Math.ceil(mins / 60)}h left to answer.</span>
      <div class="row-btns"><button data-action="answer-rival" ${sim.director.favor < answerCost(sim) ? 'disabled' : ''}>Answer with ${esc(POWER_BY_ID[R.answer.power].name)} <span class="muted">${answerCost(sim)}</span></button></div></div>`;
  }
  if (shrine) html += `<button class="small" data-action="strike-shrine" ${sim.director.favor < STRIKE_COST && !sim.director.unlimited ? 'disabled' : ''}>Strike its shrine <span class="muted">${STRIKE_COST}</span></button>`;
  if (R.majoritySince != null) html += `<div class="small neg">Most of the colony has followed it for ${Math.floor((sim.tick - R.majoritySince) / 1440)} days.</div>`;
  else if (!n && !shrine) html += `<div class="small muted">Without followers or a shrine it weakens, and in time it will leave.</div>`;
  return html;
}

/** The rival's shrine, in the building inspector. */
export function rivalShrineHtml(sim, b) {
  if (b.type !== 'rivalshrine' || !sim.rival) return '';
  return `<div class="small rival">Raised to ${esc(sim.rival.name)}. While it stands, the other god grows stronger.</div>
    <button class="small" data-action="strike-shrine" ${sim.director.favor < STRIKE_COST && !sim.director.unlimited ? 'disabled' : ''}>Strike it down <span class="muted">${STRIKE_COST}</span></button>`;
}

/** The epilogue as a dialog. */
export function epilogueHtml(sim) {
  const e = epilogue(sim);
  return `<div class="dialog epilogue"><h1>${esc(e.title)}</h1><div class="tag">${esc(e.subtitle)} · ${esc(e.date)}</div>
    ${e.lines.map((l) => `<p>${esc(l)}</p>`).join('')}
    <div class="grid2 small">${e.parts.map((x) => `<div>${esc(x.label)} (${x.value})</div><div>${x.points}</div>`).join('')}<div><b>Score</b></div><div><b>${e.score}</b></div></div>
    <div class="row"><div><button class="go" data-action="export-history">Export the chronicle</button></div><div><button class="go" data-action="epilogue-close">Watch on</button></div></div></div>`;
}
