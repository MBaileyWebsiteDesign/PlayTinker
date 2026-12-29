/**
 * Demo checkers for the concept site.
 *
 * These are simple, transparent rule-based checks so the concept runs with no AI keys.
 * In the real platform the same OUTPUT SCHEMA would come from Claude via the server-side
 * AI gateway. The important design decision is the output, not the engine:
 *   every check returns its verdict AND its justification, the evidence it used,
 *   a confidence level, and whether a human review is recommended.
 * That record is kept so a parent, teacher or moderator can audit any decision.
 */

const { readPrompt, sentenceWith, list, short, NO_KEY } = require('./prompt-reader');

const VERSION = '0.2.0';

const PII = [
  { re: /[\w.+-]+@[\w-]+\.[\w.]+/, what: 'an email address' },
  { re: /(\+44\s?7\d{3}|\b07\d{3})\s?\d{3}\s?\d{3}\b/, what: 'a phone number' },
  { re: /\b[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2}\b/i, what: 'a postcode' },
  { re: /\bmy (full )?name is\b/i, what: 'a full name' },
  { re: /\b(i go to|my school is)\b/i, what: 'a school name' },
  { re: /\b(i live (in|at|on)|my address)\b/i, what: 'where someone lives' },
];

function piiFindings(text) {
  return PII.filter((p) => p.re.test(text)).map((p) => p.what);
}

function quote(text, re) {
  const m = text.match(re);
  if (!m) return null;
  const i = Math.max(0, m.index - 20);
  return (i > 0 ? '…' : '') + text.slice(i, m.index + m[0].length + 25).trim() + '…';
}

function base(kind) {
  return {
    kind,
    checker: { mode: 'demo-rules', engine: 'Vibe Code Play rule-based demo', version: VERSION,
      futureEngine: 'Claude via server-side AI gateway (same output schema)' },
    checkedAt: new Date().toISOString(),
  };
}

function finish(out, criteria, extraReview = [], { borderline = true } = {}) {
  const weights = { pass: 1, work: 0.5, missing: 0 };
  const score = Math.round((criteria.reduce((s, c) => s + weights[c.status], 0) / criteria.length) * 100);
  const reasons = [...extraReview];
  if (criteria.some((c) => c.confidence === 'low')) reasons.push('Some answers were too short for a confident decision.');
  if (borderline && score >= 55 && score < 75) reasons.push('Borderline result: a person may judge this differently.');
  return {
    ...out,
    score,
    result: score >= 75 ? 'ready' : 'needs-work',
    criteria,
    review: { recommended: reasons.length > 0, reasons },
    disclaimer: 'Automated check. It explains its reasoning so a parent, teacher or moderator can review and overrule it.',
  };
}

/* ---------------- Prompt Builder check ---------------- */
// lib/prompt-reader.js works out what the idea is. These checks then talk about that idea.
const ACTION = /\b(mak(e|ing)|build(ing)?|creat(e|ing)|add|chang(e|ing)|fix|design|writ(e|ing)|draw|move|show|turn|let|start|remove|help me|can you)\b/i;
const LEARN = /\b(explain|why|how does|what does|teach|step by step|one step|small steps|comments?)\b/i;
const COMPARE = /(?<!\b(?:i|i'd|would|do|don't|really|also|you|they|we)\s)\blike\b(?! to\b)|\b(for example|e\.g\.|such as|similar to|style of|[- ]style)\b/i;
const WHOLE = /\b(whole game|entire game|everything|full game|complete game|all of it)\b/i;

