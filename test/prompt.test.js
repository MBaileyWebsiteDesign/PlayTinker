// The Prompt Builder should talk about the idea it was given, not repeat stock advice.
const test = require('node:test');
const assert = require('node:assert');
const { checkPrompt } = require('../lib/checks');

const RACING = "I want to make a racing game from the drivers point of view. I want there to be speed challenges, jump challenges, obsiticals and races. I want a choice of cars at the start with different advantages on each car, but over wining you can upgrade your car. I haven't worked on this yet, but I do like the mario kart style of play. The winner is the first to cross the line.";
const by = (r, id) => r.criteria.find((c) => c.id === id);

test('a big racing idea is understood, spelling mistakes and all', () => {
  const r = checkPrompt(RACING);
  for (const w of ['racing', 'speed challenges', 'jumping', 'obstacles', 'choice', 'upgrades']) assert.ok(r.understood.includes(w), w);
  assert.ok(!r.understood.includes('a score'), '"point of view" is not a score');
  assert.strictEqual(by(r, 'size').status, 'work');
  assert.strictEqual(by(r, 'context').status, 'pass');
  assert.match(by(r, 'example').justification, /Mario Kart/);
  assert.match(r.improvedPrompt, /one car I can drive.*don't add those yet/);
  assert.strictEqual(r.review.recommended, false);
});

test('different ideas get different feedback', () => {
  const ideas = [RACING, 'make me a game', 'Make a maze game with ghosts and coins', 'Add a timer to my game', 'I want to make a game about a penguin who delivers pizza', 'Create a football penalty game', 'make the hedgehog jump higher'];
  const seen = ideas.map((i) => { const r = checkPrompt(i); return r.criteria.map((c) => c.justification).join('|') + r.improvedPrompt; });
  assert.strictEqual(new Set(seen).size, ideas.length);
});

test('things the game already has, or must not have, are not counted as requests', () => {
  const r = checkPrompt('My game already has coins and enemies. Add a timer. I want no lives.');
  assert.match(by(r, 'size').justification, /asking for a timer/);
  assert.match(by(r, 'context').justification, /things to collect and enemies|enemies and things to collect/);
});

test('unfilled gaps in the suggested prompt are pointed out, and filling them in makes it ready', () => {
  const next = checkPrompt(RACING).improvedPrompt;
  assert.match(by(checkPrompt(next), 'details').justification, /gaps? to fill/);
  const filled = next.replace(/\[which keys or taps\]/, 'the arrow keys').replace(/\[the part you like most\]/, 'the drifting');
  assert.ok(!filled.includes('['));
  const r = checkPrompt(filled);
  assert.strictEqual(r.result, 'ready', JSON.stringify(r.criteria, null, 1));
  assert.strictEqual(by(r, 'size').status, 'pass', by(r, 'size').justification);
});

test('personal details are never repeated in the suggestions', () => {
  const r = checkPrompt('My name is Sam Jones and I live in Leeds, make a racing game');
  assert.ok(!r.improvedPrompt && !r.understood && !r.questions);
  assert.strictEqual(r.review.recommended, true);
});

test('odd input never breaks it', () => {
  for (const p of ['', ' ', '???', '[', '[]', '🎮🎮', 'a'.repeat(2000), 'like like like', '$& $1 <b>game</b>']) assert.ok(checkPrompt(p).criteria.length >= 6, p);
});
