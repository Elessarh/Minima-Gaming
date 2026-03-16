// ============================================================
// CARTES ABSURDES - Client JavaScript
// Gère toute l'interactivité et la communication Socket.io
// ============================================================

const socket = io();

// ============================================================
// ÉTAT LOCAL
// ============================================================
let myId = null;
let myName = '';
let gameCode = '';
let myHand = [];
let isHost = false;
let currentGameState = null;
let customCardType = 'black';
let maxRounds = 10;
let timerInterval = null;

// ============================================================
// ÉLÉMENTS DOM
// ============================================================
const screens = {
  home: document.getElementById('screen-home'),
  lobby: document.getElementById('screen-lobby'),
  game: document.getElementById('screen-game'),
  roundResult: document.getElementById('screen-round-result'),
  gameOver: document.getElementById('screen-game-over'),
};

const els = {
  playerName: document.getElementById('player-name'),
  roomCode: document.getElementById('room-code'),
  btnCreate: document.getElementById('btn-create'),
  btnJoin: document.getElementById('btn-join'),
  displayRoomCode: document.getElementById('display-room-code'),
  btnCopyCode: document.getElementById('btn-copy-code'),
  playerCount: document.getElementById('player-count'),
  playerList: document.getElementById('player-list'),
  hostSettings: document.getElementById('host-settings'),
  btnStart: document.getElementById('btn-start'),
  waitingMessage: document.getElementById('waiting-message'),
  roundsDisplay: document.getElementById('rounds-display'),
  btnRoundsMinus: document.getElementById('btn-rounds-minus'),
  btnRoundsPlus: document.getElementById('btn-rounds-plus'),
  btnCustomCards: document.getElementById('btn-custom-cards'),
  customCardsModal: document.getElementById('custom-cards-modal'),
  customCardsInput: document.getElementById('custom-cards-input'),
  btnAddCustom: document.getElementById('btn-add-custom'),
  btnCloseModal: document.getElementById('btn-close-modal'),
  currentRound: document.getElementById('current-round'),
  maxRounds: document.getElementById('max-rounds'),
  judgeName: document.getElementById('judge-name'),
  btnScores: document.getElementById('btn-scores'),
  scoreboard: document.getElementById('scoreboard'),
  scoreList: document.getElementById('score-list'),
  blackCard: document.getElementById('black-card'),
  gameStatus: document.getElementById('game-status'),
  submissionsArea: document.getElementById('submissions-area'),
  submissionsTitle: document.getElementById('submissions-title'),
  submissionsList: document.getElementById('submissions-list'),
  handArea: document.getElementById('hand-area'),
  handCards: document.getElementById('hand-cards'),
  timerContainer: document.getElementById('timer-container'),
  timerFill: document.getElementById('timer-fill'),
  timerText: document.getElementById('timer-text'),
  resultBlackCard: document.getElementById('result-black-card'),
  resultWhiteCard: document.getElementById('result-white-card'),
  roundWinnerName: document.getElementById('round-winner-name'),
  allSubmissionsList: document.getElementById('all-submissions-list'),
  btnNextRound: document.getElementById('btn-next-round'),
  nextRoundWait: document.getElementById('next-round-wait'),
  finalWinnerName: document.getElementById('final-winner-name'),
  finalScoreList: document.getElementById('final-score-list'),
  btnPlayAgain: document.getElementById('btn-play-again'),
  btnBackHome: document.getElementById('btn-back-home'),
  toast: document.getElementById('toast'),
};

// ============================================================
// PARTICULES DE FOND
// ============================================================
function initParticles() {
  const container = document.getElementById('bg-particles');
  if (!container) return;
  const symbols = ['?', '!', '...', '____', '*', '#', '&'];
  for (let i = 0; i < 20; i++) {
    const span = document.createElement('span');
    span.className = 'particle';
    span.textContent = symbols[Math.floor(Math.random() * symbols.length)];
    span.style.left = Math.random() * 100 + '%';
    span.style.animationDuration = (15 + Math.random() * 20) + 's';
    span.style.animationDelay = -(Math.random() * 30) + 's';
    span.style.fontSize = (12 + Math.random() * 18) + 'px';
    span.style.opacity = (0.03 + Math.random() * 0.06);
    container.appendChild(span);
  }
}
initParticles();

