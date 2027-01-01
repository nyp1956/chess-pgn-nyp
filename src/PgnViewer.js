import './styles/pgn-viewer.scss';
import { Chess } from 'chess.js';
import { NAGS, nagGroup, nagSymbol, formatPgn, isShownComment, lineFens, parsePgn, parseMoveText, recordMove, removeMovesAfter, findBranch, routeTo, boardPly, linePosition } from './pgn.js';
import { detectLocale, isLocale, tagLabel, toLocaleOpeningName, toLocaleSan, translate } from './i18n.js';
import { createInfoPanel } from './InfoPanel.js';
import { gameResponsePgn, openingSourceFromGameResponse } from './game-response.js';

const POSITION_CACHE_LIMIT = 1000;
// Shown on the evaluation bar for a mate; the board's bar is full at about 1000 centipawns.
const MATE_BAR_CENTIPAWNS = 10000;
// The best moves shown are within this many centipawns of the best move, from the side to move's view. The settings
// change it; the default is 50.
const BEST_MOVE_WINDOW = { min: 10, max: 200, step: 10, default: 50 };

const EVENT_TAGS = ['Event', 'Site', 'EventDate', 'Round'];
const OPENING_TAGS = ['Opening', 'ECO', 'Date', 'Eval'];
// Tags shown directly in the header; all other tags are behind the "Vis flere tags" button.
const SHOWN_TAGS = new Set([...EVENT_TAGS, ...OPENING_TAGS, 'White', 'Black', 'WhiteElo', 'BlackElo', 'Result', 'FEN', 'SetUp']);
const CHESS_BOARD_ICON = '<svg class="svg-inline--fa fa-chess-board" aria-hidden="true" focusable="false" viewBox="0 0 448 512"><path fill="currentColor" d="M64 32C28.7 32 0 60.7 0 96V416C0 451.3 28.7 480 64 480H384C419.3 480 448 451.3 448 416V96C448 60.7 419.3 32 384 32H64ZM128 96V160H192V96H256V160H320V96H384V160H320V224H384V288H320V352H384V416H320V352H256V416H192V352H128V416H64V352H128V288H64V224H128V160H64V96H128ZM192 224H256V160H192V224ZM192 288V224H128V288H192ZM256 288H192V352H256V288ZM256 288H320V224H256V288Z"></path></svg>';
const EVALUATE_GAME_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect fill="currentColor" x="3" y="12" width="4" height="9" rx="1"></rect><rect fill="currentColor" x="10" y="7" width="4" height="14" rx="1"></rect><rect fill="currentColor" x="17" y="3" width="4" height="18" rx="1"></rect></svg>';
// Same gear as the board's settings button.
const SETTINGS_ICON = '<svg class="pgn-viewer__icon" viewBox="0 0 512 512" aria-hidden="true" focusable="false"><path fill="currentColor" d="M495.9 166.6c3.2 8.7 .5 18.4-6.4 24.6l-43.3 39.4c1.1 8.3 1.7 16.8 1.7 25.4s-.6 17.1-1.7 25.4l43.3 39.4c6.9 6.2 9.6 15.9 6.4 24.6c-4.4 11.9-9.7 23.3-15.8 34.3l-4.7 8.1c-6.6 11-14 21.4-22.1 31.2c-5.9 7.2-15.7 9.6-24.5 6.8l-55.7-17.7c-13.4 10.3-28.2 18.9-44 25.4l-12.5 57.1c-2 9.1-9 16.3-18.2 17.8c-13.8 2.3-28 3.5-42.5 3.5s-28.7-1.2-42.5-3.5c-9.2-1.5-16.2-8.7-18.2-17.8l-12.5-57.1c-15.8-6.5-30.6-15.1-44-25.4L83.1 425.9c-8.8 2.8-18.6 .3-24.5-6.8c-8.1-9.8-15.5-20.2-22.1-31.2l-4.7-8.1c-6.1-11-11.4-22.4-15.8-34.3c-3.2-8.7-.5-18.4 6.4-24.6l43.3-39.4C64.6 273.1 64 264.6 64 256s.6-17.1 1.7-25.4L22.4 191.2c-6.9-6.2-9.6-15.9-6.4-24.6c4.4-11.9 9.7-23.3 15.8-34.3l4.7-8.1c6.6-11 14-21.4 22.1-31.2c5.9-7.2 15.7-9.6 24.5-6.8l55.7 17.7c13.4-10.3 28.2-18.9 44-25.4l12.5-57.1c2-9.1 9-16.3 18.2-17.8C227.3 1.2 241.5 0 256 0s28.7 1.2 42.5 3.5c9.2 1.5 16.2 8.7 18.2 17.8l12.5 57.1c15.8 6.5 30.6 15.1 44 25.4l55.7-17.7c8.8-2.8 18.6-.3 24.5 6.8c8.1 9.8 15.5 20.2 22.1 31.2l4.7 8.1c6.1 11 11.4 22.4 15.8 34.3zM256 336a80 80 0 1 0 0-160 80 80 0 0 0 0 160z"></path></svg>';

// PGN uses "?" and "????.??.??" for unknown values, so those count as missing.
const hasValue = (value) => typeof value === 'string' && /[^?.\s]/.test(value);

function joinKnown(headers, keys, separator = ' / ') {
  return keys.filter((key) => hasValue(headers[key])).map((key) => headers[key]).join(separator);
}

// The sign of a PGN Eval tag such as '+0.35', '-0,4' or '0.00'; text that is not a number is neutral.
function pgnEvaluation(text) {
  if (!hasValue(text)) return null;
  const value = Number.parseFloat(text.replace(',', '.'));
  return { text, sign: Math.sign(value) || 0 };
}

// A stored evaluation in pawns from White's view, e.g. 0.4 becomes '+0,4' in a Danish viewer.
function formatEvaluation(pawns, locale) {
  const text = pawns.toLocaleString(locale, { signDisplay: 'exceptZero', minimumFractionDigits: 1, maximumFractionDigits: 1 });
  // The sign comes from the shown tenth, so a value that shows as 0,0 is neutral.
  const tenths = Math.round(Math.abs(pawns) * 10);
  return { text, sign: tenths === 0 ? 0 : Math.sign(pawns) };
}

// A position evaluation from the evaluatePosition option (White's view), formatted like the header's evaluation.
// Mate is shown as M3, or -M3 when Black mates.
function formatPositionEvaluation(evaluation, locale) {
  if (Number.isInteger(evaluation?.mateIn)) {
    return { text: `${evaluation.mateIn < 0 ? '-' : ''}M${Math.abs(evaluation.mateIn)}`, sign: Math.sign(evaluation.mateIn) };
  }
  return typeof evaluation?.centipawns === 'number' ? formatEvaluation(evaluation.centipawns / 100, locale) : null;
}

