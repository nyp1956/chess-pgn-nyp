import { ChessBoard } from 'chess-board-nyp';
import PgnViewer from './PgnViewer.js';
import { detectLocale, translate } from './i18n.js';
import './styles/page.scss';

const SAMPLE_PGN = `[Event "Eksempelturnering"]
[Site "København"]
[Date "2024.05.12"]
[Round "3"]
[White "Hansen, Mette"]
[WhiteElo "2110"]
[Black "Larsen, Jens"]
[BlackElo "2045"]
[Result "1-0"]
[ECO "C84"]

1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 {Morphy-forsvaret} 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 d6 8. c3 O-O (8... Na5 9. Bc2 c5) 9. h3 Nb8 10. d4 Nbd7 1-0`;

// Same game as the PGN sample, in the backend JSON shape: standard tag names plus one move list.
const SAMPLE_JSON = `{
  "headers": {
    "Event": "Eksempelturnering",
    "Site": "København",
    "Date": "2024.05.12",
    "Round": "3",
    "White": "Hansen, Mette",
    "Black": "Larsen, Jens",
    "Result": "1-0"
  },
  "moves": [
    { "san": "e4", "variations": [[{ "san": "d4" }]] },
    { "san": "e5", "variations": [[{ "san": "c5" }]] },
    { "san": "Nf3" },
    { "san": "Nc6" },
    { "san": "Bb5" },
    { "san": "a6" }
  ]
}`;

const root = document.querySelector('#pgn-root');
const boardRoot = document.querySelector('#board-root');
const locale = detectLocale();
// The page owns the board: the viewer shows and reads it, but never creates one.
const board = new ChessBoard(boardRoot, { locale, controls: true, promotion: 'ask' });
const viewer = new PgnViewer(root, { board, details: true, locale });
board.element.addEventListener('chessboard:change', (event) => viewer.handleBoardChange(event.detail));
// The settings gear is shown in the page's mini menu, to the right of the clear button.
document.querySelector('#menu-settings').append(viewer.settingsElement);

const languageInput = document.querySelector('#language');
const fileInput = document.querySelector('#pgn-file');
const textInput = document.querySelector('#pgn-text');
const sizeInput = document.querySelector('#board-size');
const textSizeInput = document.querySelector('#text-size');
const fontFamilyInput = document.querySelector('#font-family');
const variantForm = document.querySelector('#variant-form');
const variantInput = document.querySelector('#variant-text');
const errorBox = document.querySelector('#pgn-error');

// Sets the language of the page texts. The viewer and board are changed separately,
// so nodes inside #pgn-root are skipped: the board uses its own data-i18n keys.
function pageNodes(selector) {
  return [...document.querySelectorAll(selector)].filter((node) => !root.contains(node));
}

function translatePage(locale) {
  document.documentElement.lang = locale;
  pageNodes('[data-i18n]').forEach((node) => {
    node.textContent = translate(locale, node.dataset.i18n);
  });
  pageNodes('[data-i18n-placeholder]').forEach((node) => {
    node.placeholder = translate(locale, node.dataset.i18nPlaceholder);
  });
  pageNodes('[data-i18n-aria-label]').forEach((node) => {
    node.setAttribute('aria-label', translate(locale, node.dataset.i18nAriaLabel));
  });
}

languageInput.value = viewer.locale;
translatePage(viewer.locale);
languageInput.addEventListener('change', () => {
  viewer.setLocale(languageInput.value);
  board.configure({ locale: viewer.locale });
  translatePage(viewer.locale);
  clearError();
});

function showError(error) {
  errorBox.textContent = error.message;
  errorBox.hidden = false;
}

function clearError() {
  errorBox.textContent = '';
  errorBox.hidden = true;
}

function load(text) {
  try {
    viewer.loadPgn(text);
    clearError();
  } catch (error) {
    showError(error);
  }
}

function loadJson(text) {
  try {
    viewer.loadGameJson(JSON.parse(text));
    clearError();
  } catch (error) {
    showError(error);
  }
}

fileInput.addEventListener('change', async () => {
  const file = fileInput.files[0];
  if (!file) return;
  const text = await file.text();
  if (file.name.toLowerCase().endsWith('.json')) loadJson(text);
  else load(text);
});

document.querySelector('#load-text').addEventListener('click', () => load(textInput.value));
document.querySelector('#load-sample').addEventListener('click', () => {
  textInput.value = SAMPLE_PGN;
  load(SAMPLE_PGN);
});
document.querySelector('#load-json-sample').addEventListener('click', () => loadJson(SAMPLE_JSON));
document.querySelector('#clear-game').addEventListener('click', () => {
  viewer.clear();
  fileInput.value = '';
  textInput.value = '';
  variantInput.value = '';
  clearError();
});

// The board's width comes from its parent column, so the slider only sets that column's width.
const setBoardColumn = () => root.style.setProperty('--board-column', `${sizeInput.value}px`);
sizeInput.addEventListener('input', setBoardColumn);
setBoardColumn();

// The text size can also be changed in the viewer's gear panel, so this slider follows the viewer's value.
textSizeInput.value = String(viewer.textScale);
textSizeInput.addEventListener('input', () => viewer.setTextScale(Number(textSizeInput.value)));
viewer.element.addEventListener('textscalechange', (event) => {
  textSizeInput.value = String(event.detail.textScale);
});

// The font can also be changed in the viewer's gear panel, so this select follows the viewer's value.
fontFamilyInput.value = viewer.fontFamily;
fontFamilyInput.addEventListener('change', () => viewer.setFontFamily(fontFamilyInput.value));
viewer.element.addEventListener('fontfamilychange', (event) => {
  fontFamilyInput.value = event.detail.fontFamily;
});

variantForm.addEventListener('submit', (event) => {
  event.preventDefault();
  try {
    viewer.addVariant(variantInput.value);
    clearError();
  } catch (error) {
    showError(error);
  }
});

load(SAMPLE_PGN);
