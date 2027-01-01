// Builds PGN text and the SAMPLE_JSON-shaped export from a game row, its game_headers rows and its stored move tree.
import { Chess } from 'chess.js';
import { movesJson, parsePgnTree } from './pgn-tree.js';
import { decodeMoveCode, encodeMoveCode, squareName } from './move-code.js';

const UNKNOWN_DATE = '????.??.??';
const LINE_LENGTH = 80;
const PROMOTION_LETTERS = ['q', 'r', 'b', 'n'];

// The start FEN and move tree of a game with a stored PGN (only non-standard starts have one).
export function storedGameMoves(pgn) {
  const parsed = parsePgnTree(pgn ?? '');
  return { startFen: parsed.startFen ?? null, root: parsed.root, moveTree: movesJson(parsed.root) };
}

function storedNags(value) {
  if (value === null || value === undefined) return [];
  return Array.isArray(value) ? value : JSON.parse(value);
}

// Rebuilds the move tree of a standard-start game from its move rows (see game-moves.js). Mainline moves come first,
// as in a parsed PGN. Other variations keep their stored id order, which is not necessarily the PGN order.
export function treeFromStoredMoves(moves) {
  const childrenByParent = groupBy(moves, (move) => move.parent_move_id ?? 'root');
  const root = { ply: 0, from_square: 0, to_square: 0, promotion: 0, children: [] };

  function addChildren(parentNode, parentFen, rows) {
    const ordered = [...rows].sort((a, b) => Number(b.is_mainline) - Number(a.is_mainline) || a.id - b.id);
    for (const row of ordered) {
      const move = decodeMoveCode(row.move_code);
      const played = playMove(parentFen, move);
      if (!played) continue;
      const node = {
        ply: row.ply,
        san: played.san,
        from_square: move.from_square,
        to_square: move.to_square,
        promotion: move.promotion,
        comment: row.comment ?? null,
        nags: storedNags(row.nags),
        children: [],
        moveId: row.id,
      };
      parentNode.children.push(node);
      addChildren(node, played.fen, childrenByParent.get(row.id) ?? []);
    }
  }

  addChildren(root, new Chess().fen(), childrenByParent.get('root') ?? []);
  return root;
}

// The start FEN, root and move tree of a game. The stored PGN is used when there is one, otherwise the tree is rebuilt
// from the move rows.
export function gameMoves(pgn, moves) {
  if (pgn) return storedGameMoves(pgn);
  const root = treeFromStoredMoves(moves);
  return { startFen: null, root, moveTree: movesJson(root) };
}

export function headersByGame(rows) {
  const byGame = new Map();
  for (const row of rows) {
    if (!byGame.has(row.game_id)) byGame.set(row.game_id, []);
    byGame.get(row.game_id).push({ name: row.name, value: row.value });
  }
  return byGame;
}

function headerList(game, extraHeaders) {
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
  // The start position comes from game.start_fen, so stored FEN/SetUp headers are not repeated.
  for (const { name, value } of extraHeaders) {
    if (name !== 'FEN' && name !== 'SetUp') list.push([name, value]);
  }
  return list;
}

