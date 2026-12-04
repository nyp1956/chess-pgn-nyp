import './styles/pgn-viewer.scss';
import { NAGS, nagGroup, nagSymbol, formatPgn, parsePgn, parseMoveText, recordMove, removeMovesAfter, findBranch } from './pgn.js';
import { detectLocale, isLocale, tagLabel, toLocaleSan, translate } from './i18n.js';
import { ANALYSIS_COMMENT_PREFIX, BEST_MOVES_COMMENT_PREFIX, BEST_MOVE_THRESHOLD_LIMIT, DEFAULT_BEST_MOVE_THRESHOLD, isBestMoveThreshold, movesWithinThreshold, positionBeforeMove, withAnalysisComment } from './analysis.js';
import { createMoveAnalyser } from './analyserClient.js';

const analyser = createMoveAnalyser();

const EVENT_TAGS = ['Event', 'Site', 'EventDate', 'Round'];
const OPENING_TAGS = ['Opening', 'ECO', 'Date', 'Eval'];
// Tags shown directly in the header; all other tags are behind the "Vis flere tags" button.
const SHOWN_TAGS = new Set([...EVENT_TAGS, ...OPENING_TAGS, 'White', 'Black', 'WhiteElo', 'BlackElo', 'Result', 'FEN', 'SetUp']);
const CHESS_BOARD_ICON = '<svg class="svg-inline--fa fa-chess-board" aria-hidden="true" focusable="false" viewBox="0 0 448 512"><path fill="currentColor" d="M64 32C28.7 32 0 60.7 0 96V416C0 451.3 28.7 480 64 480H384C419.3 480 448 451.3 448 416V96C448 60.7 419.3 32 384 32H64ZM128 96V160H192V96H256V160H320V96H384V160H320V224H384V288H320V352H384V416H320V352H256V416H192V352H128V416H64V352H128V288H64V224H128V160H64V96H128ZM192 224H256V160H192V224ZM192 288V224H128V288H192ZM256 288H192V352H256V288ZM256 288H320V224H256V288Z"></path></svg>';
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
  return { text, sign: Math.sign(pawns) };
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
  textScale: TEXT_SCALE.default,
  fontFamily: 'default',
  analysisEnabled: true,
  autoAnalyse: false,
  bestMoveThreshold: DEFAULT_BEST_MOVE_THRESHOLD,
};

const isTextScale = (value) => Number.isInteger(value)
  && value >= TEXT_SCALE.min
  && value <= TEXT_SCALE.max
  && value % TEXT_SCALE.step === 0;

