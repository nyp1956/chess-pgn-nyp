import './styles/info-panel.scss';
import { translate } from './i18n.js';

// Info button for the page's mini menu, and an overlay that covers the viewer. The overlay describes the viewer's
// settings and the board's functions. It is built from JS, because translatePage skips the nodes inside #pgn-root.
const INFO_ICON = '<svg class="cw-themed-icon pgn-info__icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><path d="M12 10v6M12 7.5h.01"></path></svg>';

// [name key, description key] for each viewer setting. The names are the same as in the gear panel.
const VIEWER_SETTINGS = [
  ['settings.variations', 'info.viewer.variations'],
  ['settings.figurine', 'info.viewer.figurine'],
  ['settings.evaluation', 'info.viewer.evaluation'],
  ['settings.moveEvaluation', 'info.viewer.moveEvaluation'],
  ['settings.bestMoves', 'info.viewer.bestMoves'],
  ['settings.textSize', 'info.viewer.textSize'],
  ['settings.bestMoveWindow', 'info.viewer.bestMoveWindow'],
  ['settings.font', 'info.viewer.font'],
];

// Board keys: the name is info.board.<id> and the description is info.board.<id>.desc.
const BOARD_BUTTONS = ['play', 'start', 'back', 'forward', 'end', 'flip', 'download'];
const BOARD_SETTINGS = ['speed', 'pieceStyle', 'theme', 'coordinates', 'thinFrame', 'lastMoveArrow', 'bestMoveArrow', 'keyboard'];

// Returns { button, element }: the button goes in the mini menu, and the overlay is appended to the viewer's element.
export function createInfoPanel({ viewer }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'pgn-info__button';
  button.setAttribute('aria-expanded', 'false');
  button.innerHTML = INFO_ICON;

  const element = document.createElement('div');
  element.className = 'pgn-info';
  element.hidden = true;

  const panel = document.createElement('div');
  panel.className = 'pgn-info__panel';
  panel.setAttribute('role', 'dialog');

  const header = document.createElement('div');
  header.className = 'pgn-info__header';
  const title = document.createElement('h2');
  title.className = 'pgn-info__title';
  title.id = 'pgn-info-title';
  const closeButton = document.createElement('button');
  closeButton.type = 'button';
  closeButton.className = 'pgn-info__close';
  header.append(title, closeButton);

  const body = document.createElement('div');
  body.className = 'pgn-info__body';
  panel.setAttribute('aria-labelledby', title.id);
  panel.append(header, body);
  element.append(panel);

  function setOpen(open) {
    element.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    if (open) closeButton.focus();
  }

  button.addEventListener('click', () => setOpen(element.hidden));
  closeButton.addEventListener('click', () => setOpen(false));
  // A click on the dimmed area outside the panel closes the overlay, like Escape does.
  element.addEventListener('click', (event) => {
    if (event.target === element) setOpen(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !element.hidden) setOpen(false);
  });

  function applyLocale() {
    const t = (key) => translate(viewer.locale, key);
    button.setAttribute('aria-label', t('info.open'));
    button.title = t('info.open');
    title.textContent = t('info.open');
    closeButton.textContent = t('info.close');
    body.replaceChildren(
      section(t('info.viewerHeading'), VIEWER_SETTINGS.map(([name, desc]) => [t(name), t(desc)])),
      section(t('info.boardHeading'), BOARD_BUTTONS.map(boardEntry)),
      section(t('info.boardSettingsHeading'), BOARD_SETTINGS.map(boardEntry)),
    );

    function boardEntry(id) {
      return [t(`info.board.${id}`), t(`info.board.${id}.desc`)];
    }
  }

  viewer.element.addEventListener('localechange', applyLocale);
  applyLocale();

  return { button, element };
}

// Builds a section with a heading and a list of [name, description] pairs.
function section(heading, entries) {
  const wrapper = document.createElement('section');
  wrapper.className = 'pgn-info__section';
  const h3 = document.createElement('h3');
  h3.textContent = heading;
  const list = document.createElement('dl');
  list.className = 'pgn-info__list';
  for (const [name, description] of entries) {
    const dt = document.createElement('dt');
    dt.textContent = name;
    const dd = document.createElement('dd');
    dd.textContent = description;
    list.append(dt, dd);
  }
  wrapper.append(h3, list);
  return wrapper;
}
