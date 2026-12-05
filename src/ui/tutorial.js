// Onboarding: short hint cards that appear once, when the moment they describe first arrives,
// and a "?" help overlay that summarises the game. Seen cards are remembered in localStorage.
const KEY = 'providence.tutorial';

function store() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Each step fires the first time its condition holds. `when` sees the game; `log` sees chronicle entries. */
export const STEPS = [
  {
    id: 'welcome',
    title: 'You are the Director',
    text: 'The settlers live by their own will: they farm, build, love and quarrel without orders. You shape their fate from above. Drag to pan, scroll to zoom, and press <kbd>Space</kbd> to pause.',
    when: (g) => g.sim.tick > 30,
  },
  {
    id: 'powers',
    title: 'Your powers',
    text: 'The palette on the left holds your powers. Each costs <b>Favor</b>, which flows from your settlers’ faith and fear. Try <b>Summon Rain</b> or a <b>Blessing</b> on a settler.',
    when: (g) => g.sim.tick > 240,
  },
  {
    id: 'inspect',
    title: 'Look closer',
    text: 'Click a settler to see their needs, moods, skills and relationships in the Inspect tab. Press <kbd>F</kbd> to follow them around.',
    when: (g) => g.sim.tick > 600,
  },
  {
    id: 'firstpower',
    title: 'They felt that',
    text: 'Miracles raise faith; wrath raises fear. Both feed your Favor, but a frightened colony is an unhappy one. Using a domain often deepens it and unlocks greater powers.',
    when: (g) => Object.values(g.sim.director.domains ?? {}).some((d) => d.xp > 0),
  },
  {
    id: 'shrine',
    title: 'A place of worship',
    text: 'Shrines and temples gather the faithful. Worship there sends a surge of Favor your way and raises its cap.',
    log: (e) => /shrine now stands/.test(e.text),
  },
  {
    id: 'raid',
    title: 'Raiders!',
    text: 'Your settlers will fight on their own. You can help them with lightning, a blessing of strength, or a sudden storm, or you can let fate decide.',
    log: (e) => /^Raiders!/.test(e.text),
  },
  {
    id: 'death',
    title: 'Loss',
    text: 'Death weighs on the living: grief, funerals and graves. With enough Favor, <b>Resurrection</b> can undo it.',
    log: (e) => e.kind === 'death',
  },
  {
    id: 'tamed',
    title: 'Beasts of the field',
    text: 'The settlers have tamed an animal. Goats give milk and chickens lay eggs in the pens, and both need fodder through the winter. A tamed wolf becomes a guard dog. <b>Call the Herd</b> brings wild animals close.',
    log: (e) => /has tamed/.test(e.text),
  },
  {
    id: 'market',
    title: 'Market day',
    text: 'With a market stall the colony sells its surplus to the friendliest neighbour for silver, and buys tools, herbs, iron and livestock. Kind neighbours pay better, so diplomacy pays.',
    log: (e) => /^Market day/.test(e.text),
  },
  {
    id: 'heirloom',
    title: 'Heirlooms',
    text: 'When a renowned settler dies, their best gear becomes a named heirloom and passes to their children. See the families, their deeds and the year-by-year history under <b>Chronicle → History</b>.',
    log: (e) => /now carries/.test(e.text),
  },
  {
    id: 'exodus',
    title: 'A daughter village',
    text: 'Some settlers have left to found a village of their own. It is now a neighbour in the <b>World</b> tab, friendly or bitter depending on how they parted.',
    log: (e) => /set out to found/.test(e.text),
  },
  {
    id: 'boat',
    title: 'Boats',
    text: 'The colony has a fishing boat. A settler takes it out to the deep fishing grounds, where the catch is far richer than from the shore, and rows home with it. The fleet is listed in the <b>Colony</b> tab. Grounds that are fished hard thin out for a while.',
    log: (e) => /built a fishing boat/.test(e.text),
  },
  {
    id: 'squall',
    title: 'Squall!',
    text: 'Squalls whip up the open water. Boats caught out may capsize, and their crews must swim for it. A <b>Lighthouse</b> (Navigation) warns the boats in time. <b>Calm the Waters</b> ends a squall at once.',
    log: (e) => /squall blows in/.test(e.text),
  },
  {
    id: 'tech',
    title: 'Knowledge',
    text: 'Settlers research at the desk on their own. Open the <b>Tech</b> tab (<kbd>T</kbd>) to choose what they study next and lead them through the ages.',
    when: (g) => g.sim.day >= 2,
  },
  {
    id: 'goals',
    title: 'Your purpose',
    text: 'The <b>Goals</b> tab (<kbd>G</kbd>) shows your scenario, the growth of your domains and the achievements you have earned.',
    when: (g) => g.sim.day >= 4,
  },
  {
    id: 'world',
    title: 'Beyond the valley',
    text: 'Other peoples live beyond the map. The <b>World</b> tab (<kbd>O</kbd>) shows their attitude, and caravans, envoys and warbands follow from it.',
    when: (g) => g.sim.day >= 6,
  },
];

