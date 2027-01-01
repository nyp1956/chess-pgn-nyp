import './styles/board-setup.scss';
import { DEFAULT_LOCALE, translate } from './i18n.js';
import { buildFen, castlingAllowed, checkSetup, parseFen, START_FEN } from './setup-fen.js';

// Dialog for setting up a position. The user places pieces on the board, chooses the side to move and the castling
// rights, and "Brug stilling" calls onApply(fen) and closes the dialog. open(fen) shows the dialog for a position.

const FILES = 'abcdefgh';
const ERASER = '';
const CASTLING_NOTATION = { K: 'O-O', Q: 'O-O-O', k: 'O-O', q: 'O-O-O' };
// White pieces are drawn with outlined glyphs and black pieces with filled ones, both coloured by the text colour.
const PIECES = [
  { type: 'K', name: 'king', white: '♔', black: '♚' },
  { type: 'Q', name: 'queen', white: '♕', black: '♛' },
  { type: 'R', name: 'rook', white: '♖', black: '♜' },
  { type: 'B', name: 'bishop', white: '♗', black: '♝' },
  { type: 'N', name: 'knight', white: '♘', black: '♞' },
  { type: 'P', name: 'pawn', white: '♙', black: '♟' },
];

let instanceCount = 0;

function pieceInfo(letter) {
  const isWhite = letter === letter.toUpperCase();
  const piece = PIECES.find(({ type }) => type === letter.toUpperCase());
  return { name: piece.name, color: isWhite ? 'white' : 'black', glyph: isWhite ? piece.white : piece.black };
}

