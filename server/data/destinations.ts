/** Редакционная подборка направлений. Это контент Tripuxa, а не данные провайдеров: цен и рейтингов здесь нет. */
export type Text = { ru: string; en: string }
export type Tag = 'culture' | 'food' | 'nature' | 'sea' | 'active' | 'shopping'
export type Highlight = { name: Text; lat: number; lon: number; kind: 'sight' | 'nature' | 'food' }
export type Destination = {
  slug: string
  cityId: number
  name?: Text
  at?: [number, number]
  photo?: string
  tags: Tag[]
  /** Лучшие месяцы, 1–12 */
  months: number[]
  line: Text
  highlights: Highlight[]
}

const h = (ru: string, en: string, lat: number, lon: number, kind: Highlight['kind'] = 'sight'): Highlight => ({ name: { ru, en }, lat, lon, kind })

export const destinations: Destination[] = [
  {
    slug: 'istanbul', cityId: 153786, photo: 'istanbul', tags: ['culture', 'food', 'shopping'], months: [4, 5, 6, 9, 10],
    line: { ru: 'Мечети, базары и паромы между двумя частями света', en: 'Mosques, bazaars and ferries between two continents' },
    highlights: [
      h('Айя-София', 'Hagia Sophia', 41.0086, 28.9802), h('Дворец Топкапы', 'Topkapı Palace', 41.0115, 28.9833),
      h('Цистерна Базилика', 'Basilica Cistern', 41.0084, 28.9779), h('Гранд-базар', 'Grand Bazaar', 41.0107, 28.9681),
      h('Мечеть Сулеймание', 'Süleymaniye Mosque', 41.0162, 28.964), h('Галатская башня', 'Galata Tower', 41.0256, 28.9742),
      h('Дворец Долмабахче', 'Dolmabahçe Palace', 41.0392, 29.0005), h('Квартал Балат', 'Balat', 41.031, 28.9483),
      h('Египетский базар', 'Spice Bazaar', 41.0165, 28.9706, 'food'),
    ],
  },
  {
    slug: 'tokyo', cityId: 64500, photo: 'tokyo', tags: ['food', 'culture', 'shopping'], months: [3, 4, 5, 10, 11],
    line: { ru: 'Неон Сибуи, тихие храмы и лучшая еда в городе из кварталов', en: 'Shibuya neon, quiet shrines and food in every block' },
    highlights: [
      h('Храм Сэнсо-дзи', 'Sensō-ji', 35.7148, 139.7967), h('Перекрёсток Сибуя', 'Shibuya Crossing', 35.6595, 139.7005),
      h('Храм Мэйдзи', 'Meiji Shrine', 35.6764, 139.6993), h('Токийская башня', 'Tokyo Tower', 35.6586, 139.7454),
      h('Парк Уэно', 'Ueno Park', 35.7156, 139.7745, 'nature'), h('Парк Синдзюку-гёэн', 'Shinjuku Gyoen', 35.6852, 139.71, 'nature'),
      h('Рынок Цукидзи', 'Tsukiji Outer Market', 35.6655, 139.7707, 'food'), h('Сад Хамарикю', 'Hamarikyu Gardens', 35.6597, 139.7634, 'nature'),
    ],
  },
  {
    slug: 'phuket', cityId: 106650, photo: 'phuket', tags: ['sea', 'nature', 'active'], months: [12, 1, 2, 3],
    line: { ru: 'Пляжи Андаманского моря и лодки к скалам Пхангнга', en: 'Andaman beaches and boats to the Phang Nga cliffs' },
    highlights: [
      h('Старый город Пхукета', 'Phuket Old Town', 7.8847, 98.389), h('Большой Будда', 'Big Buddha', 7.8276, 98.3128),
      h('Храм Ват Чалонг', 'Wat Chalong', 7.8468, 98.3369), h('Мыс Промтеп', 'Promthep Cape', 7.7626, 98.3053, 'nature'),
      h('Пляж Ката Ной', 'Kata Noi Beach', 7.8087, 98.2986, 'nature'), h('Смотровая Карон', 'Karon Viewpoint', 7.7973, 98.3018, 'nature'),
      h('Пляж Най Харн', 'Nai Harn Beach', 7.7785, 98.3047, 'nature'), h('Водопад Банг Пэ', 'Bang Pae Waterfall', 8.041, 98.3934, 'nature'),
    ],
  },
  {
    slug: 'paris', cityId: 44856, photo: 'paris', tags: ['culture', 'food', 'shopping'], months: [4, 5, 6, 9, 10],
    line: { ru: 'Музеи, набережные Сены и завтраки на террасе', en: 'Museums, the Seine and breakfast on a terrace' },
    highlights: [
      h('Эйфелева башня', 'Eiffel Tower', 48.8584, 2.2945), h('Лувр', 'Louvre', 48.8606, 2.3376),
      h('Музей Орсе', 'Musée d’Orsay', 48.86, 2.3266), h('Сакре-Кёр', 'Sacré-Cœur', 48.8867, 2.3431),
      h('Нотр-Дам', 'Notre-Dame', 48.853, 2.3499), h('Сент-Шапель', 'Sainte-Chapelle', 48.8554, 2.345),
      h('Люксембургский сад', 'Luxembourg Gardens', 48.8462, 2.3372, 'nature'), h('Площадь Вогезов', 'Place des Vosges', 48.8556, 2.3655),
    ],
  },
  {
    slug: 'bali', cityId: 57046, name: { ru: 'Бали', en: 'Bali' }, photo: 'bali', tags: ['nature', 'sea', 'active'], months: [4, 5, 6, 7, 8, 9],
    line: { ru: 'Рисовые террасы, храмы у воды и сёрф на юге острова', en: 'Rice terraces, water temples and surf in the south' },
    highlights: [
      h('Рисовые террасы Тегаллаланг', 'Tegallalang Rice Terraces', -8.4312, 115.2793, 'nature'), h('Лес обезьян', 'Monkey Forest', -8.5188, 115.2585, 'nature'),
      h('Храм Тирта Эмпул', 'Tirta Empul', -8.4156, 115.3153), h('Водопад Тегенунган', 'Tegenungan Waterfall', -8.5754, 115.2888, 'nature'),
      h('Храм Улун Дану Братан', 'Ulun Danu Beratan', -8.2752, 115.1668), h('Тропа Чампухан', 'Campuhan Ridge Walk', -8.5036, 115.2545, 'nature'),
      h('Храм Улувату', 'Uluwatu Temple', -8.8291, 115.0849), h('Пляж Меласти', 'Melasti Beach', -8.848, 115.1625, 'nature'),
    ],
  },
  {
    slug: 'kyoto', cityId: 63890, photo: 'kyoto', tags: ['culture', 'food', 'nature'], months: [3, 4, 5, 10, 11],
    line: { ru: 'Тысяча храмов, бамбук Арасиямы и улочки Гиона', en: 'A thousand temples, Arashiyama bamboo and Gion lanes' },
    highlights: [
      h('Храм Киёмидзу-дэра', 'Kiyomizu-dera', 34.9949, 135.785), h('Квартал Гион', 'Gion', 35.0037, 135.7751),
      h('Фусими Инари', 'Fushimi Inari', 34.9671, 135.7727), h('Золотой павильон', 'Kinkaku-ji', 35.0394, 135.7292),
      h('Сад камней Рёан-дзи', 'Ryōan-ji', 35.0345, 135.7183), h('Бамбуковая роща Арасияма', 'Arashiyama Bamboo Grove', 35.017, 135.6716, 'nature'),
      h('Замок Нидзё', 'Nijō Castle', 35.0142, 135.7481), h('Рынок Нисики', 'Nishiki Market', 35.005, 135.7649, 'food'),
    ],
  },
  {
    slug: 'rome', cityId: 59582, photo: 'rome', tags: ['culture', 'food'], months: [3, 4, 5, 9, 10, 11],
    line: { ru: 'Античность под открытым небом и паста в Трастевере', en: 'Antiquity in the open air and pasta in Trastevere' },
    highlights: [
      h('Колизей', 'Colosseum', 41.8902, 12.4922), h('Римский форум', 'Roman Forum', 41.8925, 12.4853),
      h('Пантеон', 'Pantheon', 41.8986, 12.4769), h('Площадь Навона', 'Piazza Navona', 41.8992, 12.4731),
      h('Фонтан Треви', 'Trevi Fountain', 41.9009, 12.4833), h('Музеи Ватикана', 'Vatican Museums', 41.9065, 12.4536),
      h('Замок Святого Ангела', 'Castel Sant’Angelo', 41.9031, 12.4663), h('Галерея Боргезе', 'Galleria Borghese', 41.9142, 12.4921),
      h('Трастевере', 'Trastevere', 41.8897, 12.4695, 'food'),
    ],
  },
  {
    slug: 'dubai', cityId: 32, photo: 'dubai', tags: ['shopping', 'sea', 'active'], months: [11, 12, 1, 2, 3],
    line: { ru: 'Небоскрёбы, старые рынки у залива и пустыня рядом', en: 'Skyscrapers, old souks by the creek and the desert nearby' },
    highlights: [
      h('Бурдж-Халифа', 'Burj Khalifa', 25.1972, 55.2744), h('Дубай Молл', 'The Dubai Mall', 25.1985, 55.2796),
      h('Музей будущего', 'Museum of the Future', 25.2192, 55.282), h('Квартал Аль-Фахиди', 'Al Fahidi', 25.2636, 55.3003),
      h('Рынок специй', 'Spice Souk', 25.2676, 55.2969, 'food'), h('Дубай Марина', 'Dubai Marina', 25.0805, 55.1403),
      h('Кайт-Бич', 'Kite Beach', 25.1636, 55.2076, 'nature'), h('Дубайская рамка', 'Dubai Frame', 25.2355, 55.3003),
    ],
  },
  {
    slug: 'venice', cityId: 61822, photo: 'venice', tags: ['culture', 'food'], months: [4, 5, 6, 9, 10],
    line: { ru: 'Город без машин: каналы, мосты и острова лагуны', en: 'A city without cars: canals, bridges, lagoon islands' },
    highlights: [
      h('Мост Риальто', 'Rialto Bridge', 45.438, 12.3359), h('Собор Святого Марка', 'St Mark’s Basilica', 45.4345, 12.3397),
      h('Дворец дожей', 'Doge’s Palace', 45.4337, 12.3404), h('Галерея Академии', 'Gallerie dell’Accademia', 45.4311, 12.3283),
      h('Коллекция Пегги Гуггенхайм', 'Peggy Guggenheim Collection', 45.4308, 12.3315), h('Санта-Мария-делла-Салюте', 'Santa Maria della Salute', 45.4307, 12.3347),
      h('Остров Мурано', 'Murano', 45.458, 12.353), h('Остров Бурано', 'Burano', 45.4854, 12.4167),
    ],
  },
  {
    slug: 'braies', cityId: 0, name: { ru: 'Озеро Брайес', en: 'Lake Braies' }, at: [46.6943, 12.0854], photo: 'braies', tags: ['nature', 'active'], months: [6, 7, 8, 9],
    line: { ru: 'Доломиты: зеркальные озёра и тропы под скалами', en: 'The Dolomites: mirror lakes and trails under the peaks' },
    highlights: [
      h('Озеро Брайес', 'Lake Braies', 46.6943, 12.0854, 'nature'), h('Плато Прато-Пьяцца', 'Prato Piazza', 46.659, 12.184, 'nature'),
      h('Озеро Доббиако', 'Lake Dobbiaco', 46.706, 12.219, 'nature'), h('Сан-Кандидо', 'San Candido', 46.7325, 12.283),
      h('Три зубца Лаваредо', 'Tre Cime di Lavaredo', 46.6186, 12.3028, 'nature'), h('Озеро Мизурина', 'Lake Misurina', 46.582, 12.254, 'nature'),
    ],
  },
  {
    slug: 'cinque-terre', cityId: 0, name: { ru: 'Чинкве-Терре', en: 'Cinque Terre' }, at: [44.1077, 9.7277], photo: 'manarola', tags: ['sea', 'nature', 'food'], months: [4, 5, 6, 9, 10],
    line: { ru: 'Пять деревень на скалах, соединённых поездом и тропами', en: 'Five cliff villages linked by a train and footpaths' },
    highlights: [
      h('Манарола, смотровая', 'Manarola viewpoint', 44.1077, 9.7262, 'nature'), h('Гавань Риомаджоре', 'Riomaggiore harbour', 44.099, 9.7375),
      h('Корнилья', 'Corniglia', 44.1198, 9.7095), h('Замок Дориа, Вернацца', 'Doria Castle, Vernazza', 44.135, 9.6826),
      h('Пляж Монтероссо', 'Monterosso beach', 44.1458, 9.6522, 'nature'), h('Портовенере', 'Portovenere', 44.0486, 9.8349),
    ],
  },
  {
    slug: 'melchsee-frutt', cityId: 0, name: { ru: 'Мельхзее-Фрутт', en: 'Melchsee-Frutt' }, at: [46.7745, 8.268], photo: 'alps', tags: ['nature', 'active'], months: [6, 7, 8, 9, 12, 1, 2],
    line: { ru: 'Высокогорные озёра Швейцарии без толп', en: 'High alpine lakes in Switzerland, without the crowds' },
    highlights: [
      h('Озеро Мельхзее', 'Melchsee', 46.7745, 8.268, 'nature'), h('Озеро Танненсе', 'Tannensee', 46.78, 8.308, 'nature'),
      h('Озеро Энгстленсе', 'Engstlensee', 46.774, 8.356, 'nature'), h('Озеро Трюбзе', 'Trübsee', 46.793, 8.39, 'nature'), h('Гора Титлис', 'Titlis', 46.772, 8.4378, 'nature'),
    ],
  },
  ...([
    [32653, 'barcelona', ['culture', 'sea', 'food'], [4, 5, 6, 9, 10], 'Гауди, тапас и городской пляж', 'Gaudí, tapas and a city beach'],
    [89245, 'lisbon', ['food', 'culture', 'sea'], [3, 4, 5, 9, 10], 'Трамваи на холмах и океан в получасе', 'Hillside trams and the ocean half an hour away'],
    [52126, 'tbilisi', ['food', 'culture', 'nature'], [4, 5, 6, 9, 10], 'Серные бани, вино и горы на выходные', 'Sulphur baths, wine and mountains for a weekend'],
    [581, 'yerevan', ['food', 'culture', 'nature'], [4, 5, 9, 10], 'Город из розового туфа с видом на Арарат', 'A pink-stone city facing Ararat'],
    [129995, 'samarkand', ['culture', 'food'], [4, 5, 9, 10], 'Регистан и сердце Великого шёлкового пути', 'Registan and the heart of the Silk Road'],
    [106448, 'bangkok', ['food', 'culture', 'shopping'], [11, 12, 1, 2], 'Храмы, каналы и уличная еда', 'Temples, canals and street food'],
    [153922, 'antalya', ['sea', 'nature', 'active'], [5, 6, 9, 10], 'Тёплое море, водопады и античные театры', 'Warm sea, waterfalls and ancient theatres'],
    [67159, 'marrakesh', ['culture', 'shopping', 'food'], [3, 4, 5, 10, 11], 'Медина, риады и Атласские горы', 'The medina, riads and the Atlas mountains'],
    [52515, 'athens', ['culture', 'food', 'sea'], [4, 5, 6, 9, 10], 'Акрополь и паромы к островам', 'The Acropolis and ferries to the islands'],
    [22970, 'prague', ['culture', 'food'], [4, 5, 6, 9, 12], 'Готика, мосты и пивные', 'Gothic towers, bridges and beer halls'],
    [104057, 'singapore', ['food', 'shopping', 'nature'], [2, 3, 7, 8], 'Город-сад и хокер-центры', 'A garden city and its hawker centres'],
    [101074, 'saint-petersburg', ['culture', 'food'], [5, 6, 7, 8], 'Белые ночи, дворцы и каналы', 'White nights, palaces and canals'],
    [101429, 'sochi', ['sea', 'active', 'nature'], [5, 6, 9, 10], 'Море утром, горы днём', 'Sea in the morning, mountains by noon'],
    [98926, 'kazan', ['culture', 'food'], [5, 6, 7, 8, 9], 'Кремль, Старо-Татарская слобода и эчпочмак', 'The Kremlin, the Tatar quarter and echpochmak'],
  ] as [number, string, Tag[], number[], string, string][]).map(([cityId, slug, tags, months, ru, en]) => ({ slug, cityId, tags, months, line: { ru, en }, highlights: [] })),
]

