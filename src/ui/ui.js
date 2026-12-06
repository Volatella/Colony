// DOM user interface: top bar, power palette, inspector, colony overview, chronicle, dialogs.
import { POWERS, CATEGORIES, POWER_BY_ID, usePower, powerCost, directorTitle } from '../sim/powers.js';
import { STORYTELLERS } from '../sim/storyteller.js';
import { TRAITS, SKILLS, BUILDINGS, ITEMS, TERRAIN, P, SEASONS, CROPS, BIOMES, ARTIFACTS, SPECIES } from '../sim/defs.js';
import { WEATHER, CONDITIONS } from '../sim/environment.js';
import { describeHealth } from '../sim/pawn.js';
import { CROP_IDS } from '../sim/world.js';
import { COMMANDMENTS, COMMANDMENT_COST, issueCommandment, leaderOf, backstoryOf, isRestDay } from '../sim/society.js';
import { statusOf, STATUS_LABEL, attitudeColor, factionById } from '../sim/factions.js';
import { TECHS, ERAS, TECH_BY_ID, eraOf, available, setFocus, ERA_GATE } from '../sim/tech.js';
import { listSaves, saveToSlot, loadFromSlot, deleteSlot, getSettings, setSettings, getAchievements, setAchievements, getMaps } from './storage.js';
import { HELP_HTML } from './tutorial.js';
import {
  enabledMods, choicesWith, modsBody, bindMods, scenariosBody, bindScenarios, optionsFromCode, exportSave, importSave, encodeWorld, sameMods,
} from './menus.js';
import { lateColonyHtml, pawnLoreHtml, templeHtml, epilogueHtml, rivalHtml, rivalShrineHtml } from './lateui.js';
import { answerRival, strikeShrine, answerCost, TEMPERS } from '../sim/rival.js';
import { mapsBody, bindMaps } from './mapeditor.js';
import { inviteBand } from '../sim/nomads.js';
import { ringStatus } from '../sim/walls.js';
import { CRAFTS } from '../sim/crafts.js';
import { frontNews } from '../sim/fronts.js';
import { swayCouncil } from '../sim/council.js';
import { inspireWonder } from '../sim/wonders.js';
import { dedicateTemple } from '../sim/lore.js';
import { personOf, houses, childrenOf, historyText, summarizeYear } from '../sim/legacy.js';
import { lockReason, tierOf, domainLevel, DOMAIN_XP, ROMAN, SCENARIOS, goalProgress, FAITH_MILESTONES, avgFaith, ACHIEVEMENTS, newAchievements, bestTemple } from '../sim/director.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const $ = (sel) => document.querySelector(sel);

const PAWN_ACTIONS = ['bless', 'vision', 'cupid', 'discord', 'madness', 'plague', 'smite'];

export class UI {
  constructor(game) {
    this.game = game;
    this.tab = 'inspect';
    this.logFilter = 'all';
    this.lastInspect = '';
    this.settings = getSettings();
    this.cardQueue = [];
    this.bind();
  }

  get sim() {
    return this.game.sim;
  }
  get renderer() {
    return this.game.renderer;
  }

