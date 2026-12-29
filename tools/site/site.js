/* site.js — the few things on the start page that move on request: films, the questions, the copy button.
   Without this file the page is complete: stills instead of films, every answer opens by itself (details).
   Nothing is stored, nothing is sent. */

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const dark = matchMedia('(prefers-color-scheme: dark)');

/* Films: they run while they are in view and stop on a tap. With reduced motion they wait for that tap. */
for (const box of document.querySelectorAll('[data-film]')) {
  const video = box.querySelector('video'); const button = box.querySelector('button');
  let wanted = !calm.matches; let seen = false;
  const source = () => (dark.matches && video.dataset.dark ? video.dataset.dark : video.dataset.src);
  const label = () => { const on = !video.paused; button.setAttribute('aria-label', on ? button.dataset.pause : button.dataset.play); button.classList.toggle('is-paused', !on); };
  const run = () => {
    if (wanted && seen) { if (!video.getAttribute('src')) video.src = source(); video.play().catch(() => {}); } else video.pause();
  };
  button.hidden = false;
  button.addEventListener('click', () => { wanted = video.paused; if (wanted) seen = true; run(); });
  video.addEventListener('playing', () => { box.classList.add('is-playing'); label(); });
  video.addEventListener('pause', label);
  dark.addEventListener('change', () => { box.classList.remove('is-playing'); video.removeAttribute('src'); video.load(); run(); });
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; run(); }, { threshold: 0.35 }).observe(box);
  label();
}

/* The questions: beside the picture one answer stays open. */
const wide = matchMedia('(min-width: 900px)');
for (const list of document.querySelectorAll('[data-answers]')) {
  list.addEventListener('click', (e) => {
    const summary = e.target.closest('summary'); if (summary && wide.matches && summary.parentElement.open) e.preventDefault();
  });
}

for (const button of document.querySelectorAll('[data-copy]')) {
  button.hidden = false;
  button.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(document.getElementById(button.dataset.copy).textContent); } catch { return; }
    const before = button.textContent; button.textContent = button.dataset.done; setTimeout(() => { button.textContent = before; }, 1800);
  });
}