// ============================================================
// NAVIGATION ENTRE ÉCRANS
// ============================================================
function showScreen(name) {
  Object.values(screens).forEach(s => s.classList.remove('active'));
  screens[name].classList.add('active');
}

// ============================================================
// TOAST NOTIFICATIONS
// ============================================================
function showToast(message, type = 'info') {
  els.toast.textContent = message;
  els.toast.className = `toast toast-${type} toast-show`;
  setTimeout(() => {
    els.toast.classList.remove('toast-show');
  }, 3000);
}

// ============================================================
// TIMER
// ============================================================
function startTimer(timerEnd) {
  stopTimer();
  if (!timerEnd) return;

  els.timerContainer.style.display = 'flex';

  timerInterval = setInterval(() => {
    const now = Date.now();
    const remaining = Math.max(0, timerEnd - now);
    const seconds = Math.ceil(remaining / 1000);
    const totalDuration = 60;
    const percent = (remaining / (totalDuration * 1000)) * 100;

    els.timerText.textContent = seconds + 's';
    els.timerFill.style.width = percent + '%';

    // Changer la couleur quand le temps est bas
    if (seconds <= 10) {
      els.timerFill.classList.add('timer-critical');
      els.timerFill.classList.remove('timer-warning');
    } else if (seconds <= 20) {
      els.timerFill.classList.add('timer-warning');
      els.timerFill.classList.remove('timer-critical');
    } else {
      els.timerFill.classList.remove('timer-warning', 'timer-critical');
    }

    if (remaining <= 0) {
      stopTimer();
    }
  }, 200);
}

function stopTimer() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
  els.timerContainer.style.display = 'none';
  els.timerFill.classList.remove('timer-warning', 'timer-critical');
}

// ============================================================
// ÉCRAN D'ACCUEIL - EVENTS
// ============================================================

function updateHomeButtons() {
  const nameValid = els.playerName.value.trim().length >= 2;
  els.btnCreate.disabled = !nameValid;
  els.btnJoin.disabled = !nameValid || els.roomCode.value.trim().length < 4;
}

els.playerName.addEventListener('input', updateHomeButtons);
els.roomCode.addEventListener('input', () => {
  els.roomCode.value = els.roomCode.value.toUpperCase();
  updateHomeButtons();
});

els.btnCreate.addEventListener('click', () => {
  myName = els.playerName.value.trim();
  if (myName.length < 2) return;
  socket.emit('createGame', { playerName: myName });
});

els.btnJoin.addEventListener('click', () => {
  myName = els.playerName.value.trim();
  const code = els.roomCode.value.trim();
  if (myName.length < 2 || code.length < 4) return;
  socket.emit('joinGame', { code, playerName: myName });
});

els.roomCode.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') els.btnJoin.click();
});
els.playerName.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && els.roomCode.value.trim().length >= 4) {
    els.btnJoin.click();
  }
});

// ============================================================
// LOBBY - EVENTS
// ============================================================

els.btnCopyCode.addEventListener('click', () => {
  navigator.clipboard.writeText(gameCode).then(() => {
    showToast('Code copié !', 'success');
  });
});

els.btnStart.addEventListener('click', () => {
  socket.emit('startGame');
});

els.btnRoundsMinus.addEventListener('click', () => {
  maxRounds = Math.max(3, maxRounds - 1);
  els.roundsDisplay.textContent = maxRounds;
  socket.emit('setMaxRounds', { maxRounds });
});

els.btnRoundsPlus.addEventListener('click', () => {
  maxRounds = Math.min(30, maxRounds + 1);
  els.roundsDisplay.textContent = maxRounds;
  socket.emit('setMaxRounds', { maxRounds });
});

