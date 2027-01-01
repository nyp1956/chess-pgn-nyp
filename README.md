# chess-pgn-nyp

A PGN viewer that shows a PGN file with its headers and game. Each move can be clicked, and the position is shown on a board. The board is not part of the viewer: the page creates it (e.g. a [chess-board-nyp](../chess-board-nyp) board) and passes it in, so the viewer and the board are independent. Variations (in parentheses) are shown as separate lines, or as indented bullets if you turn that on under the gear icon next to the game title. Under the same gear icon, move text can be shown with figurine symbols (♘ ♗ ♕ etc.) instead of letters. This is on by default. The header's evaluation can be turned off under the gear icon too, and it is on by default. A separate "Vis evaluering ved hvert træk" option under the gear icon shows the evaluation after each main-line move, and it is off by default. The text size can be set from 80% to 160% under the gear icon, and also with the "Text size" slider on the demo page. The font can be chosen under the gear icon and on the demo page: default, serif (Georgia), Verdana or monospace. These choices are remembered in the browser between page loads. Moves played on the board are recorded in the game when the page forwards the board's moves to `handleBoardChange()`: after the last move they are added to the main line, and a move made in the middle of the line becomes a variation.

## Getting started

```bash
npm install
npm run dev     # development
npm run build   # production (dist/)
npm test        # parser tests
```

## Usage

Install a release from GitHub in another project: `npm install https://github.com/nyp1956/chess-pgn-nyp/archive/refs/tags/v0.8.0.tar.gz` (the `github:` shorthand makes npm use SSH, which needs a GitHub SSH key). You can also point npm at a local copy of this folder: `npm install <path>/chess-pgn-nyp`. The styles (CSS) are imported by the JavaScript files, so they come along when a bundler (e.g. Vite) builds the project. The styles are SCSS and are compiled by Vite, so the consuming project must install `sass` itself: `npm install -D sass`. The gear panel has its own styles, so it works with any board. The board's own styles are still needed for the board (importing `chess-board-nyp` loads them).

```js
import PgnViewer from 'chess-pgn-nyp';
import { ChessBoard } from 'chess-board-nyp';

const board = new ChessBoard(document.querySelector('#board-root'), { locale: 'da', controls: true, promotion: 'ask' });
const viewer = new PgnViewer(document.querySelector('#pgn-root'), { board, details: true, locale: 'da' });
board.element.addEventListener('chessboard:change', (event) => viewer.handleBoardChange(event.detail));

viewer.setLocale('en');           // changes the viewer's language at runtime
board.configure({ locale: 'en' }); // the page sets the board's language itself
viewer.loadPgn(pgnText);          // loads all games in the text; removes the opening line and openings set for the previous game
viewer.loadGameJson(gameJson);    // loads one game from { headers, opening, moves }: headers use the PGN tag names, moves are [{ san, variations, best_moves }] with variations as lists of moves and best_moves as [{ san, score_cp }] from White's view, shown as best moves after the move; `opening` is kept on the game but not shown; returns 1
viewer.showGame(0);               // selects a game (index)
viewer.showLine(line, ply);       // shows a line from parsing; ply is the move that should be current
viewer.addVariant('1. d4 d5 2. c4 (2. Nf3)'); // variation from the board's current position
viewer.deleteMovesAfterPosition();  // removes the moves after the shown position, with their variations; returns the count
viewer.setComment('Godt træk');   // comment on the shown position (its move, or the line's comment at the start); empty text removes it; `}` is removed from the text, since it would end the comment in the PGN
viewer.toggleNag(1);              // NAG on the shown move: adds it, or removes it if the move has it; returns true when added
viewer.setNag('move', 2);         // sets the move assessment (NAGs 1-6) or the position assessment (10, 13-19); null removes it
viewer.clearNags();               // removes the NAGs of the shown move
viewer.comment;                   // the comment of the shown position ('' if none)
viewer.nags;                      // the NAGs of the shown move ([] if none)
viewer.ply;                       // the shown position (number of moves played from the line's start)
viewer.setTextScale(120);         // text size in percent (80-160, steps of 10); remembered in the browser
viewer.setFontFamily('serif');    // 'default', 'serif', 'verdana' or 'mono'; remembered in the browser
viewer.setMainLine(line, ply, { headers, result }); // shows a line without a PGN game (e.g. built by the page); ply defaults to the last move; headers are also written to the board's Download PGN, and headers and result are shown with options.details. A result other than '*' ends the game, so a move after the last move becomes a variation; pass inProgress: true while the game is being entered, so moves extend the line
viewer.setOpeningLine(['Ruy Lopez', 'C84'], { text: '+0,4', sign: 1 }); // opening line in the header (options.details); no arguments shows the PGN's Opening tags again
viewer.setFigurine(true);         // figurine (♘) or letter (N) piece symbols; not saved in the browser
viewer.setBestMoves(true);        // shows the Bedste træk section (the gear's "Vis bedste træk" option); not saved in the browser
viewer.setBestMoveWindowCp(50);   // best moves shown are within this many centipawns of the best one (10–200 in steps of 10, default 50; other values throw a RangeError); the gear's slider sets it too and saves it in the browser; dispatches a bubbling `bestmovewindowchange` event on viewer.element with event.detail.bestMoveWindowCp
viewer.clear();                   // starts a new empty game from the start position; games, variations and header are removed, and moves played on the board are recorded in it
viewer.settingsElement;           // the gear panel (in the title row); the page may move it, as the demo page does to its mini menu
viewer.infoButton;                // the info button right of the gear (null with options.info: false); the page may move it with the gear. Its overlay covers the viewer and describes the settings and the board's functions
viewer.board;                     // the board passed in options.board
viewer.games;                     // parsed games
```