function tagValue(value) {
  return String(value).replace(/[\\"]/g, '\\$&');
}

// The ply of the first move: 0 for the standard start, otherwise derived from the FEN side to move and move number.
function startPly(fen) {
  if (!fen) return 0;
  const [, turn, , , fullMove] = fen.split(' ');
  return (Number(fullMove) - 1) * 2 + (turn === 'b' ? 1 : 0);
}

// A variation replaces the move it is attached to, so it starts at that move's ply.
function lineTokens(line, firstPly, tokens) {
  let needsNumber = true;
  line.forEach((move, index) => {
    const ply = firstPly + index;
    const moveNumber = Math.floor(ply / 2) + 1;
    if (ply % 2 === 0) tokens.push(`${moveNumber}.`);
    else if (needsNumber) tokens.push(`${moveNumber}...`);
    tokens.push(move.san);
    for (const nag of move.nags ?? []) tokens.push(`$${nag}`);
    // Braces would end the PGN comment early.
    if (move.comment) tokens.push(`{${move.comment.replace(/[{}]/g, '')}}`);
    const variations = (move.variations ?? []).filter((variation) => variation.length > 0);
    for (const variation of variations) {
      tokens.push('(');
      lineTokens(variation, ply, tokens);
      tokens.push(')');
    }
    needsNumber = Boolean(move.comment) || variations.length > 0;
  });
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

export function gamePgn(game, extraHeaders = [], moveTree = []) {
  const headerText = headerList(game, extraHeaders)
    .map(([name, value]) => `[${name} "${tagValue(value)}"]`)
    .join('\n');
  const tokens = [];
  lineTokens(moveTree ?? [], startPly(game.start_fen), tokens);
  tokens.push(game.result ?? '*');
  return `${headerText}\n\n${wrap(tokens)}\n`;
}

function pathKey(parentId, moveCode) {
  return `${parentId}:${moveCode}`;
}

function playMove(fen, { from_square: fromSquare, to_square: toSquare, promotion }) {
  const position = new Chess(fen);
  const move = position.move({
    from: squareName(fromSquare),
    to: squareName(toSquare),
    promotion: promotion ? PROMOTION_LETTERS[promotion - 1] : undefined,
  });
  return move ? { san: move.san, fen: position.fen() } : null;
}

function uciMove(move) {
  return `${squareName(move.from_square)}${squareName(move.to_square)}${move.promotion ? PROMOTION_LETTERS[move.promotion - 1] : ''}`;
}

function groupBy(rows, keyOf) {
  const groups = new Map();
  for (const row of rows) {
    const key = keyOf(row);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return groups;
}

// The stored replies with an engine evaluation, best first for the side to move. Evaluations are from White's view.
export function bestMovesJson(replies, fen) {
  const whiteToMove = fen.split(' ')[1] === 'w';
  const best = [];
  for (const reply of replies) {
    const move = decodeMoveCode(reply.move_code);
    const played = playMove(fen, move);
    if (played) {
      best.push({ id: reply.id, san: played.san, uci: uciMove(move), eval: reply.eval, score_cp: reply.eval * 10, mate_in: null });
    }
  }
  return best.sort((a, b) => (whiteToMove ? b.eval - a.eval : a.eval - b.eval));
}

// The fen after each stored move, found by replaying the moves down from the start position through their parent ids.
function fensAfterMoves(moves, startFen) {
  const childrenByParent = groupBy(moves, (move) => move.parent_move_id ?? 'root');
  const fenById = new Map();
  const pending = (childrenByParent.get('root') ?? []).map((move) => [move, startFen]);
  while (pending.length > 0) {
    const [move, parentFen] = pending.pop();
    const played = playMove(parentFen, decodeMoveCode(move.move_code));
    if (!played) continue;
    fenById.set(move.id, played.fen);
    for (const child of childrenByParent.get(move.id) ?? []) pending.push([child, played.fen]);
  }
  return fenById;
}

// The best_moves of each move of the flat moves list (the default response), keyed by move id.
export function bestMovesByMoveId(moves, storedBestMoves, startFen = null) {
  const fenById = fensAfterMoves(moves, startFen ?? new Chess().fen());
  const repliesByParent = groupBy(storedBestMoves, (reply) => reply.parent_move_id);
  return new Map(moves.map((move) => [
    move.id,
    fenById.has(move.id) ? bestMovesJson(repliesByParent.get(move.id) ?? [], fenById.get(move.id)) : [],
  ]));
}

// Mirrors movesJson in pgn-tree.js. Each move is matched to its stored row by the stored id of the move before it
// ('root' for the first moves) and its move code. The id is null when the move before is not stored.
function lineJson(first, owner, ownerId, ownerFen, context) {
  const line = [];
  let parent = owner;
  let parentId = ownerId;
  let parentFen = ownerFen;
  for (let node = first; node; node = node.children[0]) {
    const moveCode = encodeMoveCode(node.from_square, node.to_square, node.promotion);
    const stored = parentId === null ? undefined : context.storedByPath.get(pathKey(parentId, moveCode));
    const id = stored?.id ?? null;
    const fen = playMove(parentFen, node).fen;
    const alternatives = parent.children[0] === node ? parent.children.slice(1) : [];
    line.push({
      id,
      san: node.san,
      opening: stored?.opening_name ?? null,
      eval: stored?.eval ?? null,
      is_analysed: Boolean(stored?.is_analysed),
      comment: node.comment,
      nags: node.nags,
      best_moves: id === null ? [] : bestMovesJson(context.bestByParent.get(id) ?? [], fen),
      variations: alternatives.map((alternative) => lineJson(alternative, parent, parentId, parentFen, context)),
    });
    parent = node;
    parentId = id;
    parentFen = fen;
  }
  return line;
}

// The SAMPLE_JSON shape read by PgnViewer.loadGameJson. storedMoves and storedBestMoves are the rows from the database.
export function gameJson(game, extraHeaders = [], root, storedMoves = [], storedBestMoves = []) {
  const bestByParent = groupBy(storedBestMoves, (reply) => reply.parent_move_id);
  const context = {
    storedByPath: new Map(storedMoves.map((move) => [pathKey(move.parent_move_id ?? 'root', move.move_code), move])),
    bestByParent,
  };
  const startFen = game.start_fen ?? new Chess().fen();
  return {
    headers: Object.fromEntries(headerList(game, extraHeaders).filter(([name]) => name !== 'SetUp')),
    opening: { name: game.opening_name ?? null, eco: game.opening_eco ?? null },
    moves: lineJson(root.children[0], root, 'root', startFen, context),
  };
}
