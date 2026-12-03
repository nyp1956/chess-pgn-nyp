import './styles/edit-bar.scss';
import { NAGS } from './pgn.js';
import { translate } from './i18n.js';

// Edit menu for the viewer. It works on the position shown in the viewer: deletes the moves after it,
// sets its comment, and sets its move and position NAGs. isEditable() tells whether the shown game may be edited.
export function createEditBar({ viewer, isEditable }) {
  const element = document.createElement('div');
  element.className = 'pgn-edit';

  const buttons = document.createElement('nav');
  buttons.className = 'pgn-edit__buttons';
  const deleteButton = createButton(() => viewer.deleteMovesAfterPosition());
  const commentButton = createButton(() => openCommentPanel());
  const nagSelects = [
    { labelKey: 'edit.move', select: createNagSelect('move') },
    { labelKey: 'edit.position', select: createNagSelect('position') },
  ];
  buttons.append(deleteButton, commentButton, ...nagSelects.map(({ select }) => select));

  const commentForm = document.createElement('form');
  commentForm.className = 'pgn-edit__comment';
  commentForm.hidden = true;
  const textarea = document.createElement('textarea');
  textarea.rows = 3;
  const actions = document.createElement('div');
  actions.className = 'pgn-edit__comment-actions';
  const saveButton = createButton();
  saveButton.type = 'submit';
  const cancelButton = createButton(() => closeCommentPanel());
  actions.append(saveButton, cancelButton);
  commentForm.append(textarea, actions);
  commentForm.addEventListener('submit', (event) => {
    event.preventDefault();
    viewer.setComment(textarea.value);
    closeCommentPanel();
  });

  element.append(buttons, commentForm);
  applyLocale();

  function openCommentPanel() {
    textarea.value = viewer.comment;
    commentForm.hidden = false;
    textarea.focus();
  }

  function closeCommentPanel() {
    commentForm.hidden = true;
  }

  // One select per group: the empty option removes the group's NAG from the shown move.
  function createNagSelect(group) {
    const select = document.createElement('select');
    select.append(new Option('', ''));
    for (const { nag, symbol } of NAGS.filter((entry) => entry.group === group)) {
      select.append(new Option(symbol, String(nag)));
    }
    select.addEventListener('change', () => viewer.setNag(group, select.value === '' ? null : Number(select.value)));
    return select;
  }

  function applyLocale() {
    const t = (key) => translate(viewer.locale, key);
    buttons.setAttribute('aria-label', t('edit.label'));
    deleteButton.textContent = t('edit.delete');
    deleteButton.title = t('edit.deleteTitle');
    commentButton.textContent = t('edit.comment');
    textarea.setAttribute('aria-label', t('edit.comment'));
    saveButton.textContent = t('edit.save');
    cancelButton.textContent = t('edit.cancel');
    for (const { labelKey, select } of nagSelects) {
      select.title = t(labelKey);
      select.setAttribute('aria-label', t(labelKey));
      select.options[0].textContent = t('edit.none');
    }
  }

  function refresh() {
    const editable = isEditable();
    element.hidden = !editable;
    if (!editable) {
      closeCommentPanel();
    }
    const onMove = editable && viewer.ply > 0;
    for (const { group, select } of nagSelects) {
      const current = viewer.nags.find((nag) => NAGS.some((entry) => entry.nag === nag && entry.group === group));
      select.value = String(current ?? '');
      select.disabled = !onMove;
    }
  }

  // The board does not emit 'pgnnavigate', so board moves and navigation are passed on here.
  function handleBoardChange(detail) {
    viewer.handleBoardChange(detail);
    closeCommentPanel();
    refresh();
  }

  viewer.element.addEventListener('pgnnavigate', () => {
    closeCommentPanel();
    refresh();
  });
  viewer.element.addEventListener('pgnchange', refresh);
  viewer.element.addEventListener('localechange', applyLocale);

  refresh();
  return { element, refresh, handleBoardChange };
}

function createButton(onClick) {
  const button = document.createElement('button');
  button.type = 'button';
  if (onClick) {
    button.addEventListener('click', onClick);
  }
  return button;
}
