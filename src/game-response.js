import { Chess } from 'chess.js';

const UNKNOWN_DATE = '????.??.??';
const LINE_LENGTH = 80;
const PROMOTION_LETTERS = ['q', 'r', 'b', 'n'];

// The PGN of a GET /api/game response. The backend sends game.pgn only for a non-standard start, so otherwise it is
// built from game and the flat moves list.
export function gameResponsePgn({ game, moves = [] }) {
  if (game.pgn) return game.pgn;
  const startFen = game.start_fen ?? new Chess().fen();
  const root = treeFromMoves(moves, startFen);
  const tokens = [];
  writeLine(root.children[0], tokens);
  tokens.push(game.result ?? '*');
  return `${headerText(game)}\n\n${wrap(tokens)}\n`;
}

function headerText(game) {
  const list = [
    ['Event', game.event_name ?? '?'],
    ['Site', game.site ?? '?'],
    ['Date', game.played_on ? game.played_on.replaceAll('-', '.') : UNKNOWN_DATE],
  ];
  if (game.event_date) list.push(['EventDate', game.event_date.replaceAll('-', '.')]);
  list.push(
    ['Round', game.round_label ?? '?'],
    ['White', game.white_player ?? '?'],
    ['Black', game.black_player ?? '?'],
    ['Result', game.result ?? '*'],
  );
  if (game.start_fen) list.push(['SetUp', '1'], ['FEN', game.start_fen]);
  // FEN and SetUp come from start_fen, so the stored ones are not repeated.
  for (const [name, value] of Object.entries(game.extra_headers ?? {})) {
    if (name !== 'FEN' && name !== 'SetUp' && value != null) list.push([name, value]);
  }
  return list.map(([name, value]) => `[${name} "${String(value).replace(/[\\"]/g, '\\$&')}"]`).join('\n');
}

// The ply of the first move: 0 for the standard start, otherwise derived from the FEN side to move and move number.
function startPly(fen) {
  const [, turn, , , , fullMove] = fen.split(' ');
  return (Number(fullMove) - 1) * 2 + (turn === 'b' ? 1 : 0);
}

// A node's children[0] continues its line; the other children are variations that replace it, so they start at its ply.
// Mainline rows come first, as the first child is the one a line continues with.
function treeFromMoves(moves, startFen) {
  const childrenByParent = new Map();
  for (const move of moves) {
    const key = move.parent_move_id ?? 'root';
    if (!childrenByParent.has(key)) childrenByParent.set(key, []);
    childrenByParent.get(key).push(move);
  }

  const root = { children: [] };
  function addChildren(parentNode, parentFen, ply, rows) {
    const ordered = [...rows].sort((a, b) => Number(b.is_mainline) - Number(a.is_mainline) || a.id - b.id);
    for (const row of ordered) {
      const played = playMove(parentFen, row);
      if (!played) continue;
      const node = { san: played.san, ply, children: [] };
      parentNode.children.push(node);
      addChildren(node, played.fen, ply + 1, childrenByParent.get(row.id) ?? []);
    }
    parentNode.children.forEach((node, index) => {
      node.alternatives = index === 0 ? parentNode.children.slice(1) : [];
    });
  }

  addChildren(root, startFen, startPly(startFen), childrenByParent.get('root') ?? []);
  return root;
}

// Writes a line, its variations after each move, and the move numbers, as in PGN: "1." before White's move and "1..."
// before Black's move when it follows a comment or a variation.
function writeLine(first, tokens) {
  let needsNumber = true;
  for (let node = first; node; node = node.children[0]) {
    const moveNumber = Math.floor(node.ply / 2) + 1;
    if (node.ply % 2 === 0) tokens.push(`${moveNumber}.`);
    else if (needsNumber) tokens.push(`${moveNumber}...`);
    tokens.push(node.san);
    for (const variation of node.alternatives) {
      tokens.push('(');
      writeLine(variation, tokens);
      tokens.push(')');
    }
    needsNumber = node.alternatives.length > 0;
  }
}

function wrap(tokens) {
  const lines = [];
  let current = '';
  for (const token of tokens) {
    if (current !== '' && current.length + 1 + token.length > LINE_LENGTH) {
      lines.push(current);
      current = token;
    } else {
      current = current === '' ? token : `${current} ${token}`;
    }
  }
  if (current !== '') lines.push(current);
  return lines.join('\n');
}

// Squares are numbered from a1 (0) to h8 (63). A stored move is skipped if it is not legal from its position.
function playMove(fen, { from_square: fromSquare, to_square: toSquare, promotion }) {
  const position = new Chess(fen);
  const squareName = (index) => `${'abcdefgh'[index % 8]}${Math.floor(index / 8) + 1}`;
  try {
    const move = position.move({
      from: squareName(fromSquare),
      to: squareName(toSquare),
      promotion: promotion ? PROMOTION_LETTERS[promotion - 1] : undefined,
    });
    return { san: move.san, fen: position.fen() };
  } catch {
    return null;
  }
}

// The ply of each main-line move counted from the start position, so the first move is 1. The backend's ply numbers may
// start from the game's move number, which a non-standard start does not begin at 1.
function mainlinePlies(moves) {
  const mainlineByParent = new Map();
  for (const move of moves) {
    if (move.is_mainline) mainlineByParent.set(move.parent_move_id ?? 'root', move);
  }
  const plies = new Map();
  let key = 'root';
  for (let ply = 1; mainlineByParent.has(key); ply++) {
    const move = mainlineByParent.get(key);
    plies.set(move.id, ply);
    key = move.id;
  }
  return plies;
}

// The openings of a game from the backend's GET /api/game response ({ game, moves, start_best_moves }), in the shape
// that PgnViewer's setOpenings() reads.
export function openingSourceFromGameResponse({ game, moves = [], start_best_moves: startBestMoves = [] }) {
  const plies = mainlinePlies(moves);
  return {
    game: { name: game.opening_name, eco: game.opening_eco },
    moves: [
      // The stored replies to the start position, shown without a Find click
      ...(startBestMoves.length > 0
        ? [{ ply: 0, analysed: true, replies: startBestMoves.map((best) => ({ move: best.uci, evaluation: best.score_cp })) }]
        : []),
      ...moves
        .filter((move) => plies.has(move.id))
        .map((move) => {
          const analysed = Number(move.is_analysed) === 1;
          return {
            ply: plies.get(move.id),
            moveId: move.id,
            // The backend has analysed the position after this move, so its stored best moves are complete. Only then
            // does the best moves list use the replies; otherwise Find is shown.
            analysed,
            name: move.opening_name,
            eco: move.opening_eco,
            // Stored in tenths of a pawn from White's view, i.e. 10 centipawns per stored unit
            evaluation: move.eval == null ? null : Number(move.eval) * 10,
            // The stored replies from the position after the move, already from White's view in centipawns. They are
            // kept even when not analysed, so the board's arrow can show the best move.
            replies: (move.best_moves ?? []).map((best) => ({ move: best.uci, evaluation: best.score_cp })),
          };
        }),
    ],
    extra: [game.played_on?.replace(/-/g, '.')],
  };
}
