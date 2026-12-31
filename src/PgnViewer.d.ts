export type Locale = 'da' | 'en';

// The parts of a ChessBoard that the viewer uses (chess-board-nyp).
export interface PgnBoard {
  readonly element: HTMLElement;
  readonly game: { fen(): string };
  reset(): void;
  setLine(startFen: string, sans: string[], ply: number): void;
  setHeaders(headers: Record<string, string>): void;
  setEvaluation(evaluation: unknown): void;
}

export interface PgnMove {
  san: string;
  color: 'w' | 'b';
  moveNumber: number;
  fenBefore: string;
  variations: PgnLine[];
  // The text in braces after the move, and its numeric NAGs (e.g. 1 for "!"). Only present when set.
  comment?: string;
  nags?: number[];
}

export interface PgnLine {
  startFen: string;
  moves: PgnMove[];
  // The text in braces before the first move; the comment of the start position. Only present when set.
  comment?: string;
}

// A standard NAG: group 'move' assesses the move ($1-$6), group 'position' assesses the position ($10, $13-$19).
export interface PgnNag {
  nag: number;
  symbol: string;
  group: 'move' | 'position';
}

export const NAGS: readonly PgnNag[];

export interface PgnGame {
  headers: Record<string, string>;
  result: string | null;
  line: PgnLine;
}

export interface PgnViewerOptions {
  board: PgnBoard;
  details?: boolean;
  // Shows the info button right of the settings gear, and its overlay describing the settings and the board's functions.
  // Shown by default; false leaves out both.
  info?: boolean;
  locale?: Locale;
  // With evaluation on, evaluates the shown position when the game has no evaluation of it. The header and the board's
  // evaluation bar show the result. Results are from White's view: centipawns, or mateIn (moves to mate, negative when Black mates).
  evaluatePosition?: (fen: string) => Promise<PgnPositionEvaluation | null>;
  // With evaluation on, shows a button that evaluates the whole main line in one call. Gets the FENs still missing an
  // evaluation and returns one result per FEN, in the same order (null where a FEN cannot be evaluated), or null on failure.
  // Each result may carry bestMove, which is used like the one from evaluatePosition.
  evaluateGame?: (fens: string[]) => Promise<Array<PgnPositionEvaluation | null> | null>;
  // With the best moves setting on, finds the best moves of the shown position. Gets the FEN and, on the main line, the
  // moveId of the game move that reached it, so the engine can save the moves under that move. Returns the moves from
  // White's view (centipawns), or null on failure. Once moves are known, the button asks again as Retry.
  findBestMoves?: (args: { fen: string; moveId: number | null }) => Promise<PgnMoveEvaluation[] | null>;
  // Evaluates all legal moves of the shown position quickly, for the other-moves list. Returns the moves from White's
  // view (centipawns), or null on failure. Nothing is saved.
  evaluateMoves?: (args: { fen: string }) => Promise<PgnMoveEvaluation[] | null>;
  // Gets the moves already saved for a shown position that has no known best moves, from White's view (centipawns). Asked
  // once per position. A failed call or an empty list shows the findBestMoves button instead.
  loadBestMoves?: (args: { fen: string }) => Promise<PgnMoveEvaluation[]>;
}

export interface PgnMoveEvaluation {
  move: string;
  evaluation: number;
}

export interface PgnPositionEvaluation {
  centipawns: number | null;
  mateIn: number | null;
  // The best move in UCI (e.g. 'e2e4'). The viewer shows it on the board with setBestMove when it is given.
  bestMove?: string | null;
}

export interface PgnEvaluation {
  text: string;
  sign: 1 | -1 | 0;
}

export interface PgnOpeningSource {
  game?: { name: string; eco?: string } | null;
  moves?: {
    ply: number;
    // The game move (id) that reached this position, used to save the engine's best moves under it.
    moveId?: number;
    name?: string;
    eco?: string;
    evaluation?: number | null;
    // The evaluated moves from this position that the database has, in UCI with centipawns from White's view.
    replies?: { move: string; evaluation: number }[];
    // The game move was analysed by the backend, so its best moves are complete.
    analysed?: boolean;
  }[];
  extra?: string[];
}

export interface PgnChangeDetail {
  reason: 'move' | 'delete' | 'comment' | 'nag';
  san: string | null;
  line: PgnLine | null;
  ply: number;
  fen: string;
}

export interface PgnNavigateDetail {
  line: PgnLine;
  ply: number;
  fen: string;
}

export interface EditBarOptions {
  viewer: PgnViewer;
  isEditable: () => boolean;
}

export interface EditBar {
  readonly element: HTMLElement;
  refresh(): void;
  handleBoardChange(detail: { reason: string; ply?: number }): void;
}

// Delete, comment and NAG controls for the viewer. Add its element above the move list. The page must still forward
// the board's chessboard:change detail to handleBoardChange(), since the viewer does not see the board's moves.
export function createEditBar(options: EditBarOptions): EditBar;