/** Готовые маршруты: индексы — позиции в highlights. */
export type RouteTemplate = { id: string; slug: string; title: Text; days: number[][] }
export const routes: RouteTemplate[] = [
  { id: 'istanbul-5', slug: 'istanbul', title: { ru: 'Стамбул за пять дней', en: 'Istanbul in five days' }, days: [[0, 2, 1], [3, 4, 8], [5, 7], [6], []] },
  { id: 'dolomites-4', slug: 'braies', title: { ru: 'Озёра Доломитовых Альп', en: 'Lakes of the Dolomites' }, days: [[0], [1, 2], [4, 5], [3]] },
  { id: 'bali-7', slug: 'bali', title: { ru: 'Неделя на Бали', en: 'A week in Bali' }, days: [[1, 5], [0, 2], [3], [4], [], [6, 7], []] },
  { id: 'rome-3', slug: 'rome', title: { ru: 'Рим пешком', en: 'Rome on foot' }, days: [[0, 1], [2, 3, 4, 8], [5, 6, 7]] },
  { id: 'kyoto-4', slug: 'kyoto', title: { ru: 'Киото без спешки', en: 'Kyoto without rushing' }, days: [[0, 1], [2, 7], [3, 4, 6], [5]] },
  { id: 'paris-4', slug: 'paris', title: { ru: 'Париж: музеи и парки', en: 'Paris: museums and parks' }, days: [[0], [1, 2], [4, 5, 6], [3, 7]] },
]

/** Уровень цен страны: 1 — недорого, 2 — средне, 3 — дорого. Используется только для ориентировочной сметы. */
const TIERS: Record<1 | 3, string> = {
  1: 'AL AM AZ BA BD BG BO BY CN CO DZ EC EG ET GE GH GT HN ID IN IR JO KE KG KH KZ LA LB LK MA MD ME MG MK MM MN MX MY NG NI NP PE PH PK PY RO RS RU TH TJ TM TN TR TZ UA UG UZ VN ZA ZM ZW AR BR',
  3: 'AE AU BE BS CA CH DE DK FI FR GB HK IE IL IS JP LU MC MV NL NO NZ QA SE SG US AT SM VA LI',
}
export const tierOf = (cc: string): 1 | 2 | 3 => (TIERS[1].split(' ').includes(cc) ? 1 : TIERS[3].split(' ').includes(cc) ? 3 : 2)
/** Дневной бюджет на человека в USD без перелёта: экономно / комфортно / с размахом. */
export const DAILY_USD: Record<1 | 2 | 3, [number, number, number]> = { 1: [30, 70, 160], 2: [55, 120, 260], 3: [85, 190, 400] }
