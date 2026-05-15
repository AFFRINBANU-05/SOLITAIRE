

"use strict";


const SUITS   = ['♠', '♥', '♦', '♣'];
const RANKS   = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const RED_SUITS   = new Set(['♥', '♦']);
const BLACK_SUITS = new Set(['♠', '♣']);

const SCORE = {
  WASTE_TO_TABLEAU:    5,
  WASTE_TO_FOUNDATION: 10,
  TABLEAU_TO_FOUNDATION: 10,
  TURN_OVER_CARD:      5,
  FOUNDATION_TO_TABLEAU: -15,
  RECYCLE_STOCK:       -100,
};


let state = {
  stock:       [],   // array of card objects
  waste:       [],
  foundations: [[], [], [], []],   // indexed 0-3 → ♠♥♦♣
  tableau:     [[], [], [], [], [], [], []],
  score:       0,
  moves:       0,
  elapsed:     0,    // seconds
  started:     false,
  won:         false,
};

let undoStack = [];          // stack of serialized previous states
let timerInterval = null;
let selectedCard = null;     // { cardEl, originInfo } for click-move


function makeCard(suit, rank) {
  return {
    suit, rank,
    faceUp: false,
    id: `${rank}${suit}`,
  };
}

function rankIndex(r) { return RANKS.indexOf(r); }
function isRed(suit)  { return RED_SUITS.has(suit); }

function altColor(s1, s2) {
  return (isRed(s1) && !isRed(s2)) || (!isRed(s1) && isRed(s2));
}

// Can cardB go on top of cardA in tableau?
function canStackTableau(cardBottom, cardTop) {
  if (!cardBottom) return cardTop.rank === 'K';
  if (!cardBottom.faceUp) return false;
  return altColor(cardBottom.suit, cardTop.suit) &&
         rankIndex(cardBottom.rank) - rankIndex(cardTop.rank) === 1;
}

// Can card go onto foundation pile?
function canStackFoundation(pile, card) {
  if (pile.length === 0) return card.rank === 'A';
  const top = pile[pile.length - 1];
  return top.suit === card.suit &&
         rankIndex(card.rank) - rankIndex(top.rank) === 1;
}


