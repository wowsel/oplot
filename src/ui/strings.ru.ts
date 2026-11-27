/** Texts of the interface, in Russian. Names of buildings, variants and units are in `src/content/strings.ru.ts`. The table in use is chosen in `strings.ts`; the English one, `strings.en.ts`, has the same keys. */
import type { Reject } from '../sim';

/** «Держит …»: how many enemies, as a word. */
/** «Дальше N клетки»: the cells after «дальше», for a whole number and for a part of one. */
const cellsFrom = (n: number): string => `${String(n).replace('.', ',')} ${Number.isInteger(n) && n !== 1 ? 'клеток' : 'клетки'}`;
/** Kinds of enemy in a row, as the game names them, in small letters. */
const named = (names: readonly string[] | undefined): string => Array.from(names ?? []).map((n) => String(n).toLowerCase()).join(', ');
/** What a soldier's hands do not hold, or alone hold: the kinds of enemy, by name. */
const holdLimits = (only: readonly string[] | undefined, never: readonly string[] | undefined): string =>
  (Array.isArray(only) && only.length > 0 ? ` Только они держат: ${named(only)}.` : '') + (Array.isArray(never) && never.length > 0 ? ` Не держат: ${named(never)}.` : '');
const HELD: Record<number, string> = { 1: 'одного', 2: 'двоих', 3: 'троих', 4: 'четверых', 5: 'пятерых', 6: 'шестерых' };

