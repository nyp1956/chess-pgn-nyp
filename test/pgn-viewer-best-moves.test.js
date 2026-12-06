import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { parsePgn, parseMoveText, lineFens } from '../src/pgn.js';

// Test that best moves are structured correctly and can be played back
test('best moves can be loaded and navigated in PgnViewer', () => {
  // Create a sample game with best moves in a comment
  const pgn = `[Event "Test"]
[White "White"]
[Black "Black"]

1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 {[bedste] Ba4, Bxc6, O-O} 4. Ba4 Nf6 *`;

  const [game] = parsePgn(pgn);
  
  // Count actual moves: e4, e5, Nf3, Nc6, Bb5, a6, Ba4, Nf6
  assert.equal(game.line.moves.length, 8);
  
  // The comment with best moves should be on move a6 (index 5)
  const moveWithComment = game.line.moves[5];
  assert.equal(moveWithComment.san, 'a6');
  assert.ok(moveWithComment.comment);
  assert.match(moveWithComment.comment, /\[bedste\]/);
  
  // Build FENs for the line
  const fens = lineFens(game.line);
  
  // The game state before move 6 (Ba4) is after 3... a6
  // This is where best moves should be shown
  const positionBefore = fens[6];
  
  // Verify we can create a Chess instance from this FEN
  const chess = new Chess(positionBefore);
  
  // The best moves shown should be legal from this position
  // Ba4 is the actual move played. From f1, bishop can go to a4 (via the diagonal)
  // Actually, the bishop on b5 moved there first (move Bb5), so now white has a new bishop
  // Let me get legal moves to understand what's available
  const legalMoves = chess.moves({ verbose: true });
  const ba4Move = legalMoves.find(m => m.san === 'Ba4');
  assert.ok(ba4Move, 'Ba4 should be a legal move from the position after 3...a6');
  
  // Let's verify the structure for playMove logic
  // playMove should find Ba4 in the main line after 3... a6
  assert.equal(game.line.moves[6].san, 'Ba4');
});

test('playMove logic - finding UCI moves in the line', () => {
  const pgn = `[Event "Test"]
1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 *`;
  
  const [game] = parsePgn(pgn);
  const fens = lineFens(game.line);
  
  // Simulate being at position after 3... a6 (ply index 6)
  const positionAfter3a6 = fens[6];
  
  // Try to play move Ba4 by finding legal moves
  const chess = new Chess(positionAfter3a6);
  const legalMoves = chess.moves({ verbose: true });
  const ba4Move = legalMoves.find(m => m.san === 'Ba4');
  assert.ok(ba4Move, 'Ba4 should be playable');
  assert.equal(ba4Move.san, 'Ba4', 'SAN should be Ba4');
  
  // Now simulate playMove finding this in the line
  // Starting from ply 0 in the line, we should find Ba4 at index 6
  let found = false;
  for (let i = 0; i < game.line.moves.length; i++) {
    if (game.line.moves[i].san === 'Ba4') {
      found = true;
      assert.equal(i, 6, 'Ba4 should be at index 6');
      break;
    }
  }
  assert.ok(found, 'Ba4 should be found in the line');
});

test('best moves parsing from comment', () => {
  const pgn = `[Event "Test"]
1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 {[bedste] Ba4, Bxc6, O-O} *`;
  
  const [game] = parsePgn(pgn);
  const moveWithComment = game.line.moves[5]; // a6 is at index 5
  
  assert.ok(moveWithComment.comment);
  const commentText = moveWithComment.comment;
  
  // The comment should contain [bedste] tag
  assert.match(commentText, /\[bedste\]/);
  
  // Extract best moves from comment (similar to what PgnViewer should do)
  const bestMovesMatch = commentText.match(/\[bedste\]\s*([^\]]*)/);
  if (bestMovesMatch) {
    const bestMovesStr = bestMovesMatch[1].trim();
    const bestMoves = bestMovesStr.split(',').map(m => m.trim());
    
    assert.deepEqual(bestMoves, ['Ba4', 'Bxc6', 'O-O']);
  }
});