els.btnCustomCards.addEventListener('click', () => {
  els.customCardsModal.style.display = 'flex';
});

els.btnCloseModal.addEventListener('click', () => {
  els.customCardsModal.style.display = 'none';
});

document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    customCardType = btn.dataset.tab;
    els.customCardsInput.placeholder = customCardType === 'black'
      ? 'Une carte par ligne...\nEx: Le secret de mon voisin : ____.'
      : 'Une carte par ligne...\nEx: Un flamant rose en string';
  });
});

els.btnAddCustom.addEventListener('click', () => {
  const text = els.customCardsInput.value.trim();
  if (!text) return;
  const cards = text.split('\n').map(c => c.trim()).filter(c => c.length > 0);
  if (cards.length === 0) return;
  socket.emit('addCustomCards', { type: customCardType, cards });
  els.customCardsInput.value = '';
  showToast(`${cards.length} carte(s) ajoutée(s) !`, 'success');
});

// ============================================================
// LOBBY - MISE À JOUR
// ============================================================

function updateLobby(gameState) {
  currentGameState = gameState;
  els.displayRoomCode.textContent = gameState.code;
  els.playerCount.textContent = gameState.players.length;
  els.playerList.innerHTML = '';

  gameState.players.forEach((p, i) => {
    const li = document.createElement('li');
    li.className = 'player-item' + (p.id === myId ? ' player-me' : '') + (!p.connected ? ' player-disconnected' : '');
    li.innerHTML = `
      <span class="player-avatar">${getAvatar(i)}</span>
      <span class="player-name-text">${escapeHtml(p.name)}</span>
      ${i === 0 ? '<span class="host-badge">Hôte</span>' : ''}
      ${!p.connected ? '<span class="dc-badge">Déconnecté</span>' : ''}
    `;
    els.playerList.appendChild(li);
  });

  if (isHost) {
    els.hostSettings.style.display = 'block';
    els.btnStart.style.display = gameState.players.length >= 3 ? 'block' : 'none';
    els.waitingMessage.style.display = gameState.players.length >= 3 ? 'none' : 'block';
    els.waitingMessage.textContent = `En attente de joueurs... (${gameState.players.length}/3 minimum)`;
  } else {
    els.hostSettings.style.display = 'none';
    els.btnStart.style.display = 'none';
    els.waitingMessage.style.display = 'block';
    els.waitingMessage.textContent = "En attente de l'hôte...";
  }

  els.roundsDisplay.textContent = gameState.maxRounds;
  maxRounds = gameState.maxRounds;
}

// ============================================================
// JEU - RENDU
// ============================================================

function updateGameScreen(gameState) {
  currentGameState = gameState;
  els.currentRound.textContent = gameState.round;
  els.maxRounds.textContent = gameState.maxRounds;
  els.judgeName.textContent = gameState.judgeName || '...';

  // Carte noire
  const blackText = gameState.currentBlackCard || '...';
  els.blackCard.querySelector('.black-card-text').textContent = blackText;
  els.blackCard.classList.add('card-enter');
  setTimeout(() => els.blackCard.classList.remove('card-enter'), 500);

  const amJudge = gameState.judgeId === myId;

  if (gameState.state === 'playing') {
    els.submissionsArea.style.display = 'none';

    // Timer
    if (gameState.timerEnd) {
      startTimer(gameState.timerEnd);
    }

    if (amJudge) {
      els.gameStatus.innerHTML = '<p class="status-judge">Tu es le JUGE ! Attends les réponses...</p>';
      els.handArea.style.display = 'none';
    } else {
      const hasSubmitted = gameState.players.find(p => p.id === myId)?.hasSubmitted;
      if (hasSubmitted) {
        els.gameStatus.innerHTML = `<p>Carte jouée ! En attente des autres... (${gameState.submissionCount}/${gameState.expectedCount})</p>`;
        els.handArea.style.display = 'none';
      } else {
        els.gameStatus.innerHTML = '<p>Choisis ta meilleure carte !</p>';
        els.handArea.style.display = 'block';
      }
    }
  }

  updateScoreboard(gameState);
}