// The SAN of a UCI move in the position, or the UCI text when the move is not legal there.
function sanFor(fen, uci) {
  try {
    return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san;
  } catch {
    return uci;
  }
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const SETTINGS_KEY = 'chess-pgn-nyp:settings';
// Text size in percent of the normal size. The CSS multiplies the text sizes by this.
const TEXT_SCALE = { min: 80, max: 160, step: 10, default: 100 };
// Font stacks for the viewer. 'default' is the page's font, so the viewer looks as before unless changed.
const FONT_FAMILIES = {
  default: '"Open Sans", Arial, sans-serif',
  serif: 'Georgia, "Times New Roman", serif',
  verdana: 'Verdana, Tahoma, sans-serif',
  mono: 'Consolas, "Courier New", monospace',
};
const isFontFamily = (value) => Object.hasOwn(FONT_FAMILIES, value);
const DEFAULT_SETTINGS = {
  variationList: false,
  figurine: true,
  evaluation: true,
  moveEvaluation: false,
  bestMoves: false,
  textScale: TEXT_SCALE.default,
  fontFamily: 'default',
  bestMoveWindowCp: BEST_MOVE_WINDOW.default,
};

const isTextScale = (value) => Number.isInteger(value)
  && value >= TEXT_SCALE.min
  && value <= TEXT_SCALE.max
  && value % TEXT_SCALE.step === 0;

const isBestMoveWindow = (value) => Number.isInteger(value)
  && value >= BEST_MOVE_WINDOW.min
  && value <= BEST_MOVE_WINDOW.max
  && value % BEST_MOVE_WINDOW.step === 0;

function containsLine(line, target) {
  return line === target
    || line.moves.some((move) => move.variations.some((variation) => containsLine(variation, target)))
    || (line.endVariations ?? []).some((variation) => containsLine(variation, target));
}

// A line from the backend's moves. Extra fields of a move (id, opening, eval, best_moves, ...) are kept as given.
// A variation is a list of moves that starts from the position before the move it is an alternative to.
function lineFromJson(moves, startFen) {
  const chess = new Chess(startFen);
  const line = { startFen, moves: [] };
  for (const item of moves) {
    const fenBefore = chess.fen();
    const move = { ...item, san: null, color: chess.turn(), moveNumber: chess.moveNumber(), fenBefore, variations: [] };
    move.san = chess.move(item.san).san;
    move.variations = (item.variations ?? []).map((variation) => lineFromJson(variation, fenBefore));
    line.moves.push(move);
  }
  return line;
}

// The best_moves of each move as replies from the position after it, keyed by its ply (the moves played). The SAN is
// converted to UCI, and score_cp is used as the evaluation, from White's view. A move without best_moves is left out.
function bestMovesFromJson(moves, line) {
  return line.moves.flatMap((move, index) => {
    if (!Array.isArray(moves[index].best_moves)) return [];
    const after = new Chess(move.fenBefore);
    after.move(move.san);
    const replies = moves[index].best_moves
      .filter((best) => Number.isFinite(best.score_cp))
      .map((best) => {
        const reply = new Chess(after.fen()).move(best.san);
        return { move: reply.from + reply.to + (reply.promotion ?? ''), evaluation: best.score_cp };
      });
    return [{ ply: index + 1, replies }];
  });
}

export { NAGS };
export { createEditBar } from './EditBar.js';
export { createNewGameForm, isCompleteRoster } from './NewGameForm.js';
export { createStudyMenu } from './StudyMenu.js';

export default class PgnViewer {
  #games = [];
  #game = null;
  #variants = [];
  #line = null;
  #ply = 0;
  // The route the board is loaded with (see routeTo), so a board ply maps to a line and ply.
  #route = null;
  #selectedChip = null;
  #board;
  #showDetails;
  #openingLine = null;
  #openingSource = null;
  #refs = {};
  #locale;
  #settings = this.#loadSettings();
  #evaluatePosition = null;
  #evaluateGameOption = null;
  // The evaluatePosition results by FEN, oldest first. A null result means the position cannot be evaluated.
  #positionEvaluations = new Map();
  // The FENs whose evaluatePosition call is running.
  #pendingEvaluations = new Set();
  // The position and best move last given to the board, so the board is only updated when either changes.
  #shownBestMove = null;
  // The main line whose whole game is being evaluated, or null.
  #evaluatingLine = null;
  // The findBestMoves and evaluateMoves options, and their answers by FEN as [{ move, evaluation }] from White's view.
  #findBestMovesOption = null;
  #evaluateMovesOption = null;
  #bestMoveResults = new Map();
  #moveResults = new Map();
  #pendingBestMoves = new Set();
  #pendingMoves = new Set();
  // The loadBestMoves option, and the moves it saved by FEN. Empty when none are saved, so it is asked once per FEN.
  #loadBestMovesOption = null;
  #savedBestMoves = new Map();
  #pendingSavedBestMoves = new Set();
  #otherMovesOpen = false;
  #infoPanel = null;

  // options.board: the ChessBoard the page shows; the viewer never creates a board. The page forwards the board's
  // 'chessboard:change' detail to handleBoardChange(), sets the board's language, and listens to its own board events.
  // options.details: also show the header, settings and result (setMainLine() gives the game data).
  constructor(container, options = {}) {
    if (!(container instanceof HTMLElement)) {
      throw new TypeError('PgnViewer needs a container element');
    }
    if (!options.board) {
      throw new TypeError('PgnViewer needs a board (options.board)');
    }
    if (options.locale !== undefined && !isLocale(options.locale)) {
      throw new RangeError(`Unknown locale: ${options.locale}`);
    }
    this.#locale = options.locale ?? detectLocale();
    this.#board = options.board;
    this.#board.setPgnSource((headers) => this.#pgnText(headers));
    this.#showDetails = options.details === true;
    if (options.evaluatePosition !== undefined && typeof options.evaluatePosition !== 'function') {
      throw new TypeError('PgnViewer option evaluatePosition must be a function');
    }
    this.#evaluatePosition = options.evaluatePosition ?? null;
    if (options.evaluateGame !== undefined && typeof options.evaluateGame !== 'function') {
      throw new TypeError('PgnViewer option evaluateGame must be a function');
    }
    this.#evaluateGameOption = options.evaluateGame ?? null;
    if (options.findBestMoves !== undefined && typeof options.findBestMoves !== 'function') {
      throw new TypeError('PgnViewer option findBestMoves must be a function');
    }
    this.#findBestMovesOption = options.findBestMoves ?? null;
    if (options.evaluateMoves !== undefined && typeof options.evaluateMoves !== 'function') {
      throw new TypeError('PgnViewer option evaluateMoves must be a function');
    }
    this.#evaluateMovesOption = options.evaluateMoves ?? null;
    if (options.loadBestMoves !== undefined && typeof options.loadBestMoves !== 'function') {
      throw new TypeError('PgnViewer option loadBestMoves must be a function');
    }
    this.#loadBestMovesOption = options.loadBestMoves ?? null;

    this.element = el('section', 'pgn-viewer');
    // The info button and its overlay are shown unless options.info is false.
    if (options.info !== false) this.#infoPanel = createInfoPanel({ viewer: this });

    const details = el('article', 'pgn-viewer__game-detail pgn-viewer__details');
    this.#refs.select = el('select', 'pgn-viewer__select');
    this.#refs.select.addEventListener('change', () => this.showGame(Number(this.#refs.select.value)));
    this.#refs.moves = el('div', 'pgn-viewer__move-list');
    this.#refs.result = el('p', 'pgn-viewer__game-detail-result');
    details.append(this.#refs.select, this.#buildHeader(), this.#refs.moves, this.#refs.result, this.#buildBestMoves());

    if (this.#showDetails) {
      this.#refs.select.hidden = true;
      this.element.append(details);
    } else {
      this.element.append(this.#refs.moves);
    }
    if (this.#infoPanel) this.element.append(this.#infoPanel.element);
    container.append(this.element);

    this.#applyTextScale();
    this.#applyFontFamily();
    this.#applyLocale();
  }

  #loadSettings() {
    try {
      const saved = JSON.parse(globalThis.localStorage.getItem(SETTINGS_KEY)) ?? {};
      return {
        variationList: saved.variationList === true,
        figurine: saved.figurine !== false,
        evaluation: saved.evaluation !== false,
        moveEvaluation: saved.moveEvaluation === true,
        bestMoves: saved.bestMoves === true,
        textScale: isTextScale(saved.textScale) ? saved.textScale : TEXT_SCALE.default,
        fontFamily: isFontFamily(saved.fontFamily) ? saved.fontFamily : 'default',
        bestMoveWindowCp: isBestMoveWindow(saved.bestMoveWindowCp) ? saved.bestMoveWindowCp : BEST_MOVE_WINDOW.default,
      };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  #saveSettings(settings) {
    try {
      globalThis.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // Storage can be blocked or full; the choice still applies for this page view.
    }
  }

  get locale() {
    return this.#locale;
  }

  get textScale() {
    return this.#settings.textScale;
  }

  // Sets the text size in percent (80-160 in steps of 10). The choice is remembered in the browser.
  // Dispatches 'textscalechange' on the viewer element, so the page can keep its own control in sync.
  setTextScale(percent) {
    if (!isTextScale(percent)) throw new RangeError(`Unknown text size: ${percent}`);
    this.#settings = { ...this.#settings, textScale: percent };
    this.#saveSettings(this.#settings);
    this.#refs.textScale.input.value = String(percent);
    this.#applyTextScale();
    this.element.dispatchEvent(new CustomEvent('textscalechange', { bubbles: true, detail: { textScale: percent } }));
  }

  get bestMoveWindowCp() {
    return this.#settings.bestMoveWindowCp;
  }

  // Sets how many centipawns a best move may be below the best move (10-200 in steps of 10). The choice is remembered
  // in the browser. Dispatches 'bestmovewindowchange' on the viewer element.
  setBestMoveWindowCp(cp) {
    if (!isBestMoveWindow(cp)) throw new RangeError(`Unknown best move window: ${cp}`);
    this.#settings = { ...this.#settings, bestMoveWindowCp: cp };
    this.#saveSettings(this.#settings);
    this.#refs.bestMoveWindow.input.value = String(cp);
    this.#renderBestMoveWindowValue();
    this.#renderBestMoves();
    this.element.dispatchEvent(new CustomEvent('bestmovewindowchange', { bubbles: true, detail: { bestMoveWindowCp: cp } }));
  }

  get fontFamily() {
    return this.#settings.fontFamily;
  }

  // Sets the font for the viewer: 'default', 'serif', 'verdana' or 'mono'. The choice is remembered in the browser.
  // Dispatches 'fontfamilychange' on the viewer element, so the page can keep its own control in sync.
  setFontFamily(name) {
    if (!isFontFamily(name)) throw new RangeError(`Unknown font: ${name}`);
    this.#settings = { ...this.#settings, fontFamily: name };
    this.#saveSettings(this.#settings);
    this.#refs.fontFamily.select.value = name;
    this.#applyFontFamily();
    this.element.dispatchEvent(new CustomEvent('fontfamilychange', { bubbles: true, detail: { fontFamily: name } }));
  }

  // Changes the language of the viewer. Only 'da' and 'en' are supported. The page sets its board's language itself.
  setLocale(locale) {
    if (!isLocale(locale)) throw new RangeError(`Unknown locale: ${locale}`);
    this.#locale = locale;
    this.#applyLocale();
    this.element.dispatchEvent(new CustomEvent('localechange', { bubbles: true, detail: { locale } }));
  }

  // Shows the moves of the page's own game: line is the main line, and its variations are alternatives.
  // headers (PGN tag names, e.g. White, Black, Event) and result fill the header when options.details is set.
  // inProgress: the game is being entered, so a result does not end it and moves after the last move extend the line.
  setMainLine(line, ply = line.moves.length, { headers = {}, result = null, inProgress = false } = {}) {
    this.#game = { headers, result, line, inProgress };
    this.#variants = [];
    // The board's Download PGN writes these headers too.
    this.#board.setHeaders(this.#boardHeaders());
    if (this.#showDetails) this.#renderHeaders();
    this.showLine(line, ply);
  }

  // The game as PGN with its headers, comments, NAGs and variations, for saving. Returns null when no game is shown.
  getPgn() {
    if (!this.#game) return null;
    return formatPgn(this.#shownLine(), this.#boardHeaders(), this.#game.result ?? '*');
  }

  // Shows the page's own opening line in the header instead of the PGN's Opening tags (options.details only).
  // parts are texts such as name, ECO and date, joined with " / ". evaluation is { text, sign } or null.
  // Call with no arguments to show the PGN's Opening tags again.
  setOpeningLine(parts = [], evaluation = null) {
    const texts = parts.filter(hasValue);
    this.#openingLine = texts.length > 0 || evaluation ? { texts, evaluation } : null;
    this.#openingSource = null;
    this.#renderOpening();
  }

  // Shows database openings in the header (options.details only), replacing the PGN's Opening tags. game is
  // { name, eco } for the whole game. moves is [{ ply, name, eco, evaluation, replies }] for the main line, where evaluation
  // is the position's score in centipawns from White's view, or null, and replies are the evaluated moves from it as
  // [{ move, evaluation }] with move in UCI. A main-line position shows its own move's opening,
  // else the last earlier move's opening, else the game's. A variation keeps the last opening shown. The evaluation is
  // only shown on the main-line move itself, and is also set on the board's evaluation bar, where a move without one
  // shows the evaluatePosition value instead. extra are texts shown after
  // the opening, e.g. the date. Call with no arguments or null to show the PGN's Opening tags again. With evaluation on,
  // the main line is evaluated in the background through evaluateGame.
  setOpenings(source = null) {
    console.info('[pgn-debug] setOpenings', source);
    if (source === null) {
      this.#openingSource = null;
    } else {
      const byPly = new Map();
      const evaluationByPly = new Map();
      const repliesByPly = new Map();
      const moveIdByPly = new Map();
      const analysedPlies = new Set();
      for (const move of source.moves ?? []) {
        if (hasValue(move.name)) byPly.set(move.ply, { name: move.name, eco: move.eco });
        if (Number.isFinite(move.evaluation)) evaluationByPly.set(move.ply, move.evaluation);
        if (Array.isArray(move.replies)) repliesByPly.set(move.ply, move.replies);
        if (Number.isInteger(move.moveId)) moveIdByPly.set(move.ply, move.moveId);
        if (move.analysed) analysedPlies.add(move.ply);
      }
      const game = hasValue(source.game?.name) ? { name: source.game.name, eco: source.game.eco } : null;
      this.#openingSource = { game, byPly, evaluationByPly, repliesByPly, moveIdByPly, analysedPlies, extra: source.extra ?? [], lastShown: null };
    }
    // The move list shows the evaluations of the main line, so it is rendered again with them.
    this.#renderMoves();
    this.#renderOpening();
    // The whole main line is evaluated in the background, as the button does, while evaluation is on.
    if (source !== null && this.#settings.evaluation) this.#evaluateGame();
  }

  // Changes whether the SAN is shown with figurines. Used by the page to follow its own notation setting.
  setFigurine(enabled) {
    this.#settings = { ...this.#settings, figurine: Boolean(enabled) };
    this.#refs.figurine.input.checked = this.#settings.figurine;
    if (this.#game) this.#renderMoves();
  }

  // Shows or hides the best moves section, as its gear option does. Used by the page to turn it on; not saved in the browser.
  setBestMoves(enabled) {
    this.#settings = { ...this.#settings, bestMoves: Boolean(enabled) };
    this.#refs.bestMoves.input.checked = this.#settings.bestMoves;
    if (this.#game) this.#renderMoves();
    this.#renderOpening();
  }

  get board() {
    return this.#board;
  }

  // The shown position: its ply (moves played from the line's start), and the comment and NAGs of the move
  // that leads to it. At the start position the comment belongs to the line, and there are no NAGs.
  get ply() {
    return this.#ply;
  }

  get comment() {
    const owner = this.#ply === 0 ? this.#line : this.#shownMove();
    return owner?.comment ?? '';
  }

  get nags() {
    return [...(this.#shownMove()?.nags ?? [])];
  }

  // The settings gear (a <details> element). It starts in the title row; the page may move it to its own menu.
  get settingsElement() {
    return this.#refs.settings;
  }

  // The info button, right of the gear in the title row; the page may move it with the gear. Null with options.info false.
  get infoButton() {
    return this.#infoPanel?.button ?? null;
  }

  get games() {
    return this.#games;
  }

  // Parses PGN text, shows the first game and returns the number of games. The opening line and database openings
  // set for the previous game are removed; call setOpenings() or setOpeningLine() again after loading.
  loadPgn(text) {
    const games = parsePgn(text, { locale: this.#locale });
    if (games.length === 0) throw new Error(this.#t('error.noGames'));
    this.#setGames(games);
    return games.length;
  }

  // Shows one game in the backend's JSON format: headers (PGN tag names), result, opening ({ name, eco }, not shown
  // in the header) and moves (see lineFromJson, and bestMovesFromJson for their best_moves). Returns 1, like loadPgn.
  loadGameJson(data) {
    console.log('loadGameJson input:', data);
    const headers = data.headers ?? {};
    const moves = data.moves ?? [];
    const line = lineFromJson(moves, headers.FEN ?? new Chess().fen());
    const replies = bestMovesFromJson(moves, line);
    this.#setGames([{ headers, result: headers.Result ?? null, opening: data.opening ?? null, line }]);
    this.setOpenings({ moves: replies });
    return 1;
  }

  // Shows one game from the backend's GET /api/game response ({ game, moves, start_best_moves }). Loads game.pgn, or
  // builds the PGN from game and moves when game.pgn is null, like loadPgn. Call setGameResponseOpenings() with the same
  // response to show its openings.
  loadGameResponse(response) {
    console.log('loadGameResponse input:', response);
    return this.loadPgn(gameResponsePgn(response));
  }

  // Shows the database openings of a GET /api/game response (see setOpenings). Call it after loadGameResponse, and again
  // with the same response when the language changes, since the opening names are translated.
  setGameResponseOpenings(response) {
    this.setOpenings(openingSourceFromGameResponse(response));
  }

  #setGames(games) {
    this.#games = games;
    this.#variants = [];
    this.#openingLine = null;
    this.#openingSource = null;
    this.#renderGameOptions();
    this.#refs.select.hidden = games.length < 2;
    this.showGame(0);
  }

  // Starts a new empty game from the start position: the loaded games, variations and header are removed, and the
  // board is reset. Moves played on the board are recorded in the new game. The settings are kept.
  clear() {
    this.#board.reset();
    this.#games = [];
    this.#openingLine = null;
    this.#openingSource = null;
    this.#renderGameOptions();
    this.#refs.select.hidden = true;
    this.setMainLine({ startFen: this.#board.game.fen(), moves: [] });
  }

  showGame(index) {
    const game = this.#games[index];
    if (!game) throw new RangeError(this.#t('error.noGame', { index }));
    this.#game = game;
    this.#variants = [];
    this.#refs.select.value = String(index);
    this.#renderHeaders();
    this.#board.setHeaders(this.#boardHeaders());
    this.showLine(game.line, 0);
  }

  // Shows a line in the board. ply is how many moves of the line are played (default: all).
  showLine(line, ply = line.moves.length) {
    if (!Number.isInteger(ply) || ply < 0 || ply > line.moves.length) {
      throw new RangeError(this.#t('error.ply', { ply }));
    }
    const roots = [this.#game?.line, ...this.#variants].filter(Boolean);
    const root = roots.find((candidate) => containsLine(candidate, line));
    if (!root) this.#variants.push(line);

    // The board gets the whole path from the root, so it can go back past the start of the variation.
    this.#route = routeTo(root ?? line, line);
    this.#line = line;
    this.#ply = ply;
    const sans = this.#route.flatMap((segment) => segment.line.moves.slice(0, segment.count).map((move) => move.san));
    this.#board.setLine(this.#route[0].line.startFen, sans, boardPly(this.#route, line, ply));
    this.#renderMoves();
    this.#renderOpening();
  }

  // Plays a move from UCI (e.g. 'e2e4') from the shown position, as if it were moved on the board.
  playMove(uci) {
    if (!this.#line) return;
    const chess = new Chess(this.#board.game.fen());
    const move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined });
    if (move) this.#recordSan(move.san, this.#ply);
  }

  // Parses typed moves (SAN, variations allowed) from the position on the board and shows them.
  addVariant(text) {
    console.log('addVariant input:', text);
    const line = parseMoveText(text, this.#board.game.fen(), { locale: this.#locale });
    if (line.moves.length === 0) throw new Error(this.#t('error.emptyVariation'));
    this.showLine(line);
    return line;
  }

  // Removes the moves after the shown position, with their variations. A variation left empty is removed from its line.
  // Returns the number of moves removed.
  deleteMovesAfterPosition() {
    const line = this.#line;
    if (!line) return 0;
    const count = line.moves.length - this.#ply;
    const removed = removeMovesAfter(line, this.#ply);
    this.#variants = this.#variants.filter((variant) => !removed.has(variant));

    let target = { line, ply: this.#ply };
    if (line.moves.length === 0 && line !== this.#game?.line) {
      const branch = this.#findBranchFromRoots(line);
      if (branch) {
        branch.list.splice(branch.list.indexOf(line), 1);
        this.#variants = this.#variants.filter((variant) => variant !== line);
        target = { line: branch.line, ply: branch.ply };
      }
    }
    this.showLine(target.line, target.ply);
    this.#emitChange('delete', null);
    return count;
  }

  #findBranchFromRoots(target) {
    for (const root of [this.#game?.line, ...this.#variants].filter(Boolean)) {
      const branch = findBranch(root, target);
      if (branch) return branch;
    }
    return null;
  }

  // Sets the comment of the shown position; empty text removes it. Dispatches 'pgnchange' with reason 'comment'.
  setComment(text) {
    const owner = this.#ply === 0 ? this.#line : this.#shownMove();
    if (!owner) return;
    // A } would end the comment when the PGN is read again, so it is removed.
    const comment = String(text ?? '').replaceAll('}', '').trim();
    if (comment) {
      owner.comment = comment;
    } else {
      delete owner.comment;
    }
    this.#renderMoves();
    this.#emitChange('comment', null);
  }

  // Adds the NAG to the shown move, or removes it if the move already has it. A move assessment (1-6) replaces the
  // other move assessment, and a position assessment (10, 13-19) replaces the other one. Returns true if the NAG
  // is now on the move. At the start position there is no move, so nothing changes and false is returned.
  // Dispatches 'pgnchange' with reason 'nag' when something changed.
  toggleNag(nag) {
    if (!NAGS.some((entry) => entry.nag === nag)) throw new RangeError(this.#t('error.nag', { nag }));
    const move = this.#shownMove();
    if (!move) return false;

    const current = move.nags ?? [];
    const added = !current.includes(nag);
    const group = nagGroup(nag);
    const next = added ? [...current.filter((existing) => nagGroup(existing) !== group), nag] : current.filter((existing) => existing !== nag);
    this.#setNags(move, next);
    return added;
  }

  // Sets the move assessment ('move', NAGs 1-6) or the position assessment ('position', NAGs 10, 13-19) of the shown
  // move; null removes it. Dispatches 'pgnchange' with reason 'nag' when something changed.
  setNag(group, nag) {
    const valid = nag === null ? ['move', 'position'].includes(group) : NAGS.some((entry) => entry.nag === nag && entry.group === group);
    if (!valid) throw new RangeError(this.#t('error.nag', { nag: nag ?? group }));
    const move = this.#shownMove();
    if (!move) return;

    const current = move.nags ?? [];
    if ((current.find((existing) => nagGroup(existing) === group) ?? null) === nag) return;
    const next = current.filter((existing) => nagGroup(existing) !== group);
    if (nag !== null) next.push(nag);
    this.#setNags(move, next);
  }

  // Removes all NAGs from the shown move. Dispatches 'pgnchange' with reason 'nag' when the move had any.
  clearNags() {
    const move = this.#shownMove();
    if (!move?.nags?.length) return;
    this.#setNags(move, []);
  }

  #setNags(move, nags) {
    if (nags.length > 0) {
      move.nags = nags;
    } else {
      delete move.nags;
    }
    this.#renderMoves();
    this.#emitChange('nag', null);
  }

  // The move that leads to the shown position, or null at the start of a line.
  #shownMove() {
    return this.#ply > 0 ? this.#line.moves[this.#ply - 1] : null;
  }

  // Dispatches 'pgnchange' on the viewer element after the game changes, so the page can save it.
  // reason is 'move', 'delete', 'comment' or 'nag'; san is the move played, or null.
  #emitChange(reason, san) {
    this.element.dispatchEvent(new CustomEvent('pgnchange', {
      bubbles: true,
      detail: { reason, san, line: this.#line, ply: this.#ply, fen: this.#board.game.fen() },
    }));
  }

  // Called by the page with the detail of the board's 'chessboard:change' event. A navigation shows that ply in
  // the move list, and a move is recorded in the line.
  handleBoardChange({ reason, ply }) {
    if (reason === 'navigate' && this.#line) {
      const position = linePosition(this.#route, ply);
      this.#line = position.line;
      this.#ply = position.ply;
      this.#renderMoves();
      this.#renderOpening();
    } else if (reason === 'move' && this.#line) {
      this.#recordBoardMove(ply);
    }
  }

  // The board has played a move from the shown position, so it is added to the line or as a variation.
  // After a finished game (Result other than *), a move after the end of the main line is kept as a variation.
  // Moves after the end of a variation extend that variation.
  #recordBoardMove(ply) {
    const from = linePosition(this.#route, ply - 1);
    this.#line = from.line;
    this.#recordSan(this.#board.game.history().at(-1), from.ply);
  }

  // Records san as played from position fromPly of the shown line, and shows the result.
  #recordSan(san, fromPly) {
    const onMainLine = this.#line === this.#game?.line;
    const target = recordMove(this.#line, fromPly, san, { finished: onMainLine && this.#isFinished(), root: this.#game?.line ?? this.#line, freeVariants: this.#variants });
    this.showLine(target.line, target.ply);
    this.#emitChange('move', san);
  }

  #isFinished() {
    if (this.#game?.inProgress) return false;
    const result = this.#game?.result ?? this.#game?.headers.Result;
    return Boolean(result) && result !== '*';
  }

  #t(key, params) {
    return translate(this.#locale, key, params);
  }

  // Sets the texts that do not come from the PGN. Called on creation and when the language changes.
  #applyLocale() {
    this.element.setAttribute('aria-label', this.#t('viewer.label'));
    this.#refs.select.setAttribute('aria-label', this.#t('game.select'));
    this.#refs.settingsSummary.setAttribute('aria-label', this.#t('settings.open'));
    this.#refs.settingsSummary.title = this.#t('settings.open');
    this.#refs.variationList.text.textContent = this.#t('settings.variations');
    this.#refs.figurine.text.textContent = this.#t('settings.figurine');
    this.#refs.evaluation.text.textContent = this.#t('settings.evaluation');
    this.#refs.moveEvaluation.text.textContent = this.#t('settings.moveEvaluation');
    this.#refs.bestMoves.text.textContent = this.#t('settings.bestMoves');
    this.#refs.textScale.text.textContent = this.#t('settings.textSize');
    this.#refs.bestMoveWindow.text.textContent = this.#t('settings.bestMoveWindow');
    this.#renderBestMoveWindowValue();
    this.#refs.fontFamily.text.textContent = this.#t('settings.font');
    this.#refs.fontFamily.select.querySelectorAll('option').forEach((option) => {
      option.textContent = this.#t(`font.${option.value}`);
    });
    this.#refs.white.label.textContent = `${this.#t('header.white')}:`;
    this.#refs.black.label.textContent = `${this.#t('header.black')}:`;
    this.#renderGameOptions();
    if (this.#game) this.#renderExtraTags();
    this.#setTagsOpen(this.#refs.tagsToggle.getAttribute('aria-expanded') === 'true');
    if (this.#game) this.#renderMoves();
    else this.#renderEmpty();
    if (this.#game) this.#renderOpening();
    this.#renderBestMoves();
  }

  #renderGameOptions() {
    this.#refs.select.replaceChildren(...this.#games.map((game, index) => {
      const option = el('option', null, this.#t('game.option', {
        number: index + 1,
        white: game.headers.White ?? '?',
        black: game.headers.Black ?? '?',
      }));
      option.value = String(index);
      return option;
    }));
    if (this.#game) this.#refs.select.value = String(this.#games.indexOf(this.#game));
  }

  // The header stays visible without a game, so the settings gear in its title row is shown. Only the game details hide.
  #renderEmpty() {
    const refs = this.#refs;
    refs.playerSection.hidden = true;
    refs.openingSection.hidden = true;
    refs.tagsToggle.hidden = true;
    refs.extraTags.hidden = true;
    refs.moves.replaceChildren(el('p', 'pgn-viewer__game-detail-empty', this.#t('viewer.empty')));
  }

  #buildHeader() {
    const refs = this.#refs;
    refs.header = el('div', 'pgn-viewer__game-detail-head');
        refs.event = el('p', 'pgn-viewer__game-detail-event');

    refs.settings = el('details', 'pgn-viewer__settings');
        refs.settingsSummary = el('summary', 'pgn-viewer__settings-summary');
    refs.settingsSummary.innerHTML = SETTINGS_ICON;
        refs.settingsPanel = el('div', 'pgn-viewer__settings-panel');
    refs.settingsPanel.append(
      this.#settingOption('variationList'),
      this.#settingOption('figurine'),
      this.#settingOption('evaluation'),
      this.#settingOption('moveEvaluation'),
      this.#settingOption('bestMoves'),
      this.#textScaleOption(),
      this.#bestMoveWindowOption(),
      this.#fontFamilyOption(),
    );
    refs.settings.append(refs.settingsSummary, refs.settingsPanel);
    document.addEventListener('click', (event) => {
      if (!refs.settings.contains(event.target)) refs.settings.open = false;
    });
    refs.titleRow = el('div', 'pgn-viewer__game-detail-titlebar');
    refs.titleRow.append(refs.event, refs.settings);
    if (this.#infoPanel) refs.titleRow.append(this.#infoPanel.button);

    refs.tagsToggle = el('button', 'pgn-viewer__game-detail-tags-toggle');
    refs.tagsToggle.type = 'button';
    refs.tagsToggle.addEventListener('click', () => this.#setTagsOpen(refs.extraTags.hidden));
    refs.extraTags = el('dl', 'pgn-viewer__game-detail-extra-tags');

    refs.white = this.#playerRow();
    refs.black = this.#playerRow();

    refs.opening = el('p', 'pgn-viewer__game-detail-opening');
    refs.evaluateGame = el('button', 'pgn-viewer__game-detail-evaluate');
    refs.evaluateGame.type = 'button';
    refs.evaluateGame.title = this.#t('evaluation.game');
    refs.evaluateGame.setAttribute('aria-label', this.#t('evaluation.game'));
    refs.evaluateGame.innerHTML = EVALUATE_GAME_ICON;
    refs.evaluateGame.hidden = true;
    refs.evaluateGame.addEventListener('click', () => this.#evaluateGame());
    refs.openingRow = el('div', 'pgn-viewer__game-detail-opening-row');
    refs.openingRow.append(refs.opening, refs.evaluateGame);

    const eventSection = el('div', 'pgn-viewer__game-detail-section');
    eventSection.append(refs.titleRow, refs.tagsToggle, refs.extraTags);
    const playerSection = el('div', 'pgn-viewer__game-detail-section');
    playerSection.append(refs.white.row, refs.black.row);
    refs.playerSection = playerSection;
    refs.openingSection = el('div', 'pgn-viewer__game-detail-section');
    refs.openingSection.append(refs.openingRow);

    refs.header.append(eventSection, playerSection, refs.openingSection);
    return refs.header;
  }

  #settingOption(name) {
    const input = el('input');
    input.type = 'checkbox';
    input.checked = this.#settings[name];
    input.addEventListener('change', () => this.#setSetting(name, input.checked));
    const text = el('span');
    const label = el('label', 'pgn-viewer__check');
    label.append(input, ' ', text);
    this.#refs[name] = { input, text };
    return label;
  }

  #textScaleOption() {
    const input = el('input');
    input.type = 'range';
    input.min = String(TEXT_SCALE.min);
    input.max = String(TEXT_SCALE.max);
    input.step = String(TEXT_SCALE.step);
    input.value = String(this.#settings.textScale);
    input.addEventListener('input', () => this.setTextScale(Number(input.value)));
    const text = el('span');
    const label = el('label', 'pgn-viewer__text-size');
    label.append(text, input);
    this.#refs.textScale = { input, text };
    return label;
  }

  #bestMoveWindowOption() {
    const input = el('input');
    input.type = 'range';
    input.min = String(BEST_MOVE_WINDOW.min);
    input.max = String(BEST_MOVE_WINDOW.max);
    input.step = String(BEST_MOVE_WINDOW.step);
    input.value = String(this.#settings.bestMoveWindowCp);
    input.addEventListener('input', () => this.setBestMoveWindowCp(Number(input.value)));
    const text = el('span');
    const value = el('span');
    const label = el('label', 'pgn-viewer__text-size');
    label.append(text, input, value);
    this.#refs.bestMoveWindow = { input, text, value };
    this.#renderBestMoveWindowValue();
    return label;
  }

  #renderBestMoveWindowValue() {
    this.#refs.bestMoveWindow.value.textContent = (this.#settings.bestMoveWindowCp / 100)
      .toLocaleString(this.#locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  }

  #fontFamilyOption() {
    const select = el('select');
    select.append(...Object.keys(FONT_FAMILIES).map((name) => {
      const option = el('option');
      option.value = name;
      return option;
    }));
    select.value = this.#settings.fontFamily;
    select.addEventListener('change', () => this.setFontFamily(select.value));
    const text = el('span');
    const label = el('label', 'pgn-viewer__font');
    label.append(text, select);
    this.#refs.fontFamily = { select, text };
    return label;
  }

  // Asks evaluatePosition for the position when evaluation is on and it has not been asked for yet. The header is
  // redrawn when the answer arrives, if the shown position is still the same.
  async #requestAutoEvaluation(fen) {
    if (!this.#evaluatePosition || this.#positionEvaluations.has(fen) || this.#pendingEvaluations.has(fen)) return;
    this.#pendingEvaluations.add(fen);
    let evaluation;
    try {
      evaluation = await this.#evaluatePosition(fen);
    } catch {
      // Not cached, so the position is asked for again the next time it is shown.
      return;
    } finally {
      this.#pendingEvaluations.delete(fen);
    }
    this.#storePositionEvaluation(fen, evaluation);
    if (this.#board.game.fen() === fen) this.#renderOpening();
  }

  #storePositionEvaluation(fen, evaluation) {
    if (this.#positionEvaluations.size >= POSITION_CACHE_LIMIT && !this.#positionEvaluations.has(fen)) {
      this.#positionEvaluations.delete(this.#positionEvaluations.keys().next().value);
    }
    this.#positionEvaluations.set(fen, evaluation ?? null);
  }

  // The evaluatePosition answer for the shown position. Null while it is not known, or when evaluation is off.
  #autoPositionEvaluation() {
    if (!this.#settings.evaluation) return null;
    const fen = this.#board.game.fen();
    if (!this.#positionEvaluations.has(fen)) {
      this.#requestAutoEvaluation(fen);
      return null;
    }
    return this.#positionEvaluations.get(fen);
  }

  // The evaluatePosition evaluation of the shown position, formatted for the header. Null while it is not known.
  #autoEvaluation() {
    return formatPositionEvaluation(this.#autoPositionEvaluation(), this.#locale);
  }

  // The evaluatePosition evaluation in centipawns for the evaluation bar. A mate fills the bar on its side.
  #autoCentipawns() {
    const evaluation = this.#autoPositionEvaluation();
    if (Number.isInteger(evaluation?.mateIn)) return Math.sign(evaluation.mateIn) * MATE_BAR_CENTIPAWNS;
    return typeof evaluation?.centipawns === 'number' ? evaluation.centipawns : null;
  }

  // The board shows a best move only in the position it was set for, so it is set again whenever the shown position
  // changes. Null removes it.
  #showBestMove(uci) {
    const fen = this.#board.game.fen();
    if (this.#shownBestMove?.fen === fen && this.#shownBestMove.uci === uci) return;
    this.#shownBestMove = { fen, uci };
    this.#board.setBestMove(uci);
  }

  // Asks evaluateGame for every position of the main line in one call, except those the database already evaluates
  // or the cache has. Each position's evaluation then shows in the header like a single position's.
  async #evaluateGame() {
    const line = this.#game?.line;
    if (!line || !this.#evaluateGameOption || this.#evaluatingLine === line) return;
    this.#evaluatingLine = line;
    this.#renderOpening();
    const missing = [...new Set(lineFens(line).filter((fen, ply) => (
      !this.#hasDatabaseEvaluation(ply) && !this.#positionEvaluations.has(fen) && !this.#pendingEvaluations.has(fen)
    )))];
    missing.forEach((fen) => this.#pendingEvaluations.add(fen));
    try {
      if (missing.length > 0) {
        const evaluations = await this.#evaluateGameOption(missing);
        // Nothing is cached when the call fails, so the game is asked for again the next time the button is pressed.
        if (Array.isArray(evaluations)) {
          missing.forEach((fen, index) => this.#storePositionEvaluation(fen, evaluations[index]));
        }
      }
    } catch {
      // See above.
    } finally {
      missing.forEach((fen) => this.#pendingEvaluations.delete(fen));
      if (this.#evaluatingLine === line) this.#evaluatingLine = null;
      this.#renderOpening();
    }
  }

  // Whether the shown position is a main-line move that the backend has analysed (is_analysed in the game response).
  #isAnalysed() {
    return this.#line === this.#game?.line && Boolean(this.#openingSource?.analysedPlies.has(this.#ply));
  }

  // Whether the database already gives this main-line ply its evaluation. The start position is 0, as in #databaseCentipawns.
  #hasDatabaseEvaluation(ply) {
    const source = this.#openingSource;
    if (!source) return false;
    return ply === 0 || source.evaluationByPly.has(ply);
  }

  // Builds the Bedste træk section (options.details only). It lists the best moves, and the other moves are shown on
  // demand below a separate button.
  #buildBestMoves() {
    const refs = this.#refs;
    refs.bestMovesSection = el('section', 'pgn-viewer__best-moves');
    refs.bestMovesSection.hidden = true;
    refs.bestMovesHeader = el('div', 'pgn-viewer__best-moves-header');
    refs.bestMovesTitle = el('h4', 'pgn-viewer__best-moves-title');
    refs.bestMovesStatus = el('p', 'pgn-viewer__best-moves-status');
    refs.bestMovesList = el('ol', 'pgn-viewer__best-moves-list');
    refs.findBestMoves = el('button', 'pgn-viewer__best-moves-find');
    refs.findBestMoves.type = 'button';
    refs.findBestMoves.addEventListener('click', () => this.#findBestMoves());
    refs.bestMovesHeader.append(refs.bestMovesTitle, refs.findBestMoves);
    refs.otherMoves = el('div', 'pgn-viewer__other-moves');
    refs.otherMovesToggle = el('button', 'pgn-viewer__other-moves-toggle');
    refs.otherMovesToggle.type = 'button';
    refs.otherMovesToggle.addEventListener('click', () => this.#setOtherMovesOpen(!this.#otherMovesOpen));
    refs.otherMovesStatus = el('p', 'pgn-viewer__best-moves-status');
    refs.otherMovesList = el('ol', 'pgn-viewer__best-moves-list pgn-viewer__other-moves-list');
    refs.otherMoves.append(refs.otherMovesToggle, refs.otherMovesStatus, refs.otherMovesList);
    refs.bestMovesSection.append(refs.bestMovesHeader, refs.bestMovesStatus, refs.bestMovesList, refs.otherMoves);
    return refs.bestMovesSection;
  }

  // Whether the shown position is on the loaded main line, whose replies came with the game (none is an empty list).
  #hasGameReplies() {
    return this.#line === this.#game?.line && Boolean(this.#openingSource?.repliesByPly.has(this.#ply));
  }

  // The replies stored for the shown main-line position as [{ move, evaluation }], or null when there are none.
  #storedReplies() {
    if (this.#line !== this.#game?.line) return null;
    const stored = this.#openingSource?.repliesByPly.get(this.#ply);
    return stored?.length ? stored : null;
  }

  // The best moves known for the shown position as [{ move, evaluation }] from White's view: the last Find result, else
  // the stored replies of an analysed move, else the saved moves. Null when none is known.
  #bestMoveCandidates(fen) {
    if (this.#bestMoveResults.has(fen)) return this.#bestMoveResults.get(fen);
    const stored = this.#isAnalysed() ? this.#storedReplies() : null;
    if (stored) return stored;
    const saved = this.#savedBestMoves.get(fen);
    return saved?.length ? saved : null;
  }

  // Shows the best moves within the chosen window of the best, from the side to move's view. Without known moves, the
  // Find button is shown instead, and the other moves are listed when their toggle is open.
  #renderBestMoves() {
    const refs = this.#refs;
    // A hovered move that is replaced here gets no mouseleave, so its preview is cleared now.
    this.#board.clearPreview();
    refs.bestMovesSection.hidden = !this.#settings.bestMoves || !this.#game;
    if (refs.bestMovesSection.hidden) {
      refs.bestMovesList.hidden = true;
      return;
    }

    const fen = this.#board.game.fen();
    const whiteToMove = this.#board.game.turn() === 'w';
    const moverCp = (move) => (whiteToMove ? move.evaluation : -move.evaluation);
    const known = this.#bestMoveCandidates(fen);
    if (known === null && !this.#hasGameReplies()) this.#loadSavedBestMoves(fen);
    const loadingSaved = this.#pendingSavedBestMoves.has(fen);
    const candidates = known ?? [];
    const bestCp = candidates.length ? Math.max(...candidates.map(moverCp)) : null;
    const topMoves = candidates
      .filter((move) => moverCp(move) >= bestCp - this.#settings.bestMoveWindowCp)
      .sort((a, b) => moverCp(b) - moverCp(a));

    const searching = this.#pendingBestMoves.has(fen);
    // Analysed moves already have their best moves saved, so the button asks again as Retry even if none were stored.
    const analysed = this.#isAnalysed();
    const hasMoves = known !== null || analysed;
    refs.bestMovesTitle.textContent = this.#t('bestMoves.title');
    refs.bestMovesList.replaceChildren(...this.#bestMoveItems(fen, whiteToMove, topMoves));
    refs.bestMovesList.hidden = topMoves.length === 0;
    // Once moves are known, the same button asks the engine again as Retry.
    refs.findBestMoves.textContent = this.#t(hasMoves ? 'bestMoves.retry' : 'bestMoves.find');
    refs.findBestMoves.disabled = searching;
    refs.findBestMoves.hidden = !this.#findBestMovesOption || loadingSaved;
    const status = searching ? this.#t('bestMoves.searching') : (hasMoves && topMoves.length === 0 ? this.#t('bestMoves.none') : '');
    refs.bestMovesStatus.textContent = status;
    refs.bestMovesStatus.hidden = status === '';

    const open = this.#otherMovesOpen;
    refs.otherMoves.hidden = !this.#evaluateMovesOption;
    refs.otherMovesToggle.textContent = this.#t(open ? 'bestMoves.hideOther' : 'bestMoves.showOther');
    refs.otherMovesToggle.setAttribute('aria-expanded', String(open));
    refs.otherMovesList.hidden = !open;
    refs.otherMovesStatus.hidden = true;
    if (!open) return;

    const all = this.#moveResults.get(fen);
    if (all === undefined && !this.#pendingMoves.has(fen)) {
      this.#loadMoves(this.#moveResults, this.#pendingMoves, this.#evaluateMovesOption, { fen }, fen);
    }
    const topSet = new Set(topMoves.map((move) => move.move));
    const others = (all ?? [])
      .filter((move) => !topSet.has(move.move))
      .sort((a, b) => moverCp(b) - moverCp(a));
    refs.otherMovesList.replaceChildren(...this.#bestMoveItems(fen, whiteToMove, others));
    let otherStatus = '';
    if (this.#pendingMoves.has(fen)) otherStatus = this.#t('bestMoves.evaluating');
    else if (all !== undefined && others.length === 0) otherStatus = this.#t('bestMoves.none');
    refs.otherMovesStatus.textContent = otherStatus;
    refs.otherMovesStatus.hidden = otherStatus === '';
  }

  // The moves of one list, in the order given. Each is framed with its SAN and evaluation, and the list shows them in a row.
  #bestMoveItems(fen, whiteToMove, moves) {
    return moves.map((move) => this.#bestMoveItem(fen, whiteToMove, move));
  }

  // One move with its SAN and evaluation from White's view, like the header's evaluation: + is good for White, - for Black.
  #bestMoveItem(fen, whiteToMove, move) {
    const evaluation = formatEvaluation(move.evaluation / 100, this.#locale);
    let tone = 'neutral';
    if (evaluation.sign > 0) tone = 'positive';
    else if (evaluation.sign < 0) tone = 'negative';
    const san = toLocaleSan(sanFor(fen, move.move), this.#locale, { figurine: this.#settings.figurine, color: whiteToMove ? 'w' : 'b' });
    const item = el('li', 'pgn-viewer__best-move');
    item.dataset.uci = move.move;
    item.dataset.fen = fen;
    item.style.cursor = 'pointer';
    item.append(
      el('span', 'pgn-viewer__best-move-san', san),
      el('strong', `pgn-viewer__eval pgn-viewer__best-move-eval pgn-viewer__eval--${tone}`, evaluation.text),
    );
    item.addEventListener('click', () => this.playMove(move.move));
    item.addEventListener('mouseenter', () => {
      this.#board.previewMove(move.move.slice(0, 2), move.move.slice(2, 4), move.move[4] || 'q');
    });
    item.addEventListener('mouseleave', () => this.#board.clearPreview());
    return item;
  }

  // Finds the best moves of the shown position with the engine. On the main line the game move that reached the position
  // is passed, so the moves are saved under it; the start position and variations are not saved.
  #findBestMoves() {
    const fen = this.#board.game.fen();
    const moveId = this.#line === this.#game?.line ? (this.#openingSource?.moveIdByPly.get(this.#ply) ?? null) : null;
    this.#loadMoves(this.#bestMoveResults, this.#pendingBestMoves, this.#findBestMovesOption, { fen, moveId }, fen);
  }

  #setOtherMovesOpen(open) {
    this.#otherMovesOpen = open;
    this.#renderBestMoves();
  }

  // Calls request once for the FEN and keeps its answer. A failed call is not kept, so it is asked again when needed.
  async #loadMoves(cache, pending, request, args, fen) {
    if (pending.has(fen)) return;
    pending.add(fen);
    this.#renderBestMoves();
    try {
      const moves = await request(args);
      if (Array.isArray(moves)) this.#storeResult(cache, fen, moves);
    } catch {
      // Not kept: the next render asks again.
    } finally {
      pending.delete(fen);
      this.#renderBestMoves();
    }
  }

  #storeResult(cache, fen, moves) {
    if (cache.size >= POSITION_CACHE_LIMIT && !cache.has(fen)) {
      cache.delete(cache.keys().next().value);
    }
    cache.set(fen, moves);
  }

  // Asks loadBestMoves once for the moves saved for the position. A failed call is kept as none, so the render does not
  // ask again in a loop; the Find button is still shown then.
  async #loadSavedBestMoves(fen) {
    if (!this.#loadBestMovesOption || this.#savedBestMoves.has(fen) || this.#pendingSavedBestMoves.has(fen)) return;
    this.#pendingSavedBestMoves.add(fen);
    let moves = [];
    try {
      const result = await this.#loadBestMovesOption({ fen });
      if (Array.isArray(result)) moves = result;
    } catch {
      // Kept as none.
    } finally {
      this.#pendingSavedBestMoves.delete(fen);
      this.#storeResult(this.#savedBestMoves, fen, moves);
      this.#renderBestMoves();
    }
  }

  #applyTextScale() {
    this.element.style.setProperty('--text-scale', String(this.#settings.textScale / 100));
  }

  #applyFontFamily() {
    this.element.style.fontFamily = FONT_FAMILIES[this.#settings.fontFamily];
  }

  #playerRow() {
    const row = el('p', 'pgn-viewer__game-detail-player');
        const label = el('span', 'pgn-viewer__game-detail-label');
        const name = el('span', 'pgn-viewer__game-detail-name');
        const rating = el('span', 'pgn-viewer__game-detail-rating');
    row.append(label, name, rating);
    return { row, label, name, rating };
  }

  #renderHeaders() {
    const { headers, result } = this.#game;
    const refs = this.#refs;
    refs.header.hidden = false;
    refs.playerSection.hidden = Object.keys(headers).length === 0;
    refs.event.textContent = joinKnown(headers, EVENT_TAGS);
    this.#renderPlayer(refs.white, headers.White, headers.WhiteElo);
    this.#renderPlayer(refs.black, headers.Black, headers.BlackElo);
    this.#renderOpening();
    refs.result.textContent = result ?? headers.Result ?? '';
    this.#renderExtraTags();
    this.#setTagsOpen(false);
  }

  // The database opening for the shown position. A main-line move without its own opening shows the game's.
  // In a variation, the opening last shown on the main line is kept.
  #databaseOpening() {
    const source = this.#openingSource;
    if (this.#line !== this.#game?.line) return source.lastShown;
    const opening = source.byPly.get(this.#ply) ?? source.game;
    source.lastShown = opening;
    return opening;
  }

  // The database evaluation of the shown move in centipawns, or null. The main line's start position is 0; variations
  // have none.
  #databaseCentipawns() {
    const source = this.#openingSource;
    if (this.#line !== this.#game?.line) return null;
    if (this.#ply === 0) return 0;
    return source.evaluationByPly.get(this.#ply) ?? null;
  }

  // The top move of the best moves list for the shown position, in UCI, or null when there is none. The arrow uses the
  // stored replies even for a position the backend has not analysed, when no best move is known otherwise. The top move
  // is the best for the side to move, so White takes the highest evaluation and Black the lowest.
  #topBestMove(fen) {
    const candidates = this.#bestMoveCandidates(fen) ?? this.#storedReplies() ?? [];
    const white = this.#board.game.turn() === 'w';
    let best = null;
    for (const candidate of candidates) {
      if (!best || (white ? candidate.evaluation > best.evaluation : candidate.evaluation < best.evaluation)) best = candidate;
    }
    return best?.move ?? null;
  }

  #renderOpening() {
    const { opening, openingSection } = this.#refs;
    let parts;
    let evaluation = null;
    let centipawns = null;
    if (this.#openingSource) {
      const found = this.#databaseOpening();
      const name = toLocaleOpeningName(found?.name, this.#locale, { figurine: this.#settings.figurine });
      parts = [name, found?.eco, ...this.#openingSource.extra];
      centipawns = this.#databaseCentipawns();
      if (centipawns !== null) evaluation = formatEvaluation(centipawns / 100, this.#locale);
    } else if (this.#openingLine) {
      ({ texts: parts, evaluation } = this.#openingLine);
    } else {
      const headers = this.#game?.headers ?? {};
      parts = [headers.Opening, headers.ECO, headers.Date];
      evaluation = pgnEvaluation(headers.Eval);
    }
    const evaluating = this.#settings.evaluation;
    const databaseEvaluated = centipawns !== null;
    if (!evaluation && evaluating) evaluation = this.#autoEvaluation();
    if (centipawns === null && evaluating) centipawns = this.#autoCentipawns();
    // The board's best move is the top move of the best moves list, shown whether or not evaluation is on. Without one,
    // the evaluatePosition best move is used, but only with evaluation on and for positions without a database evaluation.
    let bestMove = this.#topBestMove(this.#board.game.fen());
    if (bestMove === null && evaluating && !databaseEvaluated) bestMove = this.#autoPositionEvaluation()?.bestMove ?? null;
    this.#showBestMove(bestMove);
    this.#board.setEvaluation(this.#settings.evaluation ? centipawns : null);
    const nodes = parts.filter(hasValue);
    if (evaluation && this.#settings.evaluation) {
      let tone = 'neutral';
      if (evaluation.sign > 0) tone = 'positive';
      else if (evaluation.sign < 0) tone = 'negative';
      nodes.push(el('strong', `pgn-viewer__eval pgn-viewer__eval--${tone}`, evaluation.text));
    }
    opening.replaceChildren(...nodes.flatMap((part, index) => (index ? [' / ', part] : [part])));
    const canEvaluateGame = Boolean(this.#game && this.#evaluateGameOption && this.#settings.evaluation);
    const { evaluateGame } = this.#refs;
    evaluateGame.hidden = !canEvaluateGame;
    evaluateGame.disabled = this.#evaluatingLine !== null && this.#evaluatingLine === this.#game?.line;
    openingSection.hidden = nodes.length === 0 && !canEvaluateGame;
    this.#renderBestMoves();
  }

  #renderExtraTags() {
    const { headers } = this.#game;
    const refs = this.#refs;
    const extra = Object.entries(headers)
      .filter(([key]) => !SHOWN_TAGS.has(key))
      .flatMap(([key, value]) => [el('dt', null, tagLabel(this.#locale, key)), el('dd', null, value)]);
    refs.extraTags.replaceChildren(...extra);
    refs.tagsToggle.hidden = extra.length === 0;
  }

  #renderPlayer(player, name, elo) {
    player.name.textContent = name ?? '?';
    player.rating.textContent = hasValue(elo) ? ` ${elo}` : '';
  }

  #setTagsOpen(open) {
    this.#refs.extraTags.hidden = !open;
    this.#refs.tagsToggle.setAttribute('aria-expanded', String(open));
    this.#refs.tagsToggle.textContent = this.#t(open ? 'tags.hide' : 'tags.show');
  }

  #setSetting(name, value) {
    this.#settings = { ...this.#settings, [name]: value };
    this.#saveSettings(this.#settings);
    if (this.#game) this.#renderMoves();
    this.#renderOpening();
  }

  // FEN and SetUp are left out: chess.js writes them from each line's own start position.
  #boardHeaders() {
    return Object.fromEntries(Object.entries(this.#game.headers).filter(([key]) => key !== 'FEN' && key !== 'SetUp'));
  }

  // The PGN that the board's Download PGN writes, with comments, NAGs and variations. The game that holds the shown
  // line is written, so a variation typed on the board is included. Returns null when no game is shown.
  #pgnText(headers) {
    if (!this.#game) return null;
    const result = this.#game.inProgress ? '*' : (this.#game.result ?? this.#game.headers.Result ?? '*');
    return formatPgn(this.#shownLine(), headers, result);
  }

  // The line that holds the shown position: the game's main line or a variation typed on the board.
  #shownLine() {
    return [this.#game.line, ...this.#variants].find((root) => containsLine(root, this.#line)) ?? this.#game.line;
  }

  #showStart() {
    this.#navigate(this.#game.line, 0);
  }

  // Shows a position that the user picked in the move list, and tells the page about it.
  #navigate(line, ply) {
    this.showLine(line, ply);
    this.element.dispatchEvent(new CustomEvent('pgnnavigate', { bubbles: true, detail: { line, ply, fen: this.#board.game.fen() } }));
  }

  #renderMoves() {
    const list = this.#refs.moves;
    list.replaceChildren();
    this.#selectedChip = null;

    if (this.#game) list.append(this.#lineBlock(this.#game.line, [this.#startIcon()]));
    this.#variants.forEach((variant, index) => {
      list.append(this.#lineBlock(variant, [el('span', 'pgn-viewer__move-label', this.#t('move.variation', { number: index + 1 })), this.#chip(variant, 0, this.#t('move.start'))]));
    });

    this.#selectedChip?.scrollIntoView({ block: 'nearest' });
  }

  #startIcon() {
    const button = el('button', 'pgn-viewer__game-detail-start');
    button.type = 'button';
    button.title = this.#t('start.show');
    button.setAttribute('aria-label', this.#t('start.show'));
    button.innerHTML = CHESS_BOARD_ICON;
    button.addEventListener('click', () => this.#showStart());
    return button;
  }

  #lineBlock(line, lead) {
    const block = el('div', 'pgn-viewer__move-row pgn-viewer__move-row--tree');
    if (this.#settings.variationList) {
      this.#renderBlocks(line, 0, block, lead);
    } else {
      block.append(...lead, ' ');
      this.#renderLine(line, block);
    }
    return block;
  }

  // Variation list: each variation is its own indented block, and the rest of the line continues in a new block.
  #renderBlocks(line, depth, container, lead = []) {
    let block = null;
    let pendingLead = lead;
    const current = () => {
      if (block) return block;
      block = el('div', depth > 0 ? 'pgn-viewer__move-block pgn-viewer__move-block--branch' : 'pgn-viewer__move-block');
      block.style.setProperty('--depth', String(depth));
      if (depth > 0) block.append(el('span', 'pgn-viewer__move-bullet', '•'), ' ');
      block.append(...pendingLead, ' ');
      pendingLead = [];
      container.append(block);
      return block;
    };

    current();
    if (isShownComment(line.comment)) block.append(el('span', 'pgn-viewer__move-comment', line.comment), ' ');
    line.moves.forEach((move, index) => {
      this.#appendMove(line, index, current());
      move.variations.forEach((variation) => this.#renderBlocks(variation, depth + 1, container));
      if (move.variations.length > 0) block = null;
    });
    (line.endVariations ?? []).forEach((variation) => this.#renderBlocks(variation, depth + 1, container));
  }

  #renderLine(line, container) {
    if (isShownComment(line.comment)) container.append(el('span', 'pgn-viewer__move-comment', line.comment), ' ');
    line.moves.forEach((move, index) => {
      this.#appendMove(line, index, container);
      this.#renderVariations(move.variations, container);
    });
    this.#renderVariations(line.endVariations ?? [], container);
  }

  #appendMove(line, index, container) {
    const move = line.moves[index];
    if (move.color === 'w') {
      container.append(el('span', 'pgn-viewer__move-number', `${move.moveNumber}.`));
    } else if (index === 0 || line.moves[index - 1].variations.length > 0) {
      container.append(el('span', 'pgn-viewer__move-number', `${move.moveNumber}...`));
    }
    const san = toLocaleSan(move.san, this.#locale, { figurine: this.#settings.figurine, color: move.color });
    // A move assessment sticks to the SAN (e4!), a position assessment follows after a space (Sxf7! +-).
    const nags = move.nags ?? [];
    const attached = nags.filter((nag) => nagGroup(nag) === 'move').map(nagSymbol).join('');
    const display = [san + attached, ...nags.filter((nag) => nagGroup(nag) !== 'move').map(nagSymbol)].join(' ');
    container.append(this.#chip(line, index + 1, display), ' ');
    const evaluation = this.#moveEvaluation(line, index + 1);
    if (evaluation) container.append(evaluation, ' ');
    if (isShownComment(move.comment)) container.append(el('span', 'pgn-viewer__move-comment', move.comment), ' ');
  }

  // The database evaluation after a main-line move, as a span, or null when the move has none or the setting is off.
  #moveEvaluation(line, ply) {
    const centipawns = this.#openingSource?.evaluationByPly.get(ply);
    if (!this.#settings.evaluation || !this.#settings.moveEvaluation) return null;
    if (line !== this.#game?.line || centipawns === undefined) return null;
    const evaluation = formatEvaluation(centipawns / 100, this.#locale);
    let tone = 'neutral';
    if (evaluation.sign > 0) tone = 'positive';
    else if (evaluation.sign < 0) tone = 'negative';
    return el('span', `pgn-viewer__move-eval pgn-viewer__eval pgn-viewer__eval--${tone}`, evaluation.text);
  }


  #renderVariations(variations, container) {
    variations.forEach((variation) => {
      const wrap = el('span', 'pgn-viewer__move-variation');
      wrap.append('(');
      this.#renderLine(variation, wrap);
      wrap.append(')');
      container.append(wrap, ' ');
    });
  }

  #chip(line, ply, label) {
    const button = el('button', 'pgn-viewer__move-chip', label);
    button.type = 'button';
    const selected = line === this.#line && ply === this.#ply;
    button.classList.toggle('is-selected', selected);
    button.setAttribute('aria-pressed', String(selected));
    if (selected) this.#selectedChip = button;
    button.addEventListener('click', () => this.#navigate(line, ply));
    return button;
  }
}
