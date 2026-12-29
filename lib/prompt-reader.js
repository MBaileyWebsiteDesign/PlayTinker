/**
 * Reads a game idea and picks out what is really in it: the type of game, the features asked
 * for, the controls, how you win, and so on. The Prompt Builder uses this to talk about YOUR
 * idea instead of giving the same advice to everyone.
 *
 * It is only word-spotting (no AI), so it will miss things. It quotes what it found, so
 * people can see when it has misunderstood.
 */

// Types of game: how to spot one, what to call it, the smallest first version, and a controls question.
const GENRES = [
  { re: /\b(rac(e|es|ing)|kart|karts|driving game|rally)\b/i, name: 'a racing game', start: 'one car I can drive along a road', controls: 'steer, speed up and brake' },
  { re: /\b(platform(er|ing)?)\b/i, name: 'a platform game', start: 'one character who can run and land on platforms', controls: 'move and jump' },
  { re: /\b(snake|caterpillar|worm) (style |type )?game\b|\bgame like snake\b/i, name: 'a snake-style game', start: 'a snake that moves and turns on a grid', controls: 'turn' },
  { re: /\b(maze|labyrinth)\b/i, name: 'a maze game', start: 'one small maze I can walk around', controls: 'move around' },
  { re: /\b(space ?ship|spaceship|space game|asteroids?|aliens?)\b/i, name: 'a space game', start: 'one spaceship I can fly around', controls: 'fly and use the ship' },
  { re: /\b(football|basketball|tennis|cricket|golf|rugby|hockey|penalt(y|ies)|snooker|pool game)\b/i, name: 'a sports game', start: 'one player and one ball that moves properly', controls: 'move, aim and shoot' },
  { re: /\b(quiz|trivia)\b/i, name: 'a quiz game', start: 'one question with answers I can pick', controls: 'choose an answer' },
  { re: /\b(puzzle|match(ing)? (3|three|game)|jigsaw)\b/i, name: 'a puzzle game', start: 'one small puzzle I can solve', controls: 'move the pieces' },
  { re: /\b(tower defen[cs]e)\b/i, name: 'a tower defence game', start: 'one path with one enemy walking along it', controls: 'place things' },
  { re: /\b(pet|virtual pet|look after)\b/i, name: 'a pet game', start: 'one pet I can feed', controls: 'look after the pet' },
  { re: /\b(cook(ing)?|restaurant|bakery)\b/i, name: 'a cooking game', start: 'one order I can make', controls: 'pick up and use things' },
  { re: /\b(adventure|quest|explor(e|ing)|rpg|open world)\b/i, name: 'an adventure game', start: 'one character who can walk around one room', controls: 'move and pick things up' },
  { re: /\b(endless runner|runner game|running game)\b/i, name: 'a running game', start: 'one character who runs and can jump', controls: 'jump' },
  { re: /\b(shoot(er|ing)?|blast(er|ing)?)\b/i, name: 'a shooting game', start: 'one character who can move and shoot at a target', controls: 'move, aim and shoot' },
];