export interface NewGameFormOptions {
  onSubmit: (headers: Record<string, string>) => void;
  locale?: Locale;
}

export interface NewGameForm {
  readonly element: HTMLFormElement;
  open(headers?: Record<string, string> | null): void;
  close(): void;
  setLocale(locale: Locale): void;
}

// True when every roster header has a value and a result is set. Unknown values are written as "?".
export function isCompleteRoster(headers: Record<string, string>): boolean;

// Form for the game's headers. Add its element where the page wants it; onSubmit receives the headers.
export function createNewGameForm(options: NewGameFormOptions): NewGameForm;

export interface PgnGameResponse {
  // pgn is null unless the game has a non-standard start position.
  game: {
    pgn: string | null;
    event_name?: string | null;
    site?: string | null;
    event_date?: string | null;
    played_on?: string | null;
    round_label?: string | null;
    white_player?: string | null;
    black_player?: string | null;
    result?: string | null;
    start_fen?: string | null;
    opening_name?: string | null;
    opening_eco?: string | null;
    // Extra PGN headers, such as WhiteElo or ECO, keyed by tag name.
    extra_headers?: Record<string, string | null> | null;
  };
  moves?: {
    id: number;
    parent_move_id?: number | null;
    ply: number;
    is_mainline: boolean;
    from_square?: number;
    to_square?: number;
    promotion?: number;
    is_analysed?: boolean | number;
    eval?: string | number | null;
    opening_name?: string | null;
    opening_eco?: string | null;
    best_moves?: PgnStoredBestMove[] | null;
  }[];
  start_best_moves?: PgnStoredBestMove[];
}

// A stored reply in a GET /api/game response: UCI, with the evaluation in centipawns from White's view.
export interface PgnStoredBestMove {
  uci: string;
  score_cp: number;
}

export interface StudyMenuOptions {
  viewer: PgnViewer;
  onSave: (save: { pgn: string; gameId: number | null }) => Promise<number>;
}

export interface StudyMenu {
  readonly element: HTMLElement;
  newGame(): void;
  showSavedGame(response: PgnGameResponse, options?: { gameId?: number | null }): void;
  setCanEditSaved(allowed: boolean): void;
  isEditable(): boolean;
}

// Menu for entering a new game: "Nyt parti", the header form, "Gem" and the viewer's settings. Add its element above
// the viewer. onSave receives the PGN and the saved game's id (null for a new game); it rejects with an Error whose
// message is shown when saving fails. Dispatches 'studygamechange' when a new game starts or a saved game is shown.
// setCanEditSaved(true) lets a shown saved game be entered again with "Rediger"; showSavedGame's gameId is the id it is saved under.
export function createStudyMenu(options: StudyMenuOptions): StudyMenu;

export default class PgnViewer {
  constructor(container: HTMLElement, options: PgnViewerOptions);

  readonly element: HTMLElement;
  readonly board: PgnBoard;
  readonly games: PgnGame[];
  readonly locale: Locale;
  readonly textScale: number;
  readonly fontFamily: string;
  readonly bestMoveWindowCp: number;
  readonly settingsElement: HTMLElement;
  readonly infoButton: HTMLButtonElement | null;
  readonly ply: number;
  // The comment and NAGs of the shown position's move (the line's comment at the start position).
  readonly comment: string;
  readonly nags: number[];

  setLocale(locale: Locale): void;
  setTextScale(percent: number): void;
  setBestMoveWindowCp(cp: number): void;
  setFigurine(enabled: boolean): void;
  setBestMoves(enabled: boolean): void;
  setMainLine(line: PgnLine, ply?: number, options?: { headers?: Record<string, string>; result?: string | null; inProgress?: boolean }): void;
  setOpeningLine(parts?: string[], evaluation?: PgnEvaluation | null): void;
  setOpenings(source?: PgnOpeningSource | null): void;
  loadPgn(text: string): number;
  loadGameJson(data: { headers?: Record<string, string>; opening?: { name?: string; eco?: string } | null; moves?: unknown[] }): number;
  // Shows one game from a GET /api/game response (PgnGameResponse): loads game.pgn, or builds the PGN from game and moves when pgn is null; returns the number of games, like loadPgn.
  loadGameResponse(response: PgnGameResponse): number;
  // Shows the database openings of a GET /api/game response (see setOpenings). Call after loadGameResponse, and again on a language change.
  setGameResponseOpenings(response: PgnGameResponse): void;
  getPgn(): string;
  clear(): void;
  showGame(index: number): void;
  showLine(line: PgnLine, ply?: number): void;
  addVariant(text: string): PgnLine;
  deleteMovesAfterPosition(): number;
  setComment(text: string): void;
  toggleNag(nag: number): boolean;
  setNag(group: 'move' | 'position', nag: number | null): void;
  clearNags(): void;
  handleBoardChange(detail: { reason: string; ply?: number }): void;
}