function buildDeck() {
  const deck = [];
  for (const suit of SUITS)
    for (const rank of RANKS)
      deck.push(makeCard(suit, rank));
  return deck;
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function deal() {
  const deck = shuffle(buildDeck());
  state = {
    stock: [], waste: [],
    foundations: [[], [], [], []],
    tableau: [[], [], [], [], [], [], []],
    score: 0, moves: 0, elapsed: 0,
    started: false, won: false,
  };
  undoStack = [];
  selectedCard = null;

  // Deal tableau: col i gets i+1 cards, last is face-up
  let idx = 0;
  for (let col = 0; col < 7; col++) {
    for (let row = 0; row <= col; row++) {
      const card = deck[idx++];
      card.faceUp = (row === col);
      state.tableau[col].push(card);
    }
  }
  // Remaining → stock (face-down)
  while (idx < 52) state.stock.push(deck[idx++]);

  stopTimer();
  renderAll();
  updateScoreUI();
}

function saveUndo() {
  undoStack.push(JSON.stringify(state));
  if (undoStack.length > 50) undoStack.shift();
}

function undo() {
  if (!undoStack.length) return;
  state = JSON.parse(undoStack.pop());
  renderAll();
  updateScoreUI();
}


function startTimer() {
  if (timerInterval) return;
  timerInterval = setInterval(() => {
    state.elapsed++;
    document.getElementById('timerDisplay').textContent = formatTime(state.elapsed);
  }, 1000);
}

function stopTimer() {
  clearInterval(timerInterval);
  timerInterval = null;
}

function formatTime(s) {
  const m = Math.floor(s / 60).toString().padStart(2, '0');
  const sec = (s % 60).toString().padStart(2, '0');
  return `${m}:${sec}`;
}


function addScore(pts) {
  state.score = Math.max(0, state.score + pts);
  updateScoreUI();
}

function updateScoreUI() {
  document.getElementById('scoreDisplay').textContent = state.score;
  document.getElementById('movesDisplay').textContent = state.moves;
  document.getElementById('timerDisplay').textContent = formatTime(state.elapsed);
}

function clickStock() {
  if (!state.started) { state.started = true; startTimer(); }
  saveUndo();
  if (state.stock.length === 0) {
    // Recycle waste → stock
    if (state.waste.length === 0) return;
    state.stock = state.waste.reverse().map(c => { c.faceUp = false; return c; });
    state.waste = [];
    addScore(SCORE.RECYCLE_STOCK);
    state.moves++;
  } else {
    const card = state.stock.pop();
    card.faceUp = true;
    state.waste.push(card);
    state.moves++;
  }
  renderAll();
  updateScoreUI();
}



function tryMoveToFoundation(card, origin) {
  for (let i = 0; i < 4; i++) {
    if (canStackFoundation(state.foundations[i], card)) {
      saveUndo();
      removeCardFromOrigin(card, origin);
      state.foundations[i].push(card);
      card.faceUp = true;
      // Score
      if (origin.type === 'waste')    addScore(SCORE.WASTE_TO_FOUNDATION);
      else if (origin.type === 'tableau') addScore(SCORE.TABLEAU_TO_FOUNDATION);
      // Flip tableau
      flipTopTableau(origin);
      state.moves++;
      renderAll();
      updateScoreUI();
      checkWin();
      return true;
    }
  }
  return false;
}

function tryMoveToTableau(cards, origin, targetCol) {
  const col = state.tableau[targetCol];
  const topCard = col.length ? col[col.length - 1] : null;
  if (!canStackTableau(topCard, cards[0])) return false;
  saveUndo();
  removeCardsFromOrigin(cards, origin);
  col.push(...cards);
  // Score
  if (origin.type === 'waste')    addScore(SCORE.WASTE_TO_TABLEAU);
  else if (origin.type === 'foundation') addScore(SCORE.FOUNDATION_TO_TABLEAU);
  flipTopTableau(origin);
  state.moves++;
  renderAll();
  updateScoreUI();
  return true;
}

function removeCardFromOrigin(card, origin) {
  if (origin.type === 'waste') {
    state.waste.pop();
  } else if (origin.type === 'foundation') {
    state.foundations[origin.foundIdx].pop();
  } else if (origin.type === 'tableau') {
    const col = state.tableau[origin.col];
    const idx = col.findIndex(c => c.id === card.id);
    col.splice(idx, 1);
  }
}

function removeCardsFromOrigin(cards, origin) {
  if (origin.type === 'waste') {
    state.waste.pop();
  } else if (origin.type === 'tableau') {
    const col = state.tableau[origin.col];
    const idx = col.findIndex(c => c.id === cards[0].id);
    col.splice(idx);
  } else if (origin.type === 'foundation') {
    state.foundations[origin.foundIdx].pop();
  }
}

function flipTopTableau(origin) {
  if (origin.type !== 'tableau') return;
  const col = state.tableau[origin.col];
  if (col.length && !col[col.length - 1].faceUp) {
    col[col.length - 1].faceUp = true;
    addScore(SCORE.TURN_OVER_CARD);
  }
}

// Auto-move top waste or top tableau card to foundation (double-click)
function autoMoveToFoundation(card, origin) {
  return tryMoveToFoundation(card, origin);
}


function checkWin() {
  const won = state.foundations.every(f => f.length === 13);
  if (won) {
    state.won = true;
    stopTimer();
    setTimeout(showWin, 600);
  }
}

function showWin() {
  document.getElementById('winScore').textContent = state.score;
  document.getElementById('winMoves').textContent = state.moves;
  document.getElementById('winTime').textContent  = formatTime(state.elapsed);
  document.getElementById('winOverlay').classList.add('show');
  if (window.spawnWinBubbles) window.spawnWinBubbles();
}


function renderAll() {
  renderStock();
  renderWaste();
  renderFoundations();
  renderTableau();
}

function renderStock() {
  const el = document.getElementById('stock');
  // Clear old cards but keep pile-label
  el.querySelectorAll('.card').forEach(c => c.remove());
  if (state.stock.length > 0) {
    const cardEl = createCardElement({ suit: '?', rank: '?', faceUp: false, id: 'stock-top' });
    cardEl.classList.add('face-down');
    el.appendChild(cardEl);
  } else {
    // Show recycle icon
    el.querySelector('.card-back-placeholder').style.opacity = state.waste.length ? '0.5' : '0.15';
  }
}

function renderWaste() {
  const el = document.getElementById('waste');
  el.querySelectorAll('.card').forEach(c => c.remove());
  if (state.waste.length === 0) return;
  const card = state.waste[state.waste.length - 1];
  const cardEl = createCardElement(card);
  cardEl.style.position = 'relative';
  cardEl.style.top = '0'; cardEl.style.left = '0';
  el.appendChild(cardEl);

  // Double-click to foundation
  cardEl.addEventListener('dblclick', () => {
    autoMoveToFoundation(card, { type: 'waste' });
  });

  // Click-to-select
  cardEl.addEventListener('click', (e) => {
    e.stopPropagation();
    handleCardClick(cardEl, card, { type: 'waste' });
  });

  // Drag
  makeDraggable(cardEl, card, [card], { type: 'waste' });
}

function renderFoundations() {
  for (let i = 0; i < 4; i++) {
    const el = document.getElementById(`foundation-${i}`);
    el.querySelectorAll('.card').forEach(c => c.remove());
    const pile = state.foundations[i];
    if (pile.length === 0) continue;
    const card = pile[pile.length - 1];
    const cardEl = createCardElement(card);
    cardEl.style.position = 'relative';
    cardEl.style.top = '0'; cardEl.style.left = '0';
    el.appendChild(cardEl);

    makeDraggable(cardEl, card, [card], { type: 'foundation', foundIdx: i });
  }
}

function renderTableau() {
  for (let col = 0; col < 7; col++) {
    const colEl = document.getElementById(`col-${col}`);
    colEl.querySelectorAll('.card').forEach(c => c.remove());
    const cards = state.tableau[col];
    const offset = getTableauOffset();

    cards.forEach((card, rowIdx) => {
      const cardEl = createCardElement(card);
      cardEl.style.top  = `${rowIdx * offset}px`;
      cardEl.style.left = '0';
      colEl.appendChild(cardEl);

      if (!card.faceUp) return;

      const cardsBelow = cards.slice(rowIdx); // this card + all below

      // Double-click: move to foundation
      cardEl.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        if (cardsBelow.length === 1) autoMoveToFoundation(card, { type: 'tableau', col });
      });

      // Click-to-select / move
      cardEl.addEventListener('click', (e) => {
        e.stopPropagation();
        handleCardClick(cardEl, card, { type: 'tableau', col }, cardsBelow);
      });

      // Drag
      makeDraggable(cardEl, card, cardsBelow, { type: 'tableau', col });
    });

    // Update col height
    const totalH = cards.length > 0
      ? cards.length * offset + (getCardH() - offset)
      : getCardH();
    colEl.style.minHeight = `${totalH}px`;
  }
}

