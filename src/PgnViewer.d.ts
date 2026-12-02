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
}

export interface PgnLine {
  startFen: string;
  moves: PgnMove[];
}

export interface PgnGame {
  headers: Record<string, string>;
  result: string | null;
  line: PgnLine;
}

export interface PgnViewerOptions {
  board: PgnBoard;
  details?: boolean;
  locale?: Locale;
}

export interface PgnEvaluation {
  text: string;
  sign: 1 | -1 | 0;
}

export interface PgnOpeningSource {
  game?: { name: string; eco?: string } | null;
  moves?: { ply: number; name?: string; eco?: string; evaluation?: number | null }[];
  extra?: string[];
}

export interface PgnChangeDetail {
  reason: 'move' | 'delete';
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

export default class PgnViewer {
  constructor(container: HTMLElement, options: PgnViewerOptions);

  readonly element: HTMLElement;
  readonly board: PgnBoard;
  readonly games: PgnGame[];
  readonly locale: Locale;
  readonly textScale: number;
  readonly fontFamily: string;
  readonly settingsElement: HTMLElement;

  setLocale(locale: Locale): void;
  setTextScale(percent: number): void;
  setFontFamily(name: 'default' | 'serif' | 'verdana' | 'mono'): void;
  setFigurine(enabled: boolean): void;
  setMainLine(line: PgnLine, ply?: number, options?: { headers?: Record<string, string>; result?: string | null; inProgress?: boolean }): void;
  setOpeningLine(parts?: string[], evaluation?: PgnEvaluation | null): void;
  setOpenings(source?: PgnOpeningSource | null): void;
  loadPgn(text: string): number;
  clear(): void;
  showGame(index: number): void;
  showLine(line: PgnLine, ply?: number): void;
  addVariant(text: string): PgnLine;
  deleteMovesAfterPosition(): number;
  handleBoardChange(detail: { reason: string; ply?: number }): void;
}