// Features: how to spot one, what to call it, and a question that helps the creator decide.
const FEATURES = [
  [/\bspeed (challenges?|tests?|runs?)\b|\btime trials?\b/i, 'speed challenges', 'What is a speed challenge in your game? For example, beat a set time or reach a top speed.'],
  [/\bjump(s|ing)?\b|\bramps?\b/i, 'jumping', 'How high or far is a jump, and what happens if you land badly or miss?'],
  [/\bobs\w{0,4}[ct]\w*ls?\b|\bhurdles?\b|\bbarriers?\b|\btraps?\b/i, 'obstacles', 'What are the obstacles, and what happens when you hit one? For example, slow down, spin round or start again.'],
  [/\braces\b|\b(opponents?|rivals?|other (cars|racers|drivers))\b/i, 'races against others', 'How many others do you race, and how good are they?'],
  [/\b(choice|choose|pick|select|different) (of |from |between |your )?(\w+ )?(cars?|characters?|heroes|players?|vehicles?|ships?|animals?)\b/i, 'a choice at the start', 'What are the choices, and what is each one best at? Try naming three.'],
  [/\bupgrad(e|es|ing)\b|\bpower(ing)? up (my|your|the)\b/i, 'upgrades', 'What does one upgrade change, and what do you have to do to earn it?'],
  [/\bpower-?ups?\b|\bboosts?\b/i, 'power-ups', 'What does each power-up do, and how long does it last?'],
  [/\b(enem(y|ies)|monsters?|zombies?|baddies?|ghosts?|villains?)\b/i, 'enemies', 'How do the enemies move, and what happens when one touches you?'],
  [/\bboss(es)?\b/i, 'a boss', 'What makes the boss different, and how do you beat it?'],
  [/\b(collect(s|ing)?|coins?|gems?|stars?|treasure)\b/i, 'things to collect', 'How many are there to collect, and what do they give you?'],
  [/\blevels?\b|\bworlds?\b|\bstages?\b/i, 'levels', 'What changes between level 1 and level 2?'],
  [/\b(lives|hearts|health)\b/i, 'lives or health', 'How many do you start with, and what makes you lose one?'],
  [/\b(scor(e|es|ing)|points?)\b(?! of view)/i, 'a score', 'What earns points, and how many?'],
  [/\b(timer|countdown|time limit|against the clock)\b/i, 'a timer', 'How many seconds do you get, and what happens at zero?'],
  [/\b(multi-?player|two players?|2 players?|with (my )?friends?|online)\b/i, 'more than one player', 'Do players share one keyboard or take turns? Playing online is much harder to build.'],
  [/\b(shop|buy(ing)?|spend)\b/i, 'a shop', 'What can you buy, and what does each thing cost?'],
  [/\b(story|cut ?scenes?|dialogue)\b/i, 'a story', 'What is the very first thing that happens in the story?'],
  [/\b(music|sounds?|sound effects?)\b/i, 'sound', 'Which moment needs a sound the most?'],
  [/\b(leader ?board|high ?scores?)\b/i, 'a high score table', 'What counts as a better score?'],
  [/\b(weather|rain|snow|night|day and night)\b/i, 'weather or day and night', 'Does it only change the look, or does it change how you play?'],
].map(([re, name, ask]) => ({ re, name, ask }));

// Well-known games people compare theirs to, and a question about WHICH part they mean.
const GAMES = [
  [/\bmario ?kart\b/i, 'Mario Kart', 'the drifting, the items or the bumping'],
  [/\bminecraft\b/i, 'Minecraft', 'the building, the mining or the exploring'],
  [/\broblox\b/i, 'Roblox', 'which Roblox game, and what you do in it'],
  [/\bpac-?man\b/i, 'Pac-Man', 'the maze, the chasing or the eating'],
  [/\bflappy ?bird\b/i, 'Flappy Bird', 'the flapping or the gaps'],
  [/\btetris\b/i, 'Tetris', 'the falling, the turning or clearing lines'],
  [/\bsonic\b/i, 'Sonic', 'the speed, the loops or the rings'],
  [/\b(super )?mario\b/i, 'Mario', 'the jumping, the power-ups or the secrets'],
  [/\bpok[eé]mon\b/i, 'Pokémon', 'the collecting, the battles or the exploring'],
  [/\bfortnite\b/i, 'Fortnite', 'the building, the map or the last-one-standing part'],
  [/\bamong us\b/i, 'Among Us', 'the tasks or the guessing who did it'],
  [/\bzelda\b/i, 'Zelda', 'the exploring, the puzzles or the battles'],
].map(([re, name, parts]) => ({ re, name, parts }));