export const HELP_HTML = `
<h2>How to play Providence</h2>
<p>A handful of settlers live in an untamed land. They choose their own work and their own lives.
You are the <b>Director</b>, an unseen power. You can nurture them, test them or ruin them.</p>
<div class="help-grid">
  <div><h4>Watch</h4><p>Drag or WASD to pan · wheel to zoom · click anything to inspect it · <kbd>F</kbd> follows a selected settler · click the minimap to jump.</p></div>
  <div><h4>Time</h4><p><kbd>Space</kbd> pauses · <kbd>1</kbd>–<kbd>4</kbd> set the speed. Major events can pause the game and show a card (see Settings).</p></div>
  <div><h4>Act</h4><p>Pick a power on the left, then click the map or a creature. <kbd>Shift</kbd>+click casts repeatedly · <kbd>Esc</kbd> or right-click cancels.</p></div>
  <div><h4>Favor</h4><p>Powers cost Favor, which regenerates from faith (miracles, worship) and fear (wrath). Shrines and temples amplify worship and raise your cap.</p></div>
  <div><h4>Domains</h4><p>Spending Favor in Grace, Nature, Wrath or Fate deepens that domain to II and III and unlocks greater powers. Faith milestones deepen all of them.</p></div>
  <div><h4>Panels</h4><p><kbd>I</kbd> Inspect · <kbd>C</kbd> Colony · <kbd>O</kbd> World · <kbd>T</kbd> Tech · <kbd>G</kbd> Goals · <kbd>L</kbd> Chronicle · <kbd>M</kbd> mute · <kbd>?</kbd> this help.</p></div>
</div>
<p class="small muted">The colony survives without you, until it doesn't. Seasons turn, raiders come and disasters strike. Choose a scenario from the menu (☰) for a goal to win.</p>
<button data-action="help-close" class="go">Back to the world</button>`;

export class Tutorial {
  constructor(game) {
    this.game = game;
    this.seen = new Set(this.load());
    this.queue = [];
    this.el = null;
  }

  load() {
    try {
      return JSON.parse(store()?.getItem(KEY) ?? '[]');
    } catch {
      return [];
    }
  }

  save() {
    store()?.setItem(KEY, JSON.stringify([...this.seen]));
  }

  reset() {
    this.seen.clear();
    this.save();
  }

  get on() {
    return !!this.game.ui.settings.tutorial;
  }

  onLog(e) {
    if (!this.on) return;
    for (const s of STEPS) if (s.log && !this.seen.has(s.id) && s.log(e)) this.enqueue(s);
  }

  update() {
    if (!this.on || this.el) return;
    if (!document.getElementById('modal').hidden) return;
    for (const s of STEPS) {
      if (s.when && !this.seen.has(s.id) && !this.queue.includes(s)) {
        let ok = false;
        try {
          ok = s.when(this.game);
        } catch {
          ok = false;
        }
        if (ok) {
          this.enqueue(s);
          break;
        }
      }
    }
    this.showNext();
  }

  enqueue(s) {
    if (!this.queue.includes(s)) this.queue.push(s);
  }

  showNext() {
    if (this.el || !this.queue.length) return;
    const s = this.queue.shift();
    if (this.seen.has(s.id)) return this.showNext();
    this.seen.add(s.id);
    this.save();
    const el = document.createElement('div');
    el.className = 'tutorial-card';
    el.innerHTML = `<div class="t-title">💡 ${s.title}</div><div class="t-text">${s.text}</div>
      <div class="t-btns"><button class="t-skip">Hide hints</button><button class="t-ok">Got it</button></div>`;
    el.querySelector('.t-ok').addEventListener('click', () => this.dismiss());
    el.querySelector('.t-skip').addEventListener('click', () => {
      this.game.ui.settings.tutorial = false;
      this.game.ui.saveSettings();
      this.queue = [];
      this.dismiss();
    });
    document.getElementById('viewport').appendChild(el);
    this.el = el;
  }

  dismiss() {
    this.el?.remove();
    this.el = null;
  }
}
