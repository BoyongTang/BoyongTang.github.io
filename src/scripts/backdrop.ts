import { PILLARS } from '../data/pillars';
import { reducedMotion } from './motion';
import { LivingPillars, type Rect, type View } from './pillars-gl';

// The one sky behind every page: the living Pillars of Creation, fixed to the window.
//   explore  the home page and the parts' pages: the whole pillars, placed by src/scripts/explorer.ts;
//            the sky round them sits darker (PILLARS.dim) and the view moves gently with the mouse
//   page     a dimmed, softened stretch of the pillars behind a page of text
// Without WebGL 2 the page keeps a still copy of the image (html:not(.has-gl)).

type Mode = 'page' | 'explore';

const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const ease = (t: number) => 1 - Math.pow(1 - clamp01(t), 3);

export function initBackdrop(el: HTMLElement) {
  const html = document.documentElement;
  if (!html.classList.contains('has-gl')) return;
  const canvas = el.querySelector<HTMLCanvasElement>('[data-gl]')!;
  const mode = (el.dataset.mode ?? 'page') as Mode;
  const at = (el.dataset.at ?? '0.6 0.35').split(' ').map(Number) as [number, number];
  const zoom = Number(el.dataset.zoom ?? 1.4);
  const dimBase = Number(el.dataset.dim ?? 0.55);
  const wide = innerWidth / Math.max(1, innerHeight) >= 0.9 && innerWidth >= 700;
  const ex = mode === 'explore' ? document.querySelector<HTMLElement>('[data-ex]') : null;
  const basePhoto = html.dataset.photo || (wide ? PILLARS.variants.wide.src : PILLARS.variants.tall.src);

  let lp: LivingPillars | null = null;
  let sharpLoaded = basePhoto === '/sky/pillars-max.webp';
  let skyVisible = true;
  let rafId = 0;
  let cardFocus = window.__oqCardOpen ? 1 : 0;
  let cardTarget = cardFocus;
  const start = performance.now();
  let still = reducedMotion();

  // the pointer nudges the far layer a little
  const ptr = { x: 0, y: 0, tx: 0, ty: 0 };
  addEventListener(
    'pointermove',
    (ev) => {
      if (ev.pointerType !== 'mouse') return;
      ptr.tx = ev.clientX / innerWidth - 0.5;
      ptr.ty = ev.clientY / innerHeight - 0.5;
    },
    { passive: true },
  );

  const intro = mode === 'explore' && html.classList.contains('sky-intro') ? performance.now() : 0;

  let dirty = true;
  const IMG = PILLARS.size;

  /** The near layer's place on screen, before any camera move. */
  function baseRect(): Rect {
    const vw = innerWidth;
    const vh = innerHeight;
    const view = mode === 'explore' ? window.__oqView : undefined;
    if (view) return { ...view };
    const s = Math.max(vw / IMG.w, vh / IMG.h) * zoom;
    const w = IMG.w * s;
    const h = IMG.h * s;
    const x = Math.min(0, Math.max(vw - w, vw * 0.5 - at[0] * w));
    const y = Math.min(0, Math.max(vh - h, vh * 0.5 - at[1] * h));
    return { x, y: y - (mode === 'page' ? scrollY * 0.08 : 0), w, h };
  }

  const about = (r: Rect, cx: number, cy: number, k: number): Rect => ({ x: cx + (r.x - cx) * k, y: cy + (r.y - cy) * k, w: r.w * k, h: r.h * k });

  function frame(now: number) {
    if (!lp || lp.isContextLost()) return;
    const t = (now - start) / 1000;
    const vw = innerWidth;
    const vh = innerHeight;
    let rect = baseRect();
    let par: [number, number] = [0, 0];
    // smooth optical depth-of-field blur & gentle dimming when a star or profile card is open
    if (still) cardFocus = cardTarget;
    else if (Math.abs(cardTarget - cardFocus) > 0.003) cardFocus += (cardTarget - cardFocus) * 0.14;
    else cardFocus = cardTarget;

    // the explorer fills one screen and never scrolls; a page of text dims the sky behind it
    let dim = mode === 'explore' ? cardFocus * 0.16 : dimBase;
    // on the home page the sky round the pillars sits darker than the photo (the pillars keep their light)
    const v: Partial<View> = {
      skyDim: mode === 'explore' ? PILLARS.dim : 0,
      blur: mode === 'page' ? 1.1 : cardFocus * 0.85,
      life: still ? 0 : mode === 'page' ? 0.7 : 1,
    };

    let near: [number, number] = [0, 0];
    if (!still) {
      // a slow drift and the pointer move the far layer against the near one
      ptr.x += (ptr.tx - ptr.x) * 0.04;
      ptr.y += (ptr.ty - ptr.y) * 0.04;
      par = [Math.sin(t * 0.05) * 14 + ptr.x * 26, Math.cos(t * 0.037) * 10 + ptr.y * 18];
      // and the near layer (the pillars, and the parts on them) a little the other way, so the whole
      // scene moves in depth with the mouse
      near = [-ptr.x * 12, -ptr.y * 8];
      if (mode === 'page') par[1] += Math.min(vh, scrollY) * 0.03;
    }

    if (intro) {
      const p = ease((now - intro) / 3000);
      rect = about(rect, vw * 0.65, vh * 0.45, 1 + 0.1 * (1 - p));
      dim = Math.max(dim, 1 - p);
    }
    rect.x += near[0];
    rect.y += near[1];
    if (ex) {
      ex.style.setProperty('--nx', `${near[0].toFixed(2)}px`);
      ex.style.setProperty('--ny', `${near[1].toFixed(2)}px`);
    }

    // big shifts tear the photo where near meets far: keep the parallax a gentle one
    const m = Math.hypot(par[0], par[1]);
    if (m > 36) par = [(par[0] * 36) / m, (par[1] * 36) / m];
    lp.set({ ...v, rect, par, dim });
    lp.draw(still ? 0 : t);
  }

  // dim, soft pages need fewer pixels and frames
  const fps = mode === 'page' ? 30 : 45;
  let last = 0;
  let lastView = '';

  const needsContinuousLoop = (now: number) => {
    if (document.hidden || !lp || lp.isContextLost()) return false;
    if (mode === 'explore' && !skyVisible) return false;
    if (!still && Math.abs(cardTarget - cardFocus) > 0.003) return true;
    return !still || (intro > 0 && now - intro < 3100);
  };

  function kick(markDirty = false) {
    if (markDirty) dirty = true;
    if (!lp || lp.isContextLost() || document.hidden || rafId) return;
    rafId = requestAnimationFrame(loop);
  }

  const loop = () => {
    rafId = 0;
    // one clock for everything (frame timestamps can trail performance.now() a little)
    const now = performance.now();
    if (document.hidden || !lp || lp.isContextLost()) return;
    // the explorer moved the camera
    if (mode === 'explore' && window.__oqView) {
      const v = window.__oqView;
      const key = `${v.x.toFixed(1)},${v.y.toFixed(1)},${v.w.toFixed(1)}`;
      if (key !== lastView) {
        lastView = key;
        dirty = true;
      }
    }
    const animating = needsContinuousLoop(now);
    if (!animating && !dirty) return;
    if (dirty || now - last >= 1000 / fps - 2) {
      last = now;
      dirty = false;
      frame(now);
    }
    if (needsContinuousLoop(now) || dirty) {
      rafId = requestAnimationFrame(loop);
    }
  };

  addEventListener('oq:motion', () => {
    still = reducedMotion();
    kick(true);
  });
  addEventListener('oq:view', () => {
    if (skyVisible) kick(true);
  });
  addEventListener('oq:card', () => {
    cardTarget = window.__oqCardOpen ? 1 : 0;
    if (skyVisible) kick(true);
  });
  addEventListener(
    'scroll',
    () => {
      if (mode === 'page' || skyVisible) kick(true);
    },
    { passive: true },
  );
  addEventListener('resize', () => kick(true));
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) kick(true);
  });

  // Pause the continuous 45fps WebGL loop once the home page has scrolled past the pillars into the
  // second screen (which is 92% opaque dark), and resume seamlessly just before scrolling back up.
  if (ex && html.classList.contains('scrolls') && 'IntersectionObserver' in window) {
    new IntersectionObserver(
      (entries) => {
        const vis = entries[0]?.isIntersecting ?? true;
        if (vis === skyVisible) return;
        skyVisible = vis;
        if (vis) kick(true);
      },
      { rootMargin: '180px 0px 0px 0px' },
    ).observe(ex);
  }

  function loadSharp() {
    if (sharpLoaded || !lp) return;
    sharpLoaded = true;
    const im = new Image();
    im.decoding = 'async';
    im.onload = () => {
      lp?.replacePhoto(im);
      kick(true);
    };
    im.src = '/sky/pillars-max.webp';
  }

  // Gracefully fall back to the still image if the browser reclaims the WebGL context
  canvas.addEventListener('webglcontextlost', (ev) => {
    ev.preventDefault();
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    el.classList.remove('is-live');
    html.classList.remove('has-gl');
  });

  canvas.addEventListener('webglcontextrestored', () => {
    const src = sharpLoaded || window.__oqSharpen ? '/sky/pillars-max.webp' : basePhoto;
    LivingPillars.create(canvas, src, '/sky/pillars-maps.png').then((p) => {
      if (!p) return;
      lp = p;
      lp.setScale(mode === 'page' ? 0.6 : 1);
      html.classList.add('has-gl');
      el.classList.add('is-live');
      kick(true);
    });
  });

  LivingPillars.create(canvas, basePhoto, '/sky/pillars-maps.png').then((p) => {
    if (!p) {
      // no WebGL after all: show the still image instead
      html.classList.remove('has-gl');
      html.classList.add('sky-ready');
      return;
    }
    lp = p;
    lp.setScale(mode === 'page' ? 0.6 : 1);
    frame(performance.now());
    el.classList.add('is-live');
    // the parts on the home page come out with the sky
    requestAnimationFrame(() => html.classList.add('sky-ready'));
    if (window.__oqSharpen) loadSharp();
    else addEventListener('pillars:sharpen', loadSharp, { once: true });
    kick();
  });
}
