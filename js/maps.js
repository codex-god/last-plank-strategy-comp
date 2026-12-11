// Three villages. Digits are ground height (1 low meadow .. 5 ridge),
// ~ is the river channel, ^ is the hill where families are safe.
// houses: [column, row, family, people]
(function (root) {
  'use strict';
  root.MAPS = [
    {
      name: 'Mill Bend',
      blurb: 'A first flood. One river, one hill, eight families waiting.',
      grid: [
        '433221~~~11^^^',
        '43321~~~111^^^',
        '43321~~~222^^^',
        '43221~~~223^^^',
        '43321~~~222^^^',
        '4332~~~11122^^',
        '4321~~~111112^',
        '4321~~~111112^',
        '4432~~~111123^',
        '4443~~~111223^',
      ],
      houses: [
        [1, 0, 'Miller', 3],
        [3, 0, 'Cooper', 3],
        [4, 1, 'Abbot', 2],
        [3, 3, 'Thatcher', 4],
        [4, 4, 'Fisher', 2],
        [2, 6, 'Weaver', 3],
        [3, 7, 'Baker', 2],
        [2, 8, 'Hale', 3],
      ],
      crest: [6, 18, 28, 38, 46, 40, 30],  // a gentle first night: only the Abbots are in danger
      // the shadow reeve's week (beam search, width 6, planks that change
      // nothing dropped), and the best result found so far
      shadow: [[1, 'levee', 'E4'], [2, 'raft', 'D8'], [3, 'levee', 'D7']],
      best: 18,
      // high water: every crest +20%, with its own shadow and best week
      hard: { shadow: [[1, 'raft', 'E2'], [2, 'raft', 'D1'], [3, 'raft', 'D4'], [4, 'raft', 'C7']], best: 14 },
    },
    {
      name: 'Twin Fords',
      blurb: 'An island village between two channels, and a far bank behind it.',
      grid: [
        '^^32~~~122~~11',
        '^^31~~~122~~21',
        '^^21~~~121~~11',
        '^^32~~~221~~12',
        '^^33~~~122~~11',
        '^^21~~~112~~11',
        '^^21~~~221~~21',
        '^^32~~~121~~11',
        '^^31~~~122~~12',
        '^^21~~~111~~12',
      ],
      houses: [
        [8, 1, 'Ashford', 3],
        [8, 3, 'Bell', 4],
        [9, 5, 'Carver', 3],
        [7, 6, 'Dunn', 4],
        [9, 8, 'Elm', 3],
        [12, 1, 'Fenn', 2],
        [13, 6, 'Gray', 3],
        [13, 9, 'Hollis', 3],
      ],
      crest: [10, 20, 30, 40, 48, 42, 32],
      shadow: [[1, 'raft', 'M2'], [2, 'raft', 'N7'], [4, 'raft', 'J6'], [5, 'raft', 'H7']],
      best: 20,
      hard: { shadow: [[1, 'levee', 'J4'], [3, 'raft', 'J6'], [4, 'levee', 'H2']], best: 16,
        bestWeek: [[1, 'levee', 'J4'], [2, 'raft', 'J6'], [3, 'raft', 'J9'], [4, 'raft', 'H7'], [5, 'levee', 'H2']] },
      bestWeek: [[1, 'raft', 'N7'], [2, 'raft', 'H7'], [3, 'raft', 'J9'], [4, 'raft', 'M2'], [5, 'raft', 'J6']],
    },
    {
      name: 'Drowned Market',
      blurb: 'The market sits in a bowl. The far bank waits for planks too.',
      grid: [
        '3322~~~221~~^^',
        '3221~~~211~~^^',
        '3211~~~211~~^^',
        '3221~~~111~~^^',
        '3321~~~211~~^^',
        '4321~~~221~~^^',
        '4321~~~211~~^^',
        '4322~~~111~~^^',
        '4332~~~211~~^^',
        '4433~~~~~~~~^^',
      ],
      houses: [
        [1, 1, 'Gale', 3],
        [2, 3, 'Hart', 4],
        [1, 6, 'Ives', 3],
        [2, 8, 'Jory', 4],
        [8, 2, 'Kemp', 3],
        [9, 4, 'Lark', 4],
        [8, 7, 'Moss', 3],
      ],
      crest: [10, 20, 30, 40, 50, 44, 34],
      shadow: [[1, 'bridge', 'K6'], [2, 'bridge', 'L6'], [3, 'raft', 'B2'], [4, 'raft', 'C4'], [5, 'raft', 'C9']],
      best: 15,
      hard: { shadow: [[1, 'bridge', 'K7'], [2, 'bridge', 'L7'], [3, 'raft', 'B2'], [4, 'raft', 'C4'], [5, 'raft', 'B7']], best: 12 },
    },
  ];
})(typeof window !== 'undefined' ? window : globalThis);
