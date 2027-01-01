import { Chess } from 'chess.js';

// Pure helpers for the board setup dialog. A board is an object from square name to piece letter, with white pieces in
// upper case, such as { e1: 'K', e8: 'k' }. Nothing here touches the DOM.

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const FILES = 'abcdefgh';
const CASTLING_RIGHTS = 'KQkq';
// The king and rook that each castling right needs on their start squares.
const CASTLING_PIECES = {
  K: { e1: 'K', h1: 'R' },
  Q: { e1: 'K', a1: 'R' },
  k: { e8: 'k', h8: 'r' },
  q: { e8: 'k', a8: 'r' },
};

export function parseFen(fen) {
  const [placement, turn, castling = '-'] = fen.split(' ');
  const board = {};
  placement.split('/').forEach((row, index) => {
    const rank = 8 - index;
    let file = 0;
    for (const char of row) {
      if (/\d/.test(char)) {
        file += Number(char);
      } else {
        board[`${FILES[file]}${rank}`] = char;
        file += 1;
      }
    }
  });
  return { board, turn, castling: castling === '-' ? [] : [...castling] };
}

// Castling rights are only valid while the king and rook stand on their start squares.
export function castlingAllowed(board) {
  return [...CASTLING_RIGHTS].filter((right) =>
    Object.entries(CASTLING_PIECES[right]).every(([square, piece]) => board[square] === piece));
}

export function buildFen({ board, turn = 'w', castling = [] }) {
  const rows = [];
  for (let rank = 8; rank >= 1; rank -= 1) {
    let row = '';
    let empty = 0;
    for (const file of FILES) {
      const piece = board[`${file}${rank}`];
      if (piece) {
        if (empty) row += empty;
        empty = 0;
        row += piece;
      } else {
        empty += 1;
      }
    }
    if (empty) row += empty;
    rows.push(row);
  }
  const rights = castlingAllowed(board).filter((right) => castling.includes(right));
  return `${rows.join('/')} ${turn} ${rights.length > 0 ? rights.join('') : '-'} - 0 1`;
}

function loadGame(fen) {
  try {
    return new Chess(fen);
  } catch {
    return null;
  }
}

// Returns null when the position can be the start of a game. Otherwise returns 'invalid' when chess.js rejects the
// position (a missing king, a pawn on the first or last rank, ...), or 'check' when the side not to move is in check.
export function checkSetup({ board, turn = 'w', castling = [] }) {
  if (!loadGame(buildFen({ board, turn, castling }))) return 'invalid';
  // chess.js accepts a position where the side not to move is in check, so the opposite side to move is checked.
  const opponent = turn === 'w' ? 'b' : 'w';
  const opponentGame = loadGame(buildFen({ board, turn: opponent, castling }));
  if (!opponentGame) return 'invalid';
  return opponentGame.inCheck() ? 'check' : null;
}
