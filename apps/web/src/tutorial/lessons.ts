/**
 * The seven lessons (P63, P64; PRD 5.6), for complete beginners. The coach box takes about three
 * short lines on a 320px screen. Every number, card and winner named in a text is what the table
 * shows at that step: change a script and its words together (`lessons.test.ts` checks them).
 */
import type { Lesson, LessonHand, Step } from './types';

const AVA = { id: 'ava', name: 'Ava' };
const BEN = { id: 'ben', name: 'Ben' };
const CLEO = { id: 'cleo', name: 'Cleo' };

const read = (text: string, highlight?: Step['highlight'], deal?: LessonHand): Step => ({
  type: 'read',
  text,
  ...(highlight && { highlight }),
  ...(deal && { deal }),
});

const goal: Lesson = {
  id: 'goal',
  title: 'Goal and chips',
  summary: 'What you play for, and one way to win.',
  steps: [
    read('In poker you play for chips. The goal: win them from the other players.', 'stack', {
      players: [AVA, BEN],
      button: 0,
      hole: { you: ['As', 'Ks'] },
      moves: { ava: [{ type: 'fold' }], ben: [{ type: 'fold' }] },
    }),
    read('Your stack is your chips: 1,000. Each seat shows what that player has left.', [
      'stack',
      { seat: 'ava' },
      { seat: 'ben' },
    ]),
    read('Bets go into the pot. It holds 15: Ava put in 5 and Ben 10 to start.', 'pot'),
    {
      type: 'act',
      text: 'One way to win: the others give up. Tap Raise, then Raise to 20.',
      highlight: ['bet_raise', 'confirm'],
      expect: { type: 'raise', amount: 20 },
      hint: 'Tap Raise to put in more than Ben did.',
      amountHint: 'Set it back to 20, the smallest raise.',
    },
    {
      type: 'watch',
      text: 'Ava and Ben may call your 20, raise, or give up, which is folding.',
      highlight: [{ seat: 'ava' }, { seat: 'ben' }],
    },
    read('Both folded, so the pot is yours. Your stack is now 1,015.', ['result', 'stack']),
    read('You gained 15: Ava’s 5 and Ben’s 10. The 25 won includes 10 of your own.', 'result'),
    read('The other way to win: have the best cards at the end of a hand.', 'hole_cards'),
  ],
};

const seats: Lesson = {
  id: 'seats',
  title: 'Seats and blinds',
  summary: 'Who sits where, and who must put chips in.',
  steps: [
    read(
      'You sit at the bottom. Turns go clockwise: you, Ava, Ben, Cleo.',
      { seat: 'you' },
      { players: [AVA, BEN, CLEO], button: 1 },
    ),
    read('D is the dealer button, now at Ava. The order of play counts from it.', 'dealer'),
    read('Next after the button, Ben must put in 5. This is the small blind.', 'small_blind'),
    read('Next, Cleo must put in 10: the big blind. The pot starts at 15.', ['big_blind', 'pot']),
    read('Blinds go in before cards are seen. Pre-flop, turns start after Cleo: you.', {
      seat: 'you',
    }),
    read('After the flop, the first player still in, clockwise from D, starts: Ben.', [
      'dealer',
      { seat: 'ben' },
    ]),
    read('Here is the next hand. The button has moved one seat clockwise, to Ben.', 'dealer', {
      players: [AVA, BEN, CLEO],
      button: 2,
    }),
    read('The blinds moved too: Cleo puts in 5 and you 10. Everyone takes a turn.', [
      'small_blind',
      'big_blind',
      'stack',
    ]),
    read(
      'Just two players? The dealer puts in the small blind: here, you.',
      ['dealer', 'small_blind'],
      {
        players: [AVA],
        button: 0,
      },
    ),
  ],
};

