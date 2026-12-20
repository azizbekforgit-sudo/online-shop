// One smooth-scroll + animation clock for the whole page: GSAP's ticker drives Lenis, ScrollTrigger and the renderer.
import Lenis from 'lenis';

export const { gsap, ScrollTrigger } = window;           // loaded by classic <script> tags (vendor/gsap)
gsap.registerPlugin(ScrollTrigger);

export const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const lenis = new Lenis({ lerp: reduceMotion ? 1 : 0.09, smoothWheel: !reduceMotion, autoRaf: false });
lenis.on('scroll', ScrollTrigger.update);
gsap.ticker.add((time) => lenis.raf(time * 1000));
gsap.ticker.lagSmoothing(0);
window.__lenis = lenis;   // handy for debugging / tests