function getTableauOffset() {
  const cw = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--tableau-offset'));
  return isNaN(cw) ? 28 : cw;
}
function getCardH() {
  const ch = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--card-h'));
  return isNaN(ch) ? 126 : ch;
}
function getCardW() {
  const cw = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--card-w'));
  return isNaN(cw) ? 90 : cw;
}

function createCardElement(card) {
  const el = document.createElement('div');
  el.classList.add('card');
  el.dataset.cardId = card.id;

  if (!card.faceUp) {
    el.classList.add('face-down');
    return el;
  }

  const colorClass = isRed(card.suit) ? 'red' : 'black';
  el.classList.add(colorClass);

  el.innerHTML = `
    <div class="card-corner">
      <div class="card-rank">${card.rank}</div>
      <div class="card-suit-small">${card.suit}</div>
    </div>
    <div class="card-center">${card.suit}</div>
    <div class="card-corner card-corner-br">
      <div class="card-rank">${card.rank}</div>
      <div class="card-suit-small">${card.suit}</div>
    </div>
  `;
  return el;
}


function handleCardClick(cardEl, card, origin, cards) {
  cards = cards || [card];
  if (!state.started) { state.started = true; startTimer(); }

  if (selectedCard) {
    // Try to move selected card(s) to this target (only tableau)
    if (origin.type === 'tableau') {
      const moved = tryMoveToTableau(
        selectedCard.cards,
        selectedCard.origin,
        origin.col
      );
      if (moved) { clearSelection(); return; }
    }
    clearSelection();
    // Fall through — maybe select this card instead
  }

  if (!card.faceUp) return;

  // Select this card
  selectedCard = { cardEl, card, origin, cards };
  cardEl.classList.add('selected');

  // Also highlight group if multiple
  if (origin.type === 'tableau' && cards.length > 1) {
    const colEl = document.getElementById(`col-${origin.col}`);
    colEl.querySelectorAll('.card').forEach(el => {
      const idx = cards.findIndex(c => c.id === el.dataset.cardId);
      if (idx >= 0) el.classList.add('selected');
    });
  }
}

function clearSelection() {
  document.querySelectorAll('.card.selected').forEach(el => el.classList.remove('selected'));
  selectedCard = null;
}