`createEditBar({ viewer, isEditable })` (exported from `chess-pgn-nyp`) gives the edit menu under the viewer's title: delete moves after the shown position, comment, and move and position NAG selects. It returns `{ element, refresh, handleBoardChange }`. Its labels are translated (da/en) and follow the viewer's `locale`, also after `setLocale()`. Insert `element` before the move list, e.g. `viewer.element.querySelector('.pgn-viewer__move-list').before(bar.element)`, and call `bar.handleBoardChange(event.detail)` from the board's `chessboard:change` listener instead of `viewer.handleBoardChange()`. `isEditable()` decides whether the bar is shown; `refresh()` updates it after changes made outside the bar.

`createNewGameForm({ onSubmit, locale })` (exported from `chess-pgn-nyp`) gives a form for the game's headers (PGN tags): the seven roster tags, EventDate, and custom tags. It returns `{ element, open, close, setLocale }`. `open(headers)` fills the form from existing headers, or starts a new game with today's date when called without headers. Submitting validates the custom tags and calls `onSubmit(headers)`; empty roster values are written as `?`. `isCompleteRoster(headers)` tells whether the roster is complete and a result is set, which is the rule for saving a game. The form's labels are translated (da/en) and follow `locale`, also after `setLocale()`.

`createStudyMenu({ viewer, onSave })` (exported from `chess-pgn-nyp`) gives the whole study menu above a viewer: "Nyt parti" (starts an empty game), "Opret bræt" (opens a dialog to place the pieces of any position, choose the side to move and castling rights, and starts a new game from that position), "Rediger header" (opens the header form, shown only while a new game is entered), "Gem" (saves), a status text, and the viewer's settings gear. It returns `{ element, newGame, showSavedGame, setCanEditSaved, isEditable }`. Add `element` above the viewer in the same container, e.g. `viewer.element.before(menu.element)`; the menu sticks to the top of that container while the viewer scrolls, and call `showSavedGame(response, { gameId })` to show a saved game (`response` is the `GET /api/game` response; it loads `game.pgn` (or builds the PGN from `game` and `moves` when `pgn` is `null`, which it is unless the game has a non-standard start), hides "Gem" and "Rediger header", and the page calls `setGameResponseOpenings(response)` after it). `gameId` is the id the game is saved under. Call `setCanEditSaved(true)` to show "Rediger" on a saved game: it enters that game as a new game, so "Gem" updates it. The page decides who may edit; the server must still check it on save. `onSave({ pgn, gameId })` receives the PGN; `gameId` is `null` for a new game and the id from an earlier save otherwise. It returns a promise for the saved game's id, and rejects with an `Error` whose message is shown in the status text when saving fails. The menu dispatches `studygamechange` on `element` when a new game starts or a saved game is shown, which is where the page refreshes an edit bar from `isEditable()`. The labels are translated (da/en) and follow the viewer's `locale`.
`options.board` is required: the viewer shows and reads the board it is given, but never creates one. The page must forward the board's `chessboard:change` event detail to `handleBoardChange({ reason, ply })`: a `'navigate'` shows that ply in the move list, and a `'move'` is recorded in the line.