const rounds: Lesson = {
  id: 'rounds',
  title: 'Cards and rounds',
  summary: 'Hole cards, then pre-flop, flop, turn and river.',
  steps: [
    read('These two are your hole cards. Only you can see them.', 'hole_cards', {
      players: [AVA],
      button: 0,
      hole: { you: ['Ah', 'Qd'], ava: ['9d', '8h'] },
      board: ['Qs', '7h', '2d', '8c', '3c'],
      moves: { ava: [{ type: 'check' }, { type: 'check' }, { type: 'check' }, { type: 'check' }] },
    }),
    read('A hand has up to four betting rounds. First: pre-flop, no shared cards.', 'board'),
    {
      type: 'act',
      text: 'Two players: the dealer, you, starts. Ava put in 10, you 5: tap Call.',
      highlight: ['check_call', 'to_call'],
      expect: { type: 'call' },
      hint: 'Tap Call: 5 more matches Ava’s 10.',
    },
    {
      type: 'watch',
      moves: 1,
      text: 'Ava checks (adds nothing). Then comes the flop: three shared cards.',
      highlight: 'board',
    },
    {
      type: 'act',
      text: 'With two, the dealer goes last after the flop. Ava checks; you check too.',
      highlight: ['board', 'check_call'],
      expect: { type: 'check' },
      hint: 'Nobody has bet, so tap Check. It is free.',
    },
    {
      type: 'act',
      text: 'The turn is a 4th shared card. Round three: tap Check after Ava.',
      highlight: ['board', 'check_call'],
      expect: { type: 'check' },
      hint: 'Tap Check to see the last card.',
    },
    {
      type: 'act',
      text: 'The river is the 5th and last shared card. Final round: tap Check.',
      highlight: ['board', 'check_call'],
      expect: { type: 'check' },
      hint: 'Tap Check to finish the hand.',
    },
    read('Your Q♦ and the Q♠ on the table make a pair. You win the pot of 20.', [
      'result',
      'hole_cards',
      'board',
    ]),
    read('Your hand is the best 5 of 7 cards: your 2 and the 5 shared.', ['hole_cards', 'board']),
  ],
};

const moves: Lesson = {
  id: 'moves',
  title: 'Your moves',
  summary: 'Fold, check, call, bet, raise and all-in.',
  steps: [
    {
      type: 'act',
      deal: {
        players: [AVA],
        button: 1,
        hole: { you: ['7c', '2d'], ava: ['As', 'Ks'] },
        moves: { ava: [{ type: 'raise', amount: 40 }] },
      },
      text: 'Fold means give up the hand. Ava raises and 7-2 is weak: tap Fold.',
      highlight: ['hole_cards', 'fold'],
      expect: { type: 'fold' },
      hint: 'This hand is very weak. Tap Fold.',
    },
    read('After folding you pay no more. You lose only the 10 you had put in.', [
      'stack',
      'result',
    ]),
    {
      type: 'act',
      deal: {
        players: [AVA],
        button: 1,
        hole: { you: ['Kh', 'Qh'], ava: ['Jd', 'Td'] },
        board: ['Ks', '8d', '3c', '5h', '2s'],
        moves: {
          ava: [
            { type: 'raise', amount: 20 },
            { type: 'check' },
            { type: 'call' },
            { type: 'bet', amount: 20 },
            { type: 'fold' },
          ],
        },
      },
      text: 'Call means match the bet. Ava raises to 20, you have 10 in: tap Call.',
      highlight: ['check_call', 'to_call'],
      expect: { type: 'call' },
      hint: 'Tap Call: 10 more matches Ava’s 20.',
    },
    {
      type: 'act',
      text: 'Check means stay in without betting. You go first now: tap Check.',
      highlight: 'check_call',
      expect: { type: 'check' },
      hint: 'Nobody has bet. Tap Check.',
    },
    {
      type: 'watch',
      moves: 1,
      text: 'Ava checks too, so the turn card comes at no cost.',
      highlight: 'board',
    },
    {
      type: 'act',
      text: 'Bet means put chips in first. You have a pair of Kings: tap Bet, then Bet 10.',
      highlight: ['bet_raise', 'confirm'],
      expect: { type: 'bet', amount: 10 },
      hint: 'Tap Bet to put chips in first.',
      amountHint: 'Set it back to 10, the smallest bet.',
    },
    {
      type: 'watch',
      moves: 1,
      text: 'Ava calls your 10. Then the river, the last card, is dealt.',
      highlight: 'board',
    },
    {
      type: 'act',
      text: 'This time tap Check, and see what Ava does.',
      highlight: 'check_call',
      expect: { type: 'check' },
      hint: 'Tap Check for now.',
    },
    {
      type: 'act',
      text: 'Ava bets 20. Raise means bet more: tap Raise, then Raise to 40.',
      highlight: ['bet_raise', 'confirm'],
      expect: { type: 'raise', amount: 40 },
      hint: 'Tap Raise to make the bet bigger.',
      amountHint: 'Set it back to 40, the smallest raise.',
    },
    {
      type: 'watch',
      text: 'Ava’s choice: put in 20 more, raise again, or fold.',
      highlight: { seat: 'ava' },
    },
    read('Ava folded, so you win the pot of 100. Some of those chips were yours.', 'result'),
    {
      type: 'act',
      deal: {
        players: [AVA],
        button: 0,
        yourStack: 200,
        hole: { you: ['As', 'Ah'], ava: ['9c', '4d'] },
        moves: { ava: [{ type: 'fold' }] },
      },
      text: 'All-in means bet every chip. Tap Raise, then All-in, then All-in to 200.',
      highlight: ['bet_raise', 'confirm'],
      expect: { type: 'all_in' },
      hint: 'Tap Raise, pick All-in, then All-in to 200.',
    },
    {
      type: 'watch',
      text: 'You can never lose more than your stack. Watch what Ava does.',
      highlight: { seat: 'ava' },
    },
    read('Your moves: fold, check, call, bet, raise and all-in.', 'result'),
  ],
};