// Click on pile/column to place selected card
function setupDropTargetClicks() {
  // Tableau columns
  for (let col = 0; col < 7; col++) {
    const colEl = document.getElementById(`col-${col}`);
    colEl.addEventListener('click', (e) => {
      if (!selectedCard) return;
      const moved = tryMoveToTableau(selectedCard.cards, selectedCard.origin, col);
      if (moved) clearSelection();
    });
  }

  // Foundations
  for (let i = 0; i < 4; i++) {
    const el = document.getElementById(`foundation-${i}`);
    el.addEventListener('click', () => {
      if (!selectedCard || selectedCard.cards.length > 1) return;
      const moved = tryMoveToFoundation(selectedCard.card, selectedCard.origin);
      if (moved) clearSelection();
    });
  }
}

// Clicking blank area clears selection
document.addEventListener('click', () => { clearSelection(); });

let dragState = null;

function makeDraggable(cardEl, card, cards, origin) {
  cardEl.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    if (!card.faceUp) return;
    e.preventDefault();
    e.stopPropagation();
    if (!state.started) { state.started = true; startTimer(); }
    clearSelection();
    startDrag(e, cardEl, card, cards, origin);
  });

  cardEl.addEventListener('touchstart', (e) => {
    if (!card.faceUp) return;
    const touch = e.touches[0];
    if (!state.started) { state.started = true; startTimer(); }
    clearSelection();
    startDrag(touch, cardEl, card, cards, origin, true);
  }, { passive: true });
}

function startDrag(e, cardEl, card, cards, origin, isTouch = false) {
  const rect = cardEl.getBoundingClientRect();
  const offsetX = e.clientX - rect.left;
  const offsetY = e.clientY - rect.top;

  // Create ghost element(s)
  const ghostGroup = document.createElement('div');
  ghostGroup.style.cssText = `
    position:fixed; z-index:10000; pointer-events:none;
    left:${rect.left}px; top:${rect.top}px;
  `;

  const offset = getTableauOffset();
  cards.forEach((c, i) => {
    const ghost = createCardElement(c);
    ghost.style.position = 'absolute';
    ghost.style.top  = `${i * offset}px`;
    ghost.style.left = '0';
    ghost.classList.add('dragging');
    ghostGroup.appendChild(ghost);
  });

  document.body.appendChild(ghostGroup);

  dragState = {
    ghostGroup, cards, origin, offsetX, offsetY, isTouch,
    startX: e.clientX, startY: e.clientY,
    currentX: e.clientX, currentY: e.clientY,
  };

  // Start vortex animation
  if (window.startVortex) window.startVortex(e.clientX, e.clientY);

  // Hide original card(s)
  cardEl.style.opacity = '0';
  if (origin.type === 'tableau' && cards.length > 1) {
    const colEl = document.getElementById(`col-${origin.col}`);
    cards.forEach(c => {
      const el = colEl.querySelector(`[data-card-id="${c.id}"]`);
      if (el) el.style.opacity = '0';
    });
  }

  const moveHandler = isTouch ? touchMoveHandler : mouseMoveHandler;
  const upHandler   = isTouch ? touchEndHandler  : mouseUpHandler;

  document.addEventListener(isTouch ? 'touchmove'  : 'mousemove', moveHandler);
  document.addEventListener(isTouch ? 'touchend'   : 'mouseup',   upHandler);

  dragState.moveHandler = moveHandler;
  dragState.upHandler   = upHandler;
}

function mouseMoveHandler(e) {
  moveDrag(e.clientX, e.clientY);
}
function touchMoveHandler(e) {
  const touch = e.touches[0];
  moveDrag(touch.clientX, touch.clientY);
}

function moveDrag(x, y) {
  if (!dragState) return;
  dragState.currentX = x;
  dragState.currentY = y;
  const { ghostGroup, offsetX, offsetY } = dragState;
  ghostGroup.style.left = `${x - offsetX}px`;
  ghostGroup.style.top  = `${y - offsetY}px`;

  if (window.updateVortex) window.updateVortex(x, y);

  highlightDropTarget(x, y);
}

function mouseUpHandler(e) { endDrag(e.clientX, e.clientY); }
function touchEndHandler(e) {
  const touch = e.changedTouches[0];
  endDrag(touch.clientX, touch.clientY);
}

