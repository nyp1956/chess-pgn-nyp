import './styles/edit-bar.scss';
import { NAGS } from './pgn.js';

// Edit menu for the viewer. It works on the position shown in the viewer: deletes the moves after it,
// sets its comment, and sets its move and position NAGs. isEditable() tells whether the shown game may be edited.
export function createEditBar({ viewer, isEditable }) {
  const element = document.createElement('div');
  element.className = 'pgn-edit';

  const buttons = document.createElement('nav');
  buttons.className = 'pgn-edit__buttons';
  const deleteButton = createButton('Slet træk efter', () => viewer.deleteMovesAfterPosition(), 'Slet alle træk efter den viste stilling');
  const commentButton = createButton('Kommentar', () => openCommentPanel());
  const nagSelects = [
    { group: 'move', select: createNagSelect('move', 'Trækvurdering') },
    { group: 'position', select: createNagSelect('position', 'Stillingsvurdering') },
  ];
  buttons.append(deleteButton, commentButton, ...nagSelects.map(({ select }) => select));

  const commentForm = document.createElement('form');
  commentForm.className = 'pgn-edit__comment';
  commentForm.hidden = true;
  const textarea = document.createElement('textarea');
  textarea.rows = 3;
  textarea.setAttribute('aria-label', 'Kommentar');
  const actions = document.createElement('div');
  actions.className = 'pgn-edit__comment-actions';
  const saveButton = createButton('Gem');
  saveButton.type = 'submit';
  actions.append(saveButton, createButton('Annuller', () => closeCommentPanel()));
  commentForm.append(textarea, actions);
  commentForm.addEventListener('submit', (event) => {
    event.preventDefault();
    viewer.setComment(textarea.value);
    closeCommentPanel();
  });

  element.append(buttons, commentForm);

  function openCommentPanel() {
    textarea.value = viewer.comment;
    commentForm.hidden = false;
    textarea.focus();
  }

  function closeCommentPanel() {
    commentForm.hidden = true;
  }

  // One select per group: the empty option removes the group's NAG from the shown move.
  function createNagSelect(group, label) {
    const select = document.createElement('select');
    select.title = label;
    select.setAttribute('aria-label', label);
    select.append(new Option('Ingen', ''));
    for (const { nag, symbol } of NAGS.filter((entry) => entry.group === group)) {
      select.append(new Option(symbol, String(nag)));
    }
    select.addEventListener('change', () => viewer.setNag(group, select.value === '' ? null : Number(select.value)));
    return select;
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

  refresh();
  return { element, refresh, handleBoardChange };
}

function createButton(label, onClick, title) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  if (title) {
    button.title = title;
  }
  if (onClick) {
    button.addEventListener('click', onClick);
  }
  return button;
}
