import { initLang, setLang, onLang, t, translateNode } from './i18n.js';
import { lenis, gsap, ScrollTrigger, reduceMotion } from './scroll.js';
import { initScene, COLORWAYS } from './scene.js';

const PRICE = 189;
const money = `$${PRICE}`;
const SIZES = [38, 39, 40, 41, 42, 43, 44, 45, 46];
const state = { color: 0, size: 42 };
let api = null;
let thumbs = [];
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

// ---------- language ----------
$$('.lang button').forEach((b) => b.addEventListener('click', () => setLang(b.dataset.lang)));
initLang();

// ---------- build shared UI ----------
$$('[data-swatches]').forEach((box) => {
  box.innerHTML = COLORWAYS.map((c, i) => `<button class="sw" type="button" data-i="${i}" style="--c:${c.css}" aria-pressed="false"><span class="vh" data-i18n="col.${c.id}"></span></button>`).join('');
  $$('.sw', box).forEach((b) => b.addEventListener('click', () => pickColor(+b.dataset.i)));
});
$('#sizes').innerHTML = SIZES.map((s) => `<button type="button" data-s="${s}" aria-pressed="false">${s}</button>`).join('');
$$('#sizes button').forEach((b) => b.addEventListener('click', () => pickSize(+b.dataset.s)));

const grid = $('#grid');
grid.innerHTML = COLORWAYS.map((c, i) => `
  <article class="pcard" data-i="${i}">
    <div class="ph"><img alt="" width="720" height="500" loading="lazy" hidden></div>
    <h3><span class="dot" style="--c:${c.css}"></span><span data-i18n="prod.name"></span> · <span data-i18n="col.${c.id}"></span></h3>
    <div class="tag" data-i18n="cat.tag"></div>
    <div class="row"><span class="price">${money}</span><button type="button" aria-pressed="false" data-i18n="cat.select"></button></div>
  </article>`).join('') + `
  <article class="pcard soon" aria-disabled="true">
    <div class="ph"><img alt="" width="720" height="500" hidden></div>
    <h3 data-i18n="cat.next"></h3><div class="tag" data-i18n="cat.nextsub"></div>
    <div class="row"><span class="price">—</span><button type="button" disabled data-i18n="cat.soon"></button></div>
  </article>`;
$$('.pcard[data-i] button').forEach((b) => b.addEventListener('click', () => pickColor(+b.closest('.pcard').dataset.i)));

$$('[data-price-from]').forEach((el) => { el.dataset.i18n = 'hero.price'; el.dataset.i18nVars = JSON.stringify({ price: money }); });
$$('[data-price]').forEach((el) => (el.textContent = money));

// ---------- state → UI ----------
function syncUI() {
  const c = COLORWAYS[state.color];
  $$('.sw').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.i === state.color)));
  $$('[data-color-name]').forEach((el) => { el.dataset.i18n = `col.${c.id}`; });
  $$('.pcard[data-i]').forEach((card) => {
    const on = +card.dataset.i === state.color; const b = $('button', card);
    b.setAttribute('aria-pressed', String(on)); b.dataset.i18n = on ? 'cat.selected' : 'cat.select';
  });
  $$('#sizes button').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.s === state.size)));
  const img = $('#buy-img');
  if (thumbs[state.color]) { img.src = thumbs[state.color]; img.hidden = false; img.alt = `${t('prod.name')} — ${t(`col.${c.id}`)}`; }
  translateNode(document);
  $('#buy-btn').textContent = t('buy.btn', { price: money });
}
function pickColor(i, animate = true) { state.color = i; api?.setColor(i, animate); syncUI(); }
function pickSize(s) { state.size = s; syncUI(); }
onLang(() => {
  syncUI();
  $$('#dots button').forEach((b, i) => b.setAttribute('aria-label', t('a11y.section', { n: i + 1 })));
  buildMarquee();
});

// ---------- navigation ----------
$$('[data-goto]').forEach((a) => a.addEventListener('click', (e) => {
  e.preventDefault(); lenis.scrollTo($(a.dataset.goto), { duration: reduceMotion ? 0 : 1.6 });
}));
const sections = $$('[data-beat]');
const dots = $('#dots');
sections.forEach((sec, i) => {
  const b = document.createElement('button'); b.type = 'button';
  b.addEventListener('click', () => lenis.scrollTo(sec, { duration: 1.4 })); dots.appendChild(b);
  ScrollTrigger.create({ trigger: sec, start: 'top 55%', end: 'bottom 55%', onToggle: (s) => s.isActive && [...dots.children].forEach((d, j) => d.classList.toggle('on', j === i)) });
});
const progress = $('#progress');
ScrollTrigger.create({ start: 0, end: 'max', onUpdate: (s) => (progress.style.transform = `scaleX(${s.progress})`) });

// ---------- copy fades out just before the shoe travels to the next beat (so they never overlap) ----------
$$('.story section').forEach((sec) => gsap.to(sec, { opacity: 0, ease: 'none', scrollTrigger: { trigger: sec, start: 'bottom 90%', end: 'bottom 68%', scrub: true } }));

// ---------- reveals, counters ----------
$$('.reveal').forEach((el) => gsap.to(el, { opacity: 1, y: 0, duration: 1.1, ease: 'expo.out', scrollTrigger: { trigger: el, start: 'top 88%', toggleActions: 'play none none reverse' } }));
$$('[data-count]').forEach((el) => {
  const o = { v: 0 };
  gsap.to(o, { v: +el.dataset.count, duration: 1.6, ease: 'power3.out', scrollTrigger: { trigger: el, start: 'top 92%', toggleActions: 'play none none reset' }, onUpdate: () => (el.textContent = Math.round(o.v)) });
});

