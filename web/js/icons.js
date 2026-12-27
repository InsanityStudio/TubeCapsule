/**
 * Inline SVG icons. Unicode symbols (play, speaker, star, sun...) are avoided because
 * iOS renders many of them as colour emoji.
 */

const SPEAKER = '<path d="M3 9v6h4l5 5V4L7 9H3z"/>';
const STAR_PATH = 'M12 3l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.4l-5.7 3.1 1.2-6.4L2.8 9.7l6.4-.8z';
const stroke = (body) =>
  `<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</g>`;

const ICONS = {
  play: '<path d="M7 4v16l13-8z"/>',
  pause: '<path d="M6 4h4v16H6zM14 4h4v16h-4z"/>',
  volume: `${SPEAKER}${stroke('<path d="M15.5 8.5a5 5 0 010 7M18.5 5.5a9 9 0 010 13"/>')}`,
  volumeLow: `${SPEAKER}${stroke('<path d="M15.5 8.5a5 5 0 010 7"/>')}`,
  volumeMuted: `${SPEAKER}${stroke('<path d="M16 9l6 6M22 9l-6 6"/>')}`,
  theater: stroke('<rect x="2" y="6" width="20" height="12" rx="1"/>'),
  fullscreen: stroke('<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>'),
  star: `<path d="${STAR_PATH}"/>`,
  starOutline: stroke(`<path d="${STAR_PATH}"/>`),
  bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  sun: `<circle cx="12" cy="12" r="4.5"/>${stroke('<path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6L19 19M5 19l1.4-1.4M17.6 6.4L19 5"/>')}`,
  moon: '<path d="M20 14.5A8.5 8.5 0 019.5 4a8.5 8.5 0 1010.5 10.5z"/>',
  dot: '<circle cx="12" cy="12" r="7"/>',
  refresh: stroke('<path d="M20 11a8 8 0 10-2.3 6.7M20 4v7h-7"/>'),
  home: '<path d="M12 3L2 12h3v8h5v-6h4v6h5v-8h3z"/>',
  history: stroke('<path d="M4 11a8 8 0 112.3 6.7M4 4v7h7M12 8v5l3 2"/>'),
  caret: '<path d="M9 6v12l7-6z"/>',
  external: stroke('<path d="M7 17L17 7M9 7h8v8"/>')
};

export function icon(name) {
  return `<svg class="icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">${ICONS[name]}</svg>`;
}

/** Fills static `data-icon="name"` placeholders in the page shell. */
export function mountIcons(root = document) {
  root.querySelectorAll('[data-icon]').forEach((el) => {
    el.innerHTML = icon(el.dataset.icon);
  });
}