export function createBoardSetup({ onApply, locale = DEFAULT_LOCALE }) {
  let currentLocale = locale;
  const t = (key) => translate(currentLocale, key);
  // Radio buttons with the same name form one group, so each dialog needs its own name.
  const turnGroupName = `pgn-board-setup-turn-${++instanceCount}`;
  // Piece letter, or ERASER. The board is a map from square to piece letter, as in setup-fen.js.
  let board = {};
  let tool = 'P';

  const dialog = document.createElement('dialog');
  dialog.className = 'pgn-board-setup';

  const title = document.createElement('h2');
  title.className = 'pgn-board-setup__title';

  const palette = document.createElement('div');
  palette.className = 'pgn-board-setup__palette';
  const toolButtons = new Map();
  const createToolButton = (letter) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'pgn-board-setup__tool';
    if (letter === ERASER) button.classList.add('pgn-board-setup__tool--eraser');
    button.addEventListener('click', () => {
      tool = letter;
      updateTools();
    });
    toolButtons.set(letter, button);
    return button;
  };
  for (const { type } of PIECES) palette.append(createToolButton(type), createToolButton(type.toLowerCase()));
  palette.append(createToolButton(ERASER));

  const boardElement = document.createElement('div');
  boardElement.className = 'pgn-board-setup__board';
  const squares = new Map();
  for (let rank = 8; rank >= 1; rank -= 1) {
    for (const [fileIndex, file] of [...FILES].entries()) {
      const square = `${file}${rank}`;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'pgn-board-setup__square';
      if ((fileIndex + rank) % 2 === 1) button.classList.add('pgn-board-setup__square--dark');
      button.addEventListener('click', () => placePiece(square));
      squares.set(square, button);
      boardElement.append(button);
    }
  }

  const createOption = (type, value) => {
    const label = document.createElement('label');
    label.className = 'pgn-board-setup__option';
    const input = document.createElement('input');
    input.type = type;
    input.value = value;
    if (type === 'radio') input.name = turnGroupName;
    const text = document.createElement('span');
    label.append(input, text);
    return { label, input, text };
  };
  const turnLegend = document.createElement('legend');
  const turnOptions = { w: createOption('radio', 'w'), b: createOption('radio', 'b') };
  const turnFieldset = document.createElement('fieldset');
  turnFieldset.append(turnLegend, turnOptions.w.label, turnOptions.b.label);
  const castlingLegend = document.createElement('legend');
  const castlingOptions = Object.fromEntries([...'KQkq'].map((right) => [right, createOption('checkbox', right)]));
  const castlingFieldset = document.createElement('fieldset');
  castlingFieldset.append(castlingLegend, ...Object.values(castlingOptions).map((option) => option.label));
  const options = document.createElement('div');
  options.className = 'pgn-board-setup__options';
  options.append(turnFieldset, castlingFieldset);

  const error = document.createElement('p');
  error.className = 'pgn-board-setup__error';
  error.setAttribute('role', 'alert');
  error.hidden = true;

  const createActionButton = (onClick) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'pgn-board-setup__action';
    button.addEventListener('click', onClick);
    return button;
  };
  const startButton = createActionButton(() => setPosition(START_FEN));
  const clearButton = createActionButton(() => {
    board = {};
    hideError();
    render();
  });
  const cancelButton = createActionButton(() => dialog.close());
  const applyButton = createActionButton(apply);
  const actions = document.createElement('div');
  actions.className = 'pgn-board-setup__actions';
  actions.append(startButton, clearButton, cancelButton, applyButton);

  dialog.append(title, palette, boardElement, options, error, actions);

  function placePiece(square) {
    if (tool === ERASER) delete board[square];
    else board[square] = tool;
    hideError();
    render();
  }

  function setPosition(fen) {
    const parsed = parseFen(fen);
    board = parsed.board;
    for (const [value, option] of Object.entries(turnOptions)) option.input.checked = value === parsed.turn;
    for (const [right, option] of Object.entries(castlingOptions)) option.input.checked = parsed.castling.includes(right);
    hideError();
    render();
  }

  // A castling right that the board does not allow is shown disabled, and is left out of the FEN.
  function render() {
    for (const [square, button] of squares) {
      const letter = board[square];
      button.textContent = letter ? pieceInfo(letter).glyph : '';
      button.setAttribute('aria-label', `${square}: ${letter ? describePiece(letter) : t('setup.empty')}`);
    }
    const allowed = castlingAllowed(board);
    for (const [right, option] of Object.entries(castlingOptions)) option.input.disabled = !allowed.includes(right);
  }

  function describePiece(letter) {
    const { name, color } = pieceInfo(letter);
    return `${t(`setup.${color}`)} ${t(`piece.${name}`)}`;
  }

  function updateTools() {
    for (const [letter, button] of toolButtons) button.setAttribute('aria-pressed', String(letter === tool));
  }

  function showError(message) {
    error.textContent = message;
    error.hidden = false;
  }

  function hideError() {
    error.textContent = '';
    error.hidden = true;
  }

  function apply() {
    const setup = {
      board,
      turn: Object.keys(turnOptions).find((value) => turnOptions[value].input.checked) ?? 'w',
      castling: Object.keys(castlingOptions).filter((right) => castlingOptions[right].input.checked),
    };
    const problem = checkSetup(setup);
    if (problem) {
      showError(problem === 'check' ? t('setup.errorCheck') : t('setup.errorInvalid'));
      return;
    }
    dialog.close();
    onApply(buildFen(setup));
  }

  function applyLocale() {
    dialog.setAttribute('aria-label', t('setup.label'));
    title.textContent = t('setup.label');
    palette.setAttribute('aria-label', t('setup.tools'));
    for (const [letter, button] of toolButtons) {
      if (letter === ERASER) {
        button.textContent = t('setup.eraser');
        button.title = t('setup.eraser');
        button.setAttribute('aria-label', t('setup.eraser'));
      } else {
        const { glyph } = pieceInfo(letter);
        button.textContent = glyph;
        button.title = describePiece(letter);
        button.setAttribute('aria-label', describePiece(letter));
      }
    }
    turnLegend.textContent = t('setup.turn');
    turnOptions.w.text.textContent = t('setup.white');
    turnOptions.b.text.textContent = t('setup.black');
    castlingLegend.textContent = t('setup.castling');
    for (const [right, option] of Object.entries(castlingOptions)) {
      const color = right === right.toUpperCase() ? 'setup.white' : 'setup.black';
      option.text.textContent = `${t(color)} ${CASTLING_NOTATION[right]}`;
    }
    startButton.textContent = t('setup.startPosition');
    clearButton.textContent = t('setup.clear');
    cancelButton.textContent = t('setup.cancel');
    applyButton.textContent = t('setup.apply');
    render();
    updateTools();
  }

  applyLocale();
  return {
    element: dialog,
    open(fen = START_FEN) {
      setPosition(fen);
      dialog.showModal();
    },
    setLocale(value) {
      currentLocale = value;
      applyLocale();
    },
  };
}