const ranks: Lesson = {
  id: 'ranks',
  title: 'Hand rankings',
  summary: 'Which hand beats which, and where to look it up.',
  steps: [
    read('A poker hand is five cards. Ten ranks say which hand beats which.', 'hole_cards', {
      players: [AVA],
      button: 0,
      hole: { you: ['9s', '9d'], ava: ['Ac', 'Qc'] },
      board: ['9h', 'Kc', '4s', '4d', '2h'],
      moves: { ava: [{ type: 'check' }, { type: 'check' }] },
    }),
    {
      type: 'open_ranks',
      text: 'Tap Ranks: best is on top, and your pair of 9s is marked. Then close it.',
      highlight: 'ranks',
    },
    {
      type: 'act',
      text: 'Tap Call to see the flop.',
      highlight: 'check_call',
      expect: { type: 'call' },
      hint: 'Tap Call: 5 more.',
    },
    {
      type: 'watch',
      moves: 1,
      text: 'Ava checks and the flop is dealt. Look for another 9.',
      highlight: 'board',
    },
    {
      type: 'open_ranks',
      text: 'A third 9! Open Ranks to see three of a kind marked, then close it.',
      highlight: 'ranks',
    },
    read('Same rank? Higher cards win: a pair of Aces beats a pair of Kings.'),
    read('Same pair? The higher side card, the kicker, wins. No suit beats another.'),
    {
      type: 'act',
      text: 'Ava checks. Tap Check to see the turn card.',
      highlight: 'check_call',
      expect: { type: 'check' },
      hint: 'Nobody has bet. Tap Check.',
    },
    {
      type: 'open_ranks',
      text: 'Now there are two 4s on the table. Open Ranks, then close it.',
      highlight: ['board', 'ranks'],
    },
    read('Full house: three 9s and two 4s. Only three ranks are higher.', ['hole_cards', 'board']),
  ],
};