function checkPrompt(prompt) {
  const p = prompt.trim();
  const words = p ? p.split(/\s+/).length : 0;
  const r = readPrompt(p);
  const out = base('prompt-check');
  const criteria = [];
  const add = (id, label, status, justification, evidence, confidence = 'medium') =>
    criteria.push({ id, label, status, confidence, evidence: evidence ? [short(evidence)] : [], justification });

  const wanted = r.wanted.map((f) => f.name);
  const game = r.genre ? r.genre.name : 'your game';
  const bare = (name) => name.replace(/^an? /, '');
  const noKey = !r.genre && wanted.length > 0 && wanted.every((n) => NO_KEY.has(n));   // a timer needs no button
  const hasIdea = Boolean(r.genre || r.about || r.features.length);
  const topic = r.genre ? r.genre.name.replace(/^an? /, 'the ') : 'your game';

  // 1. Goal
  const goal = p.match(ACTION);
  if (!goal && !hasIdea) add('goal', 'Clear goal', 'missing', 'I can\'t tell what you want done yet. Start with an action word, such as "make", "add" or "fix", then say what.', null, words > 3 ? 'high' : 'low');
  else if (/\bgame\b/i.test(p) && !hasIdea) add('goal', 'Clear goal', 'work', 'You want a game, but which one? Say what the player does in it, for example "a hedgehog collects apples".', p, 'high');
  else if (r.isNew && hasIdea) add('goal', 'Clear goal', 'pass', `I can tell you want to make ${r.genre ? game : 'a game'}${r.about ? ` with this idea: "${r.about}"` : ''}${r.view ? `, ${r.view}` : ''}.`, null, 'high');
  else add('goal', 'Clear goal', goal ? 'pass' : 'work', goal ? `You ask for something definite${wanted.length ? `: ${list(wanted)}` : ''}.` : 'I can see the idea, but not what you want the AI to do. Try starting with "Add" or "Change".', goal ? sentenceWith(p, ACTION) : null, 'high');

  // 2. Context
  if (r.fresh) add('context', 'Context', 'pass', 'You said you haven\'t started yet, so the AI knows to begin from nothing.', r.starting, 'high');
  else if (r.existing || /\b(i'?m making|in my|my game|game where|the player)\b/i.test(p)) add('context', 'Context', 'pass', `You explained what you're working on${r.features.some((f) => f.have) ? ` and that you already have ${list(r.features.filter((f) => f.have).map((f) => f.name))}` : ''}.`, sentenceWith(p, /\b(already|so far|right now|i'?m making|in my|my game|game where|the player|currently)\b/i));
  else if (hasIdea) add('context', 'Context', 'work', r.isNew ? `Say where you're starting from. Is ${topic} brand new, or have you made some of it already?` : `Say which game this is for and what already works, so the AI fits ${wanted.length ? list(wanted) : 'the change'} into it.`);
  else add('context', 'Context', 'missing', 'Say what game this is for and what already works.');

  // 3. Details
  const found = [], lacking = [];
  if (r.controls || !noKey) (r.controls ? found : lacking).push(r.controls ? 'the controls' : r.genre ? `which keys or taps ${r.genre.controls}` : 'which key or tap makes it happen');
  if (r.winning) found.push('how you win or lose'); else if (r.isNew) lacking.push('how you win or lose');
  if (r.rules) found.push('a rule about when things happen'); else lacking.push(wanted.includes('obstacles') ? 'what happens when you hit an obstacle' : wanted.includes('enemies') ? 'what happens when an enemy touches you' : wanted.includes('jumping') ? 'when you\'re allowed to jump' : wanted.includes('a timer') ? 'what happens when time runs out' : wanted.length ? `when the ${bare(wanted[0])} should happen or change` : 'what happens if something goes wrong');
  if (r.numbers) found.push('a number'); else lacking.push(r.genre?.name === 'a racing game' ? 'a number, such as how many laps or cars' : 'a number, such as how fast, how high or how many');
  const detail = r.controls || r.winning || r.rules || r.numbers;
  if (r.gaps.length) add('details', 'Details and rules', 'work', `You still have ${r.gaps.length === 1 ? 'a gap' : `${r.gaps.length} gaps`} to fill in: ${list(r.gaps.map((g) => `[${g}]`))}. Swap ${r.gaps.length === 1 ? 'it' : 'them'} for your own ideas.`, null, 'high');
  else add('details', 'Details and rules', found.length >= 2 ? 'pass' : found.length ? 'work' : 'missing',
    found.length >= 2 ? `You gave ${list(found)}.${lacking.length ? ` You could also add ${lacking[0]}.` : ''}`
      : `${found.length ? `You gave ${found[0]}, which helps. ` : ''}The AI would have to guess ${list(lacking.slice(0, 3))}.`, detail);

  // 4. Example
  if (r.like) add('example', 'Example', 'pass', `${r.like.name} is a helpful comparison. Say which part you mean: ${r.like.parts}?`, sentenceWith(p, r.like.re));
  else if (COMPARE.test(p)) add('example', 'Example', 'pass', 'Your comparison helps the AI picture what you imagine.', sentenceWith(p, COMPARE));
  else add('example', 'Example', 'work', wanted.length ? `Optional, but it helps. What should the ${bare(wanted[0])} look or feel like? Compare it to a game, a toy or something real.` : `Optional, but it helps. What does ${game} look or feel like? Compare it to something you know.`);

  // 5. Learning
  add('learning', 'Asks to understand', LEARN.test(p) ? 'pass' : 'missing', LEARN.test(p) ? 'You asked for an explanation, so you\'ll understand what you\'ve made.'
    : `Add a sentence like "Explain how the ${r.wanted.length && !r.isNew ? `code for the ${bare(wanted[0])} works` : 'controls work'}". It's your game, so you need to understand it.`, LEARN.test(p) ? sentenceWith(p, LEARN) : null, 'high');

  // 6. Size
  if (!words) add('size', 'Small, manageable step', 'missing', 'Write a prompt to check.', null, 'low');
  else if (wanted.length >= 3) add('size', 'Small, manageable step', 'work', `I counted ${wanted.length} different things here: ${list(wanted)}. They're good ideas, but asked for together they're hard to test. ${r.isNew && r.genre ? `Start with ${r.genre.start}` : `Start with ${wanted[0]}`}, then add the rest one at a time.`, null, 'high');
  else if (WHOLE.test(p) || (r.isNew && !wanted.length)) add('size', 'Small, manageable step', 'work', `Asking for a whole game at once is hard to check. ${r.genre ? `Start with ${r.genre.start}.` : 'Pick the one thing the player does most, and start there.'}`, null, 'high');
  else add('size', 'Small, manageable step', 'pass', wanted.length ? `You're asking for ${list(wanted)}, which is small enough to build and test.${r.isNew && r.genre ? ` Even so, get ${r.genre.start} working first.` : ''}` : 'This is one step, so it\'s easy to test.', null, words > 5 ? 'high' : 'low');

  const pii = piiFindings(p);
  const extra = pii.length ? [`Possible personal information found (${pii.join(', ')}). Remove it before sending to any AI.`] : [];
  if (pii.length) add('privacy', 'Privacy', 'missing', `This looks like it may contain ${pii.join(', ')}. Never share personal details with AI tools.`);

  // Prompts are practice, so a middling score doesn't need a grown-up. Personal details do.
  const res = finish(out, criteria, extra, { borderline: false });
  if (pii.length || !words) return res;                       // never repeat personal details back

  const have = r.view || wanted.length ? [r.view, wanted.length ? `with ${list(wanted)}` : null].filter(Boolean).join(', ') : '';
  if (hasIdea) res.understood = r.genre || r.about ? `${r.genre ? game : 'a game'}${have ? `${r.view ? ', ' : ' '}${have}` : ''}.${r.about ? ` In your words: "${r.about}".` : ''}` : `a change to your game: ${list(wanted.length ? wanted : r.features.map((f) => f.name))}.`;
  const asks = [];
  if (!r.controls && r.genre) asks.push(`Which keys or taps will ${r.genre.controls}?`);
  if (!hasIdea) asks.push('What does the player do most of the time?', 'What are they trying to reach, collect or avoid?', 'How does the game end?');
  res.questions = [...asks, ...r.wanted.map((f) => f.ask), ...(r.isNew && hasIdea && !r.winning ? ['How do you win, and how do you lose?'] : [])].slice(0, 4);
  res.improvedPrompt = suggest(p, r, criteria, noKey);
  return res;
}

// Write a better prompt out of the creator's own idea. [Square brackets] are left for them to
// fill in on purpose: the decisions belong to the creator.
function suggest(p, r, criteria, noKey) {
  const weak = (id) => criteria.some((c) => c.id === id && c.status !== 'pass');
  if (r.gaps.length || !['goal', 'context', 'details', 'learning', 'size'].some(weak)) return null;
  const end = 'Keep the code simple and explain each part to me.';
  const feel = r.like ? `It should feel like ${r.like.name} because of [the part you like most].` : 'It should feel like [a game, toy or real thing].';
  if (!r.genre && !r.about && !r.features.length) {
    return /\bgame\b/i.test(p) || !ACTION.test(p) ? `I'm making a game where [who or what] has to [what they do]. I haven't built anything yet. Start with just [the one thing the player does most], using [which keys or taps]. ${end}`
      : `${p.replace(/[.!?\s]*$/, '')}. This is for my game where [what happens in it]. It should happen when [which key, tap or event]. ${end}`;
  }
  if (r.isNew && (r.wanted.length >= 3 || weak('size'))) {
    const later = r.wanted.map((f) => f.name);
    return [`I'm making ${r.genre ? r.genre.name : 'a game'}${r.about ? ` ${r.joiner} ${r.about}` : ''}${r.view ? `, ${r.view}` : ''}.`,
      r.fresh ? 'I haven\'t built anything yet.' : 'So far I have [nothing yet, or what already works].',
      `Start with just ${r.genre ? r.genre.start : later[0] || '[the one thing the player does most]'}.`,
      r.controls || `Use [which keys or taps] to ${r.genre ? r.genre.controls : 'play'}.`,
      feel, later.length ? `Later I want to add ${list(later)}, but don't add ${later.length > 1 ? 'those' : 'that'} yet.` : '', end].filter(Boolean).join(' ');
  }
  // A small request: keep their words and add only what's missing
  return [p[0].toUpperCase() + p.slice(1).replace(/[.!?\s]*$/, '') + '.',
    weak('context') ? (r.isNew ? 'So far I have [nothing yet, or what already works].' : 'This is for my game where [what happens in it].') : '',
    r.wanted.length >= 3 ? `Start with just ${r.wanted[0].name}. We can add the rest later.` : '',
    weak('details') && !(noKey && !r.controls) ? (r.controls ? 'If [something happens], then [what the game does].' : `Use [which keys or taps] to ${r.genre ? r.genre.controls : 'make it happen'}.`) : '',
    weak('details') && !r.numbers ? (noKey ? 'When [something happens], it should [what changes].' : 'It should be [how big, fast, high or long].') : '',
    weak('example') ? feel : '', weak('learning') ? end : ''].filter(Boolean).join(' ');
}

/* ---------------- Creator's Check ---------------- */
const CC = [
  { id: 'intent', label: 'Intent', ask: 'Can you explain what you wanted to build?',
    re: /\b(player|goal|win|lose|score|collect|avoid|fun|wanted|idea|feel)\b/i, min: 12,
    pass: 'Clearly describes what the game is for and how it should play.',
    work: 'Describes the idea a little. Add what the player does and how they win.',
    missing: 'No clear description of the idea yet.' },
  { id: 'ownership', label: 'Ownership', ask: 'Can you explain the parts AI helped with?',
    re: /\b(ai|pip|helped|code|function|variable|because|loop|if|gravity|speed|works by|means)\b/i, min: 15,
    pass: 'Explains what the AI-assisted parts do in their own words.',
    work: 'Mentions AI help but does not yet explain how that part works.',
    missing: 'Does not explain the AI-assisted work. This is needed to show understanding.' },
  { id: 'functionality', label: 'Functionality', ask: 'Does it actually work?',
    re: /\b(works|working|runs|played|playable|no errors|loads|it does)\b/i, min: 6,
    pass: 'States that the game runs and describes what works.',
    work: 'Unclear whether everything works. Describe what you checked.',
    missing: 'No evidence that the game works.' },
  { id: 'quality', label: 'Quality', ask: 'Have you tested it on different devices and situations?',
    re: /\b(tested|test|phone|tablet|laptop|chromebook|browser|friend|sister|brother|mum|dad|family|edge case|tried)\b/i, min: 10,
    pass: 'Describes testing on devices or with other people.',
    work: 'Some testing mentioned. Try another device or another player.',
    missing: 'No testing described yet.' },
  { id: 'improvement', label: 'Improvement', ask: 'Did you make it better after testing or feedback?',
    re: /\b(changed|fixed|improved|added|made it|after|feedback|said|because|so i|now)\b/i, min: 10,
    pass: 'Describes a specific improvement made after testing or feedback.',
    work: 'Mentions improving it. Say what changed and why.',
    missing: 'No improvement described yet.' },
];

function creatorsCheck(input) {
  const out = base('creators-check');
  const criteria = CC.map((c) => {
    const t = (input[c.id] || '').trim();
    const words = t ? t.split(/\s+/).length : 0;
    const hit = c.re.test(t);
    let status = 'missing';
    if (words >= c.min && hit) status = 'pass';
    else if (words >= 4) status = 'work';
    return {
      id: c.id, label: c.label, question: c.ask, status,
      confidence: words < 6 ? 'low' : words < c.min ? 'medium' : 'high',
      evidence: hit ? [quote(t, c.re)] : [],
      justification: `${c[status]} (${words} words${hit ? ', relevant detail found' : ''}.)`,
    };
  });
  const all = Object.values(input).join(' ');
  const pii = piiFindings(all);
  const extra = pii.length ? [`Possible personal information found (${pii.join(', ')}).`] : [];
  const res = finish(out, criteria, extra);
  res.badgeEligible = res.result === 'ready' && criteria.every((c) => c.status !== 'missing');
  res.nextStep = res.badgeEligible
    ? 'Great work. A parent or teacher can confirm this, and the creator badge can be awarded.'
    : `Next: work on ${criteria.filter((c) => c.status !== 'pass').map((c) => c.label).join(', ')}.`;
  return res;
}

module.exports = { checkPrompt, creatorsCheck, piiFindings, base, finish, VERSION };
