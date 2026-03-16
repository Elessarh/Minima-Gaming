// ============================================================
// MINIMA ABSURDA - Serveur principal
// Express + Socket.io pour le multijoueur temps réel
// ============================================================

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const {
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
  forceEndPlaying,
} = require('./gameLogic');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' },
  pingInterval: 10000,
  pingTimeout: 5000,
});

// Servir les fichiers statiques
app.use(express.static(path.join(__dirname, '..', 'public')));

// Route principale
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

// Map pour tracker socket -> game
const socketToGame = new Map();
// Map pour tracker les timers par code de partie
const gameTimers = new Map();

// Démarre un timer pour la phase de jeu
function startPlayTimer(code) {
  clearPlayTimer(code);
  const game = games.get(code);
  if (!game) return;

  game.timerEnd = Date.now() + game.timerDuration * 1000;

  const timerId = setTimeout(() => {
    const g = games.get(code);
    if (!g || g.state !== 'playing') return;

    const result = forceEndPlaying(g);
    if (result.success) {
      g.timerEnd = null;
      const submissions = getSubmissions(g);
      io.to(code).emit('judgingPhase', {
        gameState: getPublicGameState(g),
        submissions,
      });
    }
  }, game.timerDuration * 1000);

  gameTimers.set(code, timerId);
}

function clearPlayTimer(code) {
  const timerId = gameTimers.get(code);
  if (timerId) {
    clearTimeout(timerId);
    gameTimers.delete(code);
  }
  const game = games.get(code);
  if (game) game.timerEnd = null;
}

// ============================================================
// GESTION DES CONNEXIONS SOCKET.IO
// ============================================================

