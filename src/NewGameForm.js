import './styles/new-game-form.scss';
import { DEFAULT_LOCALE, translate } from './i18n.js';

// Form for the headers (PGN tags) of a game. It does not touch the moves, so it can be filled in before or after
// moves are entered.

const SEVEN_TAG_ROSTER = ['Event', 'Site', 'Date', 'Round', 'White', 'Black', 'Result'];
const RESULTS = ['*', '1-0', '0-1', '1/2-1/2'];
const TAG_NAME = /^\w+$/;

// A game is complete when every roster header has a value and a result is set. Unknown values are written as "?".
export function isCompleteRoster(headers) {
  return SEVEN_TAG_ROSTER.every((tag) => headers[tag] && !headers[tag].includes('?')) && headers.Result !== '*';
}

function isoToday() {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

// Date inputs give YYYY-MM-DD, PGN uses YYYY.MM.DD, and ???? marks an unknown date.
function pgnDate(isoDate) {
  return isoDate ? isoDate.replaceAll('-', '.') : '????.??.??';
}

function isoFromPgnDate(pgn = '') {
  return pgn.includes('?') ? '' : pgn.replaceAll('.', '-');
}

// onSubmit(headers) receives the headers when the form is submitted, and the form closes. The page sets them on the game.
export function createNewGameForm({ onSubmit, locale = DEFAULT_LOCALE }) {
  let currentLocale = locale;
  const t = (key, params) => translate(currentLocale, key, params);

  const form = document.createElement('form');
  form.className = 'pgn-headers';
  form.hidden = true;

  const grid = document.createElement('div');
  grid.className = 'pgn-headers__grid';
  const inputs = {};
  for (const tag of [...SEVEN_TAG_ROSTER, 'EventDate']) {
    const label = document.createElement('label');
    label.textContent = tag;
    let input;
    if (tag === 'Result') {
      input = document.createElement('select');
      for (const result of RESULTS) input.append(new Option(result, result));
    } else {
      input = document.createElement('input');
      input.type = tag === 'Date' || tag === 'EventDate' ? 'date' : 'text';
    }
    input.name = tag;
    label.append(input);
    grid.append(label);
    inputs[tag] = input;
  }

  const customRows = document.createElement('div');
  customRows.className = 'pgn-headers__custom-rows';

  const applyRowLocale = (row) => {
    const [name, value, remove] = row.children;
    name.placeholder = t('form.tagName');
    value.placeholder = t('form.tagValue');
    remove.textContent = t('form.remove');
  };

  const addCustomRow = (tagName = '', tagValue = '') => {
    const row = document.createElement('div');
    row.className = 'pgn-headers__custom-row';
    const name = document.createElement('input');
    name.type = 'text';
    name.value = tagName;
    const value = document.createElement('input');
    value.type = 'text';
    value.value = tagValue;
    const remove = createButton(() => row.remove());
    row.append(name, value, remove);
    customRows.append(row);
    applyRowLocale(row);
  };

  const customTitle = document.createElement('span');
  customTitle.className = 'pgn-headers__title';
  const addButton = createButton(() => addCustomRow());
  const custom = document.createElement('div');
  custom.className = 'pgn-headers__custom';
  custom.append(customTitle, customRows, addButton);

  const error = document.createElement('p');
  error.className = 'pgn-headers__error';
  error.setAttribute('role', 'alert');
  error.hidden = true;

  const submit = createButton();
  submit.type = 'submit';
  const cancel = createButton(() => close());

  const actions = document.createElement('div');
  actions.className = 'pgn-headers__actions';
  actions.append(submit, cancel);

  form.append(grid, custom, error, actions);

  function close() {
    form.hidden = true;
  }

  // Headers from an earlier submit fill the form, so they can be edited without touching the moves.
  function open(headers = null) {
    form.reset();
    customRows.replaceChildren();
    error.hidden = true;
    if (headers) {
      for (const tag of SEVEN_TAG_ROSTER) {
        const value = headers[tag] ?? '?';
        if (tag === 'Date') inputs.Date.value = isoFromPgnDate(value);
        else inputs[tag].value = value === '?' ? '' : value;
      }
      inputs.EventDate.value = isoFromPgnDate(headers.EventDate);
      for (const [tag, value] of Object.entries(headers)) {
        if (!Object.hasOwn(inputs, tag)) addCustomRow(tag, value);
      }
    } else {
      inputs.Date.value = isoToday();
    }
    form.hidden = false;
    inputs.Event.focus();
  }

  // Empty roster values become "?", as PGN writes them. Errors are collected so the user can fix them all at once.
  function collectHeaders() {
    const headers = {};
    const errors = [];
    for (const tag of SEVEN_TAG_ROSTER) {
      const value = inputs[tag].value.trim();
      if (tag === 'Date') headers.Date = pgnDate(value);
      else headers[tag] = value || '?';
    }
    if (inputs.EventDate.value) headers.EventDate = pgnDate(inputs.EventDate.value);

    for (const row of customRows.children) {
      const [nameInput, valueInput] = row.querySelectorAll('input');
      const name = nameInput.value.trim();
      const value = valueInput.value.trim();
      if (!name && !value) continue;
      if (!name) errors.push(t('form.errorName'));
      else if (!TAG_NAME.test(name)) errors.push(t('form.errorTagName', { name }));
      else if (Object.hasOwn(headers, name)) errors.push(t('form.errorDuplicate', { name }));
      else headers[name] = value;
    }
    return { headers, errors };
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const { headers, errors } = collectHeaders();
    if (errors.length > 0) {
      error.textContent = errors.join(' ');
      error.hidden = false;
      return;
    }
    onSubmit(headers);
    close();
  });

  function applyLocale() {
    form.setAttribute('aria-label', t('form.label'));
    customTitle.textContent = t('form.customTags');
    addButton.textContent = t('form.addTag');
    submit.textContent = t('form.submit');
    cancel.textContent = t('form.cancel');
    for (const row of customRows.children) applyRowLocale(row);
  }

  applyLocale();
  return {
    element: form,
    open,
    close,
    setLocale(value) {
      currentLocale = value;
      applyLocale();
    },
  };
}

function createButton(onClick) {
  const button = document.createElement('button');
  button.type = 'button';
  if (onClick) {
    button.addEventListener('click', onClick);
  }
  return button;
}