function renderHand() {
  els.handCards.innerHTML = '';
  myHand.forEach((card, index) => {
    const div = document.createElement('div');
    div.className = 'white-card hand-card';
    div.innerHTML = `<p class="white-card-text">${escapeHtml(card)}</p>`;
    div.style.animationDelay = `${index * 0.05}s`;
    div.addEventListener('click', () => playCard(card));
    els.handCards.appendChild(div);
  });
}

function playCard(card) {
  if (currentGameState?.judgeId === myId) return;
  socket.emit('submitCard', { card });
}

// ============================================================
// PHASE DE JUGEMENT
// ============================================================

function showJudgingPhase(gameState, submissions) {
  currentGameState = gameState;
  stopTimer();

  const amJudge = gameState.judgeId === myId;

  els.submissionsArea.style.display = 'block';
  els.handArea.style.display = 'none';

  if (amJudge) {
    els.gameStatus.innerHTML = '<p class="status-judge">Choisis la réponse la plus drôle !</p>';
    els.submissionsTitle.textContent = 'Choisis le gagnant :';
  } else {
    els.gameStatus.innerHTML = '<p>Le juge réfléchit...</p>';
    els.submissionsTitle.textContent = 'Les réponses :';
  }

  els.submissionsList.innerHTML = '';
  submissions.forEach((sub, i) => {
    const div = document.createElement('div');
    div.className = 'white-card submission-card';
    div.style.animationDelay = `${i * 0.1}s`;
    div.innerHTML = `<p class="white-card-text">${escapeHtml(sub.card)}</p>`;

    if (amJudge) {
      div.classList.add('clickable');
      div.addEventListener('click', () => {
        socket.emit('judgeChoose', { winnerId: sub.playerId });
      });
    }

    els.submissionsList.appendChild(div);
  });
}

// ============================================================
// RÉSULTAT DU ROUND - avec toutes les cartes visibles
// ============================================================

function showRoundResult(gameState, roundWinner, allSubmissions) {
  currentGameState = gameState;
  stopTimer();

  els.resultBlackCard.querySelector('.black-card-text').textContent = roundWinner.blackCard;
  els.resultWhiteCard.querySelector('.white-card-text').textContent = roundWinner.card;
  els.roundWinnerName.textContent = roundWinner.playerName;

  // Afficher TOUTES les soumissions avec le nom de chaque joueur
  els.allSubmissionsList.innerHTML = '';
  if (allSubmissions && allSubmissions.length > 0) {
    allSubmissions.forEach((sub, i) => {
      const div = document.createElement('div');
      div.className = 'all-sub-card' + (sub.isWinner ? ' all-sub-winner' : '');
      div.style.animationDelay = `${i * 0.1}s`;
      div.innerHTML = `
        <div class="all-sub-player">${sub.isWinner ? '👑 ' : ''}${escapeHtml(sub.playerName)}</div>
        <div class="all-sub-text">${escapeHtml(sub.card)}</div>
      `;
      els.allSubmissionsList.appendChild(div);
    });
  }

  if (isHost) {
    els.btnNextRound.style.display = 'block';
    els.nextRoundWait.style.display = 'none';
  } else {
    els.btnNextRound.style.display = 'none';
    els.nextRoundWait.style.display = 'block';
  }

  showScreen('roundResult');
}

els.btnNextRound.addEventListener('click', () => {
  socket.emit('nextRound');
});

// ============================================================
// FIN DE PARTIE
// ============================================================

