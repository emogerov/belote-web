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
  { id: 'beer', name: 'Бира', strength: 1.0 },
  { id: 'wine', name: 'Вино', strength: 1.1 },
  { id: 'whiskey', name: 'Уиски', strength: 1.3 },
  { id: 'cocktail', name: 'Коктейл', strength: 1.15 },
];

export const SMOKES = [
  { id: 'none', name: 'Без', maxPuffs: 0, refillLabel: '' },
  { id: 'cigarette', name: 'Цигара', maxPuffs: 4, refillLabel: 'Запали' },
  { id: 'cigar', name: 'Пура', maxPuffs: 5, refillLabel: 'Запали' },
  { id: 'joint', name: 'Коз', maxPuffs: 4, refillLabel: 'Свий' },
];

export const BANTER_CATEGORIES = [
  {
    id: 'shout',
    title: 'Извикай',
    kind: 'shout',
    lines: [
      'Първо вътре не е вътре!',
      'Удрииии!',
      'Ейййй!',
      'Дееба..',
      'Наздраве!',
      'Дай му газ!',
    ],
  },
  {
    id: 'partner',
    title: 'Към съотборник',
    kind: 'praise',
    lines: [
      'А така веее!',
      'Машина си!',
      'К\'во игра бе?!',
      'Спиш ли ве?!',
    ],
  },
  {
    id: 'opponent',
    title: 'Към противника',
    kind: 'roast',
    lines: [
      'Отивате вътре!',
      'Върза им...',
      'Аматьори!',
      'Късметлии!',
      'По-бързо бе!',
    ],
  },
];

export const PARTNER_REPLIES_PRAISE = [
  'Мачкаме ги!',
  'Споко, държа ги!',
  'Няма лабаво!',
  'Наздраве, шефе!',
];

export const PARTNER_REPLIES_ROAST = [
  'Еее, тактика е бе!',
  'Обърках картата!',
  'Ти па що не даде?!',
  'Споко, ще ги бием!',
];

export const OPPONENT_REPLIES = [
  'Ще видим накрая!',
  'Не бързай да се радваш!',
  'Чакай да видиш сега!',
  'Споко, тефтерът ще покаже!',
];

export const AVATAR_OPTIONS = {
  genders: [
    { id: 'male', label: 'Мъж' },
    { id: 'female', label: 'Жена' },
  ],
  skins: [
    { id: 'light', color: '#f5d4b6', label: 'Светла' },
    { id: 'warm', color: '#e4b388', label: 'Топла' },
    { id: 'tan', color: '#c48a5b', label: 'Загар' },
    { id: 'deep', color: '#8a5534', label: 'Тъмна' },
  ],
  hairStyles: [
    { id: 'short', label: 'Къса' },
    { id: 'tousled', label: 'Разрошена' },
    { id: 'long', label: 'Дълга' },
    { id: 'ponytail', label: 'Опашка' },
    { id: 'curly', label: 'Къдрава' },
    { id: 'bald', label: 'Без' },
  ],
  hairColors: [
    { id: 'dark', color: '#1f1a17', label: 'Черна' },
    { id: 'brown', color: '#5c3a21', label: 'Кестенява' },
    { id: 'lightBrown', color: '#8b6844', label: 'Светлокестенява' },
    { id: 'blonde', color: '#d9b45b', label: 'Руса' },
    { id: 'ginger', color: '#b4532a', label: 'Рижава' },
    { id: 'gray', color: '#9ca3af', label: 'Сива' },
  ],
  facialHair: [
    { id: 'none', label: 'Без' },
    { id: 'mustache', label: 'Мустак' },
    { id: 'stubble', label: 'Набола' },
    { id: 'beard', label: 'Брада' },
  ],
  topStyles: [
    { id: 'hoodie', label: 'Суичър' },
    { id: 'tshirt', label: 'Тениска' },
    { id: 'sweater', label: 'Пуловер' },
  ],
  outfits: [
    { id: 'black', color: '#1b1d22', label: 'Черно' },
    { id: 'olive', color: '#3b4438', label: 'Масленозелено' },
    { id: 'teal', color: '#009680', label: 'Тюркоазено' },
    { id: 'navy', color: '#1e3a5f', label: 'Тъмносиньо' },
    { id: 'burgundy', color: '#6b1d2f', label: 'Бордо' },
    { id: 'mustard', color: '#ca8a04', label: 'Горчица' },
    { id: 'cream', color: '#e2dcd0', label: 'Кремаво' },
  ],
  accessories: [
    { id: 'none', label: 'Без' },
    { id: 'glasses', label: 'Очила' },
    { id: 'shades', label: 'Слънчеви' },
    { id: 'headShades', label: 'На чело' },
    { id: 'cap', label: 'Шапка' },
  ],
};

export const DEFAULT_USER_AVATAR = {
  gender: 'male',
  skin: 'light',
  hairStyle: 'short',
  hairColor: 'brown',
  facialHair: 'none',
  topStyle: 'hoodie',
  outfit: 'olive',
  accessory: 'none',
};

// Inspired by the cozy apartment players!
export const DEFAULT_BOT_AVATARS = [
  { gender: 'male', skin: 'light', hairStyle: 'short', hairColor: 'brown', facialHair: 'stubble', topStyle: 'sweater', outfit: 'olive', accessory: 'none' },
  { gender: 'female', skin: 'light', hairStyle: 'ponytail', hairColor: 'blonde', facialHair: 'none', topStyle: 'hoodie', outfit: 'black', accessory: 'none' },
  { gender: 'male', skin: 'warm', hairStyle: 'short', hairColor: 'dark', facialHair: 'stubble', topStyle: 'sweater', outfit: 'olive', accessory: 'none' },
  { gender: 'female', skin: 'warm', hairStyle: 'long', hairColor: 'brown', facialHair: 'none', topStyle: 'sweater', outfit: 'burgundy', accessory: 'glasses' },
];

// The 5th guy chilling on the yellow armchair with his phone (from the user's 5 photos!)
export const FIFTH_GUY_AVATAR = {
  gender: 'male',
  skin: 'light',
  hairStyle: 'tousled',
  hairColor: 'lightBrown',
  facialHair: 'mustache',
  topStyle: 'tshirt',
  outfit: 'teal',
  accessory: 'headShades',
};

export const FIFTH_GUY_REACTIONS = [
  'Еййй! К\'во ме целиш бе?!',
  'Ох! Кой хвърли чехъла?!',
  'Оставете ме бе, гледам клипче!',
  'Точно в главата, сериозно ли?!',
  'Играйте си белота, стига сте ме целили!',
  'Ало, ще ви хвърля телефона!',
];

// Distinct bot risk profiles (0.0 cautious -> 1.0 daring)
export const DEFAULT_BOT_RISK = [0.5, 0.72, 0.42, 0.85];

