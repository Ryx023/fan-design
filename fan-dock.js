/* finesse · component: fan-dock · markup + behavior (gesture-driven radial hub)
 *
 *   The FAB is a 3-way joystick. Each swipe direction reveals one level as a
 *   small FAN that blooms around the FAB (its centre), opening in that
 *   direction — tilted toward the screen centre so it never spills off an edge:
 *     · swipe DOWN → platforms fan below   (抖音 / 红果短剧 / B站)   — brand-coloured
 *     · swipe LEFT → sections fan left     (首页 / 搜索 / 历史)       — 搜索 is an action
 *     · swipe UP   → feeds fan above       (推荐 / 精选 / 直播)
 *
 *   UX affordances (in priority order):
 *   · FIRST-RUN HINT — three direction glints + a pill ("下滑 平台 · 左滑 栏目 ·
 *     上滑 内容") appear once, pointing at where each fan actually opens, and
 *     dismiss on first interaction (localStorage, once).
 *   · TOUCH TARGETS — pods are ≥44px with clear gaps (no stacking).
 *   · CONTEXT — each fan carries a caption; the section/feed fans show which
 *     platform/section they apply to (e.g. "栏目 · 红果短剧").
 *
 *   Keyboard mirrors the gestures: ArrowDown/Left/Up open the matching fan,
 *   Tab cycles the pods, Enter/Space selects, ArrowRight/Esc close.
 *   onNavigate(platform, section, feed) reports the full path.
 */

const FAN_DOCK_SHELL = `
<div class="vdock" data-dir="right" role="group" aria-label="悬浮导航" aria-expanded="false">
  <button class="vdock__hub" type="button" aria-haspopup="true" aria-label="滑动选择平台 / 栏目 / 内容">
    <span class="vdock__hub-status" aria-hidden="true">
      <svg class="vdock__hub-pf" viewBox="0 0 24 24" fill="none" stroke="currentColor"
           stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"></svg>
      <span class="vdock__hub-feed"></span>
    </span>
    <svg class="vdock__hub-x" viewBox="0 0 24 24" fill="none" stroke="currentColor"
         stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M12 5v14M5 12h14"/>
    </svg>
    <span class="vdock__hub-badge" hidden aria-hidden="true"></span>
  </button>
</div>
<div class="vdock__crumb" role="status" aria-live="polite"></div>`;

/* stroke icons · kept tiny and consistent */
const ICONS = {
  music:    '<path d="M9 18.5V6l10-2v12.5"/><circle cx="6.5" cy="18.5" r="2.4"/><circle cx="16.5" cy="16.5" r="2.4"/>',
  film:     '<rect x="3.5" y="3.5" width="17" height="17" rx="4.5"/><path d="M10 8.5v7l6-3.5z" fill="currentColor" stroke="none"/>',
  tv:       '<rect x="3" y="6.5" width="18" height="13" rx="2.5"/><path d="M8 3.5l4 3 4-3"/>',
  home:     '<path d="M4 11.5l8-7 8 7"/><path d="M6 10v9.5h12V10"/>',
  history:  '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3.2 2"/>',
  search:   '<circle cx="11" cy="11" r="6.5"/><path d="M15.8 15.8L20 20"/>',
  flame:    '<path d="M12 3.5c.9 3 3.6 4.7 3.6 8.1a3.6 3.6 0 01-7.2 0c0-1.5.6-2.7 1.5-3.7.5 1.1 1.4 1.6 2.1 1.2.9-.5.7-3.5 0-5.6z"/>',
  star:     '<path d="M12 4l2.3 4.7 5.2.8-3.8 3.7.9 5.2L12 16l-4.6 2.4.9-5.2L4.5 9.5l5.2-.8z"/>',
  broadcast:'<circle cx="12" cy="13" r="1.6" fill="currentColor" stroke="none"/><path d="M8.8 9.8a4.8 4.8 0 000 6.4M15.2 9.8a4.8 4.8 0 010 6.4"/><path d="M6.6 7.6a7.6 7.6 0 000 10.8M17.4 7.6a7.6 7.6 0 010 10.8"/>'
};

/* the navigation · three levels. The order maps to the swipe directions
   (down / left / up). Each item: id, label, icon, type (dest|action), and
   platforms carry a brand colour. */
