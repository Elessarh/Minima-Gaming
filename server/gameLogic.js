// ============================================================
// CARTES ABSURDES - Logique du jeu
// Gestion des lobbies, tours, scores, distribution de cartes
// ============================================================

const { blackCards, whiteCards } = require('./cards');

// Stockage des parties en cours
const games = new Map();

// Génère un code de partie (6 caractères)
function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return games.has(code) ? generateRoomCode() : code;
}

// Mélange un tableau (Fisher-Yates)
function shuffle(array) {
  const shuffled = [...array];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

// Crée une nouvelle partie
function createGame(hostId, hostName, avatarIndex) {
  const code = generateRoomCode();
  const game = {
    code,
    hostId,
    players: [{
      id: hostId,
      name: hostName,
      score: 0,
      hand: [],
      connected: true,
      avatarIndex: avatarIndex || 0,
    }],
    state: 'lobby', // lobby | playing | judging | roundEnd | gameOver
    round: 0,
    maxRounds: 10,
    judgeIndex: 0,
    currentBlackCard: null,
    submissions: new Map(),
    blackDeck: shuffle(blackCards),
    whiteDeck: shuffle(whiteCards),
    blackCardIndex: 0,
    whiteCardIndex: 0,
    cardsPerHand: 7,
    winnerId: null,
    roundWinner: null,
    customCards: { black: [], white: [] },
    timer: null,
    timerDuration: 60,
    timerEnd: null,
  };
  games.set(code, game);
  return game;
}

// Rejoindre une partie
function joinGame(code, playerId, playerName, avatarIndex) {
  const game = games.get(code);
  if (!game) return { error: 'Partie introuvable. Vérifie le code !' };
  if (game.state !== 'lobby') return { error: 'La partie a déjà commencé !' };
  if (game.players.length >= 10) return { error: 'La partie est pleine (max 10 joueurs) !' };
  if (game.players.some(p => p.id === playerId)) return { error: 'Tu es déjà dans cette partie !' };

  game.players.push({
    id: playerId,
    name: playerName,
    score: 0,
    hand: [],
    connected: true,
    avatarIndex: avatarIndex || 0,
  });
  return { game };
}

// Distribuer des cartes blanches à un joueur
function dealWhiteCards(game, player, count) {
  const cards = [];
  for (let i = 0; i < count; i++) {
    if (game.whiteCardIndex >= game.whiteDeck.length) {
      game.whiteDeck = shuffle(whiteCards);
      game.whiteCardIndex = 0;
    }
    cards.push(game.whiteDeck[game.whiteCardIndex]);
    game.whiteCardIndex++;
  }
  player.hand.push(...cards);
  return cards;
}

// Piocher une carte noire
function drawBlackCard(game) {
  if (game.blackCardIndex >= game.blackDeck.length) {
    game.blackDeck = shuffle(blackCards);
    game.blackCardIndex = 0;
  }
  const card = game.blackDeck[game.blackCardIndex];
  game.blackCardIndex++;
  return card;
}

// Démarrer la partie
function startGame(game) {
  if (game.players.length < 3) return { error: 'Il faut au moins 3 joueurs pour commencer !' };

  // Inclure les cartes personnalisées
  if (game.customCards.black.length > 0) {
    game.blackDeck = shuffle([...blackCards, ...game.customCards.black]);
  }
  if (game.customCards.white.length > 0) {
    game.whiteDeck = shuffle([...whiteCards, ...game.customCards.white]);
  }

  game.state = 'playing';
  game.round = 1;
  game.judgeIndex = 0;

  // Distribuer les cartes à chaque joueur
  game.players.forEach(player => {
    player.hand = [];
    dealWhiteCards(game, player, game.cardsPerHand);
  });

  // Piocher la première carte noire
  game.currentBlackCard = drawBlackCard(game);

  return { success: true };
}

// Un joueur soumet sa carte
function submitCard(game, playerId, cardText) {
  const player = game.players.find(p => p.id === playerId);
  if (!player) return { error: 'Joueur introuvable' };
  if (game.state !== 'playing') return { error: 'Ce n\'est pas le moment de jouer une carte' };
  if (game.players[game.judgeIndex].id === playerId) return { error: 'Le juge ne joue pas ce tour !' };
  if (game.submissions.has(playerId)) return { error: 'Tu as déjà joué une carte !' };

  // Retirer la carte de la main
  const cardIndex = player.hand.indexOf(cardText);
  if (cardIndex === -1) return { error: 'Carte introuvable dans ta main' };
  player.hand.splice(cardIndex, 1);

  // Enregistrer la soumission
  game.submissions.set(playerId, cardText);

  // Vérifier si tous les joueurs (sauf le juge) ont soumis
  const expectedSubmissions = game.players.filter((p, i) => i !== game.judgeIndex && p.connected).length;
  if (game.submissions.size >= expectedSubmissions) {
    game.state = 'judging';
  }

  return {
    success: true,
    allSubmitted: game.state === 'judging',
    submissionCount: game.submissions.size,
    expectedCount: expectedSubmissions,
  };
}

// Récupérer les soumissions (pour le juge)
function getSubmissions(game) {
  const submissions = [];
  game.submissions.forEach((card, playerId) => {
    submissions.push({ playerId, card });
  });
  return shuffle(submissions); // Mélanger pour que le juge ne sache pas qui a joué quoi
}

// Le juge choisit le gagnant du tour
function judgeChoose(game, judgeId, winnerId) {
  if (game.players[game.judgeIndex].id !== judgeId) return { error: 'Tu n\'es pas le juge !' };
  if (game.state !== 'judging') return { error: 'Ce n\'est pas le moment de juger' };

  const winner = game.players.find(p => p.id === winnerId);
  if (!winner) return { error: 'Joueur gagnant introuvable' };

  // Ajouter un point au gagnant
  winner.score++;
  game.roundWinner = {
    playerId: winnerId,
    playerName: winner.name,
    card: game.submissions.get(winnerId),
    blackCard: game.currentBlackCard,
  };

  game.state = 'roundEnd';

  return { success: true, roundWinner: game.roundWinner };
}

// Passer au tour suivant
function nextRound(game) {
  game.round++;

  // Vérifier si la partie est terminée
  if (game.round > game.maxRounds) {
    game.state = 'gameOver';
    // Trouver le gagnant global
    let maxScore = 0;
    game.players.forEach(p => {
      if (p.score > maxScore) {
        maxScore = p.score;
        game.winnerId = p.id;
      }
    });
    return { gameOver: true };
  }

  // Rotation du juge (skip les déconnectés)
  let newJudge = game.judgeIndex;
  for (let attempt = 0; attempt < game.players.length; attempt++) {
    newJudge = (newJudge + 1) % game.players.length;
    if (game.players[newJudge].connected) break;
  }
  game.judgeIndex = newJudge;

  // Piocher une nouvelle carte noire
  game.currentBlackCard = drawBlackCard(game);

  // Redonner des cartes pour remplir les mains
  game.players.forEach(player => {
    const cardsNeeded = game.cardsPerHand - player.hand.length;
    if (cardsNeeded > 0) {
      dealWhiteCards(game, player, cardsNeeded);
    }
  });

  // Réinitialiser les soumissions
  game.submissions = new Map();
  game.roundWinner = null;
  game.state = 'playing';

  return { gameOver: false };
}

// Supprimer un joueur déconnecté
function disconnectPlayer(game, playerId) {
  const player = game.players.find(p => p.id === playerId);
  if (!player) return { disconnected: true };

  player.connected = false;

  // Si tous les joueurs sont déconnectés, supprimer la partie
  const connectedPlayers = game.players.filter(p => p.connected);
  if (connectedPlayers.length === 0) {
    games.delete(game.code);
    return { deleted: true };
  }

  // Si moins de 2 joueurs connectés et partie en cours, terminer
  if (connectedPlayers.length < 2 && game.state !== 'lobby') {
    game.state = 'gameOver';
    return { notEnoughPlayers: true };
  }

  // Transférer l'hôte si nécessaire
  let hostTransferred = false;
  if (game.hostId === playerId) {
    game.hostId = connectedPlayers[0].id;
    hostTransferred = true;
  }

  // Si le joueur qui part était le juge en cours
  let judgeTransferred = false;
  const wasJudge = game.players[game.judgeIndex]?.id === playerId;

  if (wasJudge && (game.state === 'playing' || game.state === 'judging')) {
    judgeTransferred = true;
    // Supprimer sa soumission s'il en avait une
    game.submissions.delete(playerId);

    // Trouver le prochain joueur connecté pour être juge
    let newJudgeIndex = game.judgeIndex;
    for (let attempt = 0; attempt < game.players.length; attempt++) {
      newJudgeIndex = (newJudgeIndex + 1) % game.players.length;
      if (game.players[newJudgeIndex].connected) break;
    }
    game.judgeIndex = newJudgeIndex;

    // Supprimer la soumission du nouveau juge (il ne peut pas jouer et juger)
    const newJudge = game.players[newJudgeIndex];
    if (game.submissions.has(newJudge.id)) {
      // Remettre la carte dans sa main
      const returnedCard = game.submissions.get(newJudge.id);
      newJudge.hand.push(returnedCard);
      game.submissions.delete(newJudge.id);
    }

    // Réévaluer l'état : est-ce que tout le monde a soumis maintenant ?
    if (game.state === 'playing') {
      const expected = game.players.filter((p, i) => i !== game.judgeIndex && p.connected).length;
      if (game.submissions.size >= expected && expected > 0) {
        game.state = 'judging';
      }
    }

    // Si on était en phase de jugement, repasser en judging avec le nouveau juge
    // (le nouveau juge devra choisir)
  }

  // Si le joueur déconnecté avait pas encore soumis sa carte en phase playing
  if (!wasJudge && game.state === 'playing') {
    const expected = game.players.filter((p, i) => i !== game.judgeIndex && p.connected).length;
    if (game.submissions.size >= expected && expected > 0) {
      game.state = 'judging';
    }
  }

  return { disconnected: true, hostTransferred, judgeTransferred };
}

// Reconnecter un joueur
function reconnectPlayer(game, playerId) {
  const player = game.players.find(p => p.id === playerId);
  if (player) {
    player.connected = true;
    return { success: true };
  }
  return { error: 'Joueur non trouvé dans cette partie' };
}

// Forcer la fin de la phase de jeu (timer expiré)
function forceEndPlaying(game) {
  if (game.state !== 'playing') return { error: 'Pas en phase de jeu' };

  // Joueurs qui n'ont pas soumis : on joue une carte aléatoire pour eux
  game.players.forEach((player, i) => {
    if (i === game.judgeIndex) return;
    if (!player.connected) return;
    if (game.submissions.has(player.id)) return;

    // Jouer une carte aléatoire de leur main
    if (player.hand.length > 0) {
      const randomIndex = Math.floor(Math.random() * player.hand.length);
      const randomCard = player.hand[randomIndex];
      player.hand.splice(randomIndex, 1);
      game.submissions.set(player.id, randomCard);
    }
  });

  game.state = 'judging';
  return { success: true };
}

// Obtenir l'état public du jeu (sans infos cachées)
function getPublicGameState(game) {
  return {
    code: game.code,
    state: game.state,
    round: game.round,
    maxRounds: game.maxRounds,
    currentBlackCard: game.currentBlackCard,
    judgeIndex: game.judgeIndex,
    judgeName: game.players[game.judgeIndex]?.name,
    judgeId: game.players[game.judgeIndex]?.id,
    players: game.players.map(p => ({
      id: p.id,
      name: p.name,
      score: p.score,
      connected: p.connected,
      hasSubmitted: game.submissions.has(p.id),
      avatarIndex: p.avatarIndex,
    })),
    submissionCount: game.submissions.size,
    expectedCount: game.players.filter((p, i) => i !== game.judgeIndex && p.connected).length,
    roundWinner: game.roundWinner,
    winnerId: game.winnerId,
    timerEnd: game.timerEnd,
  };
}

// Ajouter des cartes personnalisées
function addCustomCards(game, type, cards) {
  if (type === 'black') {
    game.customCards.black.push(...cards);
  } else if (type === 'white') {
    game.customCards.white.push(...cards);
  }
  return { success: true };
}

module.exports = {
  games,
  createGame,
  joinGame,
  startGame,
  submitCard,
  getSubmissions,
  judgeChoose,
  nextRound,
  disconnectPlayer,
  reconnectPlayer,
  getPublicGameState,
  addCustomCards,
  dealWhiteCards,
  forceEndPlaying,
};