function loadSettings() {
  try {
    const saved = JSON.parse(globalThis.localStorage.getItem(SETTINGS_KEY)) ?? {};
    return {
      variationList: saved.variationList === true,
      figurine: saved.figurine !== false,
      evaluation: saved.evaluation !== false,
      textScale: isTextScale(saved.textScale) ? saved.textScale : TEXT_SCALE.default,
      fontFamily: isFontFamily(saved.fontFamily) ? saved.fontFamily : 'default',
      analysisEnabled: saved.analysisEnabled !== false,
      autoAnalyse: saved.autoAnalyse === true,
      bestMoveThreshold: isBestMoveThreshold(saved.bestMoveThreshold) ? saved.bestMoveThreshold : DEFAULT_BEST_MOVE_THRESHOLD,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function saveSettings(settings) {
  try {
    globalThis.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Storage can be blocked or full; the choice still applies for this page view.
  }
}

function containsLine(line, target) {
  return line === target
    || line.moves.some((move) => move.variations.some((variation) => containsLine(variation, target)))
    || (line.endVariations ?? []).some((variation) => containsLine(variation, target));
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
  #selectedChip = null;
  #board;
  #showDetails;
  #openingLine = null;
  #openingSource = null;
  #refs = {};
  #locale;
  #settings = loadSettings();
  // Whether this user may save analysis as comments (admins and moderators). Set by the page.
  #analysisSaveAllowed = false;
  // Counts the analyses started. A result that arrives after the shown position changed is dropped.
  #analysisRequest = 0;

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

    this.element = el('section', 'pgn-viewer');

    const details = el('article', 'pgn-viewer__game-detail pgn-viewer__details');
    this.#refs.select = el('select', 'pgn-viewer__select');
    this.#refs.select.addEventListener('change', () => this.showGame(Number(this.#refs.select.value)));
    this.#refs.moves = el('div', 'pgn-viewer__move-list');
    this.#refs.result = el('p', 'pgn-viewer__game-detail-result');
    details.append(this.#refs.select, this.#buildHeader(), this.#refs.moves, this.#refs.result);

    if (this.#showDetails) {
      this.#refs.select.hidden = true;
      this.element.append(details);
    } else {
      this.element.append(this.#refs.moves);
    }
    this.element.append(this.#buildAnalysis());
    container.append(this.element);

    this.#applyTextScale();
    this.#applyFontFamily();
    this.#applyLocale();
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
    saveSettings(this.#settings);
    this.#refs.textScale.input.value = String(percent);
    this.#applyTextScale();
    this.element.dispatchEvent(new CustomEvent('textscalechange', { bubbles: true, detail: { textScale: percent } }));
  }

  get fontFamily() {
    return this.#settings.fontFamily;
  }

  // Sets the font for the viewer: 'default', 'serif', 'verdana' or 'mono'. The choice is remembered in the browser.
  // Dispatches 'fontfamilychange' on the viewer element, so the page can keep its own control in sync.
  setFontFamily(name) {
    if (!isFontFamily(name)) throw new RangeError(`Unknown font: ${name}`);
    this.#settings = { ...this.#settings, fontFamily: name };
    saveSettings(this.#settings);
    this.#refs.fontFamily.select.value = name;
    this.#applyFontFamily();
    this.element.dispatchEvent(new CustomEvent('fontfamilychange', { bubbles: true, detail: { fontFamily: name } }));
  }

  // Lets the page say whether this user may save analysis as comments (admins and moderators). Others see the results
  // only. Analysis is never saved without this.
  setAnalysisSaveAllowed(allowed) {
    this.#analysisSaveAllowed = Boolean(allowed);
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
  // { name, eco } for the whole game. moves is [{ ply, name, eco, evaluation }] for the main line, where evaluation is
  // the position's score in centipawns from White's view, or null. A main-line position shows its own move's opening,
  // else the last earlier move's opening, else the game's. A variation keeps the last opening shown. The evaluation is
  // only shown on the main-line move itself, and is also set on the board's evaluation bar. extra are texts shown after
  // the opening, e.g. the date. Call with no arguments or null to show the PGN's Opening tags again.
  setOpenings(source = null) {
    console.info('[pgn-debug] setOpenings', source);
    if (source === null) {
      this.#openingSource = null;
    } else {
      const byPly = new Map();
      const evaluationByPly = new Map();
      for (const move of source.moves ?? []) {
        if (hasValue(move.name)) byPly.set(move.ply, { name: move.name, eco: move.eco });
        if (Number.isFinite(move.evaluation)) evaluationByPly.set(move.ply, move.evaluation);

      }
      const game = hasValue(source.game?.name) ? { name: source.game.name, eco: source.game.eco } : null;
      this.#openingSource = { game, byPly, evaluationByPly, extra: source.extra ?? [], lastShown: null };
    }
    this.#renderOpening();
  }

  // Changes whether the SAN is shown with figurines. Used by the page to follow its own notation setting.
  setFigurine(enabled) {
    this.#settings = { ...this.#settings, figurine: Boolean(enabled) };
    this.#refs.figurine.input.checked = this.#settings.figurine;
    if (this.#game) this.#renderMoves();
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

  get games() {
    return this.#games;
  }

  // Parses PGN text, shows the first game and returns the number of games. The opening line and database openings
  // set for the previous game are removed; call setOpenings() or setOpeningLine() again after loading.
  loadPgn(text) {
    const games = parsePgn(text, { locale: this.#locale });
    if (games.length === 0) throw new Error(this.#t('error.noGames'));
    this.#games = games;
    this.#variants = [];
    this.#openingLine = null;
    this.#openingSource = null;
    this.#renderGameOptions();
    this.#refs.select.hidden = games.length < 2;
    this.showGame(0);
    return games.length;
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
    if (!roots.some((root) => containsLine(root, line))) this.#variants.push(line);

    this.#line = line;
    this.#ply = ply;
    this.#board.setLine(line.startFen, line.moves.map((move) => move.san), ply);
    this.#renderMoves();
    this.#renderOpening();
    this.#refreshAnalysis();
  }

  // Parses typed moves (SAN, variations allowed) from the position on the board and shows them.
  addVariant(text) {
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
      this.#ply = ply;
      this.#renderMoves();
      this.#renderOpening();
      this.#refreshAnalysis();
    } else if (reason === 'move' && this.#line) {
      this.#recordBoardMove(ply);
    }
  }

  // The board has played a move from the shown position, so it is added to the line or as a variation.
  // After a finished game (Result other than *), a move after the end of the main line is kept as a variation.
  // Moves after the end of a variation extend that variation.
  #recordBoardMove(ply) {
    const san = this.#board.game.history().at(-1);
    const onMainLine = this.#line === this.#game?.line;
    const target = recordMove(this.#line, ply - 1, san, { finished: onMainLine && this.#isFinished(), root: this.#game?.line ?? this.#line, freeVariants: this.#variants });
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
    this.#refs.textScale.text.textContent = this.#t('settings.textSize');
    this.#refs.fontFamily.text.textContent = this.#t('settings.font');
    this.#refs.analysisEnabled.text.textContent = this.#t('settings.analysis');
    this.#refs.autoAnalyse.text.textContent = this.#t('settings.autoAnalyse');
    this.#refs.bestMoveThreshold.text.textContent = this.#t('settings.bestMoveThreshold');
    this.#refs.analysis.analyse.textContent = this.#t('analysis.analyse');
    this.#refs.analysis.comment.textContent = this.#t('analysis.comment');
    this.#refs.analysis.all.textContent = this.#t('analysis.all');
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
      this.#textScaleOption(),
      this.#fontFamilyOption(),
      this.#settingOption('analysisEnabled'),
      this.#settingOption('autoAnalyse'),
      this.#thresholdOption(),
    );
    refs.settings.append(refs.settingsSummary, refs.settingsPanel);
    document.addEventListener('click', (event) => {
      if (!refs.settings.contains(event.target)) refs.settings.open = false;
    });
    refs.titleRow = el('div', 'pgn-viewer__game-detail-titlebar');
    refs.titleRow.append(refs.event, refs.settings);

    refs.tagsToggle = el('button', 'pgn-viewer__game-detail-tags-toggle');
    refs.tagsToggle.type = 'button';
    refs.tagsToggle.addEventListener('click', () => this.#setTagsOpen(refs.extraTags.hidden));
    refs.extraTags = el('dl', 'pgn-viewer__game-detail-extra-tags');

    refs.white = this.#playerRow();
    refs.black = this.#playerRow();

    refs.opening = el('p', 'pgn-viewer__game-detail-opening');

    const eventSection = el('div', 'pgn-viewer__game-detail-section');
    eventSection.append(refs.titleRow, refs.tagsToggle, refs.extraTags);
    const playerSection = el('div', 'pgn-viewer__game-detail-section');
    playerSection.append(refs.white.row, refs.black.row);
    refs.playerSection = playerSection;
    refs.openingSection = el('div', 'pgn-viewer__game-detail-section');
    refs.openingSection.append(refs.opening);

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

  #thresholdOption() {
    const input = el('input');
    input.type = 'number';
    input.min = '0';
    input.max = String(BEST_MOVE_THRESHOLD_LIMIT);
    input.step = '1';
    input.value = String(this.#settings.bestMoveThreshold);
    input.addEventListener('change', () => {
      const value = input.value.trim() === '' ? NaN : Number(input.value);
      if (isBestMoveThreshold(value)) this.#setSetting('bestMoveThreshold', value);
      else input.value = String(this.#settings.bestMoveThreshold);
    });
    const text = el('span');
    const label = el('label', 'pgn-viewer__threshold');
    label.append(text, input);
    this.#refs.bestMoveThreshold = { input, text };
    return label;
  }

  // The analysis buttons and the result below the moves. Shown unless analysis is turned off in the settings.
  #buildAnalysis() {
    const section = el('section', 'pgn-viewer__analysis');
    const buttons = el('div', 'pgn-viewer__analysis-buttons');
    this.#refs.analysis = {
      section,
      analyse: this.#analysisButton(() => this.#analyseShownMove({ save: false })),
      comment: this.#analysisButton(() => this.#commentBestMoves()),
      all: this.#analysisButton(() => this.#showAllMoves()),
      status: el('p', 'pgn-viewer__analysis-status'),
      list: el('ol', 'pgn-viewer__analysis-list'),
    };
    const refs = this.#refs.analysis;
    buttons.append(refs.analyse, refs.comment, refs.all);
    section.append(buttons, refs.status, refs.list);
    return section;
  }

  #analysisButton(onClick) {
    const button = el('button');
    button.type = 'button';
    button.addEventListener('click', onClick);
    return button;
  }

  // Clears the shown analysis when the shown position changes. With auto analyse on, the shown move is analysed.
  #refreshAnalysis() {
    this.#analysisRequest += 1;
    const { analysisEnabled, autoAnalyse } = this.#settings;
    const refs = this.#refs.analysis;
    refs.section.hidden = !analysisEnabled;
    refs.analyse.hidden = autoAnalyse;
    refs.analyse.disabled = this.#ply === 0;
    refs.status.textContent = '';
    refs.list.replaceChildren();
    if (analysisEnabled && autoAnalyse) this.#analyseShownMove({ save: true });
  }

  // Analyses the move that leads to the shown position. With save, the result is written to the move's comment when
  // this user may save analysis.
  async #analyseShownMove({ save }) {
    if (this.#ply === 0) return;
    const request = ++this.#analysisRequest;
    const move = this.#shownMove();
    const refs = this.#refs.analysis;
    refs.status.textContent = this.#t('analysis.working');
    refs.list.replaceChildren();
    try {
      const { san, played, best } = await this.#evaluateShownMove();
      if (request !== this.#analysisRequest) return;
      const text = this.#moveAnalysisText(san, played, best);
      refs.status.textContent = text;
      if (save && this.#game && this.#analysisSaveAllowed) this.#saveAnalysisComment(move, ANALYSIS_COMMENT_PREFIX, text);
    } catch {
      if (request === this.#analysisRequest) refs.status.textContent = this.#t('analysis.error');
    }
  }

  // The engine's view of the shown move: the move played, and the best move, in the position before it.
  async #evaluateShownMove() {
    const line = this.#line;
    const ply = this.#ply;
    const { fen, uci } = positionBeforeMove(line.startFen, line.moves.map((move) => move.san), ply);
    const { moves } = await analyser.evaluateMoves(fen);
    return {
      san: line.moves[ply - 1].san,
      played: moves.find((move) => move.uci === uci) ?? null,
      best: moves[0] ?? null,
    };
  }

  #moveAnalysisText(san, played, best) {
    const shown = toLocaleSan(san, this.#locale);
    if (!played || played.cpLoss === null) return this.#t('analysis.moveNotEvaluated', { san: shown });
    if (played.cpLoss === 0) return this.#t('analysis.moveBest', { san: shown });
    return this.#t('analysis.moveLoss', { san: shown, cp: played.cpLoss, best: toLocaleSan(best.san, this.#locale) });
  }

  // Every legal move of the shown position that is within the threshold of the best move is listed. With a game
  // loaded and save allowed, the list is also written to the comment of the shown position.
  async #commentBestMoves() {
    const request = ++this.#analysisRequest;
    const threshold = this.#settings.bestMoveThreshold;
    const refs = this.#refs.analysis;
    refs.status.textContent = this.#t('analysis.working');
    refs.list.replaceChildren();
    try {
      const moves = await this.#positionMoves();
      if (request !== this.#analysisRequest) return;
      if (moves.length === 0) {
        refs.status.textContent = this.#t('analysis.noMoves');
        return;
      }
      const best = movesWithinThreshold(moves, threshold);
      const heading = this.#t('analysis.bestHeading', { threshold });
      refs.status.textContent = heading;
      this.#showMoves(best, threshold);
      const owner = this.#commentOwner();
      if (this.#game && owner && this.#analysisSaveAllowed) {
        const names = best.map((move) => `${toLocaleSan(move.san, this.#locale)} (${move.cpLoss} cp)`).join(', ');
        this.#saveAnalysisComment(owner, BEST_MOVES_COMMENT_PREFIX, `${heading} ${names}`);
      }
    } catch {
      if (request === this.#analysisRequest) refs.status.textContent = this.#t('analysis.error');
    }
  }

  // Lists every legal move of the shown position, with the best ones marked.
  async #showAllMoves() {
    const request = ++this.#analysisRequest;
    const threshold = this.#settings.bestMoveThreshold;
    const refs = this.#refs.analysis;
    refs.status.textContent = this.#t('analysis.working');
    refs.list.replaceChildren();
    try {
      const moves = await this.#positionMoves();
      if (request !== this.#analysisRequest) return;
      refs.status.textContent = moves.length === 0 ? this.#t('analysis.noMoves') : this.#t('analysis.allHeading');
      this.#showMoves(moves, threshold);
    } catch {
      if (request === this.#analysisRequest) refs.status.textContent = this.#t('analysis.error');
    }
  }

  async #positionMoves() {
    const { moves } = await analyser.evaluateMoves(this.#board.game.fen());
    return moves;
  }

  #showMoves(moves, threshold) {
    this.#refs.analysis.list.replaceChildren(...moves.map((move) => {
      const isBest = movesWithinThreshold([move], threshold).length > 0;
      const cp = move.cpLoss === null ? '–' : `${move.cpLoss} cp`;
      return el('li', isBest ? 'pgn-viewer__analysis-item pgn-viewer__analysis-item--best' : 'pgn-viewer__analysis-item', `${toLocaleSan(move.san, this.#locale)}: ${cp}`);
    }));
  }

  // The move that a comment about the shown position belongs to: the line at the start, else the move that led here.
  #commentOwner() {
    return this.#ply === 0 ? this.#line : this.#shownMove();
  }

  // Writes text as the line with the prefix in the owner's comment, and tells the page when the comment changed.
  #saveAnalysisComment(owner, prefix, text) {
    const before = owner.comment ?? '';
    const after = withAnalysisComment(before, text, prefix);
    if (after === before) return;
    owner.comment = after;
    this.#renderMoves();
    this.#emitChange('comment', null);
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

  #renderOpening() {
    const { opening, openingSection } = this.#refs;
    let parts;
    let evaluation = null;
    let centipawns = null;
    if (this.#openingSource) {
      const found = this.#databaseOpening();
      parts = [found?.name, found?.eco, ...this.#openingSource.extra];
      centipawns = this.#databaseCentipawns();
      if (centipawns !== null) evaluation = formatEvaluation(centipawns / 100, this.#locale);
    } else if (this.#openingLine) {
      ({ texts: parts, evaluation } = this.#openingLine);
    } else {
      const headers = this.#game?.headers ?? {};
      parts = [headers.Opening, headers.ECO, headers.Date];
      evaluation = pgnEvaluation(headers.Eval);
    }
    this.#board.setEvaluation(this.#settings.evaluation ? centipawns : null);
    const nodes = parts.filter(hasValue);
    if (evaluation && this.#settings.evaluation) {
      let tone = 'neutral';
      if (evaluation.sign > 0) tone = 'positive';
      else if (evaluation.sign < 0) tone = 'negative';
      nodes.push(el('strong', `pgn-viewer__eval pgn-viewer__eval--${tone}`, evaluation.text));
    }
    opening.replaceChildren(...nodes.flatMap((part, index) => (index ? [' / ', part] : [part])));
    openingSection.hidden = nodes.length === 0;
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
    saveSettings(this.#settings);
    if (this.#game) this.#renderMoves();
    this.#renderOpening();
    this.#refreshAnalysis();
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
    if (line.comment) block.append(el('span', 'pgn-viewer__move-comment', line.comment), ' ');
    line.moves.forEach((move, index) => {
      this.#appendMove(line, index, current());
      move.variations.forEach((variation) => this.#renderBlocks(variation, depth + 1, container));
      if (move.variations.length > 0) block = null;
    });
    (line.endVariations ?? []).forEach((variation) => this.#renderBlocks(variation, depth + 1, container));
  }

  #renderLine(line, container) {
    if (line.comment) container.append(el('span', 'pgn-viewer__move-comment', line.comment), ' ');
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
    if (move.comment) container.append(el('span', 'pgn-viewer__move-comment', move.comment), ' ');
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