function endDrag(x, y) {
  if (!dragState) return;
  document.removeEventListener('mousemove', dragState.moveHandler);
  document.removeEventListener('mouseup',   dragState.upHandler);
  document.removeEventListener('touchmove', dragState.moveHandler);
  document.removeEventListener('touchend',  dragState.upHandler);

  if (window.stopVortex) window.stopVortex();
  clearDropHighlights();

  const { ghostGroup, cards, origin } = dragState;

  // Find drop target
  ghostGroup.style.display = 'none';
  const el = document.elementFromPoint(x, y);
  ghostGroup.style.display = '';

  let moved = false;

  if (el) {
    const colEl = el.closest('.tableau-col');
    const foundEl = el.closest('.foundation-pile');
    const stockEl = el.closest('#stock');
    const wasteEl = el.closest('#waste');

    if (colEl) {
      const col = parseInt(colEl.dataset.col);
      moved = tryMoveToTableau(cards, origin, col);
    } else if (foundEl && cards.length === 1) {
      const fi = parseInt(foundEl.dataset.foundation);
      moved = tryMoveToFoundation(cards[0], origin);
    }
  }

  // Animate ghost back or snap
  if (moved) {
    ghostGroup.remove();
  } else {
    // Bounce-back animation
    const rect = getOriginRect(origin, cards[0]);
    if (rect) {
      ghostGroup.style.transition = 'left 0.28s cubic-bezier(0.22,0.61,0.36,1), top 0.28s cubic-bezier(0.22,0.61,0.36,1)';
      ghostGroup.style.left = `${rect.left}px`;
      ghostGroup.style.top  = `${rect.top}px`;
      setTimeout(() => {
        ghostGroup.remove();
        renderAll();
      }, 280);
    } else {
      ghostGroup.remove();
      renderAll();
    }
  }

  dragState = null;
}

function getOriginRect(origin, card) {
  if (origin.type === 'waste') {
    return document.getElementById('waste').getBoundingClientRect();
  } else if (origin.type === 'tableau') {
    const el = document.querySelector(`#col-${origin.col} [data-card-id="${card.id}"]`);
    return el ? el.getBoundingClientRect() : null;
  } else if (origin.type === 'foundation') {
    return document.getElementById(`foundation-${origin.foundIdx}`).getBoundingClientRect();
  }
  return null;
}

function highlightDropTarget(x, y) {
  clearDropHighlights();
  const el = document.elementFromPoint(x, y);
  if (!el) return;
  const col = el.closest('.tableau-col');
  const found = el.closest('.foundation-pile');
  if (col) col.classList.add('drag-over');
  if (found) found.classList.add('drag-over');
}

function clearDropHighlights() {
  document.querySelectorAll('.drag-over').forEach(el => el.classList.remove('drag-over'));
}


function generateBubbles() {
  const container = document.getElementById('bubbles');
  const count = 28;
  for (let i = 0; i < count; i++) {
    const b = document.createElement('div');
    b.classList.add('bubble');
    const size = 4 + Math.random() * 18;
    b.style.cssText = `
      width:${size}px; height:${size}px;
      left:${Math.random() * 100}%;
      animation-duration:${8 + Math.random() * 18}s;
      animation-delay:${-Math.random() * 20}s;
      --drift:${(Math.random() - 0.5) * 80}px;
    `;
    container.appendChild(b);
  }
}


document.addEventListener('DOMContentLoaded', () => {
  generateBubbles();
  deal();
  setupDropTargetClicks();

  document.getElementById('newGameBtn').addEventListener('click', deal);
  document.getElementById('undoBtn').addEventListener('click', undo);
  document.getElementById('playAgainBtn').addEventListener('click', () => {
    document.getElementById('winOverlay').classList.remove('show');
    deal();
  });

  document.getElementById('stock').addEventListener('click', clickStock);
});

// Win bubble celebration
window.spawnWinBubbles = function () {
  const container = document.getElementById('bubbles');
  for (let i = 0; i < 40; i++) {
    setTimeout(() => {
      const b = document.createElement('div');
      b.classList.add('bubble');
      const size = 8 + Math.random() * 30;
      b.style.cssText = `
        width:${size}px; height:${size}px;
        left:${Math.random() * 100}%;
        bottom:-60px;
        animation-duration:${3 + Math.random() * 5}s;
        animation-delay:0s;
        --drift:${(Math.random() - 0.5) * 120}px;
        background: radial-gradient(circle at 30% 30%, rgba(0,230,118,0.5), rgba(0,229,255,0.1));
      `;
      container.appendChild(b);
      setTimeout(() => b.remove(), 8000);
    }, i * 80);
  }
};
