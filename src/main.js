import { ChessBoard } from 'chess-board-nyp';
import PgnViewer from './PgnViewer.js';
import { createInfoPanel } from './InfoPanel.js';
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

// Every input the backend JSON shape accepts: standard tags (also FEN), a top-level opening, and moves with
// comment, nags, variations, best_moves and extra fields. The moves are legal from the FEN start position.
const SAMPLE_JSON = `{
  "headers": {
    "Event": "Eksempelturnering",
    "Site": "København",
    "Date": "2024.05.12",
    "EventDate": "2024.05.10",
    "Round": "3",
    "White": "Hansen, Mette",
    "WhiteElo": "2110",
    "Black": "Larsen, Jens",
    "BlackElo": "2045",
    "Result": "1-0",
    "FEN": "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
    "MyTag": "eksempel"
  },
  "opening": { "name": "King's Pawn Game", "eco": "B00" },
  "moves": [
    {
      "id": 10,
      "san": "e4",
      "opening": "King's Pawn Game",
      "eval": 4,
      "is_analysed": true,
      "comment": "Det mest almindelige første træk.",
      "nags": [1, 14],
      "best_moves": [
        { "id": 3822, "san": "e5", "eval": 12, "score_cp": 120, "mate_in": null },
        { "id": 3833, "san": "c5", "eval": 11, "score_cp": 110, "mate_in": null }
      ],
      "variations": [
        [
          { "id": 11, "san": "d4", "eval": 3, "is_analysed": false, "comment": "Dronningegambit-idé.", "nags": [], "variations": [] }
        ]
      ]
    },
    {
      "id": 100,
      "san": "c5",
      "opening": "Sicilian Defence",
      "eval": -4,
      "is_analysed": true,
      "comment": null,
      "nags": [6],
      "variations": [
        [
          { "id": 101, "san": "e5", "eval": 0, "is_analysed": false, "comment": "Alternativ til c5.", "nags": [], "variations": [] }
        ]
      ]
    },
    {
      "id": 102,
      "san": "Nf3",
      "opening": "Open Sicilian",
      "eval": 2,
      "is_analysed": true,
      "comment": "Hvid udvikler med træk mod centrum.",
      "nags": [],
      "best_moves": [
        { "id": 3901, "san": "d6", "eval": 3, "score_cp": 30, "mate_in": null },
        { "id": 3902, "san": "Nc6", "eval": 2, "score_cp": 25, "mate_in": null }
      ],
      "variations": []
    }
  ]
}`;

const root = document.querySelector('#pgn-root');
const boardRoot = document.querySelector('#board-root');
const locale = detectLocale();
// The page owns the board: the viewer shows and reads it, but never creates one.
const board = new ChessBoard(boardRoot, { locale, controls: true, promotion: 'ask' });
const viewer = new PgnViewer(root, { board, details: true, locale });
viewer.setBestMoves(true);
board.element.addEventListener('chessboard:change', (event) => viewer.handleBoardChange(event.detail));
// The settings gear and the info button are shown in the page's mini menu, to the right of the clear button.
// The info overlay is placed over the viewer.
const info = createInfoPanel({ viewer });
document.querySelector('#menu-settings').append(viewer.settingsElement, info.button);
viewer.element.append(info.element);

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