const LEVELS = [
  { title: '平台', dir: 'down', items: [
    { id: 'douyin',  label: '抖音',     icon: 'music', brand: '#25f4ee', type: 'dest' },
    { id: 'hongguo', label: '红果短剧', icon: 'film',  brand: '#ff8a3c', type: 'dest' },
    { id: 'bili',    label: 'B站',      icon: 'tv',    brand: '#fb7299', type: 'dest' }
  ]},
  { title: '栏目', dir: 'left', items: [
    { id: 'home',    label: '首页', icon: 'home',    type: 'dest' },
    { id: 'search',  label: '搜索', icon: 'search',  type: 'action' },
    { id: 'history', label: '历史', icon: 'history', type: 'dest' }
  ]},
  { title: '内容', dir: 'up', items: [
    { id: 'recommend', label: '推荐', icon: 'flame',     type: 'dest' },
    { id: 'featured',  label: '精选', icon: 'star',      type: 'dest' },
    { id: 'live',      label: '直播', icon: 'broadcast', type: 'dest' }
  ]}
];

/* fan geometry · spoke angle per direction (deg, screen coords, y down), and
   how far the fan spreads. Pods are 44px (≥ touch guideline) on a wide arc so
   adjacent pods keep a clear gap. When the FAB hugs an edge the down/up spokes
   tilt toward the screen centre (the geometric minimum) so the arc never clips. */
const FAN_SPREAD = 96;                              // total arc, degrees (3 pods, clear gaps)
const FAN_SPOKE_RIGHT = { down: 120, left: 180, up: 240 };   // FAB on the right → tilt left
const FAN_SPOKE_LEFT  = { down: 60,  left: 180, up: 300 };   // FAB on the left  → tilt right

