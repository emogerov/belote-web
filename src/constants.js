export const SUITS = ['clubs', 'diamonds', 'hearts', 'spades'];

export const SUIT_SYMBOLS = {
  clubs: '♣',
  diamonds: '♦',
  hearts: '♥',
  spades: '♠',
};

export const SUIT_NAMES_BG = {
  clubs: 'Спатия',
  diamonds: 'Каро',
  hearts: 'Купа',
  spades: 'Пика',
};

export const SUIT_COLORS = {
  clubs: 'black',
  diamonds: 'red',
  hearts: 'red',
  spades: 'black',
};

export const RANKS = ['7', '8', '9', '10', 'J', 'Q', 'K', 'A'];

export const RANK_DISPLAY = {
  '7': '7',
  '8': '8',
  '9': '9',
  '10': '10',
  'J': 'J',
  'Q': 'Q',
  'K': 'K',
  'A': 'A',
};

// Low to high strength
export const TRUMP_ORDER = ['7', '8', 'Q', 'K', '10', 'A', '9', 'J'];
export const NON_TRUMP_ORDER = ['7', '8', '9', 'J', 'Q', 'K', '10', 'A'];
export const NATURAL_ORDER = ['7', '8', '9', '10', 'J', 'Q', 'K', 'A'];

export const TRUMP_POINTS = {
  '7': 0,
  '8': 0,
  'Q': 3,
  'K': 4,
  '10': 10,
  'A': 11,
  '9': 14,
  'J': 20,
};

export const NON_TRUMP_POINTS = {
  '7': 0,
  '8': 0,
  '9': 0,
  'J': 2,
  'Q': 3,
  'K': 4,
  '10': 10,
  'A': 11,
};

export const CONTRACTS = [
  'clubs',
  'diamonds',
  'hearts',
  'spades',
  'no_trump',
  'all_trump',
];

export const CONTRACT_ORDER = {
  clubs: 1,
  diamonds: 2,
  hearts: 3,
  spades: 4,
  no_trump: 5,
  all_trump: 6,
};

export const CONTRACT_LABELS_BG = {
  clubs: '♣ Спатия',
  diamonds: '♦ Каро',
  hearts: '♥ Купа',
  spades: '♠ Пика',
  no_trump: 'Без коз',
  all_trump: 'Всичко коз',
};

export const CONTRACT_SHORT_BG = {
  clubs: '♣',
  diamonds: '♦',
  hearts: '♥',
  spades: '♠',
  no_trump: 'БК',
  all_trump: 'ВК',
};

export const SEAT_NAMES_BG = ['Юг', 'Изток', 'Север', 'Запад'];

export const DEFAULT_BOT_NAMES = ['Гошо', 'Мими', 'Пешо', 'Елена'];

export const KARE_POINTS = {
  J: 200,
  '9': 150,
  A: 100,
  '10': 100,
  K: 100,
  Q: 100,
};

export const KARE_STRENGTH = {
  Q: 1,
  K: 2,
  '10': 3,
  A: 4,
  '9': 5,
  J: 6,
};

export const TARGET_SCORE = 151;

export const DRINKS = [
  { id: 'beer', name: 'Бира', icon: '🍺', color: '#f59e0b', foam: '#fffbeb', strength: 1 },
  { id: 'rakia', name: 'Ракия', icon: '🥃', color: '#fde68a', foam: null, strength: 1.35 },
  { id: 'wine', name: 'Вино', icon: '🍷', color: '#991b1b', foam: null, strength: 1.1 },
  { id: 'whiskey', name: 'Уиски', icon: '🥃', color: '#b45309', foam: null, strength: 1.3 },
  { id: 'cocktail', name: 'Коктейл', icon: '🍹', color: '#f43f5e', foam: '#ffe4e6', strength: 1.15 },
];