const showdown: Lesson = {
  id: 'showdown',
  title: 'Showdown and pots',
  summary: 'Who wins, split pots and side pots.',
  steps: [
    read(
      'Showdown: if two or more players are left at the end, the best hand wins.',
      'hole_cards',
      {
        players: [AVA],
        button: 1,
        stack: 200,
        hole: { you: ['Ac', '3d'], ava: ['Ad', '4s'] },
        board: ['Kh', 'Qs', 'Jc', 'Td', '2h'],
        moves: { ava: [{ type: 'all_in' }] },
      },
    ),
    {
      type: 'act',
      text: 'Ava goes all-in for 200. Tap Call all-in to see who wins.',
      highlight: 'check_call',
      expect: { type: 'call' },
      hint: 'Tap Call all-in to see the showdown.',
    },
    read('A tie! You both have an Ace-high straight, so the 400 splits: 200 each.', [
      'result',
      'board',
    ]),
    read(
      'New hand. Ava started with 100 chips, Ben with 300 and you with 500.',
      [{ seat: 'ava' }, { seat: 'ben' }, 'stack'],
      {
        players: [
          { ...AVA, stack: 100 },
          { ...BEN, stack: 300 },
        ],
        yourStack: 500,
        button: 1,
        hole: { you: ['Kh', 'Kd'], ava: ['Ah', 'Ad'], ben: ['Qh', 'Qd'] },
        board: ['Js', '8c', '6d', '4s', '2h'],
        moves: { ava: [{ type: 'all_in' }], ben: [{ type: 'all_in' }] },
      },
    ),
    {
      type: 'act',
      text: 'Ava goes all-in for 100, then Ben for 300. Tap Call to match 300.',
      highlight: 'check_call',
      expect: { type: 'call' },
      hint: 'Tap Call to stay in with your Kings.',
    },
    read('Main pot 300: 100 from each of you. Ava’s Aces are best and win it.', 'result'),
    read('Side pot 400: 200 more from Ben and from you. Your Kings beat Queens.', 'result'),
    read('Ava could not win the side pot, because she never paid into it.', 'result'),
  ],
};

const fullHand: Lesson = {
  id: 'full-hand',
  title: 'A full hand',
  summary: 'Play one from start to finish, with prompts.',
  steps: [
    read('Play a whole hand. You are the dealer; Ava puts in 5 and Ben 10.', 'hole_cards', {
      players: [AVA, BEN],
      button: 0,
      hole: { you: ['As', 'Js'], ava: ['8c', '4d'], ben: ['Ac', 'Td'] },
      board: ['Ah', '7c', '2d', 'Jd', '3c'],
      moves: {
        ava: [{ type: 'fold' }],
        ben: [
          { type: 'call' },
          { type: 'check' },
          { type: 'call' },
          { type: 'bet', amount: 30 },
          { type: 'check' },
          { type: 'call' },
        ],
      },
    }),
    {
      type: 'act',
      text: 'Pre-flop. Ace and Jack is strong: tap Raise, then Raise to 20.',
      highlight: ['hole_cards', 'bet_raise', 'confirm'],
      expect: { type: 'raise', amount: 20 },
      hint: 'Tap Raise to bet your strong cards.',
      amountHint: 'Set it back to 20, the smallest raise.',
    },
    {
      type: 'watch',
      moves: 2,
      text: 'Ava folds and Ben calls. Then the flop is dealt.',
      highlight: 'board',
    },
    {
      type: 'act',
      text: 'You paired your Ace. After Ben checks: tap Bet, then ½, then Bet 23.',
      highlight: ['bet_raise', 'confirm'],
      expect: { type: 'bet', amount: 23 },
      hint: 'Your pair of Aces is good. Tap Bet.',
      amountHint: 'Tap ½ (half the pot) to make it 23.',
    },
    {
      type: 'watch',
      moves: 1,
      text: 'Ben calls your 23. Then comes the turn.',
      highlight: ['board', 'pot'],
    },
    {
      type: 'act',
      text: 'The J♦ gives you two pair! Ben bets 30: tap Call.',
      highlight: ['hole_cards', 'board', 'check_call'],
      expect: { type: 'call' },
      hint: 'Keep it simple here: tap Call.',
    },
    {
      type: 'act',
      text: 'River. After Ben checks: tap Bet, then ½, then Bet 76.',
      highlight: ['bet_raise', 'confirm'],
      expect: { type: 'bet', amount: 76 },
      hint: 'Your two pair is strong. Tap Bet.',
      amountHint: 'Tap ½ (half the pot) to make it 76.',
    },
    { type: 'watch', moves: 1, text: 'Ben’s choice: call your 76, raise, or fold.' },
    read('Ben called. Your two pair, Aces and Jacks, wins the pot of 303.', [
      'result',
      'hole_cards',
      'board',
    ]),
    read('Your stack went from 1,000 to 1,154. Now try Practice!', 'stack'),
  ],
};

export const LESSONS: readonly Lesson[] = [goal, seats, rounds, moves, ranks, showdown, fullHand];