// ---------- magnetic buttons (desktop pointers only) ----------
if (matchMedia('(hover:hover)').matches && !reduceMotion) {
  $$('.btn, .pill').forEach((b) => {
    b.addEventListener('pointermove', (e) => { const r = b.getBoundingClientRect(); gsap.to(b, { x: (e.clientX - r.left - r.width / 2) * 0.28, y: (e.clientY - r.top - r.height / 2) * 0.35, duration: 0.4, ease: 'power3.out' }); });
    b.addEventListener('pointerleave', () => gsap.to(b, { x: 0, y: 0, duration: 0.7, ease: 'elastic.out(1,.5)' }));
  });
}

// ---------- drop countdown (a fake deadline kept per visitor) ----------
let target = 0;
try { target = +localStorage.getItem('nocta-drop') || 0; } catch { /* ignore */ }
if (target < Date.now()) { target = Date.now() + (3 * 86400 + 4 * 3600 + 12 * 60) * 1000; try { localStorage.setItem('nocta-drop', target); } catch { /* ignore */ } }
const pad = (n) => String(n).padStart(2, '0');
function tick() {
  let s = Math.max(0, Math.floor((target - Date.now()) / 1000));
  const d = Math.floor(s / 86400); s -= d * 86400; const h = Math.floor(s / 3600); s -= h * 3600; const m = Math.floor(s / 60); s -= m * 60;
  $('#t-d').textContent = pad(d); $('#t-h').textContent = pad(h); $('#t-m').textContent = pad(m); $('#t-s').textContent = pad(s);
}
tick(); setInterval(tick, 1000);
$('#drop-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const ok = $('#drop-email').checkValidity() && $('#drop-email').value.includes('.');
  const out = $('#drop-ok'); out.textContent = t(ok ? 'drop.ok' : 'drop.err'); out.classList.toggle('err', !ok);
  // real project: POST the email to a form service here
});

// ---------- marquee that speeds up with scroll velocity ----------
let marqueeAnim = null; let marqueeRate = 1, marqueeDir = 1;
function buildMarquee() {
  const track = $('#marquee'); const txt = t('mq');
  const group = `<span>${txt}</span>`.repeat(3);
  track.innerHTML = group + group;
  marqueeAnim?.cancel();
  if (reduceMotion) return;
  marqueeAnim = track.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-50%)' }], { duration: 38000, iterations: Infinity });
}
lenis.on('scroll', ({ velocity }) => { if (Math.abs(velocity) > 0.3) marqueeDir = velocity < 0 ? -1 : 1; marqueeRate = 1 + Math.min(6, Math.abs(velocity) * 0.35); });
gsap.ticker.add(() => {
  if (!marqueeAnim) return;
  marqueeRate += (1 - marqueeRate) * 0.04;
  marqueeAnim.playbackRate = marqueeRate * marqueeDir;
});

// ---------- size finder ----------
const foot = $('#foot');
function sizeFromFoot() {
  const L = +foot.value;
  const eu = Math.round((L + 1.5) * 1.5 * 2) / 2;
  const us = eu - 33; const uk = us - 1;
  $('#foot-val').textContent = `${L.toFixed(1)} ${t('unit.cm')}`;
  $('#s-eu').textContent = eu; $('#s-us').textContent = us; $('#s-uk').textContent = uk;
  const near = SIZES.reduce((a, s) => (Math.abs(s - eu) < Math.abs(a - eu) ? s : a), SIZES[0]);
  if (near !== state.size) { state.size = near; $$('#sizes button').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.s === near))); }
}
foot.addEventListener('input', sizeFromFoot);

// ---------- demo checkout ----------
$('#buy-btn').addEventListener('click', () => {
  const c = COLORWAYS[state.color];
  $('#dlg-line').textContent = `${t(`col.${c.id}`)} · EU ${state.size}`;
  $('#dlg-price').textContent = money;
  const img = $('#dlg-img'); if (thumbs[state.color]) { img.src = thumbs[state.color]; img.hidden = false; } else img.hidden = true;
  $('#dlg').showModal();
});

// ---------- start ----------
buildMarquee();
syncUI();
const bar = $('#loader-bar');
const loaderEl = $('#loader');
const heroEls = ['#hero .kicker', '#hero h1', '#hero .lead', '#hero .hero-row'];
gsap.set(heroEls, { opacity: 0, y: 34 });
const hideLoader = () => {
  loaderEl.classList.add('done');
  gsap.to(heroEls, { opacity: 1, y: 0, duration: 1.4, ease: 'expo.out', stagger: 0.12, delay: 0.25 });
};
try {
  api = await initScene({ onProgress: (p) => (bar.style.transform = `scaleX(${p})`) });
} catch (err) {
  console.error(err);
  document.documentElement.classList.add('nogl');
}
sizeFromFoot();
hideLoader();
ScrollTrigger.refresh();
if (api) {
  api.setColor(state.color, false);
  try {
    thumbs = await api.renderThumbs();
    $$('.pcard .ph img').forEach((img, i) => {
      const src = thumbs[i] ?? thumbs[0]; img.src = src; img.hidden = false;
      img.alt = i < COLORWAYS.length ? `${t('prod.name')} — ${t(`col.${COLORWAYS[i].id}`)}` : '';
    });
  } catch (err) { console.warn('thumbnails failed', err); }
  syncUI();
}