The page controls the size. In the demo, `#pgn-root` is a two-column grid: the board in `#board-root` fills the column whose width is set with the CSS variable `--board-column` (the demo in `src/main.js` sets it), and the viewer is in the other column. The text size is set with `setTextScale()` and is not changed by the board's own labels. The font is set with `setFontFamily()` and applies to the viewer's text.

With "Vis evaluering" on in the settings (the default), the header's Eval shows the evaluation of the shown position, and so does the board's evaluation bar when the game has no database evaluation for it (`board.setEvaluation`, needs the board's `evalBar` option; a mate fills the bar). The database's evaluation is used when the game has one for that position; otherwise the `evaluatePosition` option is called once for it (results are cached per position). The result is shown as `+0,4` (or `M3` for mate). Nothing is written to the moves or the comments. With evaluation on, the main line is evaluated automatically in the background once `setOpenings` is called, and the small button to the right of the Opening/ECO/Date/Eval line evaluates it again. Both call the `evaluateGame` option once with the FENs still missing an evaluation (positions the database already evaluates are skipped), so the whole game is sent in one request. The results are kept in memory by the viewer, in the same cache as `evaluatePosition`, so their `bestMove` is shown the same way; whether the page saves them is up to its `evaluateGame` function.

The page supplies the position evaluation, so the viewer does not pick an engine itself. The function gets a FEN and returns `{ centipawns, mateIn, bestMove }` from White's view (one of centipawns or mateIn `null`; `bestMove` is an optional UCI move such as `e2e4`), or `null` when the position cannot be evaluated. The board's arrow (`board.setBestMove`, shown when the board's `showBestMoveArrow` option is on) is the top move of the best moves list (the "Bedste træk" section: the Find result, the saved moves, or, for an analysed move, the game's replies). When none of these is known, the arrow uses the game's stored replies for the position, even if the move is not analysed. Without any such move, the viewer shows the `bestMove` from `evaluatePosition`, but only for positions without a database evaluation (those are not asked for, see `setOpenings` below):
```js
const viewer = new PgnViewer(root, {
  board,
  details: true,
  evaluatePosition: async (fen) => {
    const response = await fetch('/api/position-evaluate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fen }) });
    return response.ok ? response.json() : null;
  },
  evaluateGame: async (fens) => {
    const response = await fetch('/api/game-evaluate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fens }) });
    return response.ok ? (await response.json()).evaluations : null;
  },
});
```

The viewer dispatches a `textscalechange` event on `viewer.element` when the text size changes, with the new value in `event.detail.textScale`. It dispatches `fontfamilychange` in the same way, with `event.detail.fontFamily`.

Board settings, e.g. the board theme (Brættema) in the board's Settings panel, are changed on the board itself. The page can listen to `chessboard:settingschange` on `board.element` if it needs them.

The viewer dispatches a `pgnchange` event on `viewer.element` when the user adds a move on the board (`reason` `'move'`, `san` is the move), when `deleteMovesAfterPosition()` is called (`reason` `'delete'`, `san` is `null`), or when a comment or NAG is changed (`reason` `'comment'` or `'nag'`, `san` is `null`). `event.detail` also has `line` (the line shown, which is changed in place), `ply` (the current ply) and `fen` (the board position). The page can use it to save the game.

Comments and NAGs are stored in the line as read from the PGN: `{...}` text after a move is `move.comment`, text before the first move of a line is `line.comment`, and NAGs are `move.nags` (numbers). A `!`, `?`, `!?` or `?!` after a move is read as NAG 1, 2, 5 or 6, and `$n` tokens are read as numbers. `NAGS` (exported from `PgnViewer.js`) lists the standard NAGs with their symbols and groups: `$1`-`$6` assess the move, and `$10`, `$13`-`$19` assess the position. A move has at most one NAG of each group. Comments written by the removed move analysis (`[analyse] ...`, `[bedste] ...`) stay in the PGN but are not shown in the move list.

When a move in the move list is clicked, the viewer sets the position on its board and dispatches a bubbling `pgnnavigate` event on `viewer.element` with `event.detail` of `line`, `ply` and `fen`. A page can use it to update its own state (e.g. the selected move). `setLocale()` dispatches a bubbling `localechange` event with `event.detail.locale`.

### Header and details

Pass `details: true` to also show the header (players, event, opening), the settings and the result. Without it, only the move list is shown. For a game the page builds itself, give the game data to `setMainLine()` as PGN tag names and the result:

```js
const viewer = new PgnViewer(moveListRoot, { board: existingChessBoard, details: true });
viewer.setMainLine(line, ply, {
  headers: { White: 'Hansen, Mette', WhiteElo: '2110', Black: 'Larsen, Jens', Event: 'Eksempelturnering', Opening: 'Ruy Lopez', ECO: 'C84' },
  result: '1-0',
});
viewer.element.addEventListener('pgnnavigate', (event) => { selectedPly = event.detail.ply; });
```

The page can replace the opening line in the header with its own, e.g. a name, ECO and date that follow the current position, with an optional evaluation: `viewer.setOpeningLine(['Ruy Lopez', 'C84', '20.11.2026'], { text: '+0,4', sign: 1 })`. `sign` is `1`, `-1` or `0` and sets the colour. The line stays until `setOpeningLine()` is called again; call `viewer.setOpeningLine()` with no arguments to show the PGN's `Opening` tags again.

For database openings, call `viewer.setOpenings({ game, moves, extra })` after `loadPgn()` or `setMainLine()`. `game` is `{ name, eco }` for the whole game, and `moves` is `[{ ply, name, eco, evaluation, replies }]` for the main line, where `evaluation` is the position's score in centipawns from White's view, or `null`. `replies` is optional: the moves from that position that the database has evaluated, as `[{ move, evaluation }]`, `move` in UCI and `evaluation` in centipawns from White's view. The replies of an analysed move are the main-line candidates of the best moves list, and the best one (White takes the highest, Black the lowest) is the board's arrow, which also uses the replies of moves that are not analysed. The header then shows the opening of the current position: the move's own opening, else the game's opening. In a variation it keeps the last opening shown. On a main-line move with an `evaluation`, the header also shows it in pawns, e.g. `+0,4`, coloured by its sign. The move itself shows it too when the gear's "Show evaluation at each move" option is on (off by default; it needs "Show evaluation" on as well), and the viewer sets the board's evaluation bar to it (`board.setEvaluation`, which needs the board's `evalBar` option). Variations show no database evaluation, so with evaluation on the bar shows the `evaluatePosition` value there, and otherwise `null`. A mate fills the bar on its side. Under the gear icon the evaluation can be turned off, which hides the header value, the bar, the automatic evaluation and the whole-game button. The best-move arrow does not depend on it: whenever the best moves list has a top move, the board's green arrow (its "Grøn pil for bedste træk" setting) shows it. `extra` is a list of texts shown after the opening, e.g. the date. The PGN's `Opening` tags are not used. Call `viewer.setOpenings()` with no arguments to show the PGN's tags again. A `GET /api/game` response (`{ game, moves, start_best_moves }`) can be passed as it is: `viewer.loadGameResponse(response)` loads `game.pgn`, or builds the PGN from `game` and `moves` when `game.pgn` is `null` (the backend sends it only for a non-standard start position), and `viewer.setGameResponseOpenings(response)` builds the openings from the game, the main-line moves and their stored replies (the best moves list uses the replies of the analysed moves, `is_analysed` 1; the others show Find, while the arrow still shows their top reply; the viewer converts the stored tenths of a pawn to centipawns). Call the latter again with the same response when the language changes.

## Language

Supported languages are Danish (`da`) and English (`en`). The language is an application-level choice and cannot be changed in the board's settings.

- Without `locale`, the browser language (`navigator.language`) is used. Languages other than Danish fall back to English.
- `locale` in the constructor and `setLocale()` control the viewer. The page sets the board's language with `board.configure({ locale })`. Unknown languages throw an error.
- Tags from the PGN file are shown unchanged. Move text uses the language's piece letters (Danish: K, D, T, L, S, e.g. `Sf3`, `Lb5`, `O-O`; English: K, Q, R, B, N, e.g. `Nf3`, `Bb5`, `O-O`), or figurine symbols (♘, ♗, ♕ etc.) when the "Show pieces as figurines" setting is on. Figurines are the default, and the choice is remembered in the browser. The moves in database opening names follow the same rule, e.g. `4.Nxc3 Nc6` is shown as `4.Sxc3 Sc6` in Danish. Download (PGN) is always in English, including `Event` and the file name.
- Variations can be typed with Danish or English piece letters, or with figurines, and PGN files are read in either notation.
- The example in `index.html` has a language selector that calls `setLocale()` and `board.configure()`, and translates the page's own texts.

## Project structure

- `src/i18n.js` – translations (da/en), `detectLocale` and `translate`.
- `src/pgn.js` – PGN parser (`parsePgn`, `parseMoveText`). Pure logic, no DOM. Error messages follow `locale`.
- `src/PgnViewer.js` – shows headers and the move list. The header shows Event/Site/Date/Round, players, Opening/ECO/Date/Eval and Result. Opening, ECO, Date and Eval are read from the PGN file, and empty fields are hidden. Eval is coloured green when it is positive, red when it is negative and neutral at 0. Extra tags are shown behind the "Show more tags" button, with names translated to the current language (for example "Hvid FIDE-id" in Danish) for the common tags. Unknown tags are shown with their PGN name. The icon before the game in the move list shows the start position. The board is given in `options.board`.
- `src/styles/pgn-viewer.scss` – styling for the viewer, ported from `chessworkspace/frontend/src/styles/main.scss`. Element selectors (`button`, `label`, `input`, …) are scoped with `:where(.pgn-app, .pgn-viewer)`, so they do not affect the host page.
- `src/EditBar.js` – the edit menu (`createEditBar`): delete moves, comment, and move/position NAG selects. Styled by `src/styles/edit-bar.scss`.
- `src/NewGameForm.js` – the game header form (`createNewGameForm`) and `isCompleteRoster`. Styled by `src/styles/new-game-form.scss`.
- `src/StudyMenu.js` – the study menu (`createStudyMenu`): new game, board setup, header form, save, status and settings. Styled by `src/styles/study-menu.scss`.
- `src/BoardSetup.js` – the board setup dialog (`createBoardSetup`) for placing a position before a new game. Styled by `src/styles/board-setup.scss`.
- `src/setup-fen.js` – pure helpers for the setup dialog: `buildFen`, `parseFen`, `castlingAllowed` and `checkSetup`.
- `src/InfoPanel.js` – the info button and its overlay over the viewer (`createInfoPanel`, used by `PgnViewer` unless `info: false`), describing the viewer's settings and the board's functions (da/en). The overlay is styled by `src/styles/info-panel.scss`.
- `src/styles/page.scss` – page-level styling (`body`, `*`, `h1`/`h2`) for the demo page only; it is imported by `src/main.js`, not by the package entry point.
- `src/styles/_tokens.scss` – colour variables shared by the stylesheets.
- `src/main.js` – setup of the demo page: creates the board (`chess-board-nyp`, a devDependency used only by the demo), passes it to the viewer, example PGN and example JSON ("Eksempel JSON", a short game in the JSON shape of `loadGameJson`), file selection (a `.json` file is loaded with `loadGameJson`) and the variation form.
