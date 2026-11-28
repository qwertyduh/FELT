/** The lessons, in order. P63 and P64 replace the sample with lessons 1 to 7. */
import type { Lesson } from './types';

export const LESSONS: readonly Lesson[] = [
  {
    id: 'sample',
    title: 'A first hand',
    summary: 'Call, see the flop, check.',
    steps: [
      {
        type: 'read',
        deal: {
          players: [{ id: 'ava', name: 'Ava' }],
          button: 0,
          hole: { you: ['Ah', 'Kd'], ava: ['9c', '8c'] },
          board: ['Ks', '7h', '2d', '4s', '3h'],
          moves: { ava: [{ type: 'check' }, { type: 'check' }] },
        },
        text: 'D marks the dealer. Blinds are forced bets: you put in 5, Ava 10.',
        highlight: ['dealer', 'small_blind', 'big_blind'],
      },
      {
        type: 'act',
        text: 'These are your cards. Tap Call to match the 10.',
        highlight: ['hole_cards', 'check_call'],
        expect: { type: 'call' },
        hint: 'Not yet. Tap Call: 5 more keeps you in.',
      },
      {
        type: 'watch',
        text: 'Ava checks and three shared cards, the flop, are dealt.',
        highlight: 'board',
      },
      {
        type: 'act',
        text: 'Nobody has bet on the flop. Tap Check to stay in for free.',
        highlight: 'check_call',
        expect: { type: 'check' },
        hint: 'Checking is free here. Tap Check.',
      },
      {
        type: 'open_ranks',
        text: 'Tap Ranks to see which hand you have.',
        highlight: 'ranks',
      },
      {
        type: 'read',
        text: 'Your king and the king on the board make a pair. That is the lesson.',
        highlight: ['hole_cards', 'board'],
      },
    ],
  },
];
