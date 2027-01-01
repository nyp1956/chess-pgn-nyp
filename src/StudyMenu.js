import './styles/study-menu.scss';
import { translate } from './i18n.js';
import { createNewGameForm, isCompleteRoster } from './NewGameForm.js';
import { createBoardSetup } from './BoardSetup.js';
import { parsePgn } from './pgn.js';
import { gameResponsePgn } from './game-response.js';

// Menu above a viewer for entering a new game: "Nyt parti" starts an empty game, "Opret bræt" starts a game from a
// position set up in a dialog, "Rediger header" opens the header form, and "Gem" calls onSave({ pgn, gameId }). gameId is null until the game is saved; onSave resolves with the id
// the game is saved under, and the next save updates that game. Dispatches 'studygamechange' on element when a new
// game starts or a saved game is shown, so the page can update its edit bar.
// When the page allows it (setCanEditSaved), a saved game shows "Rediger", which enters that game the same way
// "Nyt parti" does, so "Gem" updates it. The server still decides who may save.
export function createStudyMenu({ viewer, onSave }) {
  // The game being entered, with its headers and saved id. Null when a saved game is shown.
  let game = null;
  // The saved game being shown: { pgn, gameId }. Null when no saved game is shown.
  let saved = null;
  let canEditSaved = false;
  let saving = false;
  // Either a translation key, or a message from the server that is shown as it is.
  let statusMessage = { key: null, text: '' };

  const element = document.createElement('div');
  element.className = 'pgn-study';

  const menu = document.createElement('nav');
  menu.className = 'pgn-menu';
  const newGameButton = createButton(() => startNewGame());
  const setupBoardButton = createButton(() => boardSetup.open(viewer.board.game.fen()));
  const editSavedButton = createButton(() => editSavedGame());
  const editHeaderButton = createButton(() => form.open(game.headers));
  const saveButton = createButton(() => save());
  const status = document.createElement('span');
  status.className = 'pgn-menu__status';
  status.setAttribute('role', 'status');
  const settings = document.createElement('div');
  settings.className = 'pgn-menu__settings';
  settings.append(viewer.settingsElement);
  if (viewer.infoButton) settings.append(viewer.infoButton);
  menu.append(newGameButton, setupBoardButton, editSavedButton, editHeaderButton, saveButton, status, settings);

  const form = createNewGameForm({ onSubmit: setHeaders, locale: viewer.locale });
  const boardSetup = createBoardSetup({ onApply: (fen) => beginGame(fen), locale: viewer.locale });
  element.append(menu, form.element, boardSetup.element);

  function startNewGame() {
    beginGame();
  }

  // Starts a new game from fen, or from the standard start position when fen is not given.
  function beginGame(fen = null) {
    viewer.clear();
    const line = { startFen: fen ?? viewer.board.game.fen(), moves: [] };
    viewer.setMainLine(line, 0);
    saved = null;
    setGame({ line, headers: null, savedGameId: null });
    form.open();
  }

  // Shows a game from the server's GET /api/game response. The page sets its openings after this with
  // setGameResponseOpenings(), since loadPgn clears them. gameId is the id the game is saved under, so "Gem" updates it
  // when the game is entered again.
  function showSavedGame(response, { gameId = null } = {}) {
    viewer.loadGameResponse(response);
    saved = { pgn: gameResponsePgn(response), gameId };
    setGame(null);
    form.close();
  }

  // Enters the saved game as a new game: the moves and headers are kept, and saving updates the saved game.
  function editSavedGame() {
    const [{ line, headers }] = parsePgn(saved.pgn);
    viewer.setMainLine(line, line.moves.length, { headers, result: headers.Result, inProgress: true });
    const savedGameId = saved.gameId;
    saved = null;
    setGame({ line, headers, savedGameId });
    form.open(headers);
  }

  // The line object is kept, so the moves stay when headers are set, whether they came before or after.
  // inProgress: a Result in the header does not end the game being entered, so moves keep extending the main line.
  function setHeaders(headers) {
    game.headers = headers;
    setStatus();
    viewer.setMainLine(game.line, game.line.moves.length, { headers, result: headers.Result, inProgress: true });
    update();
  }

  async function save() {
    const current = game;
    saving = true;
    setStatus({ key: 'study.saving' });
    update();
    let message;
    try {
      current.savedGameId = await onSave({ pgn: viewer.getPgn(), gameId: current.savedGameId });
      message = { key: 'study.saved' };
    } catch (error) {
      message = error.message ? { text: error.message } : { key: 'study.saveFailed' };
    } finally {
      saving = false;
      // The game may have been replaced while saving, so the message is only shown for the same game.
      if (game === current) {
        setStatus(message);
      }
      update();
    }
  }

  function setGame(next) {
    game = next;
    setStatus();
    update();
    element.dispatchEvent(new CustomEvent('studygamechange', { bubbles: true }));
  }

  function setStatus(message = { key: null, text: '' }) {
    statusMessage = message;
    renderStatus();
  }

  function renderStatus() {
    status.textContent = statusMessage.text || (statusMessage.key ? translate(viewer.locale, statusMessage.key) : '');
  }

  // Gem and Rediger header need a new game, so they are hidden for a saved game. Rediger is also hidden unless the
  // page allows editing saved games. Gem needs a complete roster.
  function update() {
    const editable = game !== null;
    editHeaderButton.hidden = !editable;
    editSavedButton.hidden = editable || !canEditSaved || saved === null;
    saveButton.hidden = !editable;
    saveButton.disabled = !editable || saving || !game.headers || !isCompleteRoster(game.headers);
  }

  function setCanEditSaved(allowed) {
    canEditSaved = Boolean(allowed);
    update();
  }

  function applyLocale() {
    const t = (key) => translate(viewer.locale, key);
    menu.setAttribute('aria-label', t('study.label'));
    newGameButton.textContent = t('study.newGame');
    setupBoardButton.textContent = t('study.setupBoard');
    editSavedButton.textContent = t('study.editGame');
    editHeaderButton.textContent = t('study.editHeader');
    saveButton.textContent = t('study.save');
    form.setLocale(viewer.locale);
    boardSetup.setLocale(viewer.locale);
    renderStatus();
  }

  viewer.element.addEventListener('localechange', applyLocale);
  applyLocale();
  update();

  return {
    element,
    newGame: startNewGame,
    showSavedGame,
    setCanEditSaved,
    isEditable: () => game !== null,
  };
}

function createButton(onClick) {
  const button = document.createElement('button');
  button.type = 'button';
  button.addEventListener('click', onClick);
  return button;
}