export const RU = {
  title: 'Оплот',
  day: (n: number, of: number): string => `День ${n} из ${of}`,
  night: (n: number, of: number): string => `Ночь ${n} из ${of}`,
  dayShort: (n: number, of: number): string => `День ${n}/${of}`,
  nightShort: (n: number, of: number): string => `Ночь ${n}/${of}`,
  enemiesShort: (n: number): string => `Враги: ${n}`,
  /** The waves of the night: which is next, and when. */
  surge: (n: number, of: number): string => `Волна ${n} из ${of}`,
  surgeShort: (n: number, of: number): string => `Волна ${n}/${of}`,
  surgeIn: (sec: number): string => `через ${sec} с`,
  surgeInShort: (sec: number): string => `${sec} с`,
  surgeLast: 'последняя',
  gold: 'Золото',
  castle: 'Замок',
  enemiesLeft: (n: number): string => `Врагов осталось: ${n}`,

  startNight: 'Начать ночь',
  startNightHint: 'удерживайте кнопку или Enter',
  ability: 'Натиск',
  abilityKey: 'Пробел',
  toKing: 'К королю',
  kingFallen: 'Король пал',
  kingBackIn: 'вернётся через',
  kingBackSec: 'с',
  /** Which fall of this night it is: each one keeps him away longer. */
  kingDownTillMorning: 'вернётся утром',
  /** What has just happened, in a line. */
  newsWall: (side: string | undefined): string => (side ? `Стена пала: ${side}` : 'Стена пала'),
  /** A squad wiped out, by the name of its house's variant. */
  newsSquadOf: (name: string): string => `Отряд пал: ${String(name).toLowerCase()}`,
  newsSquad: { infantry: 'Отряд пехоты пал', archers: 'Отряд лучников пал', mages: 'Маги пали', clerics: 'Клирики пали' } as Record<string, string>,
  newsLost: {
    mill: 'Мельница разрушена: утром без её дохода', mine: 'Рудник разрушен: утром без его дохода', tower: 'Башня разрушена',
    infantry: 'Казарма пехоты разрушена', archers: 'Казарма лучников разрушена',
    mages: 'Обитель магов разрушена', clerics: 'Обитель клириков разрушена',
  } as Record<string, string>,

  startNightHintTouch: 'удерживайте',
  /** The keys of a night; the ability is named as its button names it. */
  hintNight: (ability: string): string => `WASD или стрелки — король · Пробел — «${ability}» · Tab — вся карта · Alt — сведения · 1–9 — отряды · F — ускорить · Esc — пауза`,
  hintDayKeys: 'WASD или стрелки — король · колесо и перетаскивание — камера · Tab — вся карта · Alt — сведения · 1–9 — отряды · Esc — пауза',

  all: 'Все',
  squadHold: 'стоит',
  squadFollow: 'за королём',
  squadFight: 'в бою',
  squadDown: 'пал',
  squadHint: 'Отряд выбран: нажмите на землю — встать там, на короля — идти за ним, на свою казарму — вернуться.',
  squadHintTouch: 'Отряд выбран: земля — встать, король — за ним, казарма — домой.',
  orderFollow: 'Отряд идёт за королём',
  orderHome: 'Отряд возвращается к казарме',

  scout: 'Разведка',
  /** What may stand on an empty spot, in a word: written under its badge on the field. */
  spotNames: { tower: 'Башня', archers: 'Стрелки', infantry: 'Пехота', mill: 'Мельница', mine: 'Рудник', wall: 'Стена', 'infantry+archers': 'Казарма', 'archers+infantry': 'Казарма' } as Record<string, string>,
  /** An empty spot that takes either house of soldiers. */
  barracksSpot: 'Казарма',
  newEnemy: (name: string): string => `Новый враг — ${String(name).toLowerCase()}.`,
  /** A boss met for the first time, on the night's banner: one short line. */
  bannerWarn: {
    brute: 'Идёт громила: бейте его пробивным уроном и не стойте под замахом всем отрядом',
    chief: 'Идёт вожак: очень живуч и бьёт по площади — не стойте вокруг него толпой',
  } as Record<string, string>,
  hudPerks: 'Перки этой битвы',
  /** What a squad is for, as a tag of one or two words. */
  roles: {
    shield: 'прикрывают здания', hounds: 'останавливают гончих', charge: 'рывок и оглушение', leap: 'прыжок и яд',
    pierce: 'пробивают броню', shoot: 'стреляют', armor: 'в броне', fast: 'быстрые',
    heal: 'лечат', bless: 'благословляют', chain: 'молния по толпе', fireball: 'огненный шар по одиночке', sheep: 'превращают в овец',
    frenzy: 'ярость в бою', drawn: 'враги бьют их',
  } as Record<string, string>,
  /** The same, as a line of «Как играть»: what the role means in a fight. */
  roleLines: {
    shield: 'враги рядом бьют их, а не постройки и не стрелков — ставьте их перед зданиями',
    hounds: 'их удар замедляет гончих и разворачивает их на себя; по гончим бьют сильнее',
    charge: 'сами бросаются на врага, который ещё не дошёл, и на миг оглушают его',
    leap: 'не стреляют, а прыгают к самому крепкому врагу и отравляют его',
    heal: 'не сражаются: лечат самого раненого из наших бойцов и короля рядом',
    bless: 'бойцы рядом с ними пробивают тяжёлую броню',
    chain: 'когда врагов рядом четверо и больше, молния бьёт ближнего и перескакивает дальше, на пятерых',
    fireball: 'когда врагов мало, огненный шар летит в самого крепкого и никого рядом не задевает',
    frenzy: 'бьют сильнее, пока бьются: каждый удар ускоряет следующий, без ударов ярость спадает. Держите рядом клириков',
    drawn: 'мародёр и латник, которых они ударили, бьют их, а не щитоносцев рядом',
    sheep: 'время от времени превращают врага в лёгкой броне в овцу: она не бьёт и идёт медленно',
    pierce: 'их урон не гасит тяжёлая броня — против латников, таранов и вожаков',
    shoot: 'бьют издали, через свои стены; вблизи слабы — держите их за стеной или за пехотой',
    armor: 'обычный урон по ним слабее',
    fast: 'поспевают за королём',
  } as Record<string, string>,
  helpSquads: 'Отряды',
  helpSquadsLead: 'Казарма даёт отряд. Нажмите на его значок сверху, потом на землю — встанет там; на короля — пойдёт за ним; на казарму — вернётся.',
  scoutTonight: 'Этой ночью придут',
  scoutNone: 'Ночью никто не придёт',
  /** A road by which enemies come tonight for the first time; and that nothing built shoots as far as it. */
  roadOpens: (gate: string): string => `Этой ночью враги пойдут и новой дорогой — «${gate}».`,
  roadUnreached: 'Ваши башни до неё не достают: поставьте защиту и там.',
  /** Those that fly come tonight by a way of their own: from which gates; what does not reach them and what does. */
  /** What a tower spot of a land of the march is good for, by where it stands: a word of advice on its card. */
  placeRole: {
    tar: 'Дорога огибает это место — хорошо для смоляной башни.',
    catapult: 'Смотрит на поворот издали — хорошо для камнемёта.',
    arrows: 'У замка, под путём летящих — хорошо для стрелковой башни.',
    road: 'У прямой дороги — хорошо для стрелковой башни.',
  } as Record<string, string>,
  /** The towers of a land of the march as a chain, in the help of the land: `level` is the catapult's level from which its stones are of fire. */
  helpChain: (level: number): string => `Башни здесь работают цепочкой. Смоляная на повороте обливает врагов смолой и замедляет — сама не жжёт. Камнемёт, что смотрит на поворот, с ${level}-го уровня мечет огненные камни: облитые загораются, и огонь идёт по толпе. Стрелковые у замка добивают одиночных и сбивают летящих — тех смола и камни не берут. Пехота держит тех, кто прошёл.`,
  flightLine: (gates: readonly string[] = []): string => `Летящие идут не по дороге, а напрямик к замку — пунктир на земле (${Array.from(gates).map((g) => `«${g}»`).join(', ')}). Смола и камнемёт их не достают: нужны те, кто стреляет.`,
  flightMorning: 'Этой ночью прилетят нетопыри — напрямик к замку, мимо дороги. Поставьте у замка тех, кто стреляет.',
  /** A building that slows and burns those near it, in place of a shot. */
  /** A tower's numbers on a land where it has a form of its own: the reach of its tar and its slowing by level; a stone's damage by level and its fire. */
  marchAura: (radius: number, slowByLevel: readonly number[] = [], tarSec = 0): string =>
    `Здесь: радиус ${String(radius).replace('.', ',')}, медленнее на ${Array.from(slowByLevel).join(' / ')}%`
    + (tarSec > 0 ? `; смола держится ещё ${String(tarSec).replace('.', ',')} с.` : '.'),
  marchShot: (damageByLevel: readonly number[] = [], fireFrom = 0, fireDps: readonly number[] = [], fireSec = 0): string =>
    `Здесь: камень ${Array.from(damageByLevel).map((d) => String(d).replace('.', ',')).join(' / ')}`
    + (fireFrom > 0 ? `; огонь с ${fireFrom}-го уровня: ${Array.from(fireDps).join(' / ')} в секунду, ${String(fireSec).replace('.', ',')} с.` : '.'),
  /** The fire of a building's shot at its level, on its card: what its stones of fire do, or from which level it has them. */
  fireNow: (dps: number, sec: number): string => `Огненные камни: облитые смолой горят ${String(sec).replace('.', ',')} с, ${dps} в секунду; огонь идёт по облитым рядом`,
  fireLater: (level: number): string => `Камни простые. Огненные — с ${level}-го уровня`,
  aura: (radius: number, slowPct: number, dps: number): string => [`Радиус ${String(radius).replace('.', ',')}`, slowPct > 0 ? `враги медленнее на ${slowPct}%` : '', dps > 0 ? `горят: ${dps} в секунду` : ''].filter(Boolean).join(', '),
  /** Of those, the pack that comes because of a building of the player's own (a deep mine). */
  scoutBound: (gate: string, n: number, enemy: string): string => `⛏ ${gate}: из них ${n} × ${enemy} идут на глубокую шахту`,
  /** A gate without a name of its own is called by its side of the land. */
  sideName: { west: 'Запад', east: 'Восток', north: 'Север', south: 'Юг' } as Record<string, string>,
  fromSide: { west: 'с запада', east: 'с востока', north: 'с севера', south: 'с юга' } as Record<string, string>,
  sidePlaceAcross: ['левый', 'средний', 'правый'] as readonly string[],
  sidePlaceDown: ['верхний', 'средний', 'нижний'] as readonly string[],
  gateUnknown: 'Ворота',
  gateUnknownFrom: 'из ворот',
  more: (n: number): string => `ещё ${n}`,
  pause: 'Пауза',

  chooseVariant: 'Выберите, что построить. Выбор — навсегда.',
  /** The card of a ruin (the mutation «Цена ошибки»). */
  ruinLine: (what: string, level: number): string => `${what} · в руинах · был уровень ${level}`,
  ruinNote: 'Здание пало ночью и лежит в руинах: ничего не даёт, отряда не держит, улучшить его нельзя. Поднимите его — оно встанет прежним, с тем же уровнем.',
  ruinRaise: 'Поднять из руин',
  ruinRaiseNote: 'Половина золота, вложенного в здание.',
  raise: 'Поднять',
  /** The heading of an empty tower spot under the perk «Орден»: nothing but houses of the order is offered there. */
  houseSpot: 'Обитель',
  chooseCastle: 'Улучшение замка. Выберите, каким он станет, — это навсегда.',
  build: 'Построить',
  upgrade: 'Улучшить',
  level: (n: number): string => `уровень ${n}`,
  toLevel: (n: number): string => `до уровня ${n}`,
  health: 'Прочность',
  income: (n: number): string => `Доход: +${n} каждое утро`,
  incomeNone: 'Дохода пока нет',
  squad: (alive: number, size: number): string => `Бойцов в отряде: ${alive} из ${size}`,
  /** What a level gives, in a few words: «доход +4 → +8». */
  gain: {
    income: (a: string, b: string): string => `доход +${a} → +${b}`,
    incomeCap: (a: string, b: string): string => `доход растёт до +${b}`,
    damage: (a: string, b: string): string => (a === '0' ? `стреляет, урон ${b}` : `урон ${a} → ${b}`),
    soldiers: (a: string, b: string): string => `бойцов ${a} → ${b}`,
    soldierDamage: (a: string, b: string): string => `их урон ${a} → ${b}`,
    soldierHp: (a: string, b: string): string => `их здоровье ${a} → ${b}`,
    hp: (a: string, b: string): string => `прочность ${a} → ${b}`,
    dash: (a: string, b: string): string => `урон «Натиска» ${a} → ${b}`,
    volley: (a: string, b: string): string => `урон «Залпа» ${a} → ${b}`,
    burn: (a: string, b: string): string => `жжёт ${a} → ${b} в секунду`,
    slow: (a: string, b: string): string => `замедляет на ${a}% → ${b}%`,
    fire: (a: string, b: string): string => (a === '0' ? `огненные камни: облитые горят, ${b} в секунду` : `огонь ${a} → ${b} в секунду`),
  } as Record<string, (a: string, b: string) => string>,
  /** Whether a purchase for income comes back: on the cards, and once by day when none does any more. */
  nights: (n: number): string => `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'ночь' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'ночи' : 'ночей'}`,
  paysBack: (n: number): string => `Окупится за ${RU.nights(n)}`,
  paysNot: (left: number, loss: number): string => (left > 0 ? `Не окупится: до конца ${RU.nights(left)}, в убытке ${loss}` : `Не окупится: это последняя ночь`),
  /** What a level of the castle gives back through its income before the battle ends, against its price. */
  castlePays: (added: number, back: number, price: number): string => (back >= price
    ? `Окупится: +${back} золота до конца боя`
    : `Не окупится доходом: +${back} золота до конца боя из ${price}`),
  nothingLost: 'без штрафов',
  /** After a battle lost by one who has never won: where the last night was lost, and what to try. */
  lostAdvice: (gate: string | null, first: string | null): string => [
    gate ? `Больше всего врагов пришло через ${gate}` : 'Врагов оказалось больше, чем оборона могла сдержать',
    first ? `, первой пала постройка «${first}»` : '',
    '. Закройте этот проход стеной и поставьте за ней башню или отряд.',
  ].join(''),
  economyOver: (left: number): string => `${left === 1 ? 'Осталась' : 'Осталось'} ${RU.nights(left)}: вложения в хозяйство уже не окупятся. Золото — в оборону.`,
  /** On the card of a mill or a mine. */
  farmRule: 'Разрушат ночью — утром отстроится сама, но дохода в это утро не даст.',
  maxLevel: 'Наибольший уровень',
  needCastle: (n: number): string => `Нужен замок уровня ${n}`,
  noGold: (n: number): string => `Не хватает золота: нужно ещё ${n}`,
  close: 'Закрыть',

  paused: 'Пауза',
  restoring: 'Восстанавливаем картинку…',
  /** A battle opened before its pictures have come. */
  loadingLand: (pct: number): string => `Загружаем землю… ${pct}%`,
  music: 'Музыка',
  sounds: 'Звуки',
  soundOff: 'Звук выключен (M)',
  soundOn: 'Звук включён',
  mute: (muted: boolean): string => (muted ? 'Включить звук' : 'Без звука'),
  vibration: (on: boolean): string => (on ? 'Вибрация: вкл' : 'Вибрация: выкл'),
  fast: 'Ускорить ночь вдвое (F)',
  fastOn: 'Ночь идёт вдвое быстрее',
  resume: 'Продолжить',
  fullscreen: 'Во весь экран',
  quality: (full: boolean): string => (full ? 'Графика: полная' : 'Графика: упрощённая'),
  qualityAuto: 'Графика упрощена: так игра идёт ровнее. Вернуть можно в паузе',
  surrender: 'Сдаться',
  surrenderSure: 'Точно сдаться? Бой будет потерян',
  toLands: 'К землям',
  leaveKeeps: (day: number): string => `«К землям» — бой сохранён на день ${day}, его можно продолжить.`,
  leaveLoses: 'Сохранений нет: бой, оставленный сейчас, пропадёт.',
  wholeMap: 'Вся карта',
  wholeMapKey: 'Tab: удерживать — взглянуть, нажать — оставить',
  /** The notes over every building at once: Alt held on a computer, a button by day on a phone. */
  /** How many one man holds, in a word: «держит двоих». Beyond the words, the number. */
  holdsTag: (hands: number): string => `держит ${HELD[hands] ?? `${hands} врагов`}`,
  /** The same on the card of a house on offer, after what the house is. */
  holdingOffer: (hands: number, only?: readonly string[], never?: readonly string[]): string => `На посту у дороги каждый держит ${HELD[hands] ?? `${hands} врагов`}.${holdLimits(only, never)}`,
  /**
   * On a land where infantry holds enemies: what one man of the house holds at his post, how far from the post he steps there (the game's
   * own leash, in cells), which enemies only his kind holds and which it does not; and that a squad that follows the king holds nobody.
   */
  holdingRule: (hands: number, leash?: number, only?: readonly string[], never?: readonly string[]): string =>
    `На посту у дороги каждый боец держит ${HELD[hands] ?? `${hands} врагов`}${typeof leash === 'number' ? ` и не отходит от поста дальше ${cellsFrom(leash)}` : ''}.${holdLimits(only, never)}`,
  holdingFollows: 'Идут за королём и никого не держат. Поставьте отряд на пост у дороги — тогда он перехватывает врагов.',
  pills: {
    button: 'Сведения',
    level: (n: number, max: number): string => `ур. ${n}/${max}`,
    max: 'макс.',
    squad: (alive: number, size: number): string => `отряд ${alive}/${size}`,
    holds: (n: number): string => `держит ${n}`,
    income: (n: number): string => `+${n} утром`,
    ruined: 'руины',
  },

  inBattle: 'В бой',
  newBattle: 'Новый бой',
  record: (n: number): string => `Рекорд: ${n}`,
  /** With what a record was set: the names of the perks, or none. */
  /** With what the record was set. On a land's card: of the record alone. On a result: the record is another battle's, and is said to be. */
  recordWith: (names: string): string => (names ? `взят с перками: ${names}` : 'взят без перков'),
  recordElsewhere: (names: string): string => (names ? `взят в другом бою, с перками: ${names}` : 'взят в другом бою, без перков'),
  recordWithMutations: (names: string): string => `мутации: ${names}`,
  noRecord: 'Рекорда пока нет',
  newRecord: 'Новый рекорд!',
  landNote: 'Замок у брода, три дороги и десять ночей.',
  tagline: 'День — строить, ночь — держаться',
  rotate: 'Поверните телефон горизонтально',
  noStorage: 'Хранилище браузера недоступно: игра идёт без сохранений.',
  saveBroken: 'Сохранённый бой не удалось прочитать, он сброшен. Рекорды на месте.',
  saveLevelGone: 'Уровней сложности в игре больше нет: бой, начатый на «Тяжёлой» или «Кошмаре», убран. Рекорды на месте.',
  saveOutdated: 'Игра обновилась: земли и правила стали другими. Прежний бой убран, рекорды начаты заново.',
  devBattle: 'Бой с инструментами разработчика: рекорд не пишется',

  devTitle: 'Разработка',
  devDay: 'К дню',
  devGold: '+50 золота',
  devSpeed: 'Скорость ×4',
  devInvulnerable: 'Замок неуязвим',
  devLog: 'Выгрузить журнал',
  devDayOnly: 'Только днём',
  devRefused: 'Такой бой игра не принимает',
  devLoadoutRefused: (problem: string): string => `Набор из адреса не принят (${problem}): бой пойдёт без перков`,
  /** The loadout of a battle, in the pause and on the result. */
  /** The settings of the first screen: the records of battles for the author. */
  settings: 'Настройки',
  replaysSwitch: (on: boolean): string => `Отправлять записи партий автору: ${on ? 'да' : 'нет'}`,
  replaysNote: 'Автору уходят ходы партии, её счёт, набор перков, размер экрана и случайный номер этого браузера — чтобы править игру по настоящим партиям. Адрес и что-либо о вас не отправляются; имя — только если вы впишете его ниже.',
  nickLabel: 'Имя (по желанию)',
  /** The tag on a variant a perk has opened. */
  openedBy: (name: string): string => `перк «${name}»`,
  setPerks: (names: string): string => `Перки: ${names}`,
  setMutations: (names: string): string => `Мутации: ${names}`,
  setNone: 'Перки: без перков',
  /** A perk did its work in the fight: one line. */
  perkFired: (name: string): string => `Сработал перк «${name}»`,
  /** The screen of the loadout. */
  loadout: {
    title: 'Перки',
    lead: 'По одному перку из каждой группы. Группу можно оставить пустой.',
    mutations: 'Мутации',
    /** Under the row of mutations while none is told of. */
    mutationsLead: (max: number): string => `Мутации делают бой труднее и умножают счёт. Можно взять до ${max}; можно не брать ни одной.`,
    mutationsClosed: 'Мутации откроются после первой победы',
    mutationsTabClosed: 'после победы',
    mutationsNone: 'нет',
    mutationsTab: (n: number, times: string): string => `${n} · счёт ${times}`,
    mutationPct: (pct: number): string => `+${pct}% к счёту`,
    mutationsRefused: (max: number): string => `Больше мутаций взять нельзя (${max}): сначала уберите одну`,
    /** In the button «В бой», when mutations multiply the score. */
    scoreTimes: (times: string): string => `Счёт ${times}`,
    groups: { economy: 'Хозяйство', king: 'Король', army: 'Войска', fort: 'Укрепления', other: 'Прочее' } as Record<string, string>,
    /** What a group changes, in one line. */
    groupNotes: {
      economy: 'Откуда берётся золото и на что уходят первые дни',
      king: 'Как сражается сам король',
      army: 'Как воюют отряды из казарм',
      fort: 'Как держат удар замок, стены и башни',
      other: 'Перки без группы',
    } as Record<string, string>,
    none: 'не выбран',
    intro: 'Это начальный набор — можно сразу в бой. Менять не обязательно.',
    /** On a perk that changes nothing on the land of the battle to come. */
    idleHere: 'на этой земле не действует',
    /** A perk the land switches off: it cannot be taken there. On its card, and in a line when it is pressed or was in the loadout. */
    offHere: 'на этой земле выключен',
    offHereShort: 'здесь выключен',
    offRefused: (name: string): string => `«${name}» на этой земле выключен — взять нельзя`,
    offDropped: (names: string): string => `На этой земле выключен и в набор не вошёл: ${names}`,
    /** The same on a phone, where four cards stand in a row. */
    idleHereShort: 'здесь не действует',
    /** The land of the battle, and truthfully which perks do nothing there and which it switches off: by name when one or two, by number when more. */
    landLine: (land: string, idle: readonly string[] = [], off: readonly string[] = []): string => {
      const a = Array.from(idle), b = Array.from(off);
      const names = (list: string[]): string => list.map((n) => `«${n}»`).join(' и ');
      const says = [
        a.length === 0 ? '' : a.length === 1 ? `здесь не действует ${names(a)}` : a.length === 2 ? `здесь не действуют ${names(a)}` : `здесь не действуют перки: ${a.length}`,
        b.length === 0 ? '' : b.length === 1 ? `выключен ${names(b)}` : b.length === 2 ? `выключены ${names(b)}` : `выключено перков: ${b.length}`,
      ].filter(Boolean);
      return `Земля — «${land}»${says.length > 0 ? `: ${says.join(', ')}.` : '.'}`;
    },
    keys: 'Стрелки — выбрать перк',
    keysOnPerk: 'Enter — взять или снять · ↓ до конца — «В бой»',
    empty: 'Перки этой группы появятся позже',
    chosen: 'Выбран',
    /** Before the buildings a perk opens. */
    opensLead: 'Открывает постройки:',
    /** «Как играть»: the men of the perk «Орден», each by its picture. */
    helpOrderTitle: (perk: string): string => `Перк «${perk}»: обители вместо башен`,
    helpOrder: {
      mage: 'Маги. По толпе бьют цепной молнией — она перескакивает с врага на врага; по одиночке — огненным шаром в самого крепкого. Каждое третье заклинание превращает мародёра или гончую в овцу.',
      cleric: 'Клирики. Не сражаются: лечат раненых бойцов и короля рядом с собой. Бойцы рядом с клириками пробивают тяжёлую броню. Ставьте их за спинами пехоты.',
      berserker: 'Берсерки. Без брони, зато бьют тем чаще, чем дольше бьются: ярость видна по свечению вокруг бойца. Враги бьют их, а не тех, кто рядом. Держите рядом клириков.',
      sheep: 'Овца. Идёт вдвое медленнее и никого не бьёт. Скоро снова станет врагом — с тем здоровьем, что осталось. Бейте, пока она овца.',
    },
    /** Before the names of what a perk forbids to build, in lower case and by commas. */
    locksLead: 'Нельзя строить:',
    /** A kind of building a perk forbids whole, in the plural, for that line. */
    locksKind: { tower: 'башни' } as Record<string, string>,
    /** Before what such a perk gives in their place. */
    givesLead: 'Вместо них:',
    initial: 'Начальный набор',
    back: 'Назад',
    picked: (n: number, of: number): string => `Выбрано: ${n} из ${of} групп`,
    refused: (max: number): string => `Больше перков взять нельзя (${max}): сначала уберите один`,
    helpTitle: 'Перки',
    helpMutationsTitle: 'Мутации',
    /** «Как играть»: what the mutations are; `list` names them with what each adds, from the game's data. */
    helpMutations: (max: number, list: string): readonly string[] => [
      `Мутации делают бой труднее и умножают счёт каждой ночи. Они открываются после первой победы; на экране перков можно взять до ${max} или не брать ни одной.`,
      `Что есть: ${list}.`,
      'Проценты складываются: две мутации по +30% дают счёт ×1,6. Рекорд — один на землю; рядом с ним видно, с какими мутациями он взят.',
    ],
    /** Five lines for one who meets the perks for the first time; `opened` names what the perks open, from the game's data. */
    helpLines: (groups: string, opened: string): readonly string[] => [
      `Перки делятся на четыре группы: ${groups}. Перед боем берут не больше одного из каждой; группу можно оставить пустой.`,
      'Перк действует весь бой и меняет то, как вы играете: чем бьёт король, как воюют отряды, что держит стены.',
      `Некоторые перки открывают третий вариант постройки: ${opened}. На карточке стройки он помечен перком.`,
      'Выбор запоминается: в следующий раз экран откроется с ним. Какие перки в бою — видно в паузе и в итогах.',
      'Первый бой, с уроками, идёт без перков: выбор появится со второго.',
    ],
  },
  devReadout: (fps: number, stepMs: number): string => `${fps.toFixed(0)} к/с · шаг ${stepMs.toFixed(2)} мс`,

  /** The same where a card is narrow: the land of the saved battle is the card that says «Продолжить». */
  replacesShort: 'Сохранённый бой будет заменён',
  replacesSaved: (land: string): string => `Сохранённый бой на земле «${land}» будет заменён`,
  continueDay: (day: number): string => `Продолжить: день ${day}`,

  /** The banner at the start of a night. */
  nightBanner: (n: number): string => `Ночь ${n}`,
  lastNight: 'Последняя ночь',
  quietNight: 'Никто не идёт',
  /** From which side, as in «с запада — гончие». */
  /** Enemies, many of them. */
  enemiesMany: { marauder: 'мародёры', hound: 'гончие', armored: 'латники', ram: 'тараны', chief: 'вожаки', brute: 'громилы', bat: 'нетопыри' } as Record<string, string>,
  /** Enemies, just one. */
  enemiesOne: { marauder: 'мародёр', hound: 'гончая', armored: 'латник', ram: 'таран', chief: 'вожак', brute: 'громила', bat: 'нетопырь' } as Record<string, string>,
  and: 'и',
  /** Small forms the code needs: seconds after a number, a name in quotes, a number with a fraction. */
  secShort: (n: number): string => `${n} с`,
  quoted: (name: string): string => `«${name}»`,
  decimal: (n: string): string => String(n).replace('.', ','),
  /** The other language, by its own name: the button that switches to it. */
  langSwitch: 'English',
  /** When the game cannot go on: the notice built by hand over everything. */
  reload: 'Перезагрузить',
  failedToStart: ['Игра не запустилась', 'Что-то пошло не так при запуске. Перезагрузите страницу; если не поможет — обновите браузер.'] as readonly [string, string],
  failedInBattle: ['Игра остановилась', 'В бою случилась ошибка, и картинка замерла. Перезагрузите страницу: бой продолжится с последнего сохранённого дня.'] as readonly [string, string],

  /** The screen «Как играть». */
  /** On the card of a land that is not open yet. */
  soon: 'Скоро',
  /** On the card of a land that a victory opens: what to do. */
  landLocked: (land: string): string => `Победите на земле «${land}», чтобы открыть`,
  /** The land's place in the ladder of lands. */
  landStep: (n: number, of: number): string => `Земля ${n} из ${of}`,
  /** On the result of the victory that opened the next land. */
  landOpened: (land: string): string => `Открыта земля «${land}»`,
  /** A land of the march, in a line: on its card where the description has no room, and in «Как играть». */
  landMarch: 'Враги идут к замку и ни на что не смотрят',
  /** The same where infantry holds them on the road. */
  landMarchHolding: 'Враги идут к замку. Пехота у дороги перехватывает их, башни бьют',
  helpLands: 'Земли',
  helpLandsLine: (first: string): string => `Земли открываются по очереди. Сначала открыта одна — «${first}»; победа на земле открывает следующую, и каждая следующая труднее.`,
  /** The rules of a land of the march, with the land's name: what the rest of this screen says of walls, hounds, rams and lost buildings is not so there. */
  helpMarch: (land: string): readonly string[] => [
    `На земле «${land}» правила другие. Враги идут по дороге к замку и ни на что не смотрят: не бьют ни бойцов, ни короля, ни постройки и никуда не сворачивают.`,
    'Гончие там — просто быстрые, тараны бьют только замок. Стен нет, построек за ночь не теряют, король не падает: счёт ночи — только за целый замок.',
    'Врага надо успеть убить по дороге: это земля башен. Смоляная башня там строится без перка.',
  ],
  /** The same land when infantry holds enemies on the road: the first words of the rules change, and the holding is told with the game's own numbers. */
  helpMarchHolding: (land: string, blades: readonly { name: string; hands: number }[] = [], heavy: readonly { name: string; hands: number }[] = [],
    /** The enemies only some soldiers hold, with those soldiers; and how far from its post a squad told to hold steps on such a land, in cells. */
    only: readonly { enemy: string; by: readonly string[] }[] = [], leash?: number): readonly string[] => [
    `На земле «${land}» правила другие. Враги идут по дороге к замку и ни на что не сворачивают: не бьют ни короля, ни постройки.`,
    `Пехота на посту у дороги перехватывает их: враг встаёт и бьёт бойца, пока тот его держит. Сколько врагов держит один боец: ${Array.from(blades).map((b) => `${b.name.toLowerCase()} — ${b.hands}`).join(', ')}.`
      + (heavy.length > 0 ? ` Тяжёлых держат только вместе, на каждого нужно несколько бойцов: ${heavy.map((h) => `${h.name.toLowerCase()} — ${h.hands}`).join(', ')}.` : '')
      + (Array.isArray(only) && only.length > 0 ? ` Есть враги, которых держат не все: ${only.map((o) => `${o.enemy.toLowerCase()} — только ${named(o.by)}`).join('; ')}.` : ''),
    ...(typeof leash === 'number' ? [`Отряд, которому велено стоять, на этой земле стоит у поста: бойцы не отходят от него дальше ${cellsFrom(leash)} и не убегают за врагом из-под башен. Отряд, что идёт за королём, никого не держит.`] : []),
    'Гончие там — просто быстрые, тараны бьют только замок. Стен нет, построек за ночь не теряют, король не падает: счёт ночи — только за целый замок.',
    'Кого не удержали, того надо успеть убить по дороге: башни и стрелки бьют тех, кого держит пехота. Смоляная башня там строится без перка.',
  ],
  help: 'Как играть',
  helpIdea: [
    'Днём стройте: башни, казармы, мельницы и рудники, стены в проходах. Ночью держитесь: враги идут по дорогам к замку.',
    'Десять ночей. Замок должен устоять — падёт он, и бой проигран.',
  ],
  /** The rules that are not seen at a glance, with the game's own numbers. */
  helpRulesTitle: 'Что важно знать',
  helpRules: (n: { fall: number; building: number; respawn: number; grow: number; max: number; targets: number }): string[] => [
    'Казармы стоят внутри стен, под защитой. Мельницы и рудники — снаружи, на пути врага: золото приходится защищать.',
    `Король — не войско. Он бьёт не больше ${n.targets} врагов разом и в одиночку пачку не остановит: держите его рядом с отрядом или башней.`,
    '«Натиск» — чтобы вырваться из окружения: рывок отбрасывает врагов на пути. Его урон растёт с уровнем замка.',
    `Падение короля отнимает ${n.fall} очков ночи, и вернётся он через ${n.respawn} с; каждое новое падение за ночь — ещё на ${n.grow} с дольше, до ${n.max} с.`,
    `Разрушенная за ночь постройка, кроме стены, отнимает ${n.building} очков. Утром она снова стоит, чинить ничего не нужно — но мельница или рудник, разрушенные ночью, в это утро дохода не дают.`,
    'Мельница или рудник возвращают свою цену за несколько ночей; на карточке написано, за сколько. Ближе к концу боя вложения в хозяйство уже не окупаются — золото лучше отдать обороне.',
    'Враги приходят волнами, с передышками. Ночью сверху видно, какая волна следующая и через сколько; у ворот — сколько врагов и кто. Днём разведка показывает, кто и через какие ворота придёт за всю ночь.',
  ],
  helpControls: 'Управление',
  helpDesk: 'На компьютере',
  helpTouch: 'На телефоне',
  helpKeys: [
    ['WASD или стрелки', 'король идёт'],
    ['Пробел', '«Натиск» — рывок, отбрасывает врагов'],
    ['Enter (удерживать)', 'начать ночь'],
    ['1–9', 'выбрать отряд; ещё раз — отпустить'],
    ['Tab', 'вся карта, днём и ночью: удерживать — взглянуть, нажать — оставить'],
    ['Alt (удерживать)', 'сведения над всеми постройками: уровень, цена улучшения, отряд, доход'],
    ['Нажатие на бойца', 'выбрать его отряд'],
    ['F', 'ночь вдвое быстрее'],
    ['M', 'звук'],
    ['Esc', 'закрыть карточку, пауза'],
    ['Колесо и перетаскивание', 'камера днём; ночью колесо — вся карта и назад'],
  ] as [string, string][],
  helpTouchKeys: [
    ['Джойстик слева внизу', 'король идёт'],
    ['Касание площадки', 'карточка: построить, улучшить'],
    ['Касание бойца', 'выбрать его отряд'],
    ['«Сведения»', 'днём: уровень, цена улучшения, отряд и доход над всеми постройками'],
    ['Два пальца', 'приблизить и отдалить; ночью — вся карта и назад к королю'],
    ['«Вся карта»', 'показать всю землю, днём и ночью; король и «Натиск» слушаются и так'],
    ['«Начать ночь» (удерживать)', 'ночь начинается'],
    ['«Натиск»', 'рывок короля, отбрасывает врагов'],
    ['×2', 'ночь вдвое быстрее'],
  ] as [string, string][],
  helpBuildings: 'Здания',
  helpCastle: 'Даёт доход каждое утро. Улучшение — навсегда один из двух путей:',
  helpWall: 'Стена',
  helpEnemies: 'Враги',
  helpEnemy: {
    marauder: 'Идёт по дороге и бьёт всё рядом с ней — людей и здания. Лёгкая броня.',
    hound: 'Быстрая. Сворачивает к мельницам и рудникам рядом с дорогой, из прочих зданий ломает только стены. Копейщики бьют гончих сильнее.',
    armored: 'Медленный, в тяжёлой броне: обычный урон по нему слабее, арбалеты пробивают броню.',
    ram: 'Не замечает людей: ломает стены и здания и бьёт по ним вдвое сильнее. Тяжёлая броня.',
    brute: 'Младший вожак, приходит в середине боя. Тяжёлая броня и редкий широкий удар: бейте его пробивным уроном и не подставляйте под замах весь отряд.',
    chief: 'Приходит к концу. Очень живуч и бьёт по площади — не стойте вокруг него толпой.',
    bat: 'Летит над дорогой, над бойцами и над стеной первого уровня — к мельницам, рудникам и замку. Мечом и копьём его не достать: бьют только те, кто стреляет, — лучники, стрелковые башни, маги и замок. Стена второго уровня его останавливает. Покусав постройки, стая улетает сама.',
  } as Record<string, string>,
  helpLevels: 'Трудность и рекорды',
  helpLevelsLine: 'Уровней сложности нет: у каждой земли трудность одна, а следующая земля труднее предыдущей. Труднее бой делают мутации — они же умножают счёт. Рекорд у каждой земли один; бой с инструментами разработчика рекорда не пишет.',

  /** The lessons of the first battle. */
  skip: 'Пропустить',
  tutorBuild: (from: string): string => `Враги придут ${from}. Нажмите на отмеченную площадку и постройте башню`,
  tutorKing: 'Король ходит клавишами WASD или стрелками. Подведите его к отмеченному проходу',
  tutorKingTouch: 'Король ходит джойстиком слева внизу. Подведите его к отмеченному проходу',
  tutorNight: 'Когда будете готовы, удерживайте Enter — начнётся ночь',
  tutorNightTouch: 'Когда будете готовы, удерживайте кнопку «Начать ночь»',
  tutorAbility: 'Король сам бьёт врагов рядом. Окружили — Пробел: «Натиск» вырвет его из толпы',
  tutorAbilityTouch: 'Король сам бьёт врагов рядом. Окружили — кнопка «Натиск» вырвет его из толпы',
  tutorMorning: 'Утром приходит доход. Мельницы и рудники, разрушенные ночью, в это утро не платят',
  tutorScouts: 'Разведка показывает, кто придёт ночью и через какие ворота',
  tutorBarracks: 'Башня одна не удержит. Постройте казарму на отмеченной площадке — она даёт отряд',
  tutorOrder: 'Выберите отряд — клавиша 1, значок сверху или сам боец',
  tutorOrderTouch: 'Выберите отряд — значок сверху или сам боец',
  tutorLosses: 'Павшие бойцы к утру вернулись в отряд',
  tutorUpgrade: 'Замок и здания улучшаются — откройте карточку отмеченного здания',
  tutorUpgradePays: 'Замок и здания улучшаются — откройте карточку. Строка «Окупится…» подскажет, стоит ли',
  tutorEnd: 'Дальше сами. Правила — в «Как играть», в паузе',

  morning: (night: number): string => `Ночь ${night} пережита`,
  morningScore: (n: number): string => `Счёт за ночь: ${n}`,
  morningIncome: (n: number): string => `Доход утром: +${n}`,
  /** How many mornings more a debt is paid: beside what it took this morning. */
  debtLeft: (n: number): string => (n <= 0 ? 'долг выплачен' : n === 1 ? 'ещё 1 утро' : n < 5 ? `ещё ${n} утра` : `ещё ${n} утр`),
  /** What was taken off a night's score, in a few words: «падения короля: 2 (−200)». */
  lostToFalls: (n: number, penalty: number): string => `падения короля: ${n} (−${penalty})`,
  lostToBuildings: (n: number, penalty: number): string => `разрушено построек: ${n} (−${penalty})`,
  heldLine: (held: number): string => `за замок ${held}`,
  lostToFallsShort: (penalty: number): string => `король −${penalty}`,
  lostToBuildingsShort: (penalty: number): string => `постройки −${penalty}`,
  /** Under the total: what it is made of. */
  totalParts: (held: number, off: number): string => `За удержание замка ${held}, штрафы −${off}`,
  totalHeld: (held: number): string => `За удержание замка ${held}`,
  /** After the parts of the total, when mutations multiplied it: «, ×1,6 за мутации». */
  timesForMutations: (times: string): string => `, ${times} за мутации`,
  /** The same on a land of the march, where nothing but the castle is struck. */
  scoreRuleMarch: 'Ночь даёт очки за целый замок: на этой земле враги бьют только его.',
  /** On a variant the land itself opens, where elsewhere a perk does. */
  openedByLand: 'открыта землёй',
  scoreRule: (fall: number, building: number): string => `Ночь даёт очки за целый замок; падение короля отнимает ${fall}, разрушенная постройка (кроме стен) — ${building}.`,

  won: 'Победа',
  wonNote: 'Оплот выстоял все ночи.',
  lost: 'Поражение',
  lostNote: (night: number): string => `Замок пал на ${night}-ю ночь.`,
  scoreByNight: 'Счёт по ночам',
  nightN: (n: number): string => `Ночь ${n}`,
  total: 'Всего',
  again: 'Ещё раз',
  statsTitle: 'Итог боя',
  statSlain: 'Врагов повержено',
  statGold: 'Золота добыто',
  statBuilt: 'Построено зданий',
  statUpgraded: 'Улучшено',
  statKingFalls: 'Король пал',
  statHardest: 'Самая трудная ночь',
  hardestNight: (night: number, left: number): string => `${night}-я, у замка осталось ${left}%`,
  /** The castle was never hurt: the night that cost the most points; or, with nothing lost at all, that. */
  hardestByLoss: (night: number, loss: number): string => `${night}-я: −${loss} очков, замок цел`,
  castleUntouched: 'замок ни разу не тронули',
  squadsFold: 'Свернуть отряды',
  squadsUnfold: 'Показать отряды',
  times: (n: number): string => `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'раз' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'раза' : 'раз'}`,
};

/** What the player is told when a command is refused. Refusals with an empty text pass in silence. */
export const REJECT_RU: Record<Reject, string> = {
  'wrong-phase': 'Сейчас этого сделать нельзя',
  'unknown-spot': 'Здесь нельзя строить',
  occupied: 'Здесь уже построено',
  'unknown-variant': 'Такого варианта нет',
  'not-built': 'Здесь ничего не построено',
  'max-level': 'Уровень уже наибольший',
  'castle-level': 'Сначала улучшите замок',
  'needs-variant': 'Выберите вариант замка',
  'variant-fixed': 'Вариант уже выбран',
  ruined: 'Здание разрушено',
  'not-ruined': 'Здание цело',
  'no-gold': 'Не хватает золота',
  'bad-direction': '',
  'king-down': '',
  'not-ready': '',
  'unknown-squad': 'Такого отряда нет',
  'bad-point': 'Туда отряд не дойдёт',
};