  bind() {
    document.querySelectorAll('#speed button').forEach((b) => b.addEventListener('click', () => this.game.setSpeed(+b.dataset.speed)));
    document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => this.setTab(b.dataset.tab)));
    $('#menu-btn').addEventListener('click', () => this.showMenu());
    $('#help-btn')?.addEventListener('click', () => this.toggleHelp());
    $('#mute-btn')?.addEventListener('click', () => this.toggleMute());
    // delegated clicks
    document.body.addEventListener('click', (e) => {
      const el = e.target.closest('[data-action]');
      if (!el) return;
      const a = el.dataset.action;
      if (a === 'power') this.armPower(el.dataset.id);
      else if (a === 'tech-focus') {
        const err = setFocus(this.sim, el.dataset.id || null);
        if (err) this.flashHint(err);
        this.renderTech(true);
      } else if (a === 'commandment') {
        const id = el.dataset.id || null;
        const err = issueCommandment(this.sim, id);
        if (err) this.flashHint(err);
        this.updateCommandments();
        this.update(true);
      }
      else if (a === 'cast-on') this.castOn(el.dataset.id, +el.dataset.pawn);
      else if (a === 'select-pawn') {
        this.select({ pawn: +el.dataset.pawn });
        this.game.centerOn(+el.dataset.pawn);
      } else if (a === 'filter') {
        this.logFilter = el.dataset.f;
        this.renderChronicle(true);
      } else if (a === 'follow') {
        this.game.follow = this.game.follow ? null : +el.dataset.pawn;
      } else if (a === 'card-go') {
        const id = +el.dataset.pawn;
        this.closeCard();
        if (id) {
          this.select({ pawn: id });
          this.game.centerOn(id);
        }
      } else if (a === 'card-close') this.closeCard();
      else if (a === 'menu-tab') this.showMenuTab(el.dataset.tab);
      else if (a === 'help-close') this.toggleHelp(false);
      else if (a === 'export-history') this.exportHistory();
      else if (a === 'sway' || a === 'inspire' || a === 'dedicate') {
        const err = a === 'sway' ? swayCouncil(this.sim, +el.dataset.dir)
          : a === 'inspire' ? inspireWonder(this.sim, el.dataset.wonder)
            : dedicateTemple(this.sim, +el.dataset.building, +el.dataset.myth);
        if (err) this.flashHint(err);
        this.lastInspect = '';
        this.update(true);
      } else if (a === 'invite-band') {
        const err = inviteBand(this.sim);
        if (err) this.flashHint(err);
        this.lastInspect = '';
        this.update(true);
      } else if (a === 'answer-rival' || a === 'strike-shrine') {
        const err = a === 'answer-rival' ? answerRival(this.sim) : strikeShrine(this.sim);
        if (err) this.flashHint(err);
        if (a === 'answer-rival' && !err) this.closeCard();
        this.lastInspect = '';
        this._goalsKey = '';
        this.update(true);
      } else if (a === 'epilogue') this.showEpilogue();
      else if (a === 'epilogue-close') {
        $('#help').hidden = true;
        if (this.epilogueResume) this.game.setSpeed(this.epilogueResume);
        this.epilogueResume = 0;
      }
      else if (a === 'slot-save') {
        try {
          saveToSlot(el.dataset.slot, this.sim);
          this.flashHint('Saved.');
        } catch (err) {
          this.flashHint('Could not save: ' + err.message);
        }
        this.showMenuTab('saves');
      } else if (a === 'slot-load') {
        const data = loadFromSlot(el.dataset.slot);
        if (data) {
          try {
            this.game.loadGame(data);
            $('#modal').hidden = true;
            this.noteSaveMods(this.sim.options.mods);
          } catch (err) {
            this.flashHint('Could not load: ' + err.message);
          }
        }
      } else if (a === 'slot-delete') {
        deleteSlot(el.dataset.slot);
        this.showMenuTab('saves');
      }
    });
    // tooltips
    document.body.addEventListener('mouseover', (e) => {
      const el = e.target.closest('[data-tip]');
      const tip = $('#tooltip');
      if (!el) {
        tip.hidden = true;
        return;
      }
      tip.innerHTML = el.dataset.tip;
      tip.hidden = false;
      const r = el.getBoundingClientRect();
      tip.style.left = Math.min(window.innerWidth - 270, r.right + 8) + 'px';
      tip.style.top = Math.max(4, r.top) + 'px';
    });
  }

  attach(sim) {
    sim.onLog((e) => {
      this.toast(e);
      this.game.audio?.onLog(e);
      this.tutorial?.onLog(e);
    });
    this.buildPowers();
    this.renderChronicle(true);
    this.select(null);
  }

  setTab(t) {
    this.tab = t;
    document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === t));
    document.querySelectorAll('.tab').forEach((s) => s.classList.toggle('active', s.id === 'tab-' + t));
    this.update(true);
  }

  // ------------------------------------------------------------ powers
  buildPowers() {
    const el = $('#powers');
    let html = '';
    for (const c of CATEGORIES) {
      html += `<div class="cat ${c.id}"><h3 title="${esc(c.desc)}">${esc(c.name)} <span class="lvl" data-domain="${c.id}"></span></h3>`;
      for (const p of POWERS.filter((x) => x.cat === c.id)) {
        const tgt = { none: 'Takes effect at once.', tile: 'Click a location.', area: 'Click an area.', pawn: 'Click a creature.' }[p.target];
        html += `<button class="power" data-action="power" data-id="${p.id}" data-tip="<b>${esc(p.name)}</b><br>${esc(p.desc)}<br><span class='muted'>${tgt}</span>">
          <span class="icon">${p.icon}</span><span class="name">${esc(p.name)}</span><span class="cost" data-cost="${p.id}"></span></button>`;
      }
      html += '</div>';
    }
    html += `<div class="cat law"><h3 title="A standing law spoken into every settler's dreams. Costs ${COMMANDMENT_COST} Favor to issue, change or lift.">Commandments</h3>`;
    for (const c of COMMANDMENTS) {
      html += `<button class="power cmd" data-action="commandment" data-id="${c.id}" data-tip="<b>${esc(c.name)}</b><br>${esc(c.desc)}<br><span class='muted'>${COMMANDMENT_COST} Favor · one commandment stands at a time</span>">
        <span class="icon">${c.icon}</span><span class="name">${esc(c.name)}</span></button>`;
    }
    html += `<button class="power cmd" data-action="commandment" data-id="" id="cmd-lift" data-tip="Lift the standing commandment."><span class="icon">✕</span><span class="name">Lift commandment</span></button></div>`;
    html += `<div class="storyteller"><h4>Storyteller</h4>
      <select id="storyteller-select">${Object.entries(STORYTELLERS).map(([k, v]) => `<option value="${k}">${esc(v.name)}</option>`).join('')}</select>
      <div class="small muted" id="storyteller-desc"></div></div>`;
    el.innerHTML = html;
    const sel = $('#storyteller-select');
    sel.value = this.sim.storyteller.mode;
    $('#storyteller-desc').textContent = STORYTELLERS[sel.value].desc;
    this.updateCommandments();
    sel.addEventListener('change', () => {
      this.sim.storyteller.mode = sel.value;
      $('#storyteller-desc').textContent = STORYTELLERS[sel.value].desc;
    });
  }

  updateCommandments() {
    const cur = this.sim.society?.commandment?.id ?? null;
    document.querySelectorAll('.cmd').forEach((b) => {
      const id = b.dataset.id || null;
      b.classList.toggle('armed', !!id && id === cur);
      b.style.display = !id && !cur ? 'none' : '';
    });
  }

  armPower(id) {
    const power = POWER_BY_ID[id];
    const r = this.renderer;
    if (r.targeting?.power.id === id) return this.disarm();
    const locked = lockReason(this.sim, power);
    if (locked) {
      this.flashHint(locked);
      return;
    }
    if (this.sim.director.favor < powerCost(this.sim, power)) {
      this.flashHint('Not enough Favor. Faith and fear replenish it over time.');
      return;
    }
    if (power.target === 'none') {
      const err = usePower(this.sim, id, {});
      if (err) this.flashHint(err);
      else this.game.audio?.power(power);
      this.update(true);
      return;
    }
    r.targeting = { power };
    $('#view').classList.add('targeting');
    document.querySelectorAll('.power:not(.cmd)').forEach((b) => b.classList.toggle('armed', b.dataset.id === id));
    this.showHint(`${power.icon} ${power.name}: ${power.target === 'pawn' ? 'click a creature' : 'click the map'} · Esc to cancel`);
  }

  disarm() {
    this.renderer.targeting = null;
    $('#view').classList.remove('targeting');
    document.querySelectorAll('.power:not(.cmd)').forEach((b) => b.classList.remove('armed'));
    this.hideHint();
  }

  /** Called when the map is clicked while a power is armed. */
  applyTargeted(pick) {
    const { power } = this.renderer.targeting;
    let target = {};
    if (power.target === 'pawn') {
      if (!pick?.pawn) return this.flashHint('Click on a creature.');
      target.pawn = pick.pawn;
    } else {
      if (pick?.tile == null) {
        if (pick?.pawn) {
          const p = this.sim.world.getPawn(pick.pawn);
          target.tile = this.sim.world.idx(p.x, p.y);
        } else return;
      } else target.tile = pick.tile;
    }
    const err = usePower(this.sim, power.id, target);
    if (err) {
      this.flashHint(err);
      return;
    }
    this.game.audio?.power(power);
    if (!this.game.shiftHeld) this.disarm();
    this.update(true);
  }

  castOn(id, pawnId) {
    const err = usePower(this.sim, id, { pawn: pawnId });
    if (err) this.flashHint(err);
    else this.game.audio?.power(POWER_BY_ID[id]);
    this.update(true);
  }

  showHint(text) {
    const h = $('#hint');
    h.textContent = text;
    h.style.display = 'block';
    clearTimeout(this.hintTimer);
  }
  hideHint() {
    $('#hint').style.display = 'none';
  }
  flashHint(text) {
    this.showHint(text);
    this.hintTimer = setTimeout(() => {
      if (this.renderer.targeting) this.armPowerHint();
      else this.hideHint();
    }, 2200);
  }
  armPowerHint() {
    const p = this.renderer.targeting?.power;
    if (p) this.showHint(`${p.icon} ${p.name}: ${p.target === 'pawn' ? 'click a creature' : 'click the map'} · Esc to cancel`);
  }

  // ------------------------------------------------------------ selection
  select(sel) {
    this.renderer.selected = sel;
    this.lastInspect = '';
    if (sel) this.setTab('inspect');
    else this.update(true);
  }

  // ------------------------------------------------------------ periodic update
  update(force = false) {
    const sim = this.sim;
    this.updateTopbar();
    this.renderSettlerBar();
    if (this.tab === 'inspect') this.renderInspector(force);
    if (this.tab === 'colony') this.renderColony();
    if (this.tab === 'world') this.renderWorld();
    if (this.tab === 'tech') this.renderTech();
    if (this.tab === 'goals') this.renderGoals();
    this.checkAchievements();
    // the tale is told once, when the scenario is won or after ten years
    const ep = sim.lore?.epilogue;
    if (ep && this.epilogueSeen !== `${sim.seed}:${ep.tick}`) {
      this.epilogueSeen = `${sim.seed}:${ep.tick}`;
      if (sim.tick - ep.tick < 1440) this.showEpilogue();
    }
    if (this.tab === 'chronicle') this.renderChronicle(force);
    const banner = $('#banner');
    if (sim.extinct) {
      banner.hidden = false;
      banner.innerHTML = `<h2>${esc(sim.colonyName)} has fallen</h2><div class="muted">No settler remains. Guide a Lost Soul here, raise the dead — or begin anew from the menu.</div>`;
    } else banner.hidden = true;
  }

  updateTopbar() {
    if (this.sim.society?.commandment?.id !== this._cmdShown) {
      this._cmdShown = this.sim.society?.commandment?.id;
      this.updateCommandments();
    }
    const sim = this.sim;
    $('#colony-name').textContent = sim.colonyName;
    $('#clock').textContent = sim.dateString();
    const w = WEATHER[sim.env.weather];
    const near = frontNews(sim);
    $('#weather').textContent = `${w.name} · ${Math.round(sim.env.temperature)}°C${near ? ` · ${near}` : ''}`;
    $('#conditions').innerHTML = sim.env.conditions.map((c) => `<span class="chip" data-tip="${esc(CONDITIONS[c.type].desc)}">${esc(CONDITIONS[c.type].name)}</span>`).join('');
    const d = sim.director;
    $('#favor .fill').style.width = `${d.unlimited ? 100 : (100 * d.favor) / d.maxFavor}%`;
    $('#favor .val').textContent = d.unlimited ? '∞ unlimited' : `${Math.floor(d.favor)}/${d.maxFavor} (+${(d.regen ?? 0).toFixed(1)}/h)`;
    $('#director-title').textContent = directorTitle(sim);
    document.querySelectorAll('.lvl[data-domain]').forEach((el) => {
      el.textContent = d.unlimited ? '' : ROMAN[domainLevel(sim, el.dataset.domain)];
    });
    document.querySelectorAll('#speed button').forEach((b) => b.classList.toggle('active', +b.dataset.speed === this.game.speed));
    const paused = this.game.speed === 0 && $('#modal').hidden;
    $('#paused').hidden = !paused;
    const mute = $('#mute-btn');
    if (mute) {
      mute.textContent = this.settings.sound ? '🔊' : '🔇';
      mute.title = this.settings.sound ? 'Mute (M)' : 'Unmute (M)';
    }
    document.querySelectorAll('.power:not(.cmd)').forEach((b) => {
      const p = POWER_BY_ID[b.dataset.id];
      const cost = powerCost(sim, p);
      const locked = lockReason(sim, p);
      b.disabled = d.favor < cost || !!locked;
      b.classList.toggle('locked', !!locked);
      const c = b.querySelector('.cost');
      c.textContent = locked ? '🔒' : d.unlimited ? '' : cost;
      if (locked !== b._lock) {
        b._lock = locked;
        b.dataset.tip = `<b>${esc(p.name)}</b><br>${esc(p.desc)}<br><span class='muted'>${locked ? esc(locked) : { none: 'Takes effect at once.', tile: 'Click a location.', area: 'Click an area.', pawn: 'Click a creature.' }[p.target]}</span>`;
      }
    });
  }

  meter(label, v, color, num) {
    const pct = Math.max(0, Math.min(1, v)) * 100;
    return `<div class="meter"><span class="lbl">${label}</span><div class="track"><div style="width:${pct}%;background:${color}"></div></div><span class="num">${num ?? Math.round(pct)}</span></div>`;
  }

  renderInspector(force) {
    const sim = this.sim;
    const sel = this.renderer.selected;
    let html = '';
    if (!sel) {
      html = `<h2>The Director</h2><div class="sub">${esc(directorTitle(sim))}</div>
        <p class="muted">You watch over <b>${esc(sim.colonyName)}</b>. The settlers live by their own will — they farm, build, love, quarrel and pray. You cannot command them. You can only shape their world.</p>
        <p class="muted">Click a settler, animal, building or patch of land to inspect it. Use the powers on the left to bless or ruin.</p>
        <h4>Controls</h4>
        <div class="small muted">Drag or WASD to pan · Wheel to zoom · Space to pause · 1–4 speed · Esc cancel · Shift+click to cast repeatedly · F follow selected</div>`;
    } else if (sel.pawn) html = this.inspectPawn(sel.pawn);
    else if (sel.building) html = this.inspectBuilding(sel.building, sel.tile);
    else if (sel.tile != null) html = this.inspectTile(sel.tile);
    if (force || html !== this.lastInspect) {
      $('#tab-inspect').innerHTML = html;
      this.lastInspect = html;
    }
  }

  inspectPawn(id) {
    const sim = this.sim;
    const p = sim.world.getPawn(id);
    if (!p) return '<p class="muted">Gone.</p>';
    if (p.kind === 'animal') {
      let tame = '';
      if (p.tamed) {
        const by = p.tamedBy ? sim.world.getPawn(p.tamedBy) : null;
        const role = p.species === 'wolf' ? 'Guard dog: fights raiders, manhunters and wild wolves near the colony.' :
          p.species === 'goat' ? `Gives milk each day it is fed${p.produce ? ` (${p.produce} waiting to be milked)` : ''}.` : 'Lays eggs in the pen each day it is fed.';
        tame = `<div class="small"><span class="pos">Tame</span>${by ? ` · tamed by ${esc(by.first)}` : ''}${p.fed === false ? ' · <span class="neg">hungry, gives nothing</span>' : ''}</div><div class="small muted">${role}</div>`;
      } else if (SPECIES[p.species]?.tamable) tame = '<div class="small muted">Wild. A settler with a way with animals could tame it.</div>';
      return `<h2>${esc(p.name)}</h2><div class="sub">${p.manhunter ? '<span class="neg">Manhunting</span> · ' : ''}${p.dead ? 'Dead' : esc(p.job?.label ?? 'Resting')}</div>
        ${tame}
        ${this.meter('Health', p.hp / p.maxHp, '#6c4', Math.round(p.hp))}
        ${this.meter('Hunger', p.needs.food, '#e0a040')}
        <div class="actions">${['smite', 'bless'].map((a) => this.actionBtn(a, p)).join('')}</div>`;
    }
    const ally = p.faction === 'allies' ? factionById(sim, p.allyOf) : null;
    const facLabel = p.faction === 'raiders' ? `<span class="neg">${p.raidLeader ? 'Warlord' : 'Raider'}</span>` : p.faction === 'traders' ? 'Merchant' : p.faction === 'nomads' ? `Traveller of ${esc(this.sim.nomads?.bands.find((b) => b.id === p.band)?.name ?? 'the road')}` : p.faction === 'gone' ? 'Deserter'
      : p.faction === 'prisoner' ? '<span style="color:#ffc890">Prisoner</span>' : p.faction === 'released' ? 'Released captive' : ally ? `<span style="color:${ally.color}">Ally from ${esc(ally.name)}</span>` : 'Settler';
    const ageLabel = p.child ? `child, ${Math.floor(p.age)}` : `${Math.floor(p.age)}`;
    const leader = leaderOf(sim) === p;
    let html = `<h2>${esc(p.name)} ${p.prophet ? '<span title="Prophet">☼</span>' : ''}${leader ? ' <span title="Leader of the colony" class="badge lead">♛ Leader</span>' : ''}${p.cultist ? ` <span class="badge cult" title="${esc(sim.society.cultName ?? 'the cult')}">⛧ Cultist</span>` : ''}</h2>
      <div class="sub">${facLabel} · ${p.gender === 'f' ? 'Female' : 'Male'}, ${ageLabel} · ${esc(describeHealth(p))}</div>`;
    if (p.dead) return html + `<p class="muted">Died of ${esc(p.deathCause)} on ${esc(sim.dateString(p.deathTick))}.</p><p class="muted small">Use Resurrection on their body or grave to bring them back.</p>`;
    html += `<div><b>${p.mental ? `<span class="neg">${esc(p.job?.label ?? 'Mental break')}</span>` : esc(p.job?.label ?? 'Idle')}</b>${p.carry ? ` <span class="muted">(carrying ${p.carry.qty} ${esc(ITEMS[p.carry.type].name.toLowerCase())})</span>` : ''}</div>`;
    html += `<div class="traits">${p.traits.map((t) => `<span class="trait" data-tip="${esc(TRAITS[t].desc)}">${esc(TRAITS[t].name)}</span>`).join('')}
      ${p.gear.tool ? '<span class="trait" data-tip="Works 30% faster">Tools</span>' : ''}${p.gear.weapon ? '<span class="trait" data-tip="Deals far more damage in a fight">Spear</span>' : ''}${p.gear.bow ? '<span class="trait" data-tip="Shoots at range">Bow</span>' : ''}${p.gear.coat ? '<span class="trait" data-tip="Keeps out the cold (+14°)">Parka</span>' : ''}${p.gear.clothes ? '<span class="trait" data-tip="Fine woven clothes: +4 mood, a little warmth">Fine clothes</span>' : ''}</div>`;
    if (p.prisoner) {
      const from = factionById(sim, p.prisoner.from);
      html += `<h4>Captivity</h4>${this.meter('Resistance', Math.min(1, p.prisoner.resistance / 100), '#ffc890', Math.max(0, Math.round(p.prisoner.resistance)))}
        <div class="small muted">Held ${((sim.tick - p.prisoner.since) / 1440).toFixed(1)} days${from ? ` · from ${esc(from.name)}` : ''}. Wardens wear down resistance; at zero they join.</div>
        <div class="actions">${this.actionBtn('turncoat', p)}</div>`;
    } else if (p.faction === 'raiders' && !p.dead) {
      html += `<div class="actions">${['turncoat', 'smite'].map((a) => this.actionBtn(a, p)).join('')}</div>`;
    }
    const bs = backstoryOf(p);
    if (bs && !p.dead) {
      html += `<div class="small backstory">${[bs.childhood, bs.adulthood].filter(Boolean).map((s) => `<span class="trait" data-tip="${esc(s.desc)}">${esc(s.name)}</span>`).join(' ')}</div>`;
    }
    if (p.faction === 'colony') {
      html += `<div class="actions">${PAWN_ACTIONS.map((a) => this.actionBtn(a, p)).join('')}<button data-action="follow" data-pawn="${p.id}">${this.game.follow === p.id ? 'Unfollow' : 'Follow'}</button></div>`;
      html += '<h4>Mood</h4>' + this.meter('Mood', p.mood / 100, p.mood < 25 ? '#e05a4a' : p.mood < 45 ? '#e0b040' : '#6cc070', Math.round(p.mood));
      html += '<div class="thoughts">' + (p.moodParts ?? []).map((t) => `<div><span>${esc(t.label)}</span><span class="${t.v >= 0 ? 'pos' : 'neg'}">${t.v > 0 ? '+' : ''}${t.v}</span></div>`).join('') + '</div>';
      html += '<h4>Needs</h4>' + this.meter('Food', p.needs.food, '#e0a040') + this.meter('Rest', p.needs.rest, '#70a0e0') +
        this.meter('Recreation', p.needs.joy, '#c080e0') + this.meter('Comfort', p.needs.warmth, '#e07050');
      html += '<h4>Spirit</h4>' + this.meter('Faith', p.faith / 100, '#f3d98b') + this.meter('Fear', p.fear / 100, '#a05050');
    } else {
      html += `<div class="actions">${['smite', 'madness', 'bless'].map((a) => this.actionBtn(a, p)).join('')}</div>`;
    }
    html += '<h4>Health</h4>' + this.meter('Health', p.hp / p.maxHp, p.hp > 50 ? '#6c4' : '#e43', Math.round(p.hp));
    if (p.bleeding > 0.05) html += `<div class="neg small">Bleeding (${p.bleeding.toFixed(1)}/h)</div>`;
    if (p.disease) html += this.meter(esc(p.disease.name), p.disease.sev, '#9fe070') + this.meter('Immunity', p.disease.immunity, '#70c0e0');
    if (p.pregnant) html += '<div class="pos small">Expecting a child</div>';
    if (p.injuries.length) html += `<div class="small muted">${p.injuries.length} wound${p.injuries.length > 1 ? 's' : ''}${p.injuries.every((i) => i.tended) ? ' (tended)' : ''}</div>`;
    if (p.faction === 'colony') {
      html += '<h4>Skills</h4><div class="grid2">' + SKILLS.map((s) => `<div>${s[0].toUpperCase() + s.slice(1)}</div><div>${'▮'.repeat(Math.round(p.skills[s] / 2))}<span class="muted"> ${Math.floor(p.skills[s])}</span></div>`).join('') + '</div>';
      const hands = Object.entries(p.handled ?? {}).filter(([, n]) => n >= 10).sort((a, b) => b[1] - a[1]).slice(0, 3);
      if (hands.length) html += `<div class="small muted">Their hands know ${hands.map(([k, n]) => (k === 'tend' ? `${n} wounds tended` : `${n} ${ITEMS[k]?.name.toLowerCase() ?? k}`)).join(', ')}.</div>`;
      const rels = Object.entries(p.opinions).map(([id, v]) => ({ o: sim.world.getPawn(+id), v })).filter((r) => r.o && !r.o.dead && r.o.faction === 'colony' && Math.abs(r.v) >= 8)
        .sort((a, b) => Math.abs(b.v) - Math.abs(a.v)).slice(0, 7);
      html += '<h4>Relationships</h4>';
      if (!rels.length) html += '<div class="muted small">No strong feelings yet.</div>';
      for (const { o, v } of rels) {
        let tag = v > 60 ? 'Close friend' : v > 25 ? 'Friend' : v < -50 ? 'Rival' : v < -20 ? 'Dislikes' : v > 0 ? 'Acquaintance' : 'Cool';
        if (p.partner === o.id) tag = p.spouse ? 'Spouse' : 'Lover';
        if (p.parents.includes(o.id)) tag = 'Parent';
        if (o.parents.includes(p.id)) tag = 'Child';
        html += `<div class="list-row" data-action="select-pawn" data-pawn="${o.id}"><span class="nm">${esc(o.first)} <span class="muted small">${tag}</span></span><span class="${v >= 0 ? 'pos' : 'neg'}">${Math.round(v)}</span></div>`;
      }
      html += this.familyHtml(p);
      html += pawnLoreHtml(this.sim, p);
    }
    return html;
  }

  /** House, generation, deeds, kin (living and dead) and heirloom. */
  familyHtml(p) {
    const sim = this.sim;
    const r = personOf(sim, p.id);
    if (!r) return '';
    const house = houses(sim).find((h) => h.name === p.last);
    let html = `<h4>Family</h4><div class="small">House <b>${esc(p.last)}</b>${house ? ` · renown ${house.renown} · ${house.members} ${house.members === 1 ? 'member' : 'members'}` : ''} · ${['', 'first', 'second', 'third', 'fourth', 'fifth'][r.gen] ?? r.gen + 'th'} generation</div>`;
    if (p.heirloom) html += `<div class="small pos">Carries ${esc(p.heirloom.name)}, an heirloom of the colony.</div>`;
    const kin = [];
    for (const id of r.parents) {
      const q = personOf(sim, id);
      if (q) kin.push({ id, name: `${q.first} ${q.last}`, tag: 'parent', dead: q.died != null, gone: q.left });
    }
    for (const q of childrenOf(sim, p.id)) kin.push({ id: q.id, name: `${q.first} ${q.last}`, tag: 'child', dead: q.died != null, gone: q.left });
    for (const k of kin) {
      const status = k.dead ? ' <span class="muted">(dead)</span>' : k.gone ? ` <span class="muted">(left for ${esc(k.gone.to)})</span>` : '';
      html += `<div class="list-row" ${!k.dead && !k.gone ? `data-action="select-pawn" data-pawn="${k.id}"` : ''}><span class="nm">${esc(k.name)}${status}</span><span class="small muted">${k.tag}</span></div>`;
    }
    if (r.deeds.length) html += `<div class="small muted">Deeds: ${r.deeds.map((d) => esc(d.text)).join(' · ')} (renown ${r.renown})</div>`;
    return html;
  }

  actionBtn(id, p) {
    const power = POWER_BY_ID[id];
    const cost = powerCost(this.sim, power);
    return `<button class="${power.cat}" data-action="cast-on" data-id="${id}" data-pawn="${p.id}" ${this.sim.director.favor < cost ? 'disabled' : ''} data-tip="${esc(power.desc)}">${power.icon} ${esc(power.name)}${cost ? ` <span class="muted">${cost}</span>` : ''}</button>`;
  }

  inspectBuilding(id, tile) {
    const sim = this.sim;
    const b = sim.world.buildings.get(id);
    if (!b) return this.inspectTile(tile);
    const d = BUILDINGS[b.type];
    let html = `<h2>${esc(d.name)}</h2><div class="sub">${esc(d.desc)}</div>`;
    if (b.type === 'grave') {
      return html + `<p>Here lies <b>${esc(b.epitaph ?? 'someone')}</b>${b.faction === 'raiders' ? ', a raider' : ''}.</p>${b.died ? `<div class="muted small">Died ${esc(sim.dateString(b.died))}</div>` : ''}`;
    }
    if (!b.built) {
      html += this.meter('Progress', b.progress / d.work, '#7fd0ff');
      for (const k in d.cost) html += `<div class="small">${esc(ITEMS[k].name)}: ${b.delivered[k] ?? 0} / ${d.cost[k]}</div>`;
    } else {
      html += this.meter('Condition', b.hp / 100, b.hp > 60 ? '#6c4' : '#e43');
    }
    if (d.defence && b.built) {
      html += `<div class="small muted">${b.type === 'gate' ? 'Settlers and their herds pass; raiders must break it down.' : 'Part of the ring wall.'}${b.hits ? ` Struck ${b.hits} time${b.hits === 1 ? '' : 's'}.` : ''}</div>`;
    }
    if (d.storage) {
      html += `<h4>Colony stores (${sim.world.storedTotal()}/${sim.world.storageCapacity()})</h4><div class="grid2">`;
      for (const k in sim.world.inventory) if (sim.world.inventory[k] > 0) html += `<div>${esc(ITEMS[k].name)}</div><div>${sim.world.inventory[k]}</div>`;
      html += '</div>';
    }
    if (d.beds) {
      const sleepers = sim.world.pawns.filter((p) => !p.dead && (p.inBed === b.id || p.job?.bed === b.id));
      html += `<h4>Beds: ${d.beds}</h4>` + sleepers.map((p) => `<div class="list-row" data-action="select-pawn" data-pawn="${p.id}">${esc(p.name)}</div>`).join('');
    }
    html += templeHtml(sim, b);
    html += rivalShrineHtml(sim, b);
    return html;
  }

  inspectTile(i) {
    const { world } = this.sim;
    const t = TERRAIN[world.terrain[i]];
    let html = `<h2>${esc(t.name)}</h2><div class="sub">(${world.tx(i)}, ${world.ty(i)}) · Fertility ${Math.round(t.fert * 100)}%</div>`;
    const p = world.plant[i];
    if (p === P.TREE) html += `<div>Tree (${Math.round(world.growth[i] * 100)}% grown)</div>`;
    if (p === P.BUSH) html += `<div>Berry bush ${world.growth[i] >= 1 ? '(ripe)' : `(${Math.round(world.growth[i] * 100)}%)`}</div>`;
    if (world.farm[i]) {
      const crop = CROPS[CROP_IDS[world.farm[i]]];
      html += `<div>Field of ${esc(crop.name)}${p === P.CROP ? ` — ${Math.round(world.growth[i] * 100)}% grown` : ' (fallow)'}</div>`;
      if (world.blessed.has(i)) html += '<div class="pos">Blessed soil</div>';
    }
    if (world.path?.[i]) html += `<div>${world.path[i] === 2 ? 'Paved road' : 'A path worn by settlers\' feet'} · walked about ${Math.round((world.wear[i] ?? 0) / 10)} times a day</div>`;
    if (world.fire[i] > 0) html += '<div class="neg">On fire!</div>';
    if (world.flooded.has(i)) html += `<div class="neg">Under flood water (recedes in ~${Math.max(1, Math.round((world.flooded.get(i) - this.sim.tick) / 60))} h)</div>`;
    if (world.ruinTiles.has(i)) {
      const r = world.ruins.find((q) => world.tx(i) >= q.x && world.tx(i) < q.x + 2 && world.ty(i) >= q.y && world.ty(i) < q.y + 2);
      html += r?.explored ? '<div class="muted">Ruins of an older age, long since searched.</div>' : '<div style="color:#c8b8ff">Ruins of an older age. Something may still lie within.</div>';
    }
    const st = world.items.get(i);
    if (st) html += `<div>${st.qty} × ${esc(ITEMS[st.type].name)}</div>`;
    const corpse = world.corpses.find((c) => c.tile === i);
    if (corpse) html += `<div class="neg">The body of ${esc(corpse.name)}</div>`;
    return html;
  }

  societyHtml() {
    const sim = this.sim;
    const soc = sim.society;
    const leader = leaderOf(sim);
    const cmd = soc.commandment && COMMANDMENTS.find((c) => c.id === soc.commandment.id);
    let html = '<h4>Society</h4><div class="grid2 small">';
    html += `<div>Leader</div><div>${leader ? `<span class="list-row" style="display:inline;padding:0" data-action="select-pawn" data-pawn="${leader.id}">♛ ${esc(leader.first)}</span>` : '<span class="muted">none</span>'}</div>`;
    html += `<div>Commandment</div><div>${cmd ? `${cmd.icon} ${esc(cmd.name)}` : '<span class="muted">none</span>'}</div>`;
    const g = soc.gathering;
    if (g) html += `<div>Gathering</div><div>${esc(g.name ?? (g.type === 'worship' ? 'Worship' : 'Feast'))} (${g.present.length} present)</div>`;
    else if (sim.world.buildingsOf('shrine').length) {
      const days = Math.max(0, (soc.nextWorship - sim.tick) / 1440);
      html += `<div>Next worship</div><div>${days < 0.1 ? 'soon' : `in ~${days.toFixed(1)} days`}</div>`;
    }
    if (isRestDay(sim)) html += '<div>Today</div><div>Day of rest</div>';
    const cult = sim.world.colonists().filter((p) => p.cultist);
    if (soc.cultName && cult.length) html += `<div class="neg">Cult</div><div class="neg">${esc(soc.cultName)} (${cult.length})</div>`;
    return html + '</div>';
  }

  renderGoals() {
    const sim = this.sim;
    const d = sim.director;
    const key = JSON.stringify([sim.goal, d.domains, d.milestones, Math.round(avgFaith(sim)), sim.world.colonists().length, sim.day, (this.achieved ?? []).length,
      sim.world.buildingsOf('temple', false).length, sim.world.buildingsOf('greattemple', false).length, d.unlimited, !!sim.lore?.epilogue, sim.rival && [Math.round(sim.rival.favor), sim.rival.answer?.until, sim.rival.departed, Math.floor(sim.tick / 60), Math.floor(d.favor)]]);
    if (key === this._goalsKey) return;
    this._goalsKey = key;
    const sc = SCENARIOS[sim.goal?.id] ?? SCENARIOS.sandbox;
    let html = `<h2>${sc.icon} ${esc(sc.name)}</h2><div class="sub">${esc(sc.desc)}</div>`;
    if (sim.goal?.status === 'won') html += '<div class="goal-banner won">♛ Victory — the goal is fulfilled. The world goes on.</div>';
    else if (sim.goal?.status === 'lost') html += '<div class="goal-banner lost">The goal has slipped away. The world goes on.</div>';
    html += `<button class="small" data-action="epilogue" style="margin:6px 0">${sim.lore?.epilogue ? 'Read the epilogue again' : 'Write the epilogue so far'}</button>`;
    for (const g of goalProgress(sim)) {
      const frac = g.invert ? null : Math.min(1, g.value / g.target);
      html += frac == null ? `<div class="grid2 small"><div>${esc(g.label)}</div><div>${esc(g.text ?? String(g.value))}</div></div>`
        : this.meter(esc(g.label), frac, frac >= 1 ? '#8fd49a' : '#c8a8ff', g.text ?? `${g.value}/${g.target}`);
    }
    html += rivalHtml(sim);
    // domains
    html += '<h4>Divine domains</h4>';
    if (d.unlimited) html += '<div class="small muted">Unlimited power: every domain is open to you.</div>';
    else {
      html += '<div class="small muted">Spending Favor in a domain deepens it and unlocks its greater powers.</div>';
      for (const cat of ['grace', 'nature', 'wrath', 'fate']) {
        const lvl = domainLevel(sim, cat);
        const xp = d.domains?.[cat]?.xp ?? 0;
        const next = DOMAIN_XP[lvl];
        const prev = DOMAIN_XP[lvl - 1];
        const frac = next == null ? 1 : (xp - prev) / (next - prev);
        const locked = POWERS.filter((p) => p.cat === cat && tierOf(p) > lvl).map((p) => p.icon + ' ' + p.name);
        html += this.meter(`${cat[0].toUpperCase() + cat.slice(1)} ${ROMAN[lvl]}`, frac, { grace: '#f3d98b', nature: '#8fd49a', wrath: '#e05a4a', fate: '#b49aff' }[cat], next == null ? 'max' : `${Math.floor(xp)}/${next}`);
        if (locked.length) html += `<div class="small muted locked-list">Locked: ${locked.map(esc).join(', ')}</div>`;
      }
    }
    // faith and temples
    const f = avgFaith(sim);
    html += `<h4>Faith</h4>` + this.meter('Average', f / 100, '#f3d98b', Math.round(f));
    html += '<div class="milestones">' + FAITH_MILESTONES.map((m) => `<span class="ms ${(d.milestones ?? []).includes(m.at) ? 'got' : ''}" data-tip="${esc(m.text)}">${m.at} · ${esc(m.name)}</span>`).join('') + '</div>';
    const t = bestTemple(sim);
    const building = sim.world.buildingsOf('greattemple', false).find((b) => !b.built) ?? sim.world.buildingsOf('temple', false).find((b) => !b.built);
    html += `<div class="small">${t ? `Worship at the <b>${esc(BUILDINGS[t.type].name)}</b> (Favor ×${t.mult})` : 'No place of worship yet.'}${building ? ` · <span class="pos">a ${esc(BUILDINGS[building.type].name)} is being raised</span>` : ''}</div>`;
    const mods = sim.options.mods ?? [];
    if (mods.length) html += `<div class="small muted" style="margin-top:6px">Played with mods: ${mods.map((m) => esc(m.name)).join(', ')}</div>`;
    // achievements
    const got = this.achieved ?? [];
    html += `<h4>Achievements (${got.length}/${ACHIEVEMENTS.length})</h4><div class="achievements">`;
    for (const a of ACHIEVEMENTS) html += `<div class="ach ${got.includes(a.id) ? 'got' : ''}" data-tip="${esc(a.desc)}"><span class="ico">${a.icon}</span><span>${esc(a.name)}</span></div>`;
    html += '</div>';
    $('#tab-goals').innerHTML = html;
  }

  checkAchievements() {
    if (!this.achieved) this.achieved = getAchievements();
    const fresh = newAchievements(this.sim, this.achieved);
    if (!fresh.length) return;
    this.achieved = [...this.achieved, ...fresh.map((a) => a.id)];
    setAchievements(this.achieved);
    if (fresh.length) this.game.audio?.stinger('achievement');
    for (const a of fresh) this.achievementToast(`${a.icon} Achievement: <b>${esc(a.name)}</b> — ${esc(a.desc)}`);
  }

  achievementToast(html) {
    let box = $('#ach-toasts');
    if (!box) {
      box = document.createElement('div');
      box.id = 'ach-toasts';
      document.body.appendChild(box);
    }
    const el = document.createElement('div');
    el.className = 'ach-toast';
    el.innerHTML = html;
    box.appendChild(el);
    setTimeout(() => el.classList.add('out'), 4200);
    setTimeout(() => el.remove(), 5000);
  }

  renderTech(force = false) {
    const sim = this.sim;
    const t = sim.tech;
    const era = eraOf(sim);
    const key = JSON.stringify([t.known, t.current, t.focus, Math.floor(t.progress), era]);
    if (!force && key === this._techKey) return;
    this._techKey = key;
    const cur = t.current ? TECH_BY_ID[t.current] : null;
    const benches = sim.world.buildingsOf('bench').filter((b) => b.built).length;
    let html = `<h2>${ERAS[era]}</h2><div class="sub">${t.known.length} of ${TECHS.length} discoveries · ${benches ? `${benches} study` : '<span class="neg">no study built yet</span>'}</div>`;
    if (cur) {
      html += `<h4>Studying</h4><div class="tech cur"><span class="ticon">${cur.icon}</span><div class="tbody"><b>${esc(cur.name)}</b>${t.focus === cur.id ? ' <span class="small" style="color:var(--fate)">guided by you</span>' : ''}
        ${this.meter('Progress', Math.min(1, t.progress / cur.cost), '#a9a2f5', `${Math.floor(t.progress)}/${cur.cost}`)}</div></div>`;
    }
    const avail = new Set(available(sim).map((x) => x.id));
    for (let e = 0; e < ERAS.length; e++) {
      const locked = e > era;
      html += `<h4>${ERAS[e]}${locked ? ` <span class="muted">· needs ${ERA_GATE[e]} discoveries of the ${ERAS[e - 1]}</span>` : ''}</h4>`;
      for (const x of TECHS.filter((y) => y.era === e)) {
        const known = t.known.includes(x.id);
        const can = avail.has(x.id);
        html += `<div class="tech ${known ? 'known' : locked ? 'locked' : ''} ${t.current === x.id ? 'cur' : ''}" ${can ? `data-action="tech-focus" data-id="${x.id}" data-tip="Guide the settlers' minds toward this. Half the progress on any other idea is lost."` : ''}>
          <span class="ticon">${x.icon}</span><div class="tbody"><b>${esc(x.name)}</b> <span class="small muted">${known ? '✓ known' : `${x.cost} pts`}</span><div class="small muted">${esc(x.desc)}</div></div></div>`;
      }
    }
    html += '<p class="small muted">The colony chooses its own studies. Click an idea to guide their minds; Revelation (Fate) gives a great leap, Dark Age (Wrath) makes them forget.</p>';
    $('#tab-tech').innerHTML = html;
  }

  renderWorld() {
    const sim = this.sim;
    const fx = sim.factions;
    let html = '<h2>Neighbours</h2><div class="sub">Settlements and gangs beyond the map edge remember how they were treated.</div>';
    for (const f of fx.list) {
      const st = statusOf(f);
      const pct = (f.attitude + 100) / 200;
      html += `<div class="faction"><div class="fhead"><span class="dot" style="background:${f.color}"></span><b>${esc(f.name)}</b>
        <span class="small muted">${f.kind === 'gang' ? 'raider gang' : f.daughter ? 'daughter village' : 'settlement'} · ${esc(f.leader)}</span>
        <span class="fstat ${st}">${STATUS_LABEL[st]}</span></div>
        <div class="meter"><span class="lbl">Attitude</span><div class="track"><div style="width:${pct * 100}%;background:${attitudeColor(f.attitude)}"></div></div><span class="num">${Math.round(f.attitude)}</span></div>
        ${f.peaceUntil > sim.tick ? `<div class="small pos">At peace for ${((f.peaceUntil - sim.tick) / 1440).toFixed(1)} more days</div>` : ''}
        ${f.captives.length ? `<div class="small neg">Holding captive: ${f.captives.map((c) => esc(c.first)).join(', ')}</div>` : ''}
      </div>`;
    }
    const pending = fx.pendingRaids.filter((r) => r.at > sim.tick);
    if (pending.length) html += `<div class="small neg">A threatened attack is coming.</div>`;
    const pris = sim.world.pawns.filter((p) => p.faction === 'prisoner' && !p.dead && !p.left);
    html += `<h4>Prisoners (${pris.length})</h4>`;
    if (!pris.length) html += '<div class="small muted">None. Raiders who fall in battle are carried in once the fighting stops.</div>';
    for (const p of pris) {
      html += `<div class="list-row" data-action="select-pawn" data-pawn="${p.id}"><span class="nm">${esc(p.first)}</span><span class="small muted">${p.downed ? 'wounded' : `resistance ${Math.max(0, Math.round(p.prisoner?.resistance ?? 0))}`}</span></div>`;
    }
    const allies = sim.world.pawns.filter((p) => p.faction === 'allies' && !p.dead && !p.left);
    if (allies.length) {
      html += `<h4>Allied warriors (${allies.length})</h4>` + allies.map((p) => `<div class="list-row" data-action="select-pawn" data-pawn="${p.id}"><span class="nm">${esc(p.name)}</span><span class="small muted">${esc(p.job?.label ?? '')}</span></div>`).join('');
    }
    if (fx.log.length) {
      html += '<h4>Recent dealings</h4>' + fx.log.slice(-8).reverse().map((e) => {
        const f = factionById(sim, e.f);
        return `<div class="small"><span class="${e.delta >= 0 ? 'pos' : 'neg'}">${e.delta >= 0 ? '+' : ''}${e.delta}</span> ${esc(f?.name ?? '?')}: ${esc(e.why)} <span class="muted">· ${esc(sim.dateString(e.tick))}</span></div>`;
      }).join('');
    }
    html += `<h4>Defences</h4><div class="grid2 small"><div>Watchtowers</div><div>${sim.world.buildingsOf('watchtower').filter((b) => b.built).length}</div>
      <div>Barricades</div><div>${sim.world.buildingsOf('barricade').filter((b) => b.built).length}</div>
      ${wallRows(sim)}
      ${roadRows(sim)}
      <div>Archers</div><div>${sim.world.colonists().filter((p) => p.gear.bow).length}</div><div>Raids endured</div><div>${sim.stats.raids ?? 0}</div></div>`;
    html += this.landHtml();
    $('#tab-world').innerHTML = html;
  }

  landHtml() {
    const sim = this.sim;
    const { world } = sim;
    const biome = BIOMES[sim.options.biome] ?? BIOMES.temperate;
    let html = `<h2 style="margin-top:14px">The land</h2><div class="sub">${biome.icon} ${esc(biome.name)} — ${esc(biome.desc)}</div>`;
    const count = {};
    for (const p of world.pawns) if (p.kind === 'animal' && !p.dead && !p.left) count[p.species] = (count[p.species] ?? 0) + 1;
    html += '<h4>Wildlife</h4><div class="grid2 small">';
    const wildCount = {};
    for (const p of world.pawns) if (p.kind === 'animal' && !p.dead && !p.left && !p.tamed) wildCount[p.species] = (wildCount[p.species] ?? 0) + 1;
    for (const k of ['deer', 'boar', 'wolf', 'goat']) html += `<div>${esc(SPECIES[k].name)}</div><div>${wildCount[k] ?? 0}</div>`;
    html += '</div>';
    if ((count.deer ?? 0) < 4) html += '<div class="small neg">The herds have thinned. Game will be scarce until they recover.</div>';
    const legends = world.pawns.filter((p) => !p.dead && !p.left && SPECIES[p.species]?.mythic);
    for (const b of legends) {
      html += `<div class="list-row" data-action="select-pawn" data-pawn="${b.id}"><span class="nm neg">${esc(SPECIES[b.species].name)}</span><span class="small muted">${b.manhunter ? 'rampaging' : 'roaming'} · ${Math.round((b.hp / b.maxHp) * 100)}%</span></div>`;
    }
    if (sim.stats.legends) html += `<div class="small pos">Legends slain: ${sim.stats.legends}</div>`;
    const ruins = world.ruins;
    html += `<h4>Ruins (${ruins.filter((r) => r.explored).length}/${ruins.length} explored)</h4>`;
    html += ruins.length ? `<div class="small muted">Crumbling walls of an older age. Settlers search them when the colony is safe and fed; inside wait relics, treasure — or guardians.</div>` : '<div class="small muted">No ruins are known.</div>';
    const d = sim.disasters;
    const now = [];
    if (world.flooded.size) now.push(`Flood waters cover ${world.flooded.size} tiles`);
    if (d.tornadoes.length) now.push('A tornado is on the ground');
    if (d.swarms.length) now.push('Locusts are swarming');
    if (sim.env.conditions.some((c) => c.type === 'ashfall')) now.push('Ash veils the sun');
    const rats = count.rat ?? 0;
    if (rats) now.push(`${rats} plague rats infest the stores`);
    if (now.length) html += `<h4>Catastrophes</h4>${now.map((t) => `<div class="neg small">${esc(t)}</div>`).join('')}`;
    return html;
  }

  renderColony() {
    const sim = this.sim;
    const { world } = sim;
    const cols = world.colonists().sort((a, b) => a.child - b.child || a.name.localeCompare(b.name));
    let html = `<h2>${esc(sim.colonyName)}</h2><div class="sub">Day ${sim.day + 1} · ${SEASONS[sim.season]} of year ${sim.year}</div>`;
    html += '<h4>Settlers</h4>';
    for (const p of cols) {
      const col = p.mood < 25 ? '#e05a4a' : p.mood < 45 ? '#e0b040' : '#6cc070';
      const status = p.downed ? '<span class="neg">downed</span>' : p.mental ? '<span class="neg">breaking</span>' : esc(p.job?.label ?? 'idle');
      html += `<div class="list-row" data-action="select-pawn" data-pawn="${p.id}"><span class="dot" style="background:${col}"></span><span class="nm">${esc(p.first)}${p.child ? ' <span class="muted small">(child)</span>' : ''}</span><span class="small muted">${status}</span></div>`;
    }
    html += this.societyHtml();
    html += lateColonyHtml(sim);
    const c = sim.colony;
    html += `<h4>Stores (${world.storedTotal()}/${world.storageCapacity()})</h4><div class="grid2">`;
    for (const k in world.inventory) if (world.inventory[k] > 0) html += `<div>${esc(ITEMS[k].name)}</div><div>${world.inventory[k]}</div>`;
    html += `</div><div class="small muted">Food for ~${(c.foodDays ?? 0).toFixed(1)} days · ${c.farmTiles ?? 0} field tiles · ${c.beds ?? 0} beds</div>`;
    // livestock and the economy
    const herd = world.pawns.filter((a) => a.tamed && !a.dead && !a.left);
    if (herd.length || world.buildingsOf('pen').length) {
      const n = (sp) => herd.filter((a) => a.species === sp).length;
      const cap = world.buildingsOf('pen').filter((b) => b.built).length * 8;
      html += `<h4>Livestock (${n('goat') + n('chicken')}/${cap})</h4><div class="grid2 small">
        <div>Goats</div><div>${n('goat')}</div><div>Chickens</div><div>${n('chicken')}</div><div>Guard dogs</div><div>${n('wolf')}</div></div>`;
      const hungry = herd.filter((a) => a.fed === false).length;
      if (hungry) html += `<div class="small neg">${hungry} animals went unfed: lay in grain or cabbage for the winter.</div>`;
    }
    const seas = sim.seas;
    if (seas && (seas.boats.length || seas.built || world.buildingsOf('dock', false).length)) {
      const where = (b) => {
        if (b.state === 'voyage') return `sailing to ${esc(b.to ?? 'market')}`;
        if (b.state === 'out') {
          const crew = world.getPawn(b.crew);
          return crew ? `out with ${esc(crew.first)}` : 'out';
        }
        return 'at the dock';
      };
      html += `<h4>Fleet (${seas.boats.length})</h4>`;
      for (const b of seas.boats) {
        const crew = b.state === 'out' ? world.getPawn(b.crew) : null;
        html += `<div class="list-row" ${crew ? `data-action="select-pawn" data-pawn="${crew.id}"` : ''}><span class="nm">⛵ ${esc(b.name)}</span><span class="small muted">${where(b)}</span></div>`;
      }
      html += `<div class="small muted">Fish landed from the boats: ${seas.catch}. Boats built: ${seas.built}${seas.lost ? `, lost at sea: ${seas.lost}` : ''}.${seas.squall ? ' <span class="neg">A squall is raging.</span>' : ''}</div>`;
    }
    if ((sim.stats.silverEarned ?? 0) > 0 || (sim.stats.ditches ?? 0) > 0) {
      html += `<div class="small muted">${sim.stats.silverEarned ? `Silver earned at market: ${sim.stats.silverEarned}. ` : ''}${sim.stats.ditches ? `Irrigated field tiles: ${sim.stats.ditches}.` : ''}</div>`;
    }
    if (sim.artifacts.length) {
      html += `<h4>Relics (${sim.artifacts.length})</h4>` + sim.artifacts.map((id) => {
        const a = ARTIFACTS[id];
        return `<div class="relic"><span class="ico">${a.icon}</span><div><b>${esc(a.name)}</b><div class="small muted">${esc(a.desc)}</div></div></div>`;
      }).join('');
    }
    html += '<h4>History</h4><canvas class="chart" id="chart-pop"></canvas><canvas class="chart" id="chart-mood"></canvas>';
    html += `<div class="grid2 small"><div>Births</div><div>${sim.stats.births}</div><div>Deaths</div><div>${sim.stats.deaths}</div>
      <div>Peak population</div><div>${sim.stats.peakPop}</div><div>Food harvested</div><div>${sim.stats.harvested}</div>
      <div>Grace spent</div><div>${sim.director.grace}</div><div>Wrath spent</div><div>${sim.director.wrath}</div></div>`;
    const active = sim.raids.filter((r) => !r.over);
    if (active.length) html += `<h4>Threats</h4>${active.map((r) => `<div class="neg">${esc(r.gang)} (${r.retreating ? 'retreating' : 'attacking'})</div>`).join('')}`;
    html += craftsHtml(sim);
    $('#tab-colony').innerHTML = html;
    this.drawChart($('#chart-pop'), [{ key: 'pop', color: '#8fd49a', label: 'Population' }, { key: 'food', color: '#e0a040', label: 'Food', scale: 0.1 }]);
    this.drawChart($('#chart-mood'), [{ key: 'mood', color: '#70a0e0', label: 'Mood' }, { key: 'faith', color: '#f3d98b', label: 'Faith' }]);
  }

  drawChart(canvas, series) {
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const W = canvas.clientWidth * dpr, H = canvas.clientHeight * dpr;
    canvas.width = W;
    canvas.height = H;
    const g = canvas.getContext('2d');
    const hist = this.sim.stats.history.slice(-120);
    if (hist.length < 2) return;
    g.font = `${10 * dpr}px sans-serif`;
    series.forEach((s, si) => {
      const vals = hist.map((h) => h[s.key] * (s.scale ?? 1));
      const max = Math.max(10, ...vals);
      g.strokeStyle = s.color;
      g.lineWidth = 1.5 * dpr;
      g.beginPath();
      vals.forEach((v, k) => {
        const x = (k / (vals.length - 1)) * (W - 4 * dpr) + 2 * dpr;
        const y = H - 4 * dpr - (v / max) * (H - 16 * dpr);
        if (k === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      });
      g.stroke();
      g.fillStyle = s.color;
      g.fillText(`${s.label} ${Math.round(hist[hist.length - 1][s.key])}`, 4 * dpr + si * 90 * dpr, 11 * dpr);
    });
  }

  renderChronicle(force) {
    const sim = this.sim;
    const f = this.logFilter;
    const match = (e) => f === 'all' || (f === 'divine' && (e.kind === 'divine' || e.kind === 'rival')) || (f === 'life' && (e.kind === 'birth' || e.kind === 'death')) ||
      (f === 'danger' && (e.kind === 'bad' || e.kind === 'death'));
    const entries = sim.chronicle.filter(match);
    const key = entries.length + ':' + f + ':' + (entries[entries.length - 1]?.tick ?? 0) + ':' + sim.day;
    if (!force && key === this.lastLogKey) return;
    this.lastLogKey = key;
    let html = `<div class="filters">${[['all', 'All'], ['divine', 'Divine'], ['life', 'Births & deaths'], ['danger', 'Danger'], ['history', 'History']]
      .map(([k, l]) => `<button data-action="filter" data-f="${k}" class="${f === k ? 'active' : ''}">${l}</button>`).join('')}</div>`;
    if (f === 'history') {
      $('#tab-chronicle').innerHTML = html + this.historyHtml();
      return;
    }
    html += entries.slice(-250).reverse().map((e) => `<div class="log-entry ${e.kind}" ${e.ref ? `data-action="select-pawn" data-pawn="${e.ref}"` : ''}><span class="when">${esc(e.date)}</span>${esc(e.text)}</div>`).join('');
    $('#tab-chronicle').innerHTML = html;
  }

  historyHtml() {
    const sim = this.sim;
    const L = sim.legacy;
    let html = '<div class="history">';
    const years = [...L.years];
    if (L.current) years.push({ ...summarizeYear(sim, L.current), current: true });
    for (const y of years.reverse()) {
      html += `<h4>Year ${y.year}${y.current ? ' <span class="muted small">(so far)</span>' : ''}</h4><p class="small">${esc(y.text)}</p>`;
      if (y.events?.length) html += `<ul class="small muted">${y.events.slice(-6).map((e) => `<li>${esc(e)}</li>`).join('')}</ul>`;
    }
    const hs = houses(sim).filter((h) => h.members > 0).slice(0, 6);
    if (hs.length) {
      html += '<h4>The great houses</h4>';
      for (const h of hs) html += `<div class="list-row"><span class="nm">House ${esc(h.name)} <span class="muted small">${h.gens} gen · ${h.living} living / ${h.members}</span></span><span class="pos">${h.renown}</span></div>`;
    }
    if (L.heirlooms.length) {
      html += '<h4>Heirlooms</h4>';
      for (const h of L.heirlooms) {
        const holder = h.holder ? sim.world.getPawn(h.holder) : null;
        html += `<div class="list-row" ${holder ? `data-action="select-pawn" data-pawn="${holder.id}"` : ''}><span class="nm">⚱ ${esc(h.name)}</span><span class="small muted">${holder ? esc(holder.first) : h.away ? `taken to ${esc(h.away)}` : 'in the stores'}</span></div>`;
      }
    }
    html += '<button class="export" data-action="export-history">Export the chronicle (.txt)</button></div>';
    return html;
  }

  exportHistory() {
    const text = historyText(this.sim);
    const blob = new Blob([text], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${this.sim.colonyName.replace(/\s+/g, '-').toLowerCase()}-chronicle.txt`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 500);
  }

  toast(e) {
    if (e.kind === 'info' && !/arrive|has come|new year|Director/.test(e.text)) return;
    const box = $('#toasts');
    const el = document.createElement('div');
    el.className = 'toast ' + e.kind;
    el.textContent = e.text;
    if (e.ref) {
      el.dataset.action = 'select-pawn';
      el.dataset.pawn = e.ref;
      el.title = 'Click to look';
    }
    this.maybeCard(e);
    box.appendChild(el);
    while (box.children.length > 6) box.firstChild.remove();
    setTimeout(() => {
      el.style.opacity = '0';
      setTimeout(() => el.remove(), 1000);
    }, 6000);
  }

  // ------------------------------------------------------------ settler bar
  renderSettlerBar() {
    const cols = this.sim.world.colonists().sort((a, b) => a.child - b.child || a.id - b.id);
    const sel = this.renderer.selected?.pawn;
    const html = cols.map((p) => {
      const col = p.mood < 25 ? '#e05a4a' : p.mood < 45 ? '#e0b040' : '#6cc070';
      let alert = '';
      if (p.downed) alert = '✚';
      else if (p.mental) alert = '!';
      else if (p.disease) alert = '☣';
      else if (p.needs.food < 0.1) alert = '◌';
      const tip = esc(`${p.name} — ${p.downed ? 'downed' : p.mental ? 'mental break' : p.job?.label ?? 'idle'} · mood ${Math.round(p.mood)}`);
      return `<div class="settler ${sel === p.id ? 'sel' : ''}" data-action="select-pawn" data-pawn="${p.id}" data-tip="${tip}"><span class="dot" style="background:${col}"></span>${esc(p.first)}${p.child ? '<span class="child">child</span>' : ''}${alert ? `<span class="alert">${alert}</span>` : ''}</div>`;
    }).join('');
    if (html !== this.lastBar) {
      $('#settlers').innerHTML = html;
      this.lastBar = html;
    }
  }

  // ------------------------------------------------------------ event cards
  maybeCard(e) {
    if (!this.settings.eventCards || e.kind === 'divine' || e.kind === 'info') return;
    if (e.kind === 'rival') return this.rivalCard(e);
    const major = e.kind === 'death' || e.kind === 'birth' || /^Raiders!|married|has fallen|warband|stalking|wandered in|plague|caravan|tribute|alliance|carried off|Horns on the road|is now hostile|waters rise|tornado touches|mountain splits|locust swarm|plague rats|has come, and it is hungry|awakens|ancient relic|has been slain|^Victory|^Defeat|^Faith milestone|dominion over/i.test(e.text);
    if (!major || $('#modal').hidden === false) return;
    const title = e.kind === 'death' ? 'A death in the colony' : e.kind === 'birth' ? 'A new life' : /^Raiders!/.test(e.text) ? 'Raid!' :
      /married/.test(e.text) ? 'A wedding' : /wandered in/.test(e.text) ? 'A newcomer' : /caravan/.test(e.text) ? 'Visitors' : /tribute/.test(e.text) ? 'Envoys' : /alliance/.test(e.text) ? 'An alliance' : /carried off/.test(e.text) ? 'Taken!' : /Horns on the road/.test(e.text) ? 'Allies arrive' : /is now hostile/.test(e.text) ? 'A new enemy' :
      /waters rise|tornado|mountain splits|locust|rats/.test(e.text) ? 'Catastrophe!' : /hungry|awakens/.test(e.text) ? 'A legend stirs' : /relic/.test(e.text) ? 'A relic found' : /slain/.test(e.text) ? 'A legend falls' :
      /^Victory/.test(e.text) ? '♛ Victory' : /^Defeat/.test(e.text) ? 'Defeat' : /^Faith milestone/.test(e.text) ? 'A milestone of faith' : /dominion/.test(e.text) ? 'Your power grows' : 'Fate stirs';
    const card = $('#event-card');
    if (!card.hidden) {
      card.querySelector('.lines').insertAdjacentHTML('beforeend', `<div>${esc(e.text)}</div>`);
      return;
    }
    card.className = e.kind;
    card.innerHTML = `<h3>${esc(title)}</h3><div class="small muted">${esc(e.date)}</div><div class="lines"><div>${esc(e.text)}</div></div>
      <div class="btns">${e.ref ? `<button data-action="card-go" data-pawn="${e.ref}">Look</button>` : ''}<button data-action="card-close">Continue</button></div>`;
    card.hidden = false;
    if (this.settings.pauseOnEvents && this.game.speed > 0) {
      this.resumeSpeed = this.game.speed;
      this.game.setSpeed(0);
    }
  }

  /** The rival's arrival and its answerable acts get a card of their own. */
  rivalCard(e) {
    const R = this.sim.rival;
    const arrival = /Another power stirs/.test(e.text);
    const answerable = R?.answer && /worked its will/.test(e.text);
    if (!arrival && !answerable) return;
    if ($('#modal').hidden === false) return;
    const card = $('#event-card');
    card.className = 'rival';
    const cost = answerable ? answerCost(this.sim) : 0;
    card.innerHTML = `<h3>${arrival ? '☾ A rival god' : '☾ The other god acts'}</h3><div class="small muted">${esc(e.date)}</div><div class="lines"><div>${esc(e.text)}</div>
      ${answerable ? `<div class="small rival-timer" data-until="${R.answer.until}">You have until ${esc(this.sim.dateString(R.answer.until).split('· ')[1])} to answer.</div>` : `<div class="small muted">${esc(TEMPERS[R.temper].desc)}</div>`}</div>
      <div class="btns">${answerable ? `<button class="go" data-action="answer-rival">Answer with ${esc(POWER_BY_ID[R.answer.power].name)} <span class="muted">${cost}</span></button>` : ''}<button data-action="card-close">${answerable ? 'Let it pass' : 'Continue'}</button></div>`;
    card.hidden = false;
    if (this.settings.pauseOnEvents && this.game.speed > 0) {
      this.resumeSpeed = this.game.speed;
      this.game.setSpeed(0);
    }
  }

  closeCard() {
    $('#event-card').hidden = true;
    if (this.resumeSpeed) {
      this.game.setSpeed(this.resumeSpeed);
      this.resumeSpeed = 0;
    }
  }

  // ------------------------------------------------------------ dialogs
  showStart(first = true) {
    this.firstMenu = first;
    // a shared link (#w=PRV1.…) fills in the world code
    if (first && /^#w=/.test(location.hash)) this.pendingCode = decodeURIComponent(location.hash.slice(3));
    $('#modal').hidden = false;
    this.showMenuTab('new');
  }

  showMenuTab(tab) {
    const m = $('#modal');
    const first = this.firstMenu;
    if (tab !== 'scenarios') this.editing = null;
    if (tab !== 'maps') this.mapEdit = null;
    const tabs = `<div class="menu-tabs">${[['new', 'New world'], ['saves', first ? 'Continue' : 'Save & load'], ['mods', 'Mods'], ['scenarios', 'Scenarios'], ['maps', 'Maps'], ['settings', 'Settings']]
      .map(([k, l]) => `<button data-action="menu-tab" data-tab="${k}" class="${tab === k ? 'active' : ''}">${l}</button>`).join('')}</div>`;
    let body = '';
    let ch = null;
    if (tab === 'new') {
      const mods = enabledMods();
      ch = choicesWith(this.sim, mods);
      const preset = this.preset ?? {};
      this.preset = null;
      const sc0 = ch.scenarios.find((x) => x.id === preset.scenario) ?? ch.scenarios[0];
      const code = this.pendingCode ?? '';
      this.pendingCode = null;
      body = `<p>A handful of settlers arrive in an untamed land. They will farm, build, hunt, love, quarrel, grieve and pray without any orders from you.
      You are the <b>Director</b>: unseen, unheard, all-powerful. Send rain or drought, miracles or plague, lovers or raiders.
      Your <b>Favor</b> flows from their faith and their fear. Nurture them, test them, or bring them to ruin.</p>
      <div class="row">
        <div><label>World seed</label><input id="opt-seed" value="${(Math.random() * 1e6) | 0}"></div>
        <div><label>Founding settlers</label><select id="opt-cols">${[3, 4, 5, 6, 7, 8].map((n) => `<option ${n === 5 ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
      </div>
      <div class="row">
        <div style="flex:1"><label>Scenario</label><select id="opt-scenario">${ch.scenarios.map((v) => `<option value="${esc(v.id)}" ${v === sc0 ? 'selected' : ''}>${esc(v.icon)} ${esc(v.name)}${v.custom ? ' (yours)' : v.mod ? ' (mod)' : ''}</option>`).join('')}</select>
        <div class="small muted" id="opt-scenario-desc">${esc(sc0.desc)}</div></div>
      </div>
      <div class="row">
        <div style="flex:1"><label>Land</label><select id="opt-biome" ${sc0.biome ? 'disabled' : ''}>${ch.biomes.map((v) => `<option value="${esc(v.id)}" ${v.id === (sc0.biome ?? 'temperate') ? 'selected' : ''}>${esc(v.icon)} ${esc(v.name)}</option>`).join('')}</select>
        <div class="small muted" id="opt-biome-desc">${esc(ch.biomes.find((b) => b.id === (sc0.biome ?? 'temperate'))?.desc ?? '')}</div></div>
      </div>
      <div class="row">
        <div style="flex:1"><label>Map</label><select id="opt-map"><option value="">Drawn by the seed</option>${getMaps().map((m) => `<option value="${esc(m.id)}" ${m.id === preset.map ? 'selected' : ''}>✎ ${esc(m.name)}</option>`).join('')}</select>
        <div class="small muted">Draw your own in the Maps tab.</div></div>
      </div>
      <div class="row">
        <div><label>Storyteller</label><select id="opt-story">${Object.entries(STORYTELLERS).map(([k, v]) => `<option value="${k}" ${k === 'fate' ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select></div>
        <div><label>Divine power</label><select id="opt-power"><option value="limited">Earned (Favor)</option><option value="unlimited">Unlimited (sandbox)</option></select></div>
      </div>
      <div class="small muted" style="margin-top:8px">Mods: ${mods.length ? mods.map((m) => `<b>${esc(m.name)}</b>`).join(', ') : 'none'} · <button class="small linkish" data-action="menu-tab" data-tab="mods">change</button></div>
      <button class="go" id="opt-go">Begin</button>
      <details class="share" ${code ? 'open' : ''}><summary>World codes — share a world, or begin a friend's</summary>
        <label>World code</label><input id="opt-code" placeholder="PRV1.…" value="${esc(code)}">
        <div class="row"><div><button id="opt-from-code" style="width:100%">Begin from this code</button></div>
        <div><button id="opt-copy" style="width:100%">Copy code for the settings above</button></div></div>
        ${first ? '' : `<div class="row"><div><button id="opt-copy-current" style="width:100%">Copy this world's code</button></div><div><button id="opt-copy-link" style="width:100%">Copy a link to this world</button></div></div>`}
      </details>`;
    } else if (tab === 'saves') {
      body = listSaves().map((s) => {
        const label = s.slot === 'auto' ? 'Autosave' : `Slot ${s.slot}`;
        const info = s.empty ? '<span class="muted">Empty</span>' : `<b>${esc(s.colony)}</b> · ${esc(s.date)} · ${s.pop} settlers<br><span class="small muted">Saved ${new Date(s.savedAt).toLocaleString()}</span>`;
        const canSave = !first && s.slot !== 'auto';
        return `<div class="slot"><div class="info">${label}<br>${info}</div>
          ${canSave ? `<button data-action="slot-save" data-slot="${s.slot}">Save</button>` : ''}
          ${s.empty ? '' : `<button data-action="slot-load" data-slot="${s.slot}">Load</button><button data-action="slot-delete" data-slot="${s.slot}" title="Delete">✕</button>`}</div>`;
      }).join('') + `<h4>Save files</h4><div class="row">
        ${first ? '' : '<div><button id="save-export" style="width:100%">Export this game (.providence.json)</button></div>'}
        <div><label class="filebtn">Import a save file<input type="file" id="save-import" accept=".json,application/json" hidden></label></div></div>`;
    } else if (tab === 'mods') {
      body = modsBody();
    } else if (tab === 'scenarios') {
      body = scenariosBody(this);
    } else if (tab === 'maps') {
      body = mapsBody(this);
    } else {
      const st = this.settings;
      body = `<label class="check"><input type="checkbox" id="set-autosave" ${st.autosave ? 'checked' : ''}> Autosave every in-game day</label>
        <label class="check"><input type="checkbox" id="set-cards" ${st.eventCards ? 'checked' : ''}> Show cards for major events</label>
        <label class="check"><input type="checkbox" id="set-pause" ${st.pauseOnEvents ? 'checked' : ''}> Pause when an event card appears</label>
        <label class="check"><input type="checkbox" id="set-sound" ${st.sound ? 'checked' : ''}> Sound</label>
        <label class="range">Volume <input type="range" id="set-volume" min="0" max="1" step="0.05" value="${st.volume}"></label>
        <label class="check"><input type="checkbox" id="set-tutorial" ${st.tutorial ? 'checked' : ''}> Show tutorial hints</label>
        <button id="set-reset-tutorial" class="small">Replay tutorial hints</button>
        <h4>Controls</h4><p class="small muted">Drag or WASD to pan · Wheel to zoom · <kbd>Space</kbd> pause · <kbd>1</kbd>–<kbd>4</kbd> speed · <kbd>Esc</kbd> cancel ·
        <kbd>Shift</kbd>+click to cast repeatedly · <kbd>F</kbd> follow · <kbd>I</kbd> <kbd>C</kbd> <kbd>O</kbd> <kbd>T</kbd> <kbd>G</kbd> <kbd>L</kbd> side tabs · <kbd>M</kbd> mute · <kbd>?</kbd> help · Click the minimap to jump · Click settlers in the top bar or the chronicle to find them</p>`;
    }
    m.innerHTML = `<div class="dialog"><h1>✦ Providence</h1><div class="tag">A colony that lives by its own will — and a Director who watches over it.</div>
      ${tabs}${body}${first ? '' : '<button style="margin-top:12px;width:100%" id="opt-cancel">Return to the world</button>'}</div>`;
    const readOptions = () => {
      const seed = parseInt($('#opt-seed').value, 10) || [...$('#opt-seed').value].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
      const choice = ch.scenarios.find((x) => x.id === $('#opt-scenario').value);
      const o = {
        seed,
        colonists: +$('#opt-cols').value,
        storyteller: $('#opt-story').value,
        biome: $('#opt-biome').value,
        scenario: choice?.id ?? 'sandbox',
        unlimited: $('#opt-power').value === 'unlimited',
        mods: enabledMods(),
      };
      const map = getMaps().find((x) => x.id === $('#opt-map').value);
      if (map) {
        const { id, ...rest } = map;
        o.map = rest;
      }
      if (choice?.custom) {
        const { id, ...def } = choice.custom;
        o.scenario = `custom-${id}`;
        o.scenarioDef = def;
      }
      return o;
    };
    const begin = (o) => {
      m.hidden = true;
      this.game.newGame(o);
      if (this.sim.modProblems?.length) this.flashHint(`Some mods could not be used: ${this.sim.modProblems.map((p) => p.name).join(', ')}`);
    };
    const copy = (text, what) => {
      const done = () => this.flashHint(`${what} copied.`);
      if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(done, () => { $('#opt-code').value = text; $('#opt-code').select(); });
      else {
        $('#opt-code').value = text;
        $('#opt-code').select();
      }
    };
    $('#opt-go')?.addEventListener('click', () => begin(readOptions()));
    $('#opt-copy')?.addEventListener('click', () => copy(encodeWorld(readOptions()), 'World code'));
    $('#opt-copy-current')?.addEventListener('click', () => copy(encodeWorld({ ...this.sim.options, seed: this.sim.seed }), 'World code'));
    $('#opt-copy-link')?.addEventListener('click', () => copy(`${location.origin}${location.pathname}#w=${encodeWorld({ ...this.sim.options, seed: this.sim.seed })}`, 'Link'));
    $('#opt-from-code')?.addEventListener('click', () => {
      try {
        const { options, notes } = optionsFromCode($('#opt-code').value);
        begin(options);
        if (notes.length) this.flashHint(notes.join(' '));
      } catch (err) {
        this.flashHint(err.message);
      }
    });
    $('#save-export')?.addEventListener('click', () => exportSave(this.sim));
    $('#save-import')?.addEventListener('change', (e) => {
      const f = e.target.files?.[0];
      if (f) f.text().then((text) => importSave(this, text));
    });
    if (tab === 'mods') bindMods(this);
    if (tab === 'scenarios') bindScenarios(this);
    if (tab === 'maps') bindMaps(this);
    $('#opt-scenario')?.addEventListener('change', (e) => {
      const sc = ch.scenarios.find((x) => x.id === e.target.value);
      $('#opt-scenario-desc').textContent = sc.desc;
      if (sc.biome) {
        $('#opt-biome').value = sc.biome;
        $('#opt-biome-desc').textContent = ch.biomes.find((b) => b.id === sc.biome)?.desc ?? '';
      }
      $('#opt-biome').disabled = !!sc.biome;
    });
    $('#opt-biome')?.addEventListener('change', (e) => {
      $('#opt-biome-desc').textContent = ch.biomes.find((b) => b.id === e.target.value)?.desc ?? '';
    });
    $('#opt-cancel')?.addEventListener('click', () => {
      m.hidden = true;
      if (this.menuResume) this.game.setSpeed(this.menuResume);
    });
    for (const [id, key] of [['#set-autosave', 'autosave'], ['#set-cards', 'eventCards'], ['#set-pause', 'pauseOnEvents'], ['#set-sound', 'sound'], ['#set-tutorial', 'tutorial']]) {
      $(id)?.addEventListener('change', (e) => {
        this.settings[key] = e.target.checked;
        setSettings(this.settings);
        this.game.audio?.applyVolume();
      });
    }
    $('#set-volume')?.addEventListener('input', (e) => {
      this.settings.volume = +e.target.value;
      setSettings(this.settings);
      this.game.audio?.applyVolume();
    });
    $('#set-reset-tutorial')?.addEventListener('click', () => {
      this.tutorial?.reset();
      this.flashHint('Tutorial hints will appear again.');
    });
  }

  /** Tell the player when a loaded game plays by mods other than the ones they have ticked. */
  noteSaveMods(mods = []) {
    const problems = this.sim.modProblems ?? [];
    if (problems.length) this.flashHint(`This game's mods have problems and were skipped: ${problems.map((p) => p.name).join(', ')}`);
    else if (!sameMods(mods, enabledMods())) {
      this.flashHint(mods?.length ? `This game was made with ${mods.map((m) => m.name).join(', ')}. Its mods come with it.` : 'This game was made without mods; your mods do not apply to it.');
    }
  }

  showEpilogue() {
    const el = $('#help');
    el.innerHTML = epilogueHtml(this.sim);
    el.hidden = false;
    if (this.game.speed) this.epilogueResume = this.game.speed;
    this.game.setSpeed(0);
  }

  saveSettings() {
    setSettings(this.settings);
  }

  toggleMute() {
    this.settings.sound = !this.settings.sound;
    setSettings(this.settings);
    this.game.audio?.start();
    this.game.audio?.applyVolume();
    this.updateTopbar();
  }

  toggleHelp(show) {
    const el = $('#help');
    const open = show ?? el.hidden;
    if (open) {
      el.innerHTML = `<div class="dialog help">${HELP_HTML}</div>`;
      el.hidden = false;
    } else el.hidden = true;
  }

  showMenu() {
    this.menuResume = this.game.speed;
    this.game.setSpeed(0);
    this.showStart(false);
  }
}

function wallRows(sim) {
  const D = sim.defence;
  if (!D?.want) return '<div>Walls</div><div class="muted">none: the settlers have felt no need</div>';
  const st = ringStatus(sim);
  const share = st.total ? Math.round((st.built / st.total) * 100) : 0;
  return `<div>Ring wall</div><div>${D.closed && !st.gaps ? 'closed' : `${share}% raised`}${st.rising ? ` · ${st.rising} rising` : ''}</div>
      <div>Gates</div><div>${st.gates}</div>
      ${st.stone ? `<div>In stone</div><div>${st.stone} of ${st.built}</div>` : ''}
      <div>Why</div><div>${esc(D.reason ?? '')}</div>
      <div>Breaches</div><div>${D.breaches}</div><div>Times it held</div><div>${D.held}</div>`;
}

function roadRows(sim) {
  const R = sim.roads;
  if (!R || R.first == null) return '<div>Roads</div><div class="muted">no paths worn yet</div>';
  return `<div>Worn paths</div><div>${R.paths} tiles</div>${R.paved ? `<div>Paved road</div><div>${R.paved} tiles</div>` : ''}${R.kin ? `<div>Kin caravans</div><div>${R.kin}</div>` : ''}`;
}

function craftsHtml(sim) {
  const known = Object.entries(sim.crafts?.known ?? {});
  if (!known.length) return '';
  return '<h4>Crafts found</h4>' + known.map(([id, k]) => {
    const d = CRAFTS[id];
    return `<div class="list-row" data-action="select-pawn" data-pawn="${k.by}"><span class="nm">${d.icon} ${esc(d.name)}</span><span class="small muted">found by ${esc(k.name)}, ${esc(sim.dateString(k.tick))}</span></div><div class="small muted">${esc(d.effect)}</div>`;
  }).join('');
}