const CONTROLS = /\b(arrows?( keys?)?|space( ?bar)?|keyboard|wasd|press(es|ing)?|tap(s|ping)?|swip(e|es|ing)|click(s|ing)?|mouse|joystick|tilt(ing)?|drag(s|ging)?)\b/i;
const NUMBERS = /\b(\d+|two|three|four|five|six|seven|eight|nine|ten|twenty|thirty|sixty|hundred|twice|double|half)\b/i;
const RULES = /\b(if|when(ever)?|unless|until|only|never|always|must|every time)\b/i;
const WINNING = /\b(win(s|ner|ning)?|wining|finish(es)? (line|first)|first to|beat the game|game over|los(e|es|ing)|goal is|aim is)\b/i;
const FRESH = /\b((haven'?t|have not|not) (worked|started|made|built|done|begun)|from scratch|starting (a )?new|first game|nothing (yet|so far))\b/i;
const EXISTING = /\b(already|so far|right now|at the moment|currently|my game (has|is|works)|i'?ve (made|built|got|added)|i have (made|built|added))\b/i;
const LATER = /\b(later|don'?t add (those|that|these|them|it)|in the future|one day|another time)\b/i;
const NEW_GAME = /\b(make|build|create|design|code|want|do)\b[^.!?]{0,60}\bgame\b/i;
const NOT = /\b(no|without|not|don'?t want|don'?t add|never)\s+(\w+\s+){0,2}$/i;

const sentences = (t) => t.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
const sentenceWith = (t, re) => sentences(t).find((s) => re.test(s)) || null;
const short = (s, n = 110) => (s.length > n ? s.slice(0, n).replace(/\s+\S*$/, '') + '…' : s);
const list = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);

function readPrompt(text) {
  const gaps = [...text.matchAll(/\[([^\]]{2,80})\]/g)].map((m) => m[1]);   // blanks not filled in yet
  const t = text.replace(/\[[^\]]*\]/g, ' ').replace(/[’‘]/g, "'").replace(/[ \t]+/g, ' ').trim();
  const fresh = FRESH.test(t), existing = !fresh && EXISTING.test(t);

  const features = [];
  for (const s of sentences(t)) {
    if (LATER.test(s)) continue;                              // saved for later, so not part of this request
    const have = EXISTING.test(s) && !FRESH.test(s);          // "my game already has coins" isn't a request
    for (const f of FEATURES) {
      const m = s.match(f.re);
      if (!m || NOT.test(s.slice(0, m.index)) || features.some((x) => x.name === f.name)) continue;
      features.push({ ...f, have, at: t.indexOf(s) + m.index });
    }
  }
  features.sort((a, b) => a.at - b.at);

  const about = t.match(/\b(?:game|idea|thing|something|story)\s+(where|about|in which|with)\s+([^.!?\n]+)/i);
  const view = /\bdriver'?s? ((point of )?view|seat|pov)\b/i.test(t) ? 'seen from the driver\'s point of view'
    : /\bfirst[- ]person\b|\bplayer'?s? ((point of )?view|pov)\b/i.test(t) ? 'seen from the player\'s point of view'
    : /\b(top[- ]down|from above|bird'?s[- ]eye)\b/i.test(t) ? 'seen from above'
      : /\b(side[- ]?(view|on|scroll\w*))\b/i.test(t) ? 'seen from the side' : null;
  return {
    text: t, gaps, fresh, existing, view, features,
    wanted: features.filter((f) => !f.have),
    genre: GENRES.find((g) => g.re.test(t)) || null,
    about: about ? short(about[2].trim(), 90) : null,
    joiner: about ? about[1].toLowerCase() : null,              // "a game ABOUT…" or "a game WHERE…"
    like: GAMES.find((g) => g.re.test(t)) || null,
    isNew: !existing && NEW_GAME.test(t),
    controls: sentenceWith(t, CONTROLS), numbers: sentenceWith(t, NUMBERS),
    rules: sentenceWith(t, RULES),
    winning: sentenceWith(t, /\b(winner|first to|you (win|lose)|game over|to win)\b/i) || sentenceWith(t, WINNING),
    starting: fresh ? sentenceWith(t, FRESH) : null,
  };
}

// Things that happen by themselves, so asking "which key?" makes no sense
const NO_KEY = new Set(['a timer', 'a score', 'lives or health', 'levels', 'sound', 'weather or day and night', 'a high score table', 'enemies', 'obstacles', 'things to collect']);

module.exports = { readPrompt, sentenceWith, list, short, NO_KEY };