function showGameOver(gameState) {
  currentGameState = gameState;
  stopTimer();

  const winner = gameState.players.find(p => p.id === gameState.winnerId);
  els.finalWinnerName.textContent = winner ? winner.name : 'Personne';

  const sorted = [...gameState.players].sort((a, b) => b.score - a.score);
  els.finalScoreList.innerHTML = '';
  sorted.forEach((p, i) => {
    const li = document.createElement('li');
    li.className = i === 0 ? 'first-place' : '';
    const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}.`;
    li.innerHTML = `<span class="rank">${medal}</span> <span class="name">${escapeHtml(p.name)}</span> <span class="score">${p.score} pts</span>`;
    els.finalScoreList.appendChild(li);
  });

  if (isHost) {
    els.btnPlayAgain.style.display = 'block';
  } else {
    els.btnPlayAgain.style.display = 'none';
  }

  showScreen('gameOver');
}

els.btnPlayAgain.addEventListener('click', () => {
  socket.emit('playAgain');
});

els.btnBackHome.addEventListener('click', () => {
  window.location.reload();
});

// ============================================================
// SCOREBOARD
// ============================================================

els.btnScores.addEventListener('click', () => {
  els.scoreboard.style.display = els.scoreboard.style.display === 'none' ? 'block' : 'none';
});

function updateScoreboard(gameState) {
  const sorted = [...gameState.players].sort((a, b) => b.score - a.score);
  els.scoreList.innerHTML = '';
  sorted.forEach(p => {
    const li = document.createElement('li');
    li.innerHTML = `<span>${escapeHtml(p.name)}</span><span>${p.score} pts</span>`;
    els.scoreList.appendChild(li);
  });
}

// ============================================================
// SOCKET.IO - ÉVÉNEMENTS SERVEUR
// ============================================================

socket.on('connect', () => {
  myId = socket.id;
});

socket.on('gameCreated', ({ code, gameState }) => {
  gameCode = code;
  isHost = true;
  showScreen('lobby');
  updateLobby(gameState);
  showToast('Partie créée ! Partage le code à tes amis.', 'success');
});

socket.on('gameJoined', ({ code, gameState }) => {
  gameCode = code;
  isHost = false;
  showScreen('lobby');
  updateLobby(gameState);
  showToast('Tu as rejoint la partie !', 'success');
});

socket.on('gameUpdated', (gameState) => {
  if (gameState.state === 'lobby') {
    updateLobby(gameState);
  } else if (gameState.state === 'playing' || gameState.state === 'judging') {
    updateGameScreen(gameState);
  }
});

socket.on('gameStarted', ({ gameState, hand }) => {
  myHand = hand;
  showScreen('game');
  updateGameScreen(gameState);
  renderHand();
  showToast('La partie commence !', 'success');
});

socket.on('cardSubmitted', ({ hand }) => {
  myHand = hand;
  renderHand();
});

socket.on('judgingPhase', ({ gameState, submissions }) => {
  showJudgingPhase(gameState, submissions);
});

socket.on('roundResult', ({ gameState, roundWinner, allSubmissions }) => {
  showRoundResult(gameState, roundWinner, allSubmissions);
});

socket.on('newRound', ({ gameState, hand }) => {
  myHand = hand;
  showScreen('game');
  updateGameScreen(gameState);
  renderHand();
  els.submissionsArea.style.display = 'none';
});

socket.on('gameOver', ({ gameState }) => {
  showGameOver(gameState);
});

socket.on('backToLobby', (gameState) => {
  stopTimer();
  showScreen('lobby');
  updateLobby(gameState);
  showToast('Nouvelle partie !', 'success');
});

socket.on('customCardsAdded', ({ type, count }) => {
  const label = type === 'black' ? 'noire(s)' : 'blanche(s)';
  showToast(`${count} carte(s) ${label} ajoutée(s) !`, 'success');
});

socket.on('error', ({ message }) => {
  showToast(message, 'error');
});

socket.on('disconnect', () => {
  showToast('Connexion perdue... Reconnexion en cours.', 'error');
});

socket.on('connect', () => {
  if (gameCode) {
    showToast('Reconnecté !', 'success');
  }
});

// ============================================================
// UTILITAIRES
// ============================================================

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

const avatars = ['😈', '🤡', '👻', '💀', '🎃', '👽', '🤖', '🦹', '🧙', '🐸'];
function getAvatar(index) {
  return avatars[index % avatars.length];
}