/* ── build the dock ──────────────────────────────────────────── */
function createFanDock(host, opts = {}) {
  host.insertAdjacentHTML('beforeend', FAN_DOCK_SHELL);
  const dock = host.querySelector('.vdock');
  const hub = dock.querySelector('.vdock__hub');
  const hubBadge = hub.querySelector('.vdock__hub-badge');
  const hubPf = hub.querySelector('.vdock__hub-pf');       // current-platform icon (brand)
  const hubFeed = hub.querySelector('.vdock__hub-feed');   // current content (feed) label
  const crumb = host.querySelector('.vdock__crumb');

  /* ── arc-title ring · three curved labels around the FAB, each at its own
        direction (内容 top · 栏目 left · 平台 bottom), so the hub reads as a
        compass: "this way = that menu". textPath bends the text along the arc. */
  const uid = 'vdr' + Math.random().toString(36).slice(2, 7);
  const ring = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  ring.setAttribute('class', 'vdock__ring');
  ring.setAttribute('viewBox', '0 0 76 76');
  ring.setAttribute('aria-hidden', 'true');
  ring.innerHTML =
    `<defs>` +
      `<path id="${uid}-top"    d="M18.5 10.1 A34 34 0 0 1 57.5 10.1"/>` +
      `<path id="${uid}-bottom" d="M52.4 68.8 A34 34 0 0 1 23.6 68.8"/>` +
      `<path id="${uid}-left"   d="M7.2 52.4 A34 34 0 0 1 7.2 23.6"/>` +
    `</defs>` +
    `<text class="vdock__ring-title" data-dir="up"><textPath href="#${uid}-top" startOffset="50%" text-anchor="middle" dominant-baseline="middle">内容</textPath></text>` +
    `<text class="vdock__ring-title" data-dir="down"><textPath href="#${uid}-bottom" startOffset="50%" text-anchor="middle" dominant-baseline="middle">平台</textPath></text>` +
    `<text class="vdock__ring-title" data-dir="left"><textPath href="#${uid}-left" startOffset="50%" text-anchor="middle" dominant-baseline="middle">栏目</textPath></text>`;
  dock.appendChild(ring);
  // breadcrumb = three segments (platform › section › feed) · segments that the
  // OPEN fan depends on get highlighted, so the context is visible (P2)
  crumb.innerHTML =
    '<span class="vdock__crumb-seg" data-i="0"></span>' +
    '<span class="vdock__crumb-dot">›</span>' +
    '<span class="vdock__crumb-seg" data-i="1"></span>' +
    '<span class="vdock__crumb-dot">›</span>' +
    '<span class="vdock__crumb-seg" data-i="2"></span>';
  const crumbSegs = [...crumb.querySelectorAll('.vdock__crumb-seg')];

  const isRight = dock.dataset.dir !== 'left';
  const spokes = isRight ? FAN_SPOKE_RIGHT : FAN_SPOKE_LEFT;
  const buzz = (ms) => { try { navigator.vibrate && navigator.vibrate(ms); } catch (_) {} };

  /* ── build one fan per level · pods orbit the hub, caption at the fan's rim ── */
  const groups = {};                                  // dir -> { el, chips[], caption, index }
  LEVELS.forEach((group, gi) => {
    const spoke = spokes[group.dir];
    const f = document.createElement('div');
    f.className = 'vdock__fan';
    f.dataset.dir = group.dir;
    f.setAttribute('role', 'group');
    f.setAttribute('aria-label', group.title);

    const n = group.items.length;
    const half = FAN_SPREAD / 2;
    const step = n > 1 ? FAN_SPREAD / (n - 1) : 0;
    group.items.forEach((item, i) => {
      const c = document.createElement('button');
      c.className = 'vdock__chip' + (item.brand ? ' vdock__chip--brand' : '') +
                                   (item.type === 'action' ? ' vdock__chip--action' : '');
      c.dataset.item = item.id;
      c.dataset.group = gi;
      c.setAttribute('role', 'menuitem');
      c.setAttribute('aria-label', item.label);
      c.innerHTML =
        `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[item.icon] || ''}</svg>` +
        `<span>${item.label}</span>`;
      if (item.brand) c.style.setProperty('--vd-brand', item.brand);
      const a = spoke - half + i * step;
      c.style.setProperty('--a', a + 'deg');
      c.style.setProperty('--d', (i * 55) + 'ms');   // bloom stagger
      f.appendChild(c);
    });
    dock.appendChild(f);
    groups[group.dir] = { el: f, chips: [...f.querySelectorAll('.vdock__chip')], index: gi };
  });

  /* ── first-run hint · glints point at where each fan actually opens ── */
  const hint = document.createElement('div');
  hint.className = 'vdock__hint';
  hint.setAttribute('aria-hidden', 'true');
  ['down', 'left', 'up'].forEach((dir, i) => {
    const chev = document.createElement('span');
    chev.className = 'vdock__hint-chev';
    chev.style.setProperty('--a', spokes[dir] + 'deg');
    chev.style.animationDelay = (i * 0.45) + 's';   // teach down → left → up in turn
    chev.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>';
    hint.appendChild(chev);
  });
  const pill = document.createElement('div');
  pill.className = 'vdock__hint-pill';
  pill.textContent = '点击展开 · 滑动选 平台 / 栏目 / 内容';
  hint.appendChild(pill);
  dock.appendChild(hint);

  let hintTimer = null;
  function hideHint() {
    if (hintTimer) { clearTimeout(hintTimer); hintTimer = null; }
    if (!dock.classList.contains('is-hint')) return;
    dock.classList.remove('is-hint');
    try { localStorage.setItem('vdock-hint-seen', '1'); } catch (_) {}
  }
  function showHint() {
    let seen = false;
    try { seen = localStorage.getItem('vdock-hint-seen') === '1'; } catch (_) {}
    if (seen) return;
    dock.classList.add('is-hint');
    hintTimer = setTimeout(hideHint, 6500);
  }

  /* ── state · where the player actually is (platform › section › feed) ── */
  let openDir = null;                                 // null closed · 'down'|'left'|'up'
  let armed = false;                                  // expanded (FAB+ring) but no fan yet · tap-then-swipe
  let current = { platform: 'douyin', section: 'home', feed: 'recommend' };
  const itemLabel = (id) => {
    for (const g of LEVELS) { const it = g.items.find(x => x.id === id); if (it) return it.label; }
    return id;
  };

  function paint() {
    const expanded = !!(openDir || armed);
    dock.setAttribute('aria-expanded', expanded ? 'true' : 'false');
    dock.dataset.open = openDir || '';              // drives the arc-title highlight
    hub.setAttribute('aria-label', expanded ? '收起导航' : '展开导航');
    const p = LEVELS[0].items.find(x => x.id === current.platform);
    hubBadge.hidden = !p;
    if (p) hubBadge.style.background = p.brand;
    // FAB status · current platform icon (brand) + current content (feed) label
    if (p) {
      hubPf.innerHTML = ICONS[p.icon] || '';
      hubPf.style.color = p.brand;
      hubFeed.textContent = itemLabel(current.feed);
    }
    crumbSegs[0].textContent = itemLabel(current.platform);
    crumbSegs[1].textContent = itemLabel(current.section);
    crumbSegs[2].textContent = itemLabel(current.feed);
    // which breadcrumb segments the open fan depends on → highlight as context
    const ctxUpTo = openDir === 'left' ? 1 : openDir === 'up' ? 2 : 0;
    crumbSegs.forEach((s, i) => s.classList.toggle('is-ctx', ctxUpTo > i));
    crumb.classList.add('is-on');
    // current marks + only the open fan shows
    Object.values(groups).forEach(({ el, chips, index }) => {
      const curId = index === 0 ? current.platform : index === 1 ? current.section : current.feed;
      chips.forEach(c => c.classList.toggle('is-current', c.dataset.item === curId));
      el.classList.toggle('is-active', LEVELS[index].dir === openDir);
    });
  }

  function openLevel(dir) {
    hideHint();
    buzz(8);
    armed = false;                                   // a fan supersedes the armed state
    openDir = dir;
    paint();
    groups[dir]?.chips[0]?.focus({ preventScroll: true });
  }
  /* tap from the tucked state → fully expand the FAB + arc ring (armed), so
     the user sees the compass, THEN swipes a direction to open that fan. */
  function arm() {
    hideHint();
    buzz(8);
    armed = true;
    openDir = null;
    paint();
  }
  function close() {
    if (!openDir && !armed) return;
    buzz(6);
    openDir = null;
    armed = false;
    paint();
  }
  /* navigate commits instantly (state + toast) but can HOLD the fan open a
     beat so the pod's confirmation ripple is actually seen before it fades. */
  let closeT = null;
  function navigate(platformId, sectionId, feedId, hold = 0) {
    current = { platform: platformId, section: sectionId, feed: feedId };
    buzz(14);
    opts.onNavigate && opts.onNavigate(itemLabel(platformId), itemLabel(sectionId), itemLabel(feedId));
    if (closeT) { clearTimeout(closeT); closeT = null; }
    if (hold) closeT = setTimeout(close, hold);
    else close();
  }

  /* ── the FAB · a 3-way joystick · swipe direction = level ── */
  const THRESH = 26;
  let sx = 0, sy = 0, tracking = false, swiped = false;
  hub.addEventListener('pointerdown', e => {
    hideHint();
    tracking = true; swiped = false; sx = e.clientX; sy = e.clientY;
    try { hub.setPointerCapture(e.pointerId); } catch (_) {}   // keep moves even off the FAB
  });
  hub.addEventListener('pointermove', e => {
    if (!tracking) return;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    if (Math.hypot(dx, dy) < THRESH) return;
    tracking = false; swiped = true;                 // latch: one swipe per press
    if (Math.abs(dy) >= Math.abs(dx)) {
      if (dy > 0) openLevel('down');                 // swipe down → platforms below
      else        openLevel('up');                   // swipe up   → feeds above
    } else {
      if (dx < 0) openLevel('left');                 // swipe left → sections left
      else        close();                           // swipe right → close
    }
  });
  hub.addEventListener('pointerup', () => { tracking = false; });
  hub.addEventListener('pointercancel', () => { tracking = false; });
  hub.addEventListener('click', e => {
    e.stopPropagation();
    hideHint();
    if (swiped) { swiped = false; return; }          // ignore the synthetic click after a swipe
    if (openDir || armed) close();                   // tap collapses the expanded hub
    else arm();                                      // tap from tucked → expand FAB + ring (no fan yet)
  });

  /* ── the pods · act on tap · routed by which level they belong to ── */
  Object.values(groups).forEach(({ chips, index }) => {
    chips.forEach(chip => {
      chip.addEventListener('click', e => {
        e.stopPropagation();
        hideHint();
        // confirmation ripple · re-triggerable on rapid taps
        chip.classList.remove('is-picked');
        void chip.offsetWidth;                       // force reflow → restart the animation
        chip.classList.add('is-picked');
        clearTimeout(chip._rippleT);
        chip._rippleT = setTimeout(() => chip.classList.remove('is-picked'), 420);
        const id = chip.dataset.item;
        if (index === 0)      navigate(id, 'home', 'recommend', 160);        // platform → its home
        else if (index === 1) {                                             // section
          if (id === 'search') {
            buzz(14); opts.onAction && opts.onAction('search');
            if (closeT) { clearTimeout(closeT); closeT = null; }
            closeT = setTimeout(close, 160);                                // let the ripple show
          }
          else navigate(current.platform, id, 'recommend', 160);            // default feed
        }
        else                  navigate(current.platform, current.section, id, 160); // feed
      });
    });
  });

  /* ── outside tap + keyboard ── */
  document.addEventListener('click', e => {
    if ((openDir || armed) && !dock.contains(e.target)) close();
    if (dock.classList.contains('is-hint') && !dock.contains(e.target)) hideHint();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' || e.key === 'Backspace') {
      if (openDir || armed) { e.preventDefault(); close(); hub.focus(); }
      return;
    }
    const map = { ArrowDown: 'down', ArrowLeft: 'left', ArrowUp: 'up' };
    if (map[e.key]) { e.preventDefault(); openLevel(map[e.key]); return; }
    if (e.key === 'ArrowRight') { if (openDir || armed) { e.preventDefault(); close(); } return; }
    if ((e.key === 'Enter' || e.key === ' ') && document.activeElement?.classList.contains('vdock__chip')) {
      e.preventDefault(); document.activeElement.click();
    }
  });

  dock.setLive = () => {};
  paint();                                            // render breadcrumb + marks on load
  setTimeout(showHint, 600);                          // first-run affordance
  return { dock, open: () => openLevel('down'), close, arm,
           isOpen: () => !!(openDir || armed), level: () => openDir,
           current: () => ({ ...current }) };
}