io.on('connection', (socket) => {
  console.log(`Joueur connecté: ${socket.id}`);

  // --- CRÉER UNE PARTIE ---
  socket.on('createGame', ({ playerName, avatarIndex }) => {
    const game = createGame(socket.id, playerName, avatarIndex);
    socket.join(game.code);
    socketToGame.set(socket.id, game.code);
    socket.emit('gameCreated', {
      code: game.code,
      gameState: getPublicGameState(game),
    });
    console.log(`Partie ${game.code} créée par ${playerName}`);
  });

  // --- REJOINDRE UNE PARTIE ---
  socket.on('joinGame', ({ code, playerName, avatarIndex }) => {
    const upperCode = code.toUpperCase().trim();
    const result = joinGame(upperCode, socket.id, playerName, avatarIndex);

    if (result.error) {
      socket.emit('error', { message: result.error });
      return;
    }

    socket.join(upperCode);
    socketToGame.set(socket.id, upperCode);

    // Informer tout le monde
    io.to(upperCode).emit('gameUpdated', getPublicGameState(result.game));
    socket.emit('gameJoined', {
      code: upperCode,
      gameState: getPublicGameState(result.game),
    });
    console.log(`${playerName} rejoint la partie ${upperCode}`);
  });

  // --- DÉMARRER LA PARTIE ---
  socket.on('startGame', () => {
    const code = socketToGame.get(socket.id);
    const game = games.get(code);
    if (!game) return;
    if (game.hostId !== socket.id) {
      socket.emit('error', { message: 'Seul l\'hôte peut lancer la partie !' });
      return;
    }

    const result = startGame(game);
    if (result.error) {
      socket.emit('error', { message: result.error });
      return;
    }

    // Envoyer l'état du jeu + les cartes à chaque joueur
    game.players.forEach(player => {
      io.to(player.id).emit('gameStarted', {
        gameState: getPublicGameState(game),
        hand: player.hand,
      });
    });
    startPlayTimer(code);
    console.log(`Partie ${code} démarrée !`);
  });

  // --- JOUER UNE CARTE ---
  socket.on('submitCard', ({ card }) => {
    const code = socketToGame.get(socket.id);
    const game = games.get(code);
    if (!game) return;

    const result = submitCard(game, socket.id, card);
    if (result.error) {
      socket.emit('error', { message: result.error });
      return;
    }

    // Confirmer au joueur
    const player = game.players.find(p => p.id === socket.id);
    socket.emit('cardSubmitted', { hand: player.hand });

    // Mettre à jour tout le monde
    io.to(code).emit('gameUpdated', getPublicGameState(game));

    // Si tous ont joué, passer au jugement
    if (result.allSubmitted) {
      clearPlayTimer(code);
      const submissions = getSubmissions(game);
      io.to(code).emit('judgingPhase', {
        gameState: getPublicGameState(game),
        submissions,
      });
    }
  });

  // --- LE JUGE CHOISIT ---
  socket.on('judgeChoose', ({ winnerId }) => {
    const code = socketToGame.get(socket.id);
    const game = games.get(code);
    if (!game) return;

    const result = judgeChoose(game, socket.id, winnerId);
    if (result.error) {
      socket.emit('error', { message: result.error });
      return;
    }

    // Construire la liste de toutes les soumissions avec les noms des joueurs
    const allSubmissions = [];
    game.submissions.forEach((card, playerId) => {
      const p = game.players.find(pl => pl.id === playerId);
      allSubmissions.push({
        playerId,
        playerName: p ? p.name : '???',
        card,
        isWinner: playerId === winnerId,
      });
    });

    io.to(code).emit('roundResult', {
      gameState: getPublicGameState(game),
      roundWinner: result.roundWinner,
      allSubmissions,
    });
  });

  // --- TOUR SUIVANT ---
  socket.on('nextRound', () => {
    const code = socketToGame.get(socket.id);
    const game = games.get(code);
    if (!game) return;
    if (game.hostId !== socket.id) return;

    const result = nextRound(game);

    if (result.gameOver) {
      clearPlayTimer(code);
      io.to(code).emit('gameOver', {
        gameState: getPublicGameState(game),
      });
    } else {
      // Envoyer les mains mises à jour
      game.players.forEach(player => {
        io.to(player.id).emit('newRound', {
          gameState: getPublicGameState(game),
          hand: player.hand,
        });
      });
      startPlayTimer(code);
    }
  });

  // --- CARTES PERSONNALISÉES ---
  socket.on('addCustomCards', ({ type, cards }) => {
    const code = socketToGame.get(socket.id);
    const game = games.get(code);
    if (!game) return;
    if (game.state !== 'lobby') return;

    addCustomCards(game, type, cards);
    io.to(code).emit('customCardsAdded', {
      type,
      count: cards.length,
    });
  });

  // --- CHANGER LE NOMBRE DE ROUNDS ---
  socket.on('setMaxRounds', ({ maxRounds }) => {
    const code = socketToGame.get(socket.id);
    const game = games.get(code);
    if (!game || game.hostId !== socket.id) return;
    game.maxRounds = Math.min(Math.max(maxRounds, 3), 30);
    io.to(code).emit('gameUpdated', getPublicGameState(game));
  });

  // --- REJOUER ---
  socket.on('playAgain', () => {
    const code = socketToGame.get(socket.id);
    const game = games.get(code);
    if (!game || game.hostId !== socket.id) return;

    // Reset
    game.state = 'lobby';
    game.round = 0;
    game.judgeIndex = 0;
    game.submissions = new Map();
    game.roundWinner = null;
    game.winnerId = null;
    game.players.forEach(p => {
      p.score = 0;
      p.hand = [];
    });

    io.to(code).emit('backToLobby', getPublicGameState(game));
  });

  // --- DÉCONNEXION ---
  socket.on('disconnect', () => {
    const code = socketToGame.get(socket.id);
    if (!code) return;

    const game = games.get(code);
    if (!game) return;

    const disconnectedPlayer = game.players.find(p => p.id === socket.id);
    const disconnectedName = disconnectedPlayer ? disconnectedPlayer.name : 'Joueur inconnu';

    const result = disconnectPlayer(game, socket.id);
    socketToGame.delete(socket.id);

    if (result.deleted) {
      console.log(`Partie ${code} supprimée (plus de joueurs)`);
      return;
    }

    if (result.notEnoughPlayers) {
      clearPlayTimer(code);
      io.to(code).emit('gameOver', {
        gameState: getPublicGameState(game),
        reason: 'Pas assez de joueurs connectés',
      });
    } else {
      // Notifier les autres joueurs
      io.to(code).emit('playerLeft', {
        playerName: disconnectedName,
        hostTransferred: result.hostTransferred,
        judgeTransferred: result.judgeTransferred,
      });

      // Si le juge a changé pendant la phase de jeu, renvoyer l'état à tout le monde
      if (result.judgeTransferred) {
        clearPlayTimer(code);
        if (game.state === 'judging') {
          const submissions = getSubmissions(game);
          io.to(code).emit('judgingPhase', {
            gameState: getPublicGameState(game),
            submissions,
          });
        } else if (game.state === 'playing') {
          // Re-envoyer les mains et le nouvel état
          game.players.forEach(player => {
            if (player.connected) {
              io.to(player.id).emit('newRound', {
                gameState: getPublicGameState(game),
                hand: player.hand,
              });
            }
          });
          startPlayTimer(code);
        }
      } else {
        io.to(code).emit('gameUpdated', getPublicGameState(game));

        // Vérifier si on est passé en judging suite à la déconnexion
        if (game.state === 'judging') {
          clearPlayTimer(code);
          const submissions = getSubmissions(game);
          io.to(code).emit('judgingPhase', {
            gameState: getPublicGameState(game),
            submissions,
          });
        }
      }

      // Si l'hôte a changé, notifier le nouveau host
      if (result.hostTransferred) {
        io.to(game.hostId).emit('youAreHost');
      }
    }

    console.log(`${disconnectedName} déconnecté de ${code}`);
  });
});

// ============================================================
// LANCEMENT DU SERVEUR
// ============================================================

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log('');
  console.log('╔══════════════════════════════════════════╗');
  console.log('║      🃏 MINIMA ABSURDA - Serveur         ║');
  console.log('║──────────────────────────────────────────║');
  console.log(`║  Ouvre ton navigateur sur :               ║`);
  console.log(`║  -> http://localhost:${PORT}               ║`);
  console.log('║──────────────────────────────────────────║');
  console.log('║  Partage ce lien à tes potes !           ║');
  console.log('╚══════════════════════════════════════════╝');
  console.log('');
});
