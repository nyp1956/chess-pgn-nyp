import './styles/study-menu.scss';
import { translate } from './i18n.js';
import { createNewGameForm, isCompleteRoster } from './NewGameForm.js';

// Menu above a viewer for entering a new game: "Nyt parti" starts an empty game, "Rediger header" opens the header
// form, and "Gem" calls onSave({ pgn, gameId }). gameId is null until the game is saved; onSave resolves with the id
// the game is saved under, and the next save updates that game. Dispatches 'studygamechange' on element when a new
// game starts or a saved game is shown, so the page can update its edit bar.
export function createStudyMenu({ viewer, onSave }) {
  // The game being entered, with its headers and saved id. Null when a saved game is shown.
  let game = null;
  let saving = false;
  // Either a translation key, or a message from the server that is shown as it is.
  let statusMessage = { key: null, text: '' };

  const element = document.createElement('div');
  element.className = 'pgn-study';

  const menu = document.createElement('nav');
  menu.className = 'pgn-menu';
  const newGameButton = createButton(() => startNewGame());
  const editHeaderButton = createButton(() => form.open(game.headers));
  const saveButton = createButton(() => save());
  const status = document.createElement('span');
  status.className = 'pgn-menu__status';
  status.setAttribute('role', 'status');
  const settings = document.createElement('div');
  settings.className = 'pgn-menu__settings';
  settings.append(viewer.settingsElement);
  menu.append(newGameButton, editHeaderButton, saveButton, status, settings);

  const form = createNewGameForm({ onSubmit: setHeaders, locale: viewer.locale });
  element.append(menu, form.element);

  function startNewGame() {
    viewer.clear();
    const line = { startFen: viewer.board.game.fen(), moves: [] };
    viewer.setMainLine(line, 0);
    setGame({ line, headers: null, savedGameId: null });
    form.open();
  }

  // Shows a game from the server. The page sets its opening information after this, since loadPgn clears it.
  function showSavedGame(pgn) {
    viewer.loadPgn(pgn);
    setGame(null);
    form.close();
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

  // Gem needs a complete roster, and is hidden until a new game is started.
  function update() {
    const editable = game !== null;
    editHeaderButton.disabled = !editable;
    saveButton.hidden = !editable;
    saveButton.disabled = !editable || saving || !game.headers || !isCompleteRoster(game.headers);
  }

  function applyLocale() {
    const t = (key) => translate(viewer.locale, key);
    menu.setAttribute('aria-label', t('study.label'));
    newGameButton.textContent = t('study.newGame');
    editHeaderButton.textContent = t('study.editHeader');
    saveButton.textContent = t('study.save');
    form.setLocale(viewer.locale);
    renderStatus();
  }

  viewer.element.addEventListener('localechange', applyLocale);
  applyLocale();
  update();

  return {
    element,
    newGame: startNewGame,
    showSavedGame,
    isEditable: () => game !== null,
  };
}

function createButton(onClick) {
  const button = document.createElement('button');
  button.type = 'button';
  button.addEventListener('click', onClick);
  return button;
}
