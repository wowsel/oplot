# План 1: каркас и сутки — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Игра без картинки и без боя: можно строить, улучшать и чинить здания, проживать десять суток, получать доход, выигрывать и проигрывать, сохраняться и загружаться.

**Architecture:** Симуляция — обычные данные (`GameState`) и функции, которые их меняют. Всё, что за бой не меняется (данные игры, земля, её сетка), собрано в `World` и передаётся рядом с состоянием: `(state, world, …)`. Снаружи состояние меняется только командами через `applyCommand`; всё, что произошло, записывается в список событий через одну функцию `emit`. Все вопросы, ответ на которые позже будут менять перки, мутации и варианты зданий (здоровье, доход, цена, доступные варианты, судьба разрушенного здания), заданы в одном файле `rules.ts`. Бой в этом плане отсутствует: ночь начинается и сразу закрывается, урон зданиям наносят тесты.

**Tech Stack:** TypeScript 7.0.2, Vite 8.3.2, Vitest 5.0.3, Node 24. Phaser и Preact в этом плане не нужны.

**Spec:** `docs/superpowers/specs/2026-10-02-game-concept-and-vertical-slice-design.md` — разделы 3, 5, 6.2 (кого достают враги с линии), 6.3 (местность и линии), 7.1, 7.4 (счёт), 9.2, 9.3, 9.5 (где будут модификаторы), 9.6, 9.7.

Это первый из восьми планов этапа 1а:

| План | Что делает |
|---|---|
| 1 (этот) | каркас, сутки, экономика, сохранение |
| 2 | механизм модификаторов по разделу 9.5 спеки — до боя, потому что бой его главный потребитель |
| 3 | ночь: шаг 30 раз в секунду, движение, враги, волны, журнал команд |
| 4 | король; враги против людей |
| 5 | башни и Цитадель, снаряды |
| 6 | отряды казарм: бойцы на поле, ближний бой и стрельба, утро |
| 7 | приказы отрядам, отряды в сохранении |
| 8 | боты, прогон баланса, настройка чисел |

## Global Constraints

- Пакеты ставятся только без установочных скриптов: в корне проекта лежит `.npmrc` со строкой `ignore-scripts=true`, и ни одна установка не идёт в обход него.
- Версии: `typescript` 7.0.2, `vite` 8.3.2, `vitest` 5.0.3. ESLint не используется: typescript-eslint не поддерживает TypeScript 7.
- `src/sim` не импортирует ничего, кроме собственных файлов. `src/content` импортирует только себя и `src/sim`. Ни Phaser, ни DOM, ни `Math.random`, ни часы в `src/sim` не встречаются.
- Состояние игры — простые данные, которые переживают `JSON.stringify` и `structuredClone`. Никаких классов, `Map`, `Set` и функций в состоянии. (`World` состоянием не является и в сохранение не попадает.)
- Все числа баланса живут в `src/content`. В `src/sim` нет ни одной цены, дохода или значения здоровья.
- Здоровье, доход, цены, список доступных вариантов и правило руин спрашиваются только через функции `src/sim/rules.ts`. Нигде больше эти правила не дублируются — в том числе в проверке сохранения.
- Здания перебираются только через `buildingsInOrder`, одно здание берётся только через `buildingAt`. События записываются только через `emit`.
- Все тексты для игрока — на русском, в одном файле `src/content/strings.ru.ts`. В симуляции текстов нет.
- Отклонённая команда не меняет состояние.
- Код и комментарии в коде — на английском; идентификаторы зданий и вариантов — английские слова в нижнем регистре.
- Работа ведётся в ветке `feat/sim-core`. Коммит после каждой задачи.

## Числа из спеки, которые этот план закрепляет в данных

| Что | Значение |
|---|---|
| Стартовое золото | 12 |
| Ночей в бою | 10 |
| Доход замка по уровням | 3 / 5 / 8 |
| Королевский двор | доход замка +2 на втором уровне, +3 на третьем: 7 / 11 |
| Цитадель | здоровье замка ×1,3: 1690 / 2470 |
| Цены: замок | — / 10 / 16 |
| Цены: мельница | 6 / 7 / 9 |
| Цены: рудник | 9 / 10 / 12 |
| Цены: казармы | 5 / 6 / 9 |
| Цены: башня | 4 / 5 / 8 |
| Цены: стена | 2 / 3 / 5 |
| Ветряная мельница, доход | 2 / 4 / 6 |
| Амбар | с 0, +1 каждое утро, предел 3 / 5 / 7 |
| Золотой прииск, доход | 4 / 7 / 10 |
| Каменоломня | доход 3 / 5 / 7, скидка на стены, башни и замок 25% / 35% / 50%, округление вверх, не ниже 1 |
| Ремонт рудника | половина вложенного, округление вверх: 5 / 10 / 16 |
| Здоровье замка | 800 / 1300 / 1900 |
| Здоровье стены | 300 / 600 / 1000 |
| Здоровье мельницы | 150 / 225 / 330 |
| Здоровье рудника | 200 / 300 / 440 |
| Здоровье казармы и башни | 250 / 375 / 550 |
| Счёт за ночь | 500 + 500 × доля здоровья замка в конце ночи |

## Решения, которых нет в спеке

Спека описывает правила, но не все мелочи. Здесь они зафиксированы, чтобы исполнитель не выбирал сам.

- **Амбар после улучшения продолжает с того места, где стоял.** Амбар, который несколько утр платил 3 (предел первого уровня), после улучшения платит 4, затем 5 — а не сразу 5. Иначе выгоднее всего строить рано, а улучшать поздно, и «рост» превращается в накопление. Счётчик останавливается на одном шаге за пределом текущего уровня.
- **Амбар после разрушения.** Утро, когда амбар отстраивается, считается его первым утром: он не платит ничего, а на следующее утро платит 1.
- **Варианты замка.** Числовая часть вариантов делается здесь, как данные варианта: Цитадель — здоровье ×1,3, Королевский двор — доход +2 / +3. Выстрел Цитадели и быстрое возрождение короля при Дворе появятся вместе с боем (план 3).
- **Улучшение руины.** Разрушенный рудник нельзя улучшать, пока он не починен.
- **Цена ремонта** считается от полных цен, без скидки каменоломни.
- **Цена ноль остаётся нулём:** правило «не ниже 1» относится только к скидке.
- **Стена** имеет один вариант с идентификатором `wall`, чтобы команда постройки была одинаковой для всех зданий.
- **Замок** хранится под идентификатором точки `castle`, хотя точкой стройки не является.
- **Основание здания** — одна клетка; у замка 2×2; у стены 1×3 или 3×1: стена закрывает проход целиком. Размер спрайта — забота отрисовки.
- **Проходы шириной три клетки.** В проходе в одну клетку не разойтись королю, отрядам и толпе врагов, а разброс врагов поперёк линии (спека 6.3) пришлось бы сжимать в ноль.
- **«В 2 клетках от линии»** (спека 6.2) значит: расстояние от центра основания здания до линии не больше 2, граница включена.
- **Кого достают враги с линии — решено намеренно** и закреплено тестом: всё, что стоит во внешних полях (рудники, внешние башни, все четыре казармы), и две внутренние башни. Мельницы с линий недосягаемы — им угрожают только гончие. С северной линии недосягаемо ничего, кроме стены и замка: это короткая и самая опасная линия, она открывается с пятой ночи.
- **Счёт за ночь поражения** не начисляется.
- **Генератор случайных чисел** каждое утро и в начале каждой ночи заново получает значение из зерна боя и номера дня. Поэтому загруженный бой неотличим от сохранённого.
- **Формат сохранения** до этапа 1б нигде не хранится, поэтому версия 1 ещё не застыла: план 3 добавит в неё отряды без смены номера версии.
- **Источник урона** (`DamageSource`) — кто и чем: номер юнита, точка здания или идентификатор модификатора (не больше одного) и способ (`attack`, `ability`, `effect`). Нужен перкам, которые отражают урон или отменяют смертельный удар.

## Review Focus

1. **Испорченное или отредактированное вручную сохранение:** не тот тип поля, неизвестная точка, уровень здания выше уровня замка, счёт не совпадает с днём, имя земли вроде `constructor`. Ожидание: `fromSave` возвращает `null` и никогда не бросает исключение. Тесты — в задаче 8 (таблица из 29 случаев).
2. **Команда не вовремя или с чужим именем:** стройка ночью, второй «начать ночь», любая команда после победы или поражения, точка с именем `constructor` или `toString`. Ожидание: отказ с причиной, состояние не меняется, исключений нет. Тесты — в задаче 6.
3. **Золота ровно столько, сколько стоит покупка,** и на одну монету меньше. Ожидание: в первом случае покупка проходит и золото становится нулём, во втором — отказ без изменений. Тест — в задаче 6.
4. **Урон-мусор:** ноль, отрицательное число, `NaN`. Ожидание: здание не меняется (иначе `NaN` в здоровье сделал бы его неуязвимым и испортил счёт и сохранение). Тест — в задаче 7.
5. **Ошибка в данных земли:** строка не той длины, неизвестный символ, не хватает строки; здание случайно оказалось на границе досягаемости линии. Ожидание: `buildGrid` падает с сообщением, где названы земля, строка и клетка; набор зданий, досягаемых с каждой линии, закреплён тестом. Тесты — в задачах 2 и 4.

## Структура файлов

```
package.json, tsconfig.json, vite.config.ts
src/
  sim/
    defs.ts        типы описаний: здания, варианты, экономика, земля
    rng.ts         генератор случайных чисел и зерно ночи
    grid.ts        сетка местности и заливка
    world.ts       World: неизменная часть боя; основания зданий
    lanes.ts       расстояние до линии; какие точки достаются с линии
    state.ts       состояние игры, события, emit, создание боя
    buildings.ts   доступ к зданиям: по порядку, по точке, вариант, стоит ли
    damage.ts      урон зданию
    rules.ts       здоровье, доход, цены, варианты, руины — всё, что будут менять модификаторы
    night.ts       начало ночи, конец ночи, счёт, утро
    commands.ts    команды: построить, улучшить, починить, начать ночь
    save.ts        сохранение и загрузка
    index.ts       единая точка импорта
  content/
    economy.ts     числа экономики
    buildings.ts   здания и варианты
    lands/greenford.ts   первая земля
    strings.ru.ts  тексты
    index.ts       CONTENT и STR
tests/
  helpers.ts
  architecture.test.ts
  sim/*.test.ts
  content/*.test.ts
```

---

### Task 1: Каркас проекта, типы описаний и случайные числа

**Files:**
- Create: `package.json`, `.npmrc`, `tsconfig.json`, `vite.config.ts`
- Create: `src/sim/defs.ts`, `src/sim/rng.ts`, `src/sim/index.ts`
- Test: `tests/sim/rng.test.ts`

**Interfaces:**
- Produces (из `src/sim/defs.ts`): `BuildingKind`, `Level`, `PerLevel`, `Vec`, `Rect`, `IncomeDef`, `VariantDef`, `BuildingDef`, `EconomyDef`, `SpotDef`, `GateDef`, `LaneDef`, `LandDef`, `Content`, `CASTLE_SPOT`.
- Produces (из `src/sim/rng.ts`): `nextRandom(holder: { rng: number }): number`, `nightSeed(battleSeed: number, day: number): number`.

- [ ] **Step 1: Создать ветку и файлы проекта**

```bash
cd /home/ubuntu/git/thegame
git checkout main && git checkout -b feat/sim-core
mkdir -p src/sim src/content/lands tests/sim tests/content
```

`package.json`:

```json
{
  "name": "oplot",
  "private": true,
  "type": "module",
  "scripts": {
    "test": "vitest run",
    "typecheck": "tsc --noEmit"
  },
  "devDependencies": {
    "@types/node": "^24.0.0",
    "typescript": "7.0.2",
    "vite": "8.3.2",
    "vitest": "5.0.3"
  }
}
```

`tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "ES2023",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "lib": ["ES2023"],
    "types": ["node"],
    "strict": true,
    "noImplicitOverride": true,
    "noFallthroughCasesInSwitch": true,
    "verbatimModuleSyntax": true,
    "skipLibCheck": true,
    "noEmit": true
  },
  "include": ["src", "tests", "vite.config.ts"]
}
```

`vite.config.ts`:

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
```

`.npmrc` — пакеты ставятся без их установочных скриптов; файл создаётся **до** первой установки:

```ini
ignore-scripts=true
```

```bash
npm install
```

Expected: установка без ошибок. `npx tsc --version` печатает `Version 7.0.2`. Установочный скрипт в дереве зависимостей объявляет только `fsevents` (необязательный пакет для macOS); без скриптов всё работает.

- [ ] **Step 2: Записать типы описаний**

`src/sim/defs.ts`:

```ts
/** Definition types: the shape of game data. Data itself lives in src/content. */

export type BuildingKind = 'castle' | 'mill' | 'mine' | 'archers' | 'infantry' | 'tower' | 'wall';
export type Level = 1 | 2 | 3;
export type PerLevel = readonly [number, number, number];

export interface Vec {
  x: number;
  y: number;
}

/** A block of cells: `x`, `y` is its top-left cell. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type IncomeDef =
  /** The same amount every morning. */
  | { type: 'flat'; perLevel: PerLevel }
  /** `start` on the first morning, one more each following morning, never above the cap. */
  | { type: 'growth'; start: number; capPerLevel: PerLevel };

export interface VariantDef {
  id: string;
  income?: IncomeDef;
  /** Percent taken off the price of stone buildings while this building stands. */
  stoneDiscountPct?: PerLevel;
  /** Health as a percent of the building's own; 130 means 30% more. */
  hpPct?: number;
  /** Gold added to the building's own income, by level. */
  incomeBonus?: PerLevel;
}

export interface BuildingDef {
  kind: BuildingKind;
  /** Price to build level 1, then to upgrade to level 2 and to level 3. */
  costs: PerLevel;
  hp: PerLevel;
  /** Hounds hunt economic buildings; a destroyed one pays nothing that morning. */
  economic: boolean;
  /** Stone buildings get the quarry discount. */
  stone: boolean;
  /** A destroyed building of this kind stays a ruin until repaired for gold instead of rebuilding in the morning. */
  ruinsWhenDestroyed: boolean;
  variants: readonly VariantDef[];
}

export interface EconomyDef {
  startGold: number;
  castleIncome: PerLevel;
  nights: number;
  /** Score for surviving a night, plus up to `nightScoreCastle` for the castle's remaining health. */
  nightScoreBase: number;
  nightScoreCastle: number;
}

export interface SpotDef {
  id: string;
  kind: Exclude<BuildingKind, 'castle'>;
  /** Top-left cell of the footprint. */
  x: number;
  y: number;
  /** Footprint size in cells; 1 when omitted. */
  w?: number;
  h?: number;
}

export interface GateDef {
  id: string;
  x: number;
  y: number;
  /** The first night on which enemies come through this gate. The wave schedule of a later plan must agree with it. */
  firstNight: number;
}

export interface LaneDef {
  gateId: string;
  /** Polyline in cell units, from the gate to the castle. Cell (x, y) has its centre at (x + 0.5, y + 0.5). */
  points: readonly Vec[];
  wallSpotId: string;
}

export interface LandDef {
  id: string;
  width: number;
  height: number;
  /** One string per row. '.' grass, '=' road, '#' impassable, '~' water. */
  cells: readonly string[];
  castle: Rect;
  spots: readonly SpotDef[];
  gates: readonly GateDef[];
  lanes: readonly LaneDef[];
}

export interface Content {
  economy: EconomyDef;
  buildings: Readonly<Record<BuildingKind, BuildingDef>>;
  lands: Readonly<Record<string, LandDef>>;
}

/** The castle is not a build spot; its building is stored under this id. */
export const CASTLE_SPOT = 'castle';
```

- [ ] **Step 3: Написать падающий тест случайных чисел**

`tests/sim/rng.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { nextRandom, nightSeed } from '../../src/sim';

describe('nextRandom', () => {
  it('gives the same sequence for the same seed', () => {
    const a = { rng: 7 };
    const b = { rng: 7 };
    const seqA = Array.from({ length: 5 }, () => nextRandom(a));
    const seqB = Array.from({ length: 5 }, () => nextRandom(b));
    expect(seqA).toEqual(seqB);
  });

  it('stays in [0, 1) and does not repeat a single value', () => {
    const h = { rng: 1 };
    const values = Array.from({ length: 1000 }, () => nextRandom(h));
    expect(values.every((v) => v >= 0 && v < 1)).toBe(true);
    expect(new Set(values).size).toBeGreaterThan(990);
  });

  it('gives different sequences for different seeds', () => {
    expect(nextRandom({ rng: 1 })).not.toBe(nextRandom({ rng: 2 }));
  });
});

describe('nightSeed', () => {
  it('is stable for the same battle and day', () => {
    expect(nightSeed(42, 3)).toBe(nightSeed(42, 3));
  });

  it('differs between days and between battles', () => {
    const seeds = new Set([nightSeed(42, 1), nightSeed(42, 2), nightSeed(42, 3), nightSeed(43, 1)]);
    expect(seeds.size).toBe(4);
  });

  it('is a 32-bit integer', () => {
    const s = nightSeed(123456789, 10);
    expect(Number.isInteger(s)).toBe(true);
    expect(s).toBe(s | 0);
  });
});
```

- [ ] **Step 4: Запустить и убедиться, что падает**

Run: `npx vitest run tests/sim/rng.test.ts`
Expected: FAIL, модуль `../../src/sim` не найден.

- [ ] **Step 5: Реализовать генератор и точку импорта**

`src/sim/rng.ts`:

```ts
/** Deterministic random numbers. The simulation never calls Math.random. */

/** Advances the generator stored in `holder.rng` and returns a number in [0, 1). Mulberry32. */
export function nextRandom(holder: { rng: number }): number {
  holder.rng = (holder.rng + 0x6d2b79f5) | 0;
  let t = holder.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Seed for one night, derived from the battle seed and the day, so a replayed night is identical. */
export function nightSeed(battleSeed: number, day: number): number {
  let h = (battleSeed ^ Math.imul(day, 0x9e3779b1)) | 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) | 0;
}
```

`src/sim/index.ts`:

```ts
export * from './defs';
export * from './rng';
```

- [ ] **Step 6: Запустить тесты и проверку типов**

Run: `npx vitest run tests/sim/rng.test.ts && npm run typecheck`
Expected: PASS, 6 тестов; проверка типов без сообщений.

- [ ] **Step 7: Commit**

```bash
git add package.json package-lock.json .npmrc tsconfig.json vite.config.ts src/sim tests/sim/rng.test.ts
git commit -m "feat(sim): project scaffold, definition types and seeded random numbers"
```

---

### Task 2: Сетка местности

**Files:**
- Create: `src/sim/grid.ts`
- Modify: `src/sim/index.ts`
- Test: `tests/sim/grid.test.ts`

**Interfaces:**
- Consumes: `LandDef` из `src/sim/defs.ts`.
- Produces: `interface Grid { w: number; h: number; blocked: Uint8Array }`, `buildGrid(land: LandDef): Grid`, `cellIndex(g, x, y): number`, `inBounds(g, x, y): boolean`, `isBlocked(g, x, y): boolean`, `flood(g: Grid, starts: readonly { x: number; y: number }[], extraBlocked: ReadonlySet<number>): Uint8Array`.

- [ ] **Step 1: Написать падающий тест**

`tests/sim/grid.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { buildGrid, cellIndex, flood, isBlocked, type LandDef } from '../../src/sim';

const land = (cells: string[], width = cells[0]?.length ?? 0, height = cells.length): LandDef => ({
  id: 'test', width, height, cells, castle: { x: 0, y: 0, w: 1, h: 1 }, spots: [], gates: [], lanes: [],
});

describe('buildGrid', () => {
  it('blocks rock and water and leaves grass and road open', () => {
    const g = buildGrid(land(['.=#~']));
    expect([0, 1, 2, 3].map((x) => isBlocked(g, x, 0))).toEqual([false, false, true, true]);
  });

  it('treats everything outside the map as blocked', () => {
    const g = buildGrid(land(['..', '..']));
    expect([isBlocked(g, -1, 0), isBlocked(g, 2, 0), isBlocked(g, 0, -1), isBlocked(g, 0, 2)]).toEqual([true, true, true, true]);
  });

  it('names the row when a row has the wrong length', () => {
    expect(() => buildGrid(land(['...', '..'], 3, 2))).toThrow(/row 1 has 2 cells, expected 3/);
  });

  it('names the number of rows when a row is missing', () => {
    expect(() => buildGrid(land(['...'], 3, 2))).toThrow(/1 rows, expected 2/);
  });

  it('names the cell when a character is unknown', () => {
    expect(() => buildGrid(land(['.x.']))).toThrow(/unknown cell 'x' at 1,0/);
  });
});

describe('flood', () => {
  const g = buildGrid(land(['..#..', '..#..', '.....']));

  it('reaches everything connected by 4-way steps', () => {
    const reached = flood(g, [{ x: 0, y: 0 }], new Set());
    expect(reached[cellIndex(g, 4, 0)]).toBe(1);
    expect(reached[cellIndex(g, 2, 0)]).toBe(0);
  });

  it('stops at extra blocked cells', () => {
    const reached = flood(g, [{ x: 0, y: 0 }], new Set([cellIndex(g, 2, 2)]));
    expect(reached[cellIndex(g, 1, 2)]).toBe(1);
    expect(reached[cellIndex(g, 4, 0)]).toBe(0);
  });

  it('reaches nothing from a blocked start', () => {
    expect(Array.from(flood(g, [{ x: 2, y: 0 }], new Set())).every((v) => v === 0)).toBe(true);
  });
});
```

- [ ] **Step 2: Запустить и убедиться, что падает**

Run: `npx vitest run tests/sim/grid.test.ts`
Expected: FAIL, `buildGrid` не экспортируется из `../../src/sim`.

- [ ] **Step 3: Реализовать сетку**

`src/sim/grid.ts`:

```ts
import type { LandDef } from './defs';

export interface Grid {
  w: number;
  h: number;
  /** 1 where terrain is impassable, row by row. */
  blocked: Uint8Array;
}

const KNOWN = new Set(['.', '=', '#', '~']);

/** Builds the terrain grid of a land. Throws on malformed data: that is an authoring error. */
export function buildGrid(land: LandDef): Grid {
  if (land.cells.length !== land.height) {
    throw new Error(`${land.id}: ${land.cells.length} rows, expected ${land.height}`);
  }
  const blocked = new Uint8Array(land.width * land.height);
  land.cells.forEach((row, y) => {
    if (row.length !== land.width) {
      throw new Error(`${land.id}: row ${y} has ${row.length} cells, expected ${land.width}`);
    }
    for (let x = 0; x < row.length; x += 1) {
      const c = row[x];
      if (!KNOWN.has(c)) throw new Error(`${land.id}: unknown cell '${c}' at ${x},${y}`);
      if (c === '#' || c === '~') blocked[y * land.width + x] = 1;
    }
  });
  return { w: land.width, h: land.height, blocked };
}

export const cellIndex = (g: Grid, x: number, y: number): number => y * g.w + x;

export const inBounds = (g: Grid, x: number, y: number): boolean => x >= 0 && y >= 0 && x < g.w && y < g.h;

/** Out-of-bounds counts as blocked. */
export const isBlocked = (g: Grid, x: number, y: number): boolean =>
  !inBounds(g, x, y) || g.blocked[cellIndex(g, x, y)] === 1;

/** Cells reachable from `starts` by 4-way steps, never entering terrain or `extraBlocked` cells. */
export function flood(g: Grid, starts: readonly { x: number; y: number }[], extraBlocked: ReadonlySet<number>): Uint8Array {
  const reached = new Uint8Array(g.w * g.h);
  const queue: number[] = [];
  const visit = (x: number, y: number) => {
    if (isBlocked(g, x, y)) return;
    const i = cellIndex(g, x, y);
    if (reached[i] || extraBlocked.has(i)) return;
    reached[i] = 1;
    queue.push(i);
  };
  for (const s of starts) visit(s.x, s.y);
  for (let head = 0; head < queue.length; head += 1) {
    const i = queue[head];
    const x = i % g.w;
    const y = (i - x) / g.w;
    visit(x + 1, y);
    visit(x - 1, y);
    visit(x, y + 1);
    visit(x, y - 1);
  }
  return reached;
}
```

Добавить в `src/sim/index.ts` строку:

```ts
export * from './grid';
```

- [ ] **Step 4: Запустить тесты и проверку типов**

Run: `npx vitest run tests/sim/grid.test.ts && npm run typecheck`
Expected: PASS, 8 тестов.

- [ ] **Step 5: Commit**

```bash
git add src/sim/grid.ts src/sim/index.ts tests/sim/grid.test.ts
git commit -m "feat(sim): terrain grid and flood fill"
```

---

### Task 3: Мир боя, основания зданий и расстояние до линии

**Files:**
- Create: `src/sim/world.ts`, `src/sim/lanes.ts`
- Modify: `src/sim/index.ts`
- Test: `tests/sim/world.test.ts`

**Interfaces:**
- Consumes: `Content`, `LandDef`, `SpotDef`, `LaneDef`, `Rect`, `Vec`, `CASTLE_SPOT` из задачи 1; `buildGrid`, `Grid` из задачи 2.
- Produces (из `world.ts`):
  - `interface World { content: Content; land: LandDef; grid: Grid; spots: ReadonlyMap<string, SpotDef> }`
  - `createWorld(content: Content, landId: string): World` — бросает `unknown land: <id>`
  - `footprintOf(world: World, spotId: string): Rect | null` — основание здания на точке или замка
  - `centreOf(r: Rect): Vec`, `cellsOf(r: Rect): Vec[]`
- Produces (из `lanes.ts`):
  - `distanceToPolyline(points: readonly Vec[], p: Vec): number`
  - `spotsNearLane(world: World, lane: LaneDef, radius: number): string[]` — точки, центр основания которых не дальше `radius` от линии (граница включена), без стены самой линии, в порядке земли

`World` — это всё, что за бой не меняется. Он строится один раз и передаётся рядом с состоянием во все функции симуляции. В сохранение не попадает: по сохранению он строится заново. План 3 добавит в него то, что нужно бою (длины линий, поля расстояний).

- [ ] **Step 1: Написать падающий тест**

Тест работает на маленькой выдуманной земле, чтобы не зависеть от данных игры.

`tests/sim/world.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  CASTLE_SPOT, cellsOf, centreOf, createWorld, distanceToPolyline, footprintOf, spotsNearLane,
  type Content, type LandDef,
} from '../../src/sim';

const land: LandDef = {
  id: 'test',
  width: 8,
  height: 7,
  cells: ['........', '........', '........', '========', '........', '........', '........'],
  castle: { x: 6, y: 3, w: 2, h: 2 },
  spots: [
    { id: 'near', kind: 'tower', x: 2, y: 1 },   // centre 2 cells above the lane
    { id: 'far', kind: 'tower', x: 2, y: 6 },    // centre 3 cells below the lane
    { id: 'gate', kind: 'wall', x: 4, y: 2, h: 3 },
  ],
  gates: [{ id: 'west', x: 0, y: 3, firstNight: 1 }],
  lanes: [{ gateId: 'west', wallSpotId: 'gate', points: [{ x: 0.5, y: 3.5 }, { x: 5.5, y: 3.5 }] }],
};
const content = { lands: { test: land } } as unknown as Content;
const world = createWorld(content, 'test');

describe('createWorld', () => {
  it('holds the land, its grid and its spots by id', () => {
    expect(world.land).toBe(land);
    expect([world.grid.w, world.grid.h]).toEqual([8, 7]);
    expect(world.spots.get('near')).toBe(land.spots[0]);
  });

  it('refuses an unknown land, including names every object has', () => {
    expect(() => createWorld(content, 'nowhere')).toThrow(/unknown land: nowhere/);
    expect(() => createWorld(content, 'toString')).toThrow(/unknown land: toString/);
  });
});

describe('footprints', () => {
  it('are one cell unless the spot says otherwise, and the castle has its own', () => {
    expect(footprintOf(world, 'near')).toEqual({ x: 2, y: 1, w: 1, h: 1 });
    expect(footprintOf(world, 'gate')).toEqual({ x: 4, y: 2, w: 1, h: 3 });
    expect(footprintOf(world, CASTLE_SPOT)).toEqual({ x: 6, y: 3, w: 2, h: 2 });
    expect(footprintOf(world, 'nope')).toBeNull();
  });

  it('have a centre and a list of cells', () => {
    expect(centreOf({ x: 6, y: 3, w: 2, h: 2 })).toEqual({ x: 7, y: 4 });
    expect(centreOf({ x: 2, y: 1, w: 1, h: 1 })).toEqual({ x: 2.5, y: 1.5 });
    expect(cellsOf({ x: 4, y: 2, w: 1, h: 3 })).toEqual([{ x: 4, y: 2 }, { x: 4, y: 3 }, { x: 4, y: 4 }]);
  });
});

describe('lanes', () => {
  it('measure the distance to the nearest point of the line, ends included', () => {
    const line = [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }];
    expect(distanceToPolyline(line, { x: 2, y: 2 })).toBe(2);
    expect(distanceToPolyline(line, { x: -3, y: 4 })).toBe(5);
    expect(distanceToPolyline(line, { x: 5, y: 2 })).toBe(1);
    expect(distanceToPolyline(line, { x: 4, y: 1 })).toBe(0);
  });

  it('count a spot as near when its centre is exactly at the radius, and never count the lane\'s own wall', () => {
    expect(spotsNearLane(world, land.lanes[0], 2)).toEqual(['near']);
    expect(spotsNearLane(world, land.lanes[0], 1.99)).toEqual([]);
    expect(spotsNearLane(world, land.lanes[0], 3)).toEqual(['near', 'far']);
  });
});
```

- [ ] **Step 2: Запустить и убедиться, что падает**

Run: `npx vitest run tests/sim/world.test.ts`
Expected: FAIL, `createWorld` не экспортируется.

- [ ] **Step 3: Реализовать**

`src/sim/world.ts`:

```ts
import { CASTLE_SPOT, type Content, type LandDef, type Rect, type SpotDef, type Vec } from './defs';
import { buildGrid, type Grid } from './grid';

/**
 * Everything about one battle that never changes while it is played: the game data, the land and
 * what is derived from them. Built once per battle; never saved.
 */
export interface World {
  content: Content;
  land: LandDef;
  grid: Grid;
  spots: ReadonlyMap<string, SpotDef>;
}

export function createWorld(content: Content, landId: string): World {
  if (!Object.hasOwn(content.lands, landId)) throw new Error(`unknown land: ${landId}`);
  const land = content.lands[landId];
  return { content, land, grid: buildGrid(land), spots: new Map(land.spots.map((s) => [s.id, s])) };
}

/** Cells taken by the building on a spot, or by the castle. Null for an id the land does not have. */
export function footprintOf(world: World, spotId: string): Rect | null {
  if (spotId === CASTLE_SPOT) return world.land.castle;
  const spot = world.spots.get(spotId);
  return spot ? { x: spot.x, y: spot.y, w: spot.w ?? 1, h: spot.h ?? 1 } : null;
}

/** Centre of a block of cells, in cell units. Cell (x, y) has its centre at (x + 0.5, y + 0.5). */
export const centreOf = (r: Rect): Vec => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

export function cellsOf(r: Rect): Vec[] {
  const out: Vec[] = [];
  for (let y = r.y; y < r.y + r.h; y += 1) {
    for (let x = r.x; x < r.x + r.w; x += 1) out.push({ x, y });
  }
  return out;
}
```

`src/sim/lanes.ts`:

```ts
import type { LaneDef, Vec } from './defs';
import { centreOf, footprintOf, type World } from './world';

/** Shortest distance from a point to a polyline, in cells. */
export function distanceToPolyline(points: readonly Vec[], p: Vec): number {
  let best = Infinity;
  for (let i = 0; i + 1 < points.length; i += 1) {
    const a = points[i], b = points[i + 1];
    const dx = b.x - a.x, dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
    best = Math.min(best, Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t)));
  }
  return best;
}

/**
 * Spots that enemies walking a lane can reach without leaving it: those whose footprint centre lies
 * within `radius` cells of the lane, the boundary included. The lane's own wall is not listed: it
 * stands on the lane. Returned in the land's spot order.
 */
export function spotsNearLane(world: World, lane: LaneDef, radius: number): string[] {
  return world.land.spots
    .filter((s) => s.id !== lane.wallSpotId)
    .filter((s) => distanceToPolyline(lane.points, centreOf(footprintOf(world, s.id)!)) <= radius + 1e-9)
    .map((s) => s.id);
}
```

Добавить в `src/sim/index.ts` строки:

```ts
export * from './lanes';
export * from './world';
```

- [ ] **Step 4: Запустить тесты и проверку типов**

Run: `npx vitest run tests/sim/world.test.ts && npm run typecheck`
Expected: PASS, 6 тестов.

- [ ] **Step 5: Commit**

```bash
git add src/sim/world.ts src/sim/lanes.ts src/sim/index.ts tests/sim/world.test.ts
git commit -m "feat(sim): battle world, footprints and distance to lanes"
```

---

### Task 4: Данные — экономика, здания, первая земля, тексты

**Files:**
- Create: `src/content/economy.ts`, `src/content/buildings.ts`, `src/content/lands/greenford.ts`, `src/content/strings.ru.ts`, `src/content/index.ts`
- Test: `tests/content/greenford.test.ts`, `tests/content/content.test.ts`

**Interfaces:**
- Consumes: типы из `src/sim/defs.ts`; `cellIndex`, `flood`, `isBlocked` из задачи 2; `createWorld`, `footprintOf`, `cellsOf`, `spotsNearLane` из задачи 3.
- Produces: `CONTENT: Content` и `STR: Record<string, string>` из `src/content` (файл `index.ts`); `GREENFORD: LandDef` из `src/content/lands/greenford.ts`.
- Идентификаторы вариантов: `citadel`, `court` (замок); `windmill`, `granary` (мельница); `goldmine`, `quarry` (рудник); `bowmen`, `crossbowmen` (лучники); `spearmen`, `shieldbearers` (пехота); `arrowtower`, `catapult` (башня); `wall` (стена).
- Идентификаторы точек: `M1`, `M2`, `T1`–`T4`, `W1`–`W3`, `R1`, `R2`, `BA1`, `BA2`, `BI1`, `BI2`. Ворота: `west`, `east`, `north`.

Карта устроена так: два скальных гребня (столбцы 7 и 18) и изгородь (строка 3) делят её на двор вокруг замка и три внешних поля. Каждое поле соединено с двором одним проходом шириной три клетки, и каждый проход — одна точка под стену с основанием 1×3 или 3×1. Поэтому стена действительно перекрывает проход.

```
       0         1         2
       01234567890123456789012345
    0  .......#....=.....#.......      # скала, изгородь   ~ река
    1  .......#....=.....#.......      = дорога            C замок 2×2
    2  .......#....=.....#.......      W стена (точка 1×3 или 3×1)
    3  .......####WWW#####.......      M мельница  R рудник  T башня
    4  .......#.M..=.....#.......      A казарма лучников  I казарма пехоты
    5  .....A.#....=..T..#.I.....
    6  ..R....W....=.....W....R..
    7  =======W====CC====W=======
    8  .......W....CC....W.......
    9  ...T.I.#..T.......#.A.T...
   10  .......#.......M..#.......
   11  .......#..........#.......
   12  .......#..........#.......
   13  .......#..........#.......
   14  ~~~~~~~~~~~~~~~~~~~~~~~~~~
```

- [ ] **Step 1: Написать падающие тесты данных**

`tests/content/greenford.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { CASTLE_SPOT, cellIndex, cellsOf, createWorld, flood, footprintOf, isBlocked, spotsNearLane, type Vec } from '../../src/sim';

const WORLD = createWorld(CONTENT, 'greenford');
const { land, grid } = WORLD;
const cells = (spotId: string) => cellsOf(footprintOf(WORLD, spotId)!);
const wallCells = () => new Set(land.spots.filter((s) => s.kind === 'wall').flatMap((s) => cells(s.id)).map((c) => cellIndex(grid, c.x, c.y)));
const cellOf = (p: Vec) => ({ x: Math.floor(p.x), y: Math.floor(p.y) });

/** Points every quarter of a cell along a polyline. */
function samples(points: readonly Vec[]): Vec[] {
  const out: Vec[] = [];
  for (let i = 0; i + 1 < points.length; i += 1) {
    const a = points[i], b = points[i + 1];
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) * 4);
    for (let k = 0; k <= steps; k += 1) out.push({ x: a.x + ((b.x - a.x) * k) / steps, y: a.y + ((b.y - a.y) * k) / steps });
  }
  return out;
}

const castleCells = () => cells(CASTLE_SPOT);

/** Open cells that touch the castle. */
const aroundCastle = () =>
  castleCells()
    .flatMap((c) => [{ x: c.x + 1, y: c.y }, { x: c.x - 1, y: c.y }, { x: c.x, y: c.y + 1 }, { x: c.x, y: c.y - 1 }])
    .filter((c) => !castleCells().some((k) => k.x === c.x && k.y === c.y));

describe('greenford', () => {
  it('is 26×15 and well-formed', () => {
    expect([grid.w, grid.h]).toEqual([26, 15]);
  });

  it('has 15 spots: 2 mills, 2 mines, 4 barracks, 4 towers, 3 walls', () => {
    const count = (kind: string) => land.spots.filter((s) => s.kind === kind).length;
    expect(land.spots).toHaveLength(15);
    expect(new Set(land.spots.map((s) => s.id)).size).toBe(15);
    expect({ mill: count('mill'), mine: count('mine'), archers: count('archers'), infantry: count('infantry'), tower: count('tower'), wall: count('wall') })
      .toEqual({ mill: 2, mine: 2, archers: 2, infantry: 2, tower: 4, wall: 3 });
  });

  it('puts every footprint and the castle on open ground, with no two on the same cell', () => {
    const taken = new Set<number>();
    for (const c of [...land.spots.flatMap((s) => cells(s.id)), ...castleCells()]) {
      expect(isBlocked(grid, c.x, c.y)).toBe(false);
      const i = cellIndex(grid, c.x, c.y);
      expect(taken.has(i)).toBe(false);
      taken.add(i);
    }
  });

  it('opens the west and east gates on night 1 and the north gate on night 5', () => {
    expect(Object.fromEntries(land.gates.map((g) => [g.id, g.firstNight]))).toEqual({ west: 1, east: 1, north: 5 });
  });

  it('gives every gate one lane that starts in the gate cell and ends next to the castle', () => {
    expect(land.lanes.map((l) => l.gateId).sort()).toEqual(land.gates.map((g) => g.id).sort());
    for (const lane of land.lanes) {
      const gate = land.gates.find((g) => g.id === lane.gateId)!;
      expect(cellOf(lane.points[0])).toEqual({ x: gate.x, y: gate.y });
      const end = cellOf(lane.points.at(-1)!);
      expect(aroundCastle().some((c) => c.x === end.x && c.y === end.y)).toBe(true);
    }
  });

  it('runs every lane over open cells only', () => {
    for (const lane of land.lanes) {
      for (const p of samples(lane.points)) {
        const c = cellOf(p);
        expect(isBlocked(grid, c.x, c.y), `${lane.gateId} at ${p.x},${p.y}`).toBe(false);
      }
    }
  });

  it('puts exactly one wall spot on each lane, and no other spot on any lane', () => {
    const walls = land.spots.filter((s) => s.kind === 'wall').map((s) => s.id).sort();
    expect(land.lanes.map((l) => l.wallSpotId).sort()).toEqual(walls);
    for (const lane of land.lanes) {
      const crossed = new Set(samples(lane.points).map((p) => cellIndex(grid, cellOf(p).x, cellOf(p).y)));
      const onLane = land.spots.filter((s) => cells(s.id).some((c) => crossed.has(cellIndex(grid, c.x, c.y)))).map((s) => s.id);
      expect(onLane).toEqual([lane.wallSpotId]);
    }
  });

  it('seals the castle yard when all three walls stand: mills and inner towers inside, the rest outside', () => {
    const yard = flood(grid, aroundCastle(), wallCells());
    const inside = (id: string) => cells(id).every((c) => yard[cellIndex(grid, c.x, c.y)] === 1);
    expect(['M1', 'M2', 'T1', 'T2'].map(inside)).toEqual([true, true, true, true]);
    expect(['R1', 'R2', 'T3', 'T4', 'BA1', 'BA2', 'BI1', 'BI2'].map(inside)).toEqual(Array(8).fill(false));
    for (const gate of land.gates) expect(yard[cellIndex(grid, gate.x, gate.y)]).toBe(0);
  });

  it('lets every gate reach the castle when no wall is built', () => {
    const open = flood(grid, aroundCastle(), new Set());
    for (const gate of land.gates) expect(open[cellIndex(grid, gate.x, gate.y)]).toBe(1);
  });

  it('puts each mine in the field of a gate that is open from the first night', () => {
    for (const [mine, gateId] of [['R1', 'west'], ['R2', 'east']] as const) {
      const gate = land.gates.find((g) => g.id === gateId)!;
      const field = flood(grid, [gate], wallCells());
      const at = cells(mine)[0];
      expect(field[cellIndex(grid, at.x, at.y)]).toBe(1);
      expect(gate.firstNight).toBe(1);
    }
  });

  it('makes every pass three cells wide and fills it with its wall', () => {
    for (const lane of land.lanes) {
      const wall = footprintOf(WORLD, lane.wallSpotId)!;
      expect(Math.max(wall.w, wall.h)).toBe(3);
      expect(Math.min(wall.w, wall.h)).toBe(1);
      // One step past either end of the wall is rock: nothing walks around it.
      const along = wall.w === 3 ? { x: 1, y: 0 } : { x: 0, y: 1 };
      expect(isBlocked(grid, wall.x - along.x, wall.y - along.y)).toBe(true);
      expect(isBlocked(grid, wall.x + along.x * 3, wall.y + along.y * 3)).toBe(true);
    }
  });

  // Enemies that keep to a lane attack buildings whose centre is within 2 cells of it (spec 6.2).
  it('exposes the outer fields and the inner towers to the lanes, and keeps the mills out of reach', () => {
    const near = Object.fromEntries(land.lanes.map((l) => [l.gateId, spotsNearLane(WORLD, l, 2)]));
    expect(near).toEqual({
      west: ['T2', 'R1', 'T3', 'BA2', 'BI1'],
      east: ['T1', 'R2', 'T4', 'BI2', 'BA1'],
      north: [],
    });
  });

  it('is the only land so far', () => {
    expect(Object.keys(CONTENT.lands)).toEqual(['greenford']);
  });
});
```

`tests/content/content.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { CONTENT, STR } from '../../src/content';
import type { BuildingKind } from '../../src/sim';

const kinds = Object.keys(CONTENT.buildings) as BuildingKind[];

describe('buildings', () => {
  it('are stored under their own kind', () => {
    for (const kind of kinds) expect(CONTENT.buildings[kind].kind).toBe(kind);
  });

  it('have unique variant ids across the whole game', () => {
    const ids = kinds.flatMap((k) => CONTENT.buildings[k].variants.map((v) => v.id));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('offer two variants each, except the wall, which has one', () => {
    for (const kind of kinds) expect(CONTENT.buildings[kind].variants).toHaveLength(kind === 'wall' ? 1 : 2);
  });

  it('get stronger with every level', () => {
    for (const kind of kinds) {
      const [a, b, c] = CONTENT.buildings[kind].hp;
      expect(a < b && b < c).toBe(true);
    }
  });

  it('cost 310 gold in total on the first land, castle included', () => {
    const full = (kind: BuildingKind) => CONTENT.buildings[kind].costs.reduce((a, b) => a + b, 0);
    const spots = CONTENT.lands.greenford.spots.reduce((sum, s) => sum + full(s.kind), 0);
    expect(spots + full('castle')).toBe(310);
  });

  it('leave a ruin only where a mine stood', () => {
    expect(kinds.filter((k) => CONTENT.buildings[k].ruinsWhenDestroyed)).toEqual(['mine']);
  });

  it('give income only through economic buildings', () => {
    for (const kind of kinds) {
      const paying = CONTENT.buildings[kind].variants.some((v) => v.income);
      expect(paying).toBe(CONTENT.buildings[kind].economic);
    }
  });
});

describe('strings', () => {
  it('name every building, every variant and every land', () => {
    const keys = [
      ...kinds.map((k) => `building.${k}`),
      ...kinds.flatMap((k) => CONTENT.buildings[k].variants.flatMap((v) => [`variant.${v.id}.name`, `variant.${v.id}.desc`])),
      ...Object.keys(CONTENT.lands).map((id) => `land.${id}`),
    ];
    for (const key of keys) expect(STR[key], key).toMatch(/\S/);
  });
});
```

- [ ] **Step 2: Запустить и убедиться, что падают**

Run: `npx vitest run tests/content`
Expected: FAIL, модули `src/content` не найдены.

- [ ] **Step 3: Записать данные**

`src/content/economy.ts`:

```ts
import type { EconomyDef } from '../sim/defs';

export const ECONOMY: EconomyDef = {
  startGold: 12,
  castleIncome: [3, 5, 8],
  nights: 10,
  nightScoreBase: 500,
  nightScoreCastle: 500,
};
```

`src/content/buildings.ts`:

```ts
import type { BuildingDef, BuildingKind } from '../sim/defs';

/** Starting values; tuned later by the balance runner. */
export const BUILDINGS: Record<BuildingKind, BuildingDef> = {
  castle: {
    kind: 'castle',
    costs: [0, 10, 16],
    hp: [800, 1300, 1900],
    economic: false,
    stone: true,
    ruinsWhenDestroyed: false,
    variants: [{ id: 'citadel', hpPct: 130 }, { id: 'court', incomeBonus: [0, 2, 3] }],
  },
  mill: {
    kind: 'mill',
    costs: [6, 7, 9],
    hp: [150, 225, 330],
    economic: true,
    stone: false,
    ruinsWhenDestroyed: false,
    variants: [
      { id: 'windmill', income: { type: 'flat', perLevel: [2, 4, 6] } },
      { id: 'granary', income: { type: 'growth', start: 0, capPerLevel: [3, 5, 7] } },
    ],
  },
  mine: {
    kind: 'mine',
    costs: [9, 10, 12],
    hp: [200, 300, 440],
    economic: true,
    stone: false,
    ruinsWhenDestroyed: true,
    variants: [
      { id: 'goldmine', income: { type: 'flat', perLevel: [4, 7, 10] } },
      { id: 'quarry', income: { type: 'flat', perLevel: [3, 5, 7] }, stoneDiscountPct: [25, 35, 50] },
    ],
  },
  archers: {
    kind: 'archers',
    costs: [5, 6, 9],
    hp: [250, 375, 550],
    economic: false,
    stone: false,
    ruinsWhenDestroyed: false,
    variants: [{ id: 'bowmen' }, { id: 'crossbowmen' }],
  },
  infantry: {
    kind: 'infantry',
    costs: [5, 6, 9],
    hp: [250, 375, 550],
    economic: false,
    stone: false,
    ruinsWhenDestroyed: false,
    variants: [{ id: 'spearmen' }, { id: 'shieldbearers' }],
  },
  tower: {
    kind: 'tower',
    costs: [4, 5, 8],
    hp: [250, 375, 550],
    economic: false,
    stone: true,
    ruinsWhenDestroyed: false,
    variants: [{ id: 'arrowtower' }, { id: 'catapult' }],
  },
  wall: {
    kind: 'wall',
    costs: [2, 3, 5],
    hp: [300, 600, 1000],
    economic: false,
    stone: true,
    ruinsWhenDestroyed: false,
    variants: [{ id: 'wall' }],
  },
};
```

`src/content/lands/greenford.ts`:

```ts
import type { LandDef } from '../../sim/defs';

/**
 * «Зелёный брод». 26×15 cells. Two rock ridges (columns 7 and 18) and one hedge (row 3) cut the map
 * into an inner yard around the castle and three outer fields. Each field joins the yard through one
 * pass three cells wide, and each pass is one wall spot.
 */
export const GREENFORD: LandDef = {
  id: 'greenford',
  width: 26,
  height: 15,
  cells: [
    '.......#....=.....#.......', // 0
    '.......#....=.....#.......', // 1
    '.......#....=.....#.......', // 2
    '.......####.=.#####.......', // 3
    '.......#....=.....#.......', // 4
    '.......#....=.....#.......', // 5
    '............=.............', // 6
    '============..============', // 7
    '..........................', // 8
    '.......#..........#.......', // 9
    '.......#..........#.......', // 10
    '.......#..........#.......', // 11
    '.......#..........#.......', // 12
    '.......#..........#.......', // 13
    '~~~~~~~~~~~~~~~~~~~~~~~~~~', // 14
  ],
  castle: { x: 12, y: 7, w: 2, h: 2 },
  spots: [
    // Inner yard, behind the walls. The mills are out of reach of the lanes; the towers are not.
    { id: 'M1', kind: 'mill', x: 9, y: 4 },
    { id: 'M2', kind: 'mill', x: 15, y: 10 },
    { id: 'T1', kind: 'tower', x: 15, y: 5 },
    { id: 'T2', kind: 'tower', x: 10, y: 9 },
    // The passes.
    { id: 'W1', kind: 'wall', x: 7, y: 6, h: 3 },
    { id: 'W2', kind: 'wall', x: 18, y: 6, h: 3 },
    { id: 'W3', kind: 'wall', x: 11, y: 3, w: 3 },
    // West field: everything here is within reach of the west lane.
    { id: 'R1', kind: 'mine', x: 2, y: 6 },
    { id: 'T3', kind: 'tower', x: 3, y: 9 },
    { id: 'BA2', kind: 'archers', x: 5, y: 5 },
    { id: 'BI1', kind: 'infantry', x: 5, y: 9 },
    // East field: everything here is within reach of the east lane.
    { id: 'R2', kind: 'mine', x: 23, y: 6 },
    { id: 'T4', kind: 'tower', x: 22, y: 9 },
    { id: 'BI2', kind: 'infantry', x: 20, y: 5 },
    { id: 'BA1', kind: 'archers', x: 20, y: 9 },
  ],
  gates: [
    { id: 'west', x: 0, y: 7, firstNight: 1 },
    { id: 'east', x: 25, y: 7, firstNight: 1 },
    { id: 'north', x: 12, y: 0, firstNight: 5 },
  ],
  lanes: [
    { gateId: 'west', wallSpotId: 'W1', points: [{ x: 0.5, y: 7.5 }, { x: 11.5, y: 7.5 }] },
    { gateId: 'east', wallSpotId: 'W2', points: [{ x: 25.5, y: 7.5 }, { x: 14.5, y: 7.5 }] },
    { gateId: 'north', wallSpotId: 'W3', points: [{ x: 12.5, y: 0.5 }, { x: 12.5, y: 6.5 }] },
  ],
};
```

`src/content/strings.ru.ts`:

```ts
/** Every text the player sees. Keys: building.<kind>, variant.<id>.name, variant.<id>.desc, land.<id>. */
export const STR: Record<string, string> = {
  'land.greenford': 'Зелёный брод',

  'building.castle': 'Замок',
  'building.mill': 'Мельница',
  'building.mine': 'Рудник',
  'building.archers': 'Казарма лучников',
  'building.infantry': 'Казарма пехоты',
  'building.tower': 'Башня',
  'building.wall': 'Стена',

  'variant.citadel.name': 'Цитадель',
  'variant.citadel.desc': 'Больше здоровья. Замок сам стреляет по врагам.',
  'variant.court.name': 'Королевский двор',
  'variant.court.desc': 'Больше дохода. Король возрождается вдвое быстрее.',

  'variant.windmill.name': 'Ветряная мельница',
  'variant.windmill.desc': 'Ровный доход с первого утра.',
  'variant.granary.name': 'Амбар',
  'variant.granary.desc': 'Доход растёт каждое утро. Если амбар разрушат, счёт начнётся заново.',

  'variant.goldmine.name': 'Золотой прииск',
  'variant.goldmine.desc': 'Самый большой доход. Разрушенный рудник чинится только за золото.',
  'variant.quarry.name': 'Каменоломня',
  'variant.quarry.desc': 'Доход меньше, зато стены, башни и замок дешевле.',

  'variant.bowmen.name': 'Лучники',
  'variant.bowmen.desc': 'Четыре стрелка. Хороши против толпы лёгких врагов.',
  'variant.crossbowmen.name': 'Арбалетчики',
  'variant.crossbowmen.desc': 'Три стрелка. Стреляют редко, но пробивают броню.',

  'variant.spearmen.name': 'Копейщики',
  'variant.spearmen.desc': 'Четыре бойца. Держат линию и ловят быстрых врагов.',
  'variant.shieldbearers.name': 'Щитоносцы',
  'variant.shieldbearers.desc': 'Три бойца в броне. Принимают удар на себя.',

  'variant.arrowtower.name': 'Стрелковая башня',
  'variant.arrowtower.desc': 'Часто стреляет по одной цели.',
  'variant.catapult.name': 'Камнемёт',
  'variant.catapult.desc': 'Редко бьёт по площади. Вблизи бесполезен.',

  'variant.wall.name': 'Стена',
  'variant.wall.desc': 'Перекрывает дорогу. Враги не пройдут, пока не сломают.',
};
```

`src/content/index.ts`:

```ts
import type { Content } from '../sim/defs';
import { BUILDINGS } from './buildings';
import { ECONOMY } from './economy';
import { GREENFORD } from './lands/greenford';

export const CONTENT: Content = {
  economy: ECONOMY,
  buildings: BUILDINGS,
  lands: { [GREENFORD.id]: GREENFORD },
};

export { STR } from './strings.ru';
```

- [ ] **Step 4: Запустить тесты и проверку типов**

Run: `npx vitest run tests/content && npm run typecheck`
Expected: PASS, 21 тест (13 + 8).

Если падает тест про досягаемость с линий — не править ожидаемый набор под данные: набор выбран намеренно (раздел «Решения, которых нет в спеке»). Править координаты точки.

- [ ] **Step 5: Commit**

```bash
git add src/content tests/content
git commit -m "feat(content): economy, buildings, first land and strings"
```

---

### Task 5: Состояние игры

**Files:**
- Create: `src/sim/state.ts`
- Modify: `src/sim/index.ts`
- Test: `tests/sim/state.test.ts`

**Interfaces:**
- Consumes: `BuildingKind`, `Level`, `CASTLE_SPOT` из `src/sim/defs.ts`; `nightSeed` из задачи 1; `World` из задачи 3; `CONTENT` из `src/content`.
- Produces: `Phase`, `BuildingState`, `DamageSource`, `GameEvent`, `Loadout`, `GameState`, `NewGameOptions`, `createGame(world: World, opts: NewGameOptions): GameState`, `emit(state: GameState, event: GameEvent): void`, `drainEvents(state: GameState): GameEvent[]`.

- [ ] **Step 1: Написать падающий тест**

`tests/sim/state.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { CASTLE_SPOT, createGame, createWorld, drainEvents, emit, nightSeed } from '../../src/sim';

const world = createWorld(CONTENT, 'greenford');

describe('createGame', () => {
  it('starts on day 1 with the starting gold and a level 1 castle without a variant', () => {
    const s = createGame(world, { seed: 42 });
    expect(s).toMatchObject({ landId: 'greenford', day: 1, phase: 'day', gold: 12, nightScores: [], dayTicksLeft: null });
    expect(Object.keys(s.buildings)).toEqual([CASTLE_SPOT]);
    expect(s.buildings[CASTLE_SPOT]).toMatchObject({ kind: 'castle', level: 1, variantId: null, hp: 800, ruined: false });
  });

  it('seeds the generator from the battle seed and the day, and keeps the seed a 32-bit integer', () => {
    expect(createGame(world, { seed: 42 }).rng).toBe(nightSeed(42, 1));
    expect(createGame(world, { seed: 2 ** 32 + 5 }).seed).toBe(5);
  });
});

describe('events', () => {
  it('are returned once, in the order they were recorded', () => {
    const s = createGame(world, { seed: 42 });
    emit(s, { type: 'dayStarted', day: 1 });
    emit(s, { type: 'built', spotId: 'M1' });
    expect(drainEvents(s)).toEqual([{ type: 'dayStarted', day: 1 }, { type: 'built', spotId: 'M1' }]);
    expect(drainEvents(s)).toEqual([]);
  });
});
```

- [ ] **Step 2: Запустить и убедиться, что падает**

Run: `npx vitest run tests/sim/state.test.ts`
Expected: FAIL, `createGame` не экспортируется.

- [ ] **Step 3: Реализовать состояние**

`src/sim/state.ts`:

```ts
import { CASTLE_SPOT, type BuildingKind, type Level } from './defs';
import { nightSeed } from './rng';
import type { World } from './world';

export type Phase = 'day' | 'night' | 'won' | 'lost';

export interface BuildingState {
  spotId: string;
  kind: BuildingKind;
  /** The castle has no variant until it reaches level 2. */
  variantId: string | null;
  level: Level;
  hp: number;
  /** A ruin gives nothing and stays so until repaired for gold. */
  ruined: boolean;
  /** Set when the building falls during the current night; cleared in the morning. */
  destroyedTonight: boolean;
  /** Mornings counted by growth-type income (granary); it stops one past the cap of the current level. */
  growth: number;
}

/** Who caused damage and how. At most one id is set; none means a cause outside the game, such as a test. */
export interface DamageSource {
  unitId?: number;
  spotId?: string;
  modId?: string;
  via: 'attack' | 'ability' | 'effect';
}

export type GameEvent =
  | { type: 'built'; spotId: string }
  | { type: 'upgraded'; spotId: string; level: Level }
  | { type: 'repaired'; spotId: string }
  | { type: 'buildingDestroyed'; spotId: string; source: DamageSource }
  | { type: 'income'; spotId: string; amount: number }
  | { type: 'nightStarted'; day: number }
  | { type: 'nightEnded'; day: number; score: number }
  | { type: 'dayStarted'; day: number }
  | { type: 'battleEnded'; result: 'won' | 'lost' };

export interface Loadout {
  perks: string[];
  mutations: string[];
}

export interface GameState {
  landId: string;
  /** Seed of the whole battle. */
  seed: number;
  /** Current generator state. Reset from the battle seed and the day every morning and when a night starts. */
  rng: number;
  /** 1-based. Day N is followed by night N. */
  day: number;
  phase: Phase;
  gold: number;
  /** Keyed by spot id; the castle is under CASTLE_SPOT. Read it through buildingAt and buildingsInOrder. */
  buildings: Record<string, BuildingState>;
  /** One entry per survived night. */
  nightScores: number[];
  loadout: Loadout;
  /** Private state of perks and mutations, keyed by their id. */
  modState: Record<string, unknown>;
  /** Simulation steps left in the day when a mutation limits it; null when the day is unlimited. */
  dayTicksLeft: number | null;
  /** Things that happened since the last drain. Not saved. */
  events: GameEvent[];
}

export interface NewGameOptions {
  seed: number;
  loadout?: Loadout;
}

export function createGame(world: World, opts: NewGameOptions): GameState {
  const seed = opts.seed | 0;
  return {
    landId: world.land.id,
    seed,
    rng: nightSeed(seed, 1),
    day: 1,
    phase: 'day',
    gold: world.content.economy.startGold,
    buildings: {
      [CASTLE_SPOT]: {
        spotId: CASTLE_SPOT,
        kind: 'castle',
        variantId: null,
        level: 1,
        hp: world.content.buildings.castle.hp[0],
        ruined: false,
        destroyedTonight: false,
        growth: 0,
      },
    },
    nightScores: [],
    loadout: opts.loadout ?? { perks: [], mutations: [] },
    modState: {},
    dayTicksLeft: null,
    events: [],
  };
}

/** The one place where events are recorded. */
export function emit(state: GameState, event: GameEvent): void {
  state.events.push(event);
}

/** Returns the pending events and clears the list. */
export function drainEvents(state: GameState): GameEvent[] {
  const out = state.events;
  state.events = [];
  return out;
}
```

Добавить в `src/sim/index.ts` строку:

```ts
export * from './state';
```

- [ ] **Step 4: Запустить тесты и проверку типов**

Run: `npx vitest run tests/sim/state.test.ts && npm run typecheck`
Expected: PASS, 3 теста.

- [ ] **Step 5: Commit**

```bash
git add src/sim/state.ts src/sim/index.ts tests/sim/state.test.ts
git commit -m "feat(sim): game state, events and battle creation"
```

---

### Task 6: Правила и команды стройки

**Files:**
- Create: `src/sim/buildings.ts`, `src/sim/damage.ts`, `src/sim/rules.ts`, `src/sim/night.ts`, `src/sim/commands.ts`, `tests/helpers.ts`
- Modify: `src/sim/index.ts`
- Test: `tests/sim/commands.test.ts`, `tests/sim/rules.test.ts`

**Interfaces:**
- Consumes: `GameState`, `BuildingState`, `DamageSource`, `emit` из задачи 5; `World` из задачи 3; `nightSeed` из задачи 1.
- Produces (из `buildings.ts`):
  - `buildingAt(state: GameState, spotId: string): BuildingState | undefined`
  - `buildingsInOrder(state: GameState, world: World): BuildingState[]` — замок, затем точки в порядке земли
  - `variantOf(world, b): VariantDef | null`, `isStanding(b: BuildingState): boolean`
- Produces (из `damage.ts`): `damageBuilding(state: GameState, world: World, spotId: string, amount: number, source: DamageSource): void`
- Produces (из `rules.ts`):
  - `allowedVariants(state, world, kind: BuildingKind): readonly VariantDef[]`
  - `maxHp(state, world, b): number`
  - `refillHp(state, world, buildings: readonly BuildingState[]): void` — единственный способ вернуть зданию полное здоровье
  - `staysRuined(state, world, b): boolean`
  - `stoneDiscountPct(state, world): number`
  - `price(state, world, kind: BuildingKind, targetLevel: Level): number`
  - `invested(world, b): number`, `repairCost(state, world, b): number`
  - `incomeOf(state, world, b: BuildingState): number`
  - `nextGrowth(state, world, b: BuildingState): number`
- Produces (из `night.ts`): `startNight(state: GameState, world: World): void`
- Produces (из `commands.ts`): `Command`, `Reject`, `CommandResult`, `applyCommand(state: GameState, world: World, cmd: Command): CommandResult`.
- Produces (в `tests/helpers.ts`): `WORLD`, `HIT: DamageSource`, `newGame(gold?: number): GameState`, `accept(state, cmd): void`, `refuse(state, cmd, reason: Reject): void`.

Правила:
- Строить, улучшать, чинить и начинать ночь можно только днём. Фазу проверяет каждая команда сама: команды плана 3 (движение короля, приказы отрядам) действуют ночью.
- Строить можно на любой свободной точке с первого дня.
- Улучшение любого здания, кроме замка, требует замка не ниже целевого уровня.
- Замок выбирает вариант при улучшении до второго уровня; в остальных случаях передавать вариант нельзя.
- Скидка каменоломни действует на здания с признаком `stone` и берётся наибольшая из стоящих каменоломен.

Функции `rules.ts` принимают состояние, даже когда пока его не читают: план 2 поставит за ними механизм модификаторов, не меняя вызовов.

- [ ] **Step 1: Написать помощники тестов**

`tests/helpers.ts` (в задаче 7 сюда добавится ещё одна функция):

```ts
import { expect } from 'vitest';
import { CONTENT } from '../src/content';
import { applyCommand, createGame, createWorld, type Command, type DamageSource, type GameState, type Reject } from '../src/sim';

/** The first land, as every test sees it. */
export const WORLD = createWorld(CONTENT, 'greenford');

/** A source for damage dealt by a test rather than by anything in the game. */
export const HIT: DamageSource = { via: 'effect' };

/** A fresh battle on the first land. `gold` overrides the starting gold. */
export function newGame(gold?: number): GameState {
  const state = createGame(WORLD, { seed: 42 });
  if (gold !== undefined) state.gold = gold;
  return state;
}

export function accept(state: GameState, cmd: Command): void {
  expect(applyCommand(state, WORLD, cmd)).toEqual({ ok: true });
}

/** Asserts the command is refused for `reason` and that nothing in the state changed. */
export function refuse(state: GameState, cmd: Command, reason: Reject): void {
  const before = structuredClone(state);
  expect(applyCommand(state, WORLD, cmd)).toEqual({ ok: false, reason });
  expect(state).toEqual(before);
}
```

- [ ] **Step 2: Написать падающие тесты**

`tests/sim/commands.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { CASTLE_SPOT, nightSeed } from '../../src/sim';
import { accept, newGame, refuse } from '../helpers';

describe('build', () => {
  it('builds the chosen variant at level 1 with full health and takes the price', () => {
    const s = newGame();
    accept(s, { type: 'build', spotId: 'M1', variantId: 'granary' });
    expect(s.gold).toBe(12 - 6);
    expect(s.buildings.M1).toEqual({
      spotId: 'M1', kind: 'mill', variantId: 'granary', level: 1, hp: 150, ruined: false, destroyedTonight: false, growth: 0,
    });
    expect(s.events).toEqual([{ type: 'built', spotId: 'M1' }]);
  });

  it('allows any spot on day 1, however far from the castle', () => {
    const s = newGame();
    accept(s, { type: 'build', spotId: 'R1', variantId: 'goldmine' });
    expect(s.buildings.R1.kind).toBe('mine');
  });

  it('accepts gold exactly equal to the price and refuses one coin less', () => {
    const exact = newGame(6);
    accept(exact, { type: 'build', spotId: 'M1', variantId: 'windmill' });
    expect(exact.gold).toBe(0);
    refuse(newGame(5), { type: 'build', spotId: 'M1', variantId: 'windmill' }, 'no-gold');
  });

  it('refuses an unknown spot, the castle spot, an occupied spot and a variant of another building', () => {
    const s = newGame(50);
    refuse(s, { type: 'build', spotId: 'nope', variantId: 'windmill' }, 'unknown-spot');
    refuse(s, { type: 'build', spotId: CASTLE_SPOT, variantId: 'citadel' }, 'unknown-spot');
    refuse(s, { type: 'build', spotId: 'M1', variantId: 'goldmine' }, 'unknown-variant');
    accept(s, { type: 'build', spotId: 'M1', variantId: 'windmill' });
    refuse(s, { type: 'build', spotId: 'M1', variantId: 'granary' }, 'occupied');
  });
});

describe('upgrade', () => {
  it('requires a castle of the target level for every other building', () => {
    const s = newGame(100);
    accept(s, { type: 'build', spotId: 'T1', variantId: 'arrowtower' });
    refuse(s, { type: 'upgrade', spotId: 'T1' }, 'castle-level');
    accept(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'court' });
    accept(s, { type: 'upgrade', spotId: 'T1' });
    expect(s.buildings.T1).toMatchObject({ level: 2, hp: 375 });
    refuse(s, { type: 'upgrade', spotId: 'T1' }, 'castle-level');
    accept(s, { type: 'upgrade', spotId: CASTLE_SPOT });
    accept(s, { type: 'upgrade', spotId: 'T1' });
    expect(s.buildings.T1).toMatchObject({ level: 3, hp: 550 });
    expect(s.gold).toBe(100 - 4 - 10 - 5 - 16 - 8);
  });

  it('makes the castle pick its variant on the way to level 2 and never again', () => {
    const s = newGame(100);
    refuse(s, { type: 'upgrade', spotId: CASTLE_SPOT }, 'needs-variant');
    refuse(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'windmill' }, 'unknown-variant');
    accept(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'citadel' });
    expect(s.buildings[CASTLE_SPOT]).toMatchObject({ level: 2, variantId: 'citadel', hp: 1690 });
    refuse(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'court' }, 'variant-fixed');
    accept(s, { type: 'upgrade', spotId: CASTLE_SPOT });
    expect(s.buildings[CASTLE_SPOT]).toMatchObject({ level: 3, variantId: 'citadel', hp: 2470 });
    refuse(s, { type: 'upgrade', spotId: CASTLE_SPOT }, 'max-level');
  });

  it('gives the court its extra income and leaves its health alone', () => {
    const s = newGame(100);
    accept(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'court' });
    expect(s.buildings[CASTLE_SPOT]).toMatchObject({ level: 2, variantId: 'court', hp: 1300 });
  });

  it('refuses a variant for a building that already has one', () => {
    const s = newGame(100);
    accept(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'court' });
    accept(s, { type: 'build', spotId: 'M1', variantId: 'windmill' });
    refuse(s, { type: 'upgrade', spotId: 'M1', variantId: 'granary' }, 'variant-fixed');
  });

  it('refuses an empty spot, a name every object has, and a lack of gold', () => {
    const s = newGame(9);
    refuse(s, { type: 'upgrade', spotId: 'M1' }, 'not-built');
    refuse(s, { type: 'upgrade', spotId: 'constructor' }, 'not-built');
    refuse(s, { type: 'repair', spotId: 'toString' }, 'not-built');
    refuse(s, { type: 'build', spotId: 'hasOwnProperty', variantId: 'windmill' }, 'unknown-spot');
    refuse(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'court' }, 'no-gold');
  });
});

describe('repair', () => {
  it('restores a ruined mine for half of what was put into it, rounded up', () => {
    const s = newGame(100);
    accept(s, { type: 'build', spotId: 'R1', variantId: 'goldmine' });
    s.buildings.R1.ruined = true;
    s.buildings.R1.hp = 0;
    const before = s.gold;
    accept(s, { type: 'repair', spotId: 'R1' });
    expect(s.gold).toBe(before - 5);
    expect(s.buildings.R1).toMatchObject({ ruined: false, hp: 200 });
  });

  it('refuses a building that is not ruined, an empty spot and a lack of gold', () => {
    const s = newGame(9);
    accept(s, { type: 'build', spotId: 'R1', variantId: 'goldmine' });
    refuse(s, { type: 'repair', spotId: 'R1' }, 'not-ruined');
    refuse(s, { type: 'repair', spotId: 'R2' }, 'not-built');
    s.buildings.R1.ruined = true;
    s.buildings.R1.hp = 0;
    refuse(s, { type: 'repair', spotId: 'R1' }, 'no-gold');
  });

  it('blocks upgrading a ruin', () => {
    const s = newGame(100);
    accept(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'court' });
    accept(s, { type: 'build', spotId: 'R1', variantId: 'goldmine' });
    s.buildings.R1.ruined = true;
    s.buildings.R1.hp = 0;
    refuse(s, { type: 'upgrade', spotId: 'R1' }, 'ruined');
  });
});

describe('phases', () => {
  it('starts the night once and refuses every command until the day returns', () => {
    const s = newGame(100);
    accept(s, { type: 'startNight' });
    expect(s.phase).toBe('night');
    refuse(s, { type: 'startNight' }, 'wrong-phase');
    refuse(s, { type: 'build', spotId: 'M1', variantId: 'windmill' }, 'wrong-phase');
    refuse(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'court' }, 'wrong-phase');
    refuse(s, { type: 'repair', spotId: 'R1' }, 'wrong-phase');
  });

  it('refuses commands after the battle has ended', () => {
    for (const phase of ['won', 'lost'] as const) {
      const s = newGame(100);
      s.phase = phase;
      refuse(s, { type: 'build', spotId: 'M1', variantId: 'windmill' }, 'wrong-phase');
      refuse(s, { type: 'startNight' }, 'wrong-phase');
    }
  });

  it('reseeds the generator from the battle seed and the day when the night starts', () => {
    const a = newGame();
    const b = newGame();
    b.rng = 999;
    accept(a, { type: 'startNight' });
    accept(b, { type: 'startNight' });
    expect(a.rng).toBe(nightSeed(42, 1));
    expect(b.rng).toBe(a.rng);
  });
});
```

`tests/sim/rules.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { CASTLE_SPOT, incomeOf, maxHp, price, repairCost, stoneDiscountPct } from '../../src/sim';
import { WORLD, accept, newGame } from '../helpers';

describe('quarry discount', () => {
  it('cuts the price of walls, towers and the castle, rounding up, and of nothing else', () => {
    const s = newGame(100);
    expect(price(s, WORLD, 'tower', 1)).toBe(4);
    accept(s, { type: 'build', spotId: 'R1', variantId: 'quarry' });
    expect(stoneDiscountPct(s, WORLD)).toBe(25);
    expect(price(s, WORLD, 'tower', 1)).toBe(3);    // 4 × 0.75 = 3
    expect(price(s, WORLD, 'tower', 2)).toBe(4);    // 5 × 0.75 = 3.75
    expect(price(s, WORLD, 'wall', 1)).toBe(2);     // 2 × 0.75 = 1.5
    expect(price(s, WORLD, 'castle', 2)).toBe(8);   // 10 × 0.75 = 7.5
    expect(price(s, WORLD, 'mill', 1)).toBe(6);
    expect(price(s, WORLD, 'mine', 1)).toBe(9);
    expect(price(s, WORLD, 'archers', 1)).toBe(5);
  });

  it('is charged at the discounted price', () => {
    const s = newGame(100);
    accept(s, { type: 'build', spotId: 'R1', variantId: 'quarry' });
    const before = s.gold;
    accept(s, { type: 'build', spotId: 'T1', variantId: 'arrowtower' });
    expect(s.gold).toBe(before - 3);
  });

  it('does not add up: two quarries give the larger discount', () => {
    const s = newGame(100);
    accept(s, { type: 'build', spotId: 'R1', variantId: 'quarry' });
    accept(s, { type: 'build', spotId: 'R2', variantId: 'quarry' });
    expect(stoneDiscountPct(s, WORLD)).toBe(25);
    accept(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'court' });
    accept(s, { type: 'upgrade', spotId: 'R2' });
    expect(stoneDiscountPct(s, WORLD)).toBe(35);
  });

  it('vanishes while the quarry is a ruin', () => {
    const s = newGame(100);
    accept(s, { type: 'build', spotId: 'R1', variantId: 'quarry' });
    s.buildings.R1.ruined = true;
    s.buildings.R1.hp = 0;
    expect(stoneDiscountPct(s, WORLD)).toBe(0);
    expect(price(s, WORLD, 'tower', 1)).toBe(4);
  });

  it('never brings a price below 1', () => {
    const s = newGame(100);
    accept(s, { type: 'build', spotId: 'R1', variantId: 'quarry' });
    s.buildings.R1.level = 3;
    expect(stoneDiscountPct(s, WORLD)).toBe(50);
    expect(price(s, WORLD, 'wall', 1)).toBe(1);
  });

  it('leaves a price of zero at zero', () => {
    const s = newGame(100);
    expect(price(s, WORLD, 'castle', 1)).toBe(0);
    accept(s, { type: 'build', spotId: 'R1', variantId: 'quarry' });
    expect(price(s, WORLD, 'castle', 1)).toBe(0);
  });
});

describe('repairCost', () => {
  it('is half of the undiscounted gold put in, rounded up: 5, 10 and 16 for a mine', () => {
    const s = newGame(100);
    accept(s, { type: 'build', spotId: 'R1', variantId: 'goldmine' });
    const costs = ([1, 2, 3] as const).map((level) => {
      s.buildings.R1.level = level;
      return repairCost(s, WORLD, s.buildings.R1);
    });
    expect(costs).toEqual([5, 10, 16]);
  });
});

describe('castle variants', () => {
  /** Health and income of the castle at levels 1, 2 and 3 with the given variant. */
  function castleByLevel(variantId: string) {
    const s = newGame(100);
    const castle = s.buildings[CASTLE_SPOT];
    const read = () => ({ hp: maxHp(s, WORLD, castle), income: incomeOf(s, WORLD, castle) });
    const out = [read()];
    accept(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId });
    out.push(read());
    accept(s, { type: 'upgrade', spotId: CASTLE_SPOT });
    out.push(read());
    return out;
  }

  it('give the citadel 30% more health: 1690 and 2470, and the usual income', () => {
    expect(castleByLevel('citadel')).toEqual([{ hp: 800, income: 3 }, { hp: 1690, income: 5 }, { hp: 2470, income: 8 }]);
  });

  it('give the court 2 more gold at level 2 and 3 more at level 3: 7 and 11, and the usual health', () => {
    expect(castleByLevel('court')).toEqual([{ hp: 800, income: 3 }, { hp: 1300, income: 7 }, { hp: 1900, income: 11 }]);
  });
});
```

- [ ] **Step 3: Запустить и убедиться, что падают**

Run: `npx vitest run tests/sim/commands.test.ts tests/sim/rules.test.ts`
Expected: FAIL, `applyCommand` не экспортируется.

- [ ] **Step 4: Реализовать здания, правила, начало ночи и команды**

`src/sim/buildings.ts`:

```ts
import { CASTLE_SPOT, type VariantDef } from './defs';
import type { BuildingState, GameState } from './state';
import type { World } from './world';

/** The building on a spot, if any. Safe for any string, including names of built-in object properties. */
export function buildingAt(state: GameState, spotId: string): BuildingState | undefined {
  return Object.hasOwn(state.buildings, spotId) ? state.buildings[spotId] : undefined;
}

/**
 * Buildings in a fixed order: the castle, then the land's spots as listed. Every loop over buildings
 * goes through this, so that a battle loaded from a save behaves exactly like the one that was saved.
 */
export function buildingsInOrder(state: GameState, world: World): BuildingState[] {
  const out: BuildingState[] = [state.buildings[CASTLE_SPOT]];
  for (const spot of world.land.spots) {
    const b = buildingAt(state, spot.id);
    if (b) out.push(b);
  }
  return out;
}

export function variantOf(world: World, b: Pick<BuildingState, 'kind' | 'variantId'>): VariantDef | null {
  if (b.variantId === null) return null;
  return world.content.buildings[b.kind].variants.find((v) => v.id === b.variantId) ?? null;
}

/** A building that exists and works: not a ruin and not knocked down tonight. */
export function isStanding(b: BuildingState): boolean {
  return !b.ruined && b.hp > 0;
}
```

`src/sim/damage.ts` (отдельный файл, потому что план 2 поставит сюда перехват урона модификаторами):

```ts
import { buildingAt } from './buildings';
import { emit, type DamageSource, type GameState } from './state';
import type { World } from './world';

/** Takes health off a building. At zero it is knocked down for the rest of the night. */
export function damageBuilding(state: GameState, _world: World, spotId: string, amount: number, source: DamageSource): void {
  const b = buildingAt(state, spotId);
  // `!(amount > 0)` also stops NaN, which would otherwise make the building unkillable.
  if (!b || b.hp <= 0 || !(amount > 0)) return;
  b.hp = Math.max(0, b.hp - amount);
  if (b.hp === 0) {
    b.destroyedTonight = true;
    emit(state, { type: 'buildingDestroyed', spotId, source });
  }
}
```

`src/sim/rules.ts`:

```ts
/**
 * Every question whose answer a perk, a mutation or a building variant may change is asked here and
 * nowhere else: how much health, how much income, what a thing costs, which variants are on offer,
 * what happens to a destroyed building. The functions take the state even where they do not read it
 * yet, so that the modifier mechanism can be put behind them without touching their callers.
 */
import type { BuildingKind, Level, VariantDef } from './defs';
import { buildingsInOrder, isStanding, variantOf } from './buildings';
import type { BuildingState, GameState } from './state';
import type { World } from './world';

/** Variants the player may pick for a building of this kind. */
export function allowedVariants(_state: GameState, world: World, kind: BuildingKind): readonly VariantDef[] {
  return world.content.buildings[kind].variants;
}

export function maxHp(_state: GameState, world: World, b: BuildingState): number {
  const base = world.content.buildings[b.kind].hp[b.level - 1];
  return Math.round((base * (variantOf(world, b)?.hpPct ?? 100)) / 100);
}

/**
 * Brings buildings to full health. They count as standing while their health is worked out, so that
 * a building's own variant, and the variants of the others in the list, have a say in it.
 */
export function refillHp(state: GameState, world: World, buildings: readonly BuildingState[]): void {
  for (const b of buildings) if (b.hp <= 0) b.hp = 1;
  for (const b of buildings) b.hp = maxHp(state, world, b);
}

/** Whether a building destroyed at night stays a ruin instead of rebuilding in the morning. */
export function staysRuined(_state: GameState, world: World, b: Pick<BuildingState, 'kind'>): boolean {
  return world.content.buildings[b.kind].ruinsWhenDestroyed;
}

/** Largest stone discount among standing buildings, in percent. Discounts do not add up. */
export function stoneDiscountPct(state: GameState, world: World): number {
  let best = 0;
  for (const b of buildingsInOrder(state, world)) {
    if (!isStanding(b)) continue;
    const pct = variantOf(world, b)?.stoneDiscountPct?.[b.level - 1] ?? 0;
    if (pct > best) best = pct;
  }
  return best;
}

/** Gold needed to bring a building of this kind to `targetLevel` (1 = build it). */
export function price(state: GameState, world: World, kind: BuildingKind, targetLevel: Level): number {
  const def = world.content.buildings[kind];
  const base = def.costs[targetLevel - 1];
  if (!def.stone || base === 0) return base;
  const pct = stoneDiscountPct(state, world);
  return Math.max(1, Math.ceil((base * (100 - pct)) / 100));
}

/** Undiscounted gold put into the building so far. */
export function invested(world: World, b: Pick<BuildingState, 'kind' | 'level'>): number {
  const costs = world.content.buildings[b.kind].costs;
  let sum = 0;
  for (let level = 1; level <= b.level; level += 1) sum += costs[level - 1];
  return sum;
}

export function repairCost(_state: GameState, world: World, b: BuildingState): number {
  return Math.ceil(invested(world, b) / 2);
}

/** What a standing building pays this morning, before its growth moves. */
export function incomeOf(_state: GameState, world: World, b: BuildingState): number {
  const variant = variantOf(world, b);
  const bonus = variant?.incomeBonus?.[b.level - 1] ?? 0;
  if (b.kind === 'castle') return world.content.economy.castleIncome[b.level - 1] + bonus;
  const income = variant?.income;
  if (!income) return bonus;
  if (income.type === 'flat') return income.perLevel[b.level - 1] + bonus;
  return Math.min(income.start + b.growth, income.capPerLevel[b.level - 1]) + bonus;
}

/**
 * Growth of a growth-type income after one more morning. It stops one step past the cap of the current
 * level: a granary that sat at its cap goes on from there after an upgrade instead of jumping ahead.
 */
export function nextGrowth(_state: GameState, world: World, b: BuildingState): number {
  const income = variantOf(world, b)?.income;
  if (income?.type !== 'growth') return b.growth;
  return Math.min(b.growth + 1, income.capPerLevel[b.level - 1] - income.start + 1);
}
```

`src/sim/night.ts` (конец ночи и утро добавятся в задаче 7):

```ts
import { nightSeed } from './rng';
import { emit, type GameState } from './state';
import type { World } from './world';

/** Turns the day into the night. The generator restarts, so the same night always plays the same way. */
export function startNight(state: GameState, _world: World): void {
  if (state.phase !== 'day') throw new Error(`startNight called during ${state.phase}`);
  state.phase = 'night';
  state.rng = nightSeed(state.seed, state.day);
  emit(state, { type: 'nightStarted', day: state.day });
}
```

`src/sim/commands.ts`:

```ts
import { CASTLE_SPOT, type Level } from './defs';
import { buildingAt } from './buildings';
import { startNight } from './night';
import { allowedVariants, price, refillHp, repairCost } from './rules';
import { emit, type GameState } from './state';
import type { World } from './world';

export type Command =
  | { type: 'build'; spotId: string; variantId: string }
  /** `variantId` is given only for the castle's upgrade to level 2, which is when it picks its variant. */
  | { type: 'upgrade'; spotId: string; variantId?: string }
  | { type: 'repair'; spotId: string }
  | { type: 'startNight' };

export type Reject =
  | 'wrong-phase'
  | 'unknown-spot'
  | 'occupied'
  | 'unknown-variant'
  | 'not-built'
  | 'max-level'
  | 'castle-level'
  | 'needs-variant'
  | 'variant-fixed'
  | 'ruined'
  | 'not-ruined'
  | 'no-gold';

export type CommandResult = { ok: true } | { ok: false; reason: Reject };

const no = (reason: Reject): CommandResult => ({ ok: false, reason });
const yes: CommandResult = { ok: true };

/**
 * The only way to change the game from outside. A rejected command leaves the state untouched.
 * Each command checks the phase it needs itself: commands of later plans are valid at night.
 */
export function applyCommand(state: GameState, world: World, cmd: Command): CommandResult {
  switch (cmd.type) {
    case 'build':
      return build(state, world, cmd.spotId, cmd.variantId);
    case 'upgrade':
      return upgrade(state, world, cmd.spotId, cmd.variantId);
    case 'repair':
      return repair(state, world, cmd.spotId);
    case 'startNight':
      if (state.phase !== 'day') return no('wrong-phase');
      startNight(state, world);
      return yes;
  }
}

function build(state: GameState, world: World, spotId: string, variantId: string): CommandResult {
  if (state.phase !== 'day') return no('wrong-phase');
  const spot = world.spots.get(spotId);
  if (!spot) return no('unknown-spot');
  if (buildingAt(state, spotId)) return no('occupied');
  if (!allowedVariants(state, world, spot.kind).some((v) => v.id === variantId)) return no('unknown-variant');
  const cost = price(state, world, spot.kind, 1);
  if (state.gold < cost) return no('no-gold');
  state.gold -= cost;
  const b = { spotId, kind: spot.kind, variantId, level: 1 as Level, hp: 0, ruined: false, destroyedTonight: false, growth: 0 };
  state.buildings[spotId] = b;
  refillHp(state, world, [b]);
  emit(state, { type: 'built', spotId });
  return yes;
}

function upgrade(state: GameState, world: World, spotId: string, variantId: string | undefined): CommandResult {
  if (state.phase !== 'day') return no('wrong-phase');
  const b = buildingAt(state, spotId);
  if (!b) return no('not-built');
  if (b.ruined) return no('ruined');
  if (b.level >= 3) return no('max-level');
  const target = (b.level + 1) as Level;
  const picksVariant = b.kind === 'castle' && b.level === 1;
  if (picksVariant) {
    if (variantId === undefined) return no('needs-variant');
    if (!allowedVariants(state, world, 'castle').some((v) => v.id === variantId)) return no('unknown-variant');
  } else if (variantId !== undefined) {
    return no('variant-fixed');
  }
  if (b.kind !== 'castle' && state.buildings[CASTLE_SPOT].level < target) return no('castle-level');
  const cost = price(state, world, b.kind, target);
  if (state.gold < cost) return no('no-gold');
  state.gold -= cost;
  b.level = target;
  if (picksVariant) b.variantId = variantId!;
  refillHp(state, world, [b]);
  emit(state, { type: 'upgraded', spotId, level: target });
  return yes;
}

function repair(state: GameState, world: World, spotId: string): CommandResult {
  if (state.phase !== 'day') return no('wrong-phase');
  const b = buildingAt(state, spotId);
  if (!b) return no('not-built');
  if (!b.ruined) return no('not-ruined');
  const cost = repairCost(state, world, b);
  if (state.gold < cost) return no('no-gold');
  state.gold -= cost;
  b.ruined = false;
  refillHp(state, world, [b]);
  emit(state, { type: 'repaired', spotId });
  return yes;
}
```

Добавить в `src/sim/index.ts` строки:

```ts
export * from './buildings';
export * from './commands';
export * from './damage';
export * from './night';
export * from './rules';
```

- [ ] **Step 5: Запустить тесты и проверку типов**

Run: `npx vitest run tests/sim/commands.test.ts tests/sim/rules.test.ts && npm run typecheck`
Expected: PASS, 24 теста (15 + 9).

- [ ] **Step 6: Commit**

```bash
git add src/sim tests/helpers.ts tests/sim/commands.test.ts tests/sim/rules.test.ts
git commit -m "feat(sim): rules, quarry discount, castle variants and build, upgrade, repair commands"
```

---

### Task 7: Конец ночи, счёт и утро

**Files:**
- Modify: `src/sim/night.ts`, `tests/helpers.ts`
- Test: `tests/sim/night.test.ts`

**Interfaces:**
- Consumes: `buildingsInOrder`, `variantOf`, `damageBuilding`, `incomeOf`, `maxHp`, `nextGrowth`, `refillHp`, `staysRuined` из задачи 6.
- Produces: `endNight(state: GameState, world: World): void`; в `tests/helpers.ts` — `quietNight(state): void`.

Конец ночи: если замок пал — поражение, без счёта и без утра. Иначе начисляется счёт и записывается событие `nightEnded`; после десятой ночи — победа без утра; иначе наступает утро.

Утро идёт в два прохода. Первый, по каждому зданию в том виде, в каком его оставила ночь: разрушенное этой ночью здание, которое по правилам остаётся руиной, становится руиной → считается доход (ноль для разрушенного и для руины) → двигается счётчик роста → платится доход. Второй: все здания, кроме руин, разом получают полное здоровье (`refillHp`). Затем день увеличивается на один и генератор получает значение нового дня.

- [ ] **Step 1: Дополнить помощники тестов**

В `tests/helpers.ts` добавить `endNight` в импорт из `'../src/sim'` и дописать в конец файла:

```ts
/** Runs a night in which nothing happens. */
export function quietNight(state: GameState): void {
  accept(state, { type: 'startNight' });
  endNight(state, WORLD);
}
```

- [ ] **Step 2: Написать падающий тест**

`tests/sim/night.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { CASTLE_SPOT, damageBuilding, drainEvents, endNight, nightSeed, startNight } from '../../src/sim';
import { HIT, WORLD, accept, newGame, quietNight } from '../helpers';

/** Gold received in the morning after a quiet night. */
function morningGold(state: ReturnType<typeof newGame>): number {
  const before = state.gold;
  quietNight(state);
  return state.gold - before;
}

describe('morning income', () => {
  it('pays the castle income alone when nothing is built', () => {
    const s = newGame();
    expect(morningGold(s)).toBe(3);
    expect(s).toMatchObject({ day: 2, phase: 'day' });
  });

  it('pays a windmill from the first morning', () => {
    const s = newGame();
    accept(s, { type: 'build', spotId: 'M1', variantId: 'windmill' });
    expect(morningGold(s)).toBe(3 + 2);
  });

  it('pays a granary 0, 1, 2, 3, 3, 3: level with a windmill on the sixth morning', () => {
    const s = newGame();
    accept(s, { type: 'build', spotId: 'M1', variantId: 'granary' });
    const granary = Array.from({ length: 6 }, () => morningGold(s) - 3);
    expect(granary).toEqual([0, 1, 2, 3, 3, 3]);
    expect(granary.reduce((a, b) => a + b, 0)).toBe(6 * 2);
  });

  it('keeps the granary count on upgrade and raises only the cap', () => {
    const s = newGame(100);
    accept(s, { type: 'build', spotId: 'M1', variantId: 'granary' });
    for (let i = 0; i < 4; i += 1) quietNight(s);                 // paid 0, 1, 2, 3; the count is now 4
    accept(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'citadel' });
    accept(s, { type: 'upgrade', spotId: 'M1' });
    expect(morningGold(s) - 5).toBe(4);
    expect(morningGold(s) - 5).toBe(5);
    expect(morningGold(s) - 5).toBe(5);
  });

  it('does not let a granary save up while it sits at its cap', () => {
    const s = newGame(100);
    accept(s, { type: 'build', spotId: 'M1', variantId: 'granary' });
    for (let i = 0; i < 6; i += 1) quietNight(s);                 // paid 0, 1, 2, 3, 3, 3
    expect(s.buildings.M1.growth).toBe(4);
    accept(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'citadel' });
    accept(s, { type: 'upgrade', spotId: 'M1' });
    expect([morningGold(s) - 5, morningGold(s) - 5, morningGold(s) - 5]).toEqual([4, 5, 5]);
  });

  it('reports each payment as an event', () => {
    const s = newGame();
    accept(s, { type: 'build', spotId: 'M1', variantId: 'windmill' });
    drainEvents(s);
    quietNight(s);
    expect(drainEvents(s)).toEqual([
      { type: 'nightStarted', day: 1 },
      { type: 'nightEnded', day: 1, score: 1000 },
      { type: 'income', spotId: CASTLE_SPOT, amount: 3 },
      { type: 'income', spotId: 'M1', amount: 2 },
      { type: 'dayStarted', day: 2 },
    ]);
  });
});

describe('buildings knocked down at night', () => {
  it('rebuilds a mill for free but pays nothing for it that morning', () => {
    const s = newGame();
    accept(s, { type: 'build', spotId: 'M1', variantId: 'windmill' });
    accept(s, { type: 'startNight' });
    damageBuilding(s, WORLD, 'M1', 9999, HIT);
    expect(s.buildings.M1).toMatchObject({ hp: 0, destroyedTonight: true });
    const before = s.gold;
    endNight(s, WORLD);
    expect(s.gold - before).toBe(3);
    expect(s.buildings.M1).toMatchObject({ hp: 150, destroyedTonight: false, ruined: false });
    expect(morningGold(s)).toBe(3 + 2);
  });

  it('heals a damaged building that survived, and pays for it', () => {
    const s = newGame();
    accept(s, { type: 'build', spotId: 'M1', variantId: 'windmill' });
    accept(s, { type: 'startNight' });
    damageBuilding(s, WORLD, 'M1', 100, HIT);
    damageBuilding(s, WORLD, CASTLE_SPOT, 300, HIT);
    const before = s.gold;
    endNight(s, WORLD);
    expect(s.gold - before).toBe(3 + 2);
    expect(s.buildings.M1.hp).toBe(150);
    expect(s.buildings[CASTLE_SPOT].hp).toBe(800);
  });

  it('restarts a destroyed granary: that morning counts as its first', () => {
    const s = newGame();
    accept(s, { type: 'build', spotId: 'M1', variantId: 'granary' });
    for (let i = 0; i < 3; i += 1) quietNight(s);                 // paid 0, 1, 2
    accept(s, { type: 'startNight' });
    damageBuilding(s, WORLD, 'M1', 9999, HIT);
    const before = s.gold;
    endNight(s, WORLD);
    expect(s.gold - before).toBe(3);
    expect(morningGold(s) - 3).toBe(1);
    expect(morningGold(s) - 3).toBe(2);
  });

  it('leaves a destroyed mine in ruins and without income until it is repaired', () => {
    const s = newGame(100);
    accept(s, { type: 'build', spotId: 'R1', variantId: 'goldmine' });
    accept(s, { type: 'startNight' });
    damageBuilding(s, WORLD, 'R1', 9999, HIT);
    endNight(s, WORLD);
    expect(s.buildings.R1).toMatchObject({ ruined: true, hp: 0, destroyedTonight: false });
    expect(morningGold(s)).toBe(3);
    accept(s, { type: 'repair', spotId: 'R1' });
    expect(morningGold(s)).toBe(3 + 4);
  });

  it('reports the destruction once and ignores further damage', () => {
    const s = newGame();
    accept(s, { type: 'build', spotId: 'M1', variantId: 'windmill' });
    accept(s, { type: 'startNight' });
    drainEvents(s);
    damageBuilding(s, WORLD, 'M1', 9999, HIT);
    damageBuilding(s, WORLD, 'M1', 10, HIT);
    damageBuilding(s, WORLD, 'nope', 10, HIT);
    damageBuilding(s, WORLD, 'constructor', 10, HIT);
    expect(drainEvents(s)).toEqual([{ type: 'buildingDestroyed', spotId: 'M1', source: HIT }]);
  });

  it('ignores damage that is zero, negative or not a number', () => {
    const s = newGame();
    accept(s, { type: 'startNight' });
    for (const amount of [0, -5, NaN]) damageBuilding(s, WORLD, CASTLE_SPOT, amount, HIT);
    expect(s.buildings[CASTLE_SPOT].hp).toBe(800);
  });
});

describe('end of the battle', () => {
  it('is lost when the castle falls, with no score for that night and no morning', () => {
    const s = newGame();
    accept(s, { type: 'startNight' });
    damageBuilding(s, WORLD, CASTLE_SPOT, 9999, HIT);
    endNight(s, WORLD);
    expect(s).toMatchObject({ phase: 'lost', day: 1, gold: 12, nightScores: [] });
    expect(s.events.at(-1)).toEqual({ type: 'battleEnded', result: 'lost' });
    expect(s.events.some((e) => e.type === 'nightEnded')).toBe(false);
  });

  it('is won after the tenth night, with no morning after it', () => {
    const s = newGame();
    for (let night = 1; night <= 9; night += 1) quietNight(s);
    expect(s).toMatchObject({ day: 10, phase: 'day' });
    const gold = s.gold;
    quietNight(s);
    expect(s).toMatchObject({ phase: 'won', day: 10, gold });
    expect(s.nightScores).toHaveLength(10);
    expect(s.events.slice(-2)).toEqual([{ type: 'nightEnded', day: 10, score: 1000 }, { type: 'battleEnded', result: 'won' }]);
  });

  it('scores 1000 for a night with an untouched castle and 750 with the castle at half health', () => {
    const s = newGame();
    quietNight(s);
    accept(s, { type: 'startNight' });
    damageBuilding(s, WORLD, CASTLE_SPOT, 400, HIT);
    endNight(s, WORLD);
    expect(s.nightScores).toEqual([1000, 750]);
  });

  it('gives every morning the generator state of its day, whatever the night used up', () => {
    const s = newGame();
    accept(s, { type: 'startNight' });
    s.rng = 12345;
    endNight(s, WORLD);
    expect(s.rng).toBe(nightSeed(42, 2));
  });

  it('refuses to end a night that has not started', () => {
    expect(() => endNight(newGame(), WORLD)).toThrow(/endNight/);
    const s = newGame();
    startNight(s, WORLD);
    expect(() => startNight(s, WORLD)).toThrow(/startNight/);
  });
});
```

- [ ] **Step 3: Запустить и убедиться, что падает**

Run: `npx vitest run tests/sim/night.test.ts`
Expected: FAIL, `endNight` не экспортируется.

- [ ] **Step 4: Дописать конец ночи и утро**

`src/sim/night.ts` целиком:

```ts
import { CASTLE_SPOT } from './defs';
import { buildingsInOrder, variantOf } from './buildings';
import { nightSeed } from './rng';
import { incomeOf, maxHp, nextGrowth, refillHp, staysRuined } from './rules';
import { emit, type GameState } from './state';
import type { World } from './world';

/** Turns the day into the night. The generator restarts, so the same night always plays the same way. */
export function startNight(state: GameState, _world: World): void {
  if (state.phase !== 'day') throw new Error(`startNight called during ${state.phase}`);
  state.phase = 'night';
  state.rng = nightSeed(state.seed, state.day);
  emit(state, { type: 'nightStarted', day: state.day });
}

/**
 * Closes the current night: defeat if the castle fell, otherwise the night's score, then either
 * victory (after the last night) or the morning.
 */
export function endNight(state: GameState, world: World): void {
  if (state.phase !== 'night') throw new Error(`endNight called during ${state.phase}`);
  const castle = state.buildings[CASTLE_SPOT];
  if (castle.hp <= 0) {
    state.phase = 'lost';
    emit(state, { type: 'battleEnded', result: 'lost' });
    return;
  }
  const { nightScoreBase, nightScoreCastle, nights } = world.content.economy;
  const score = Math.round(nightScoreBase + (nightScoreCastle * castle.hp) / maxHp(state, world, castle));
  state.nightScores.push(score);
  emit(state, { type: 'nightEnded', day: state.day, score });
  if (state.day >= nights) {
    state.phase = 'won';
    emit(state, { type: 'battleEnded', result: 'won' });
    return;
  }
  runMorning(state, world);
}

/**
 * Ruins, income and growth, building by building, as the night left things; then every building that
 * is not a ruin is brought to full health; then the next day begins.
 */
function runMorning(state: GameState, world: World): void {
  const buildings = buildingsInOrder(state, world);
  for (const b of buildings) {
    const fell = b.destroyedTonight;
    if (fell && staysRuined(state, world, b)) b.ruined = true;

    const amount = fell || b.ruined ? 0 : incomeOf(state, world, b);

    if (variantOf(world, b)?.income?.type === 'growth') {
      // A morning spent rebuilding counts as the first morning of a new count.
      b.growth = b.ruined ? 0 : nextGrowth(state, world, fell ? { ...b, growth: 0 } : b);
    }
    b.destroyedTonight = false;

    if (amount > 0) {
      state.gold += amount;
      emit(state, { type: 'income', spotId: b.spotId, amount });
    }
  }
  refillHp(state, world, buildings.filter((b) => !b.ruined));
  state.day += 1;
  state.phase = 'day';
  state.rng = nightSeed(state.seed, state.day);
  emit(state, { type: 'dayStarted', day: state.day });
}
```

- [ ] **Step 5: Запустить тесты и проверку типов**

Run: `npx vitest run tests/sim/night.test.ts && npm run typecheck`
Expected: PASS, 17 тестов.

- [ ] **Step 6: Commit**

```bash
git add src/sim/night.ts tests/helpers.ts tests/sim/night.test.ts
git commit -m "feat(sim): end of night, score, morning repairs and income"
```

---

### Task 8: Сохранение и загрузка

**Files:**
- Create: `src/sim/save.ts`
- Modify: `src/sim/index.ts`
- Test: `tests/sim/save.test.ts`

**Interfaces:**
- Consumes: `buildingsInOrder` из задачи 6; `allowedVariants`, `refillHp`, `staysRuined` из задачи 6; `createWorld` из задачи 3; `nightSeed` из задачи 1.
- Produces: `interface SavedBuilding`, `interface SaveV1`, `toSave(state: GameState, world: World): SaveV1`, `fromSave(raw: unknown, content: Content): GameState | null`.

Сохранение хранит только то, что нельзя вывести из данных: вид здания берётся из точки, здоровье — из уровня и варианта. Что в сохранении допустимо (какие варианты, может ли здание быть руиной), решают те же функции `rules.ts`, что и в игре: когда появятся перки, открывающие третий вариант, и мутация, оставляющая руинами все здания, проверка сохранения изменится вместе с ними.

Куда сохранение записывается (хранилище браузера), решает более поздний план интерфейса; здесь только превращение состояния в данные и обратно.

- [ ] **Step 1: Написать падающий тест**

`tests/sim/save.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { CASTLE_SPOT, buildingsInOrder, fromSave, toSave, type SaveV1 } from '../../src/sim';
import { WORLD, accept, newGame, quietNight } from '../helpers';

/** A battle with a bit of everything: upgrades, a granary mid-count, a ruined mine, scores. */
function busyGame() {
  const s = newGame(100);
  accept(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'court' });
  accept(s, { type: 'build', spotId: 'M1', variantId: 'granary' });
  accept(s, { type: 'build', spotId: 'R1', variantId: 'quarry' });
  accept(s, { type: 'build', spotId: 'T1', variantId: 'catapult' });
  accept(s, { type: 'upgrade', spotId: 'T1' });
  quietNight(s);
  quietNight(s);
  s.buildings.R1.ruined = true;
  s.buildings.R1.hp = 0;
  s.events = [];
  return s;
}

const roundTrip = (save: SaveV1) => JSON.parse(JSON.stringify(save)) as unknown;

describe('save and load', () => {
  it('restores the same battle after a trip through JSON', () => {
    const s = busyGame();
    const loaded = fromSave(roundTrip(toSave(s, WORLD)), CONTENT);
    expect(loaded).toEqual(s);
  });

  it('restores the health a variant gives: a level 2 citadel comes back with 1690', () => {
    const s = newGame(100);
    accept(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'citadel' });
    s.events = [];
    const loaded = fromSave(roundTrip(toSave(s, WORLD)), CONTENT)!;
    expect(loaded.buildings[CASTLE_SPOT].hp).toBe(1690);
    expect(loaded).toEqual(s);
  });

  it('saves only during the day', () => {
    const s = newGame();
    accept(s, { type: 'startNight' });
    expect(() => toSave(s, WORLD)).toThrow(/cannot save during night/);
  });

  it('does not share arrays or objects with the live state', () => {
    const s = busyGame();
    const save = toSave(s, WORLD);
    s.nightScores.push(1);
    s.loadout.perks.push('x');
    expect(save.nightScores).toHaveLength(2);
    expect(save.loadout.perks).toEqual([]);
  });
});

describe('a loaded battle', () => {
  it('plays on exactly like the one that was saved', () => {
    const live = busyGame();
    const loaded = fromSave(roundTrip(toSave(live, WORLD)), CONTENT)!;
    for (const s of [live, loaded]) {
      accept(s, { type: 'repair', spotId: 'R1' });
      quietNight(s);
      s.events = [];
    }
    expect(loaded).toEqual(live);
    // The order of keys differs (build order against land order); the order of iteration must not.
    expect(buildingsInOrder(loaded, WORLD).map((b) => b.spotId)).toEqual(buildingsInOrder(live, WORLD).map((b) => b.spotId));
  });
});

describe('fromSave rejects anything that is not a valid save', () => {
  const good = () => roundTrip(toSave(busyGame(), WORLD)) as Record<string, any>;
  const broken: [string, (s: Record<string, any>) => unknown][] = [
    ['not an object', () => 'hello'],
    ['null', () => null],
    ['an array', () => []],
    ['another version', (s) => ({ ...s, version: 2 })],
    ['an unknown land', (s) => ({ ...s, landId: 'nowhere' })],
    ['a fractional seed', (s) => ({ ...s, seed: 1.5 })],
    ['a seed that does not fit 32 bits', (s) => ({ ...s, seed: 2 ** 40 })],
    ['a land named like a built-in property', (s) => ({ ...s, landId: 'constructor' })],
    ['day zero', (s) => ({ ...s, day: 0 })],
    ['a day past the last night', (s) => ({ ...s, day: 11 })],
    ['negative gold', (s) => ({ ...s, gold: -1 })],
    ['gold as text', (s) => ({ ...s, gold: '12' })],
    ['scores that do not match the day', (s) => ({ ...s, nightScores: [] })],
    ['no buildings list', (s) => ({ ...s, buildings: undefined })],
    ['no castle', (s) => ({ ...s, buildings: s.buildings.filter((b: any) => b.spotId !== 'castle') })],
    ['an unknown spot', (s) => ({ ...s, buildings: [...s.buildings, { spotId: 'Z9', variantId: 'wall', level: 1, ruined: false, growth: 0 }] })],
    ['the same spot twice', (s) => ({ ...s, buildings: [...s.buildings, s.buildings[1]] })],
    ['a variant of another building', (s) => ({ ...s, buildings: s.buildings.map((b: any) => (b.spotId === 'M1' ? { ...b, variantId: 'quarry' } : b)) })],
    ['level 4', (s) => ({ ...s, buildings: s.buildings.map((b: any) => (b.spotId === 'T1' ? { ...b, level: 4 } : b)) })],
    ['a building above the castle level', (s) => ({ ...s, buildings: s.buildings.map((b: any) => (b.spotId === 'T1' ? { ...b, level: 3 } : b)) })],
    ['a ruined tower', (s) => ({ ...s, buildings: s.buildings.map((b: any) => (b.spotId === 'T1' ? { ...b, ruined: true } : b)) })],
    ['a level 1 castle with a variant', (s) => ({ ...s, buildings: s.buildings.map((b: any) => (b.spotId === 'castle' ? { ...b, level: 1 } : b)) })],
    ['a level 2 castle without a variant', (s) => ({ ...s, buildings: s.buildings.map((b: any) => (b.spotId === 'castle' ? { ...b, variantId: null } : b)) })],
    ['negative growth', (s) => ({ ...s, buildings: s.buildings.map((b: any) => (b.spotId === 'M1' ? { ...b, growth: -1 } : b)) })],
    ['a broken loadout', (s) => ({ ...s, loadout: { perks: [1], mutations: [] } })],
    ['a missing modifier state', (s) => ({ ...s, modState: null })],
    ['a negative day timer', (s) => ({ ...s, dayTicksLeft: -5 })],
    ['a fractional day timer', (s) => ({ ...s, dayTicksLeft: 1.5 })],
    ['a ruined castle', (s) => ({ ...s, buildings: s.buildings.map((b: any) => (b.spotId === 'castle' ? { ...b, ruined: true } : b)) })],
  ];

  it.each(broken)('%s', (_name, mutate) => {
    expect(fromSave(mutate(good()), CONTENT)).toBeNull();
  });

  it('accepts the untouched save, so the cases above fail for their own reason', () => {
    expect(fromSave(good(), CONTENT)).not.toBeNull();
  });
});
```

- [ ] **Step 2: Запустить и убедиться, что падает**

Run: `npx vitest run tests/sim/save.test.ts`
Expected: FAIL, `toSave` не экспортируется.

- [ ] **Step 3: Реализовать сохранение**

`src/sim/save.ts`:

```ts
import { CASTLE_SPOT, type BuildingKind, type Content, type Level } from './defs';
import { buildingsInOrder } from './buildings';
import { nightSeed } from './rng';
import { allowedVariants, refillHp, staysRuined } from './rules';
import type { BuildingState, GameState, Loadout } from './state';
import { createWorld, type World } from './world';

export interface SavedBuilding {
  spotId: string;
  variantId: string | null;
  level: Level;
  ruined: boolean;
  growth: number;
}

export interface SaveV1 {
  version: 1;
  landId: string;
  seed: number;
  day: number;
  gold: number;
  buildings: SavedBuilding[];
  nightScores: number[];
  loadout: Loadout;
  modState: Record<string, unknown>;
  dayTicksLeft: number | null;
}

/** Snapshot of a battle. Only days are saved: a night closed half-way is replayed from its day. */
export function toSave(state: GameState, world: World): SaveV1 {
  if (state.phase !== 'day') throw new Error(`cannot save during ${state.phase}`);
  return {
    version: 1,
    landId: state.landId,
    seed: state.seed,
    day: state.day,
    gold: state.gold,
    buildings: buildingsInOrder(state, world).map((b) => ({
      spotId: b.spotId,
      variantId: b.variantId,
      level: b.level,
      ruined: b.ruined,
      growth: b.growth,
    })),
    nightScores: [...state.nightScores],
    loadout: { perks: [...state.loadout.perks], mutations: [...state.loadout.mutations] },
    modState: structuredClone(state.modState),
    dayTicksLeft: state.dayTicksLeft,
  };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;
const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every((s) => typeof s === 'string');

/**
 * Rebuilds a battle from stored data. Returns null for anything that is not a valid save; never throws.
 * The caller makes the battle's world with `createWorld(content, state.landId)`.
 */
export function fromSave(raw: unknown, content: Content): GameState | null {
  try {
    return parse(raw, content);
  } catch {
    return null;
  }
}

function parse(raw: unknown, content: Content): GameState | null {
  if (!isObject(raw) || raw.version !== 1) return null;
  if (typeof raw.landId !== 'string' || !Object.hasOwn(content.lands, raw.landId)) return null;
  const world = createWorld(content, raw.landId);
  if (typeof raw.seed !== 'number' || raw.seed !== (raw.seed | 0)) return null;
  if (!isCount(raw.day) || raw.day < 1 || raw.day > content.economy.nights) return null;
  if (!isCount(raw.gold)) return null;
  if (!Array.isArray(raw.nightScores) || !raw.nightScores.every(isCount)) return null;
  if (raw.nightScores.length !== raw.day - 1) return null;
  if (!isObject(raw.loadout) || !isStrings(raw.loadout.perks) || !isStrings(raw.loadout.mutations)) return null;
  if (!isObject(raw.modState)) return null;
  if (raw.dayTicksLeft !== null && !isCount(raw.dayTicksLeft)) return null;
  if (!Array.isArray(raw.buildings)) return null;

  // The rules are asked with the loadout already in place: what a save may contain depends on it.
  const state: GameState = {
    landId: world.land.id,
    seed: raw.seed,
    rng: nightSeed(raw.seed, raw.day),
    day: raw.day,
    phase: 'day',
    gold: raw.gold,
    buildings: {},
    nightScores: [...(raw.nightScores as number[])],
    loadout: { perks: [...raw.loadout.perks], mutations: [...raw.loadout.mutations] },
    modState: structuredClone(raw.modState),
    dayTicksLeft: raw.dayTicksLeft as number | null,
    events: [],
  };

  // First the shape of every building, then the rules: the rules are asked with all buildings in place.
  const parsed: BuildingState[] = [];
  const seen = new Set<string>();
  for (const item of raw.buildings as unknown[]) {
    if (!isObject(item) || typeof item.spotId !== 'string' || seen.has(item.spotId)) return null;
    seen.add(item.spotId);
    const kind: BuildingKind | undefined = item.spotId === CASTLE_SPOT ? 'castle' : world.spots.get(item.spotId)?.kind;
    if (!kind) return null;
    if (item.level !== 1 && item.level !== 2 && item.level !== 3) return null;
    if (typeof item.ruined !== 'boolean' || !isCount(item.growth)) return null;
    if (item.variantId !== null && typeof item.variantId !== 'string') return null;
    parsed.push({
      spotId: item.spotId,
      kind,
      variantId: item.variantId,
      level: item.level,
      hp: 0,
      ruined: item.ruined,
      destroyedTonight: false,
      growth: item.growth,
    });
  }
  const castle = parsed.find((b) => b.spotId === CASTLE_SPOT);
  if (!castle || castle.ruined) return null;
  if (parsed.some((b) => b.level > castle.level)) return null;
  for (const b of parsed) state.buildings[b.spotId] = b;

  for (const b of parsed) {
    if (b.ruined && !staysRuined(state, world, b)) return null;
    const castleWithoutVariant = b.kind === 'castle' && b.level === 1;
    const variantOk = castleWithoutVariant
      ? b.variantId === null
      : allowedVariants(state, world, b.kind).some((v) => v.id === b.variantId);
    if (!variantOk) return null;
  }

  // Health is filled in last, with every building in place and checked.
  refillHp(state, world, parsed.filter((b) => !b.ruined));
  return state;
}
```

Добавить в `src/sim/index.ts` строку `export * from './save';`. После этого `src/sim/index.ts` целиком:

```ts
export * from './buildings';
export * from './commands';
export * from './damage';
export * from './defs';
export * from './grid';
export * from './lanes';
export * from './night';
export * from './rng';
export * from './rules';
export * from './save';
export * from './state';
export * from './world';
```

- [ ] **Step 4: Запустить тесты и проверку типов**

Run: `npx vitest run tests/sim/save.test.ts && npm run typecheck`
Expected: PASS, 35 тестов.

- [ ] **Step 5: Commit**

```bash
git add src/sim/save.ts src/sim/index.ts tests/sim/save.test.ts
git commit -m "feat(sim): save and load with strict validation"
```

---

### Task 9: Правило зависимостей и сквозной сценарий

**Files:**
- Test: `tests/architecture.test.ts`, `tests/sim/scenario.test.ts`

**Interfaces:**
- Consumes: всё из задач 1–8.
- Produces: ничего нового; два теста, которые охраняют границы и связность правил.

Сценарий — один бой на десять суток с известной кривой золота. Числа в комментариях посчитаны вручную по таблицам спеки; тест проверяет, что код считает так же. Каждое утро состояние проходит через сохранение и загрузку.

- [ ] **Step 1: Написать тест правила зависимостей**

Тест разрешает симуляции любые относительные импорты, пока они не выходят из `src/sim` (в том числе из подпапок, которые появятся позже), и перед поиском запрещённых слов убирает комментарии, в том числе многострочные.

`tests/architecture.test.ts`:

```ts
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? sources(join(dir, e.name)) : e.name.endsWith('.ts') ? [join(dir, e.name)] : [],
  );
}

/** Source text with comments removed, line breaks kept, so that line numbers still match. */
export function withoutComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, '')).replace(/\/\/.*$/gm, '');
}

const imports = (file: string): string[] =>
  [...withoutComments(readFileSync(file, 'utf8')).matchAll(/(?:from|import)\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);

/** Whether `spec`, imported from `file`, is a relative path that stays inside `root`. */
const staysIn = (root: string, file: string, spec: string): boolean =>
  spec.startsWith('.') && !relative(resolve(root), resolve(dirname(file), spec)).startsWith('..' + sep) &&
  relative(resolve(root), resolve(dirname(file), spec)) !== '..';

describe('dependency rule', () => {
  it('keeps the simulation free of everything but itself', () => {
    for (const file of sources('src/sim')) {
      for (const spec of imports(file)) expect(staysIn('src/sim', file, spec), `${file} imports ${spec}`).toBe(true);
    }
  });

  it('lets content depend only on content and on the simulation', () => {
    for (const file of sources('src/content')) {
      for (const spec of imports(file)) {
        const ok = staysIn('src/content', file, spec) || staysIn('src/sim', file, spec);
        expect(ok, `${file} imports ${spec}`).toBe(true);
      }
    }
  });

  it('keeps clocks, randomness and the browser out of the simulation', () => {
    const banned = /\b(Math\.random|Date\.now|new Date|performance\.now|window|document|localStorage|setTimeout|setInterval)\b/;
    for (const file of sources('src/sim')) {
      const hit = withoutComments(readFileSync(file, 'utf8')).split('\n').findIndex((line) => banned.test(line));
      expect(hit, `${file}:${hit + 1}`).toBe(-1);
    }
  });

  it('reads past comments, including ones that span lines, without losing line numbers', () => {
    const text = 'a();\n/**\n * the window of time\n */\nb(); // document\nc();';
    expect(withoutComments(text).split('\n')).toEqual(['a();', '', '', '', 'b(); ', 'c();']);
  });
});
```

- [ ] **Step 2: Запустить**

Run: `npx vitest run tests/architecture.test.ts`
Expected: PASS, 4 теста. Этот тест проходит сразу: он охраняет то, что уже соблюдено. Проверить, что он действительно ловит нарушение: временно добавить в `src/sim/rng.ts` строку `const x = Math.random();`, запустить тест, увидеть FAIL с указанием файла и строки, убрать строку.

- [ ] **Step 3: Написать сквозной сценарий**

`tests/sim/scenario.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { CASTLE_SPOT, damageBuilding, endNight, fromSave, toSave, type Command } from '../../src/sim';
import { HIT, WORLD, accept, newGame } from '../helpers';

/** What the player does each day, and what the night breaks. */
const DAYS: { build: Command[]; hits?: [string, number][]; goldAfterMorning: number }[] = [
  // Day 1: 12 gold. Windmill 6, bowmen 5 → 1. Morning: castle 3 + mill 2.
  { build: [{ type: 'build', spotId: 'M1', variantId: 'windmill' }, { type: 'build', spotId: 'BA1', variantId: 'bowmen' }], goldAfterMorning: 6 },
  // Day 2: tower 4 → 2. Morning: +5.
  { build: [{ type: 'build', spotId: 'T1', variantId: 'arrowtower' }], goldAfterMorning: 7 },
  // Day 3: granary 6 → 1. Morning: 3 + 2 + 0.
  { build: [{ type: 'build', spotId: 'M2', variantId: 'granary' }], goldAfterMorning: 6 },
  // Day 4: wall 2, wall 2 → 2. Morning: 3 + 2 + 1.
  { build: [{ type: 'build', spotId: 'W1', variantId: 'wall' }, { type: 'build', spotId: 'W2', variantId: 'wall' }], goldAfterMorning: 8 },
  // Day 5: nothing. The windmill is knocked down: 3 + 0 + 2.
  { build: [], hits: [['M1', 9999]], goldAfterMorning: 13 },
  // Day 6: castle to level 2 as a court for 10 → 3. Morning: court 5 + 2, mill 2, granary 3.
  { build: [{ type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'court' }], goldAfterMorning: 15 },
  // Day 7: gold mine 9 → 6. The mine falls and the castle is hurt: 7 + 2 + 3, mine pays nothing.
  { build: [{ type: 'build', spotId: 'R1', variantId: 'goldmine' }], hits: [['R1', 9999], [CASTLE_SPOT, 650]], goldAfterMorning: 18 },
  // Day 8: repair the mine 5, upgrade the windmill 7 → 6. Morning: 7 + 4 + 3 + 4.
  { build: [{ type: 'repair', spotId: 'R1' }, { type: 'upgrade', spotId: 'M1' }], goldAfterMorning: 24 },
  // Day 9: upgrade the granary 7, the tower 5, the bowmen 6 → 6. Morning: 7 + 4 + 4 + 4 (the granary moves on from its old cap of 3).
  { build: [{ type: 'upgrade', spotId: 'M2' }, { type: 'upgrade', spotId: 'T1' }, { type: 'upgrade', spotId: 'BA1' }], goldAfterMorning: 25 },
  // Day 10: wall 2 → 23. The last night; no morning follows.
  { build: [{ type: 'build', spotId: 'W3', variantId: 'wall' }], goldAfterMorning: 23 },
];

describe('a whole battle without combat', () => {
  it('follows the expected gold curve, survives a save and load every morning, and ends in victory', () => {
    let s = newGame();
    for (const [i, day] of DAYS.entries()) {
      expect(s.day).toBe(i + 1);
      for (const cmd of day.build) accept(s, cmd);
      accept(s, { type: 'startNight' });
      for (const [spotId, amount] of day.hits ?? []) damageBuilding(s, WORLD, spotId, amount, HIT);
      endNight(s, WORLD);
      expect(s.gold, `after night ${i + 1}`).toBe(day.goldAfterMorning);
      if (s.phase === 'day') {
        s = fromSave(JSON.parse(JSON.stringify(toSave(s, WORLD))), CONTENT)!;
        expect(s).not.toBeNull();
      }
    }
    expect(s.phase).toBe('won');
    // Nine untouched nights and one with the level 2 castle at 650 of 1300.
    expect(s.nightScores).toEqual([1000, 1000, 1000, 1000, 1000, 1000, 750, 1000, 1000, 1000]);
  });
});
```

- [ ] **Step 4: Запустить весь набор**

Run: `npm test && npm run typecheck`
Expected: PASS, 12 файлов, 125 тестов; проверка типов без сообщений.

- [ ] **Step 5: Commit**

```bash
git add tests/architecture.test.ts tests/sim/scenario.test.ts
git commit -m "test: dependency rule and a full ten-day scenario"
```

---

## Что получают следующие планы

**Готово и не должно меняться по форме:**
- `World` и правило «`(state, world, …)` везде»; `GameState`, `applyCommand`, `emit` и события; сетка, основания зданий, расстояние до линии; порядок перебора зданий; генератор случайных чисел.
- Ночь начинается функцией `startNight` и закрывается `endNight`; плану 3 остаётся наполнить её шагами симуляции. Мутация с ограничением дня вызовет `startNight` из шага, а не командой.

**Временное — следующий план это меняет:**

| Что | Кто меняет | Как |
|---|---|---|
| Тела функций в `rules.ts` | план 2 | за теми же сигнатурами появляется запрос к модификаторам (сложение, умножение, «не больше», «наибольшая из»); данные вариантов `hpPct`, `incomeBonus`, `stoneDiscountPct` и признак `ruinsWhenDestroyed` становятся частными случаями модификаторов |
| `damageBuilding` | план 2 | перед списанием здоровья — перехват (отражение урона, отмена смертельного удара); сигнатура с `source` уже окончательная |
| `BuildingState` | план боя | добавится номер шага последнего удара (нужен перку «не получало урона 5 с») |
| `SaveV1` | план боя | добавятся места и состояния отрядов; `modState` получит проверку по каждому модификатору (план 2) |
| `GateDef.firstNight` | план боя | расписание волн должно с ним совпадать — нужен тест данных; мутация «со всех сторон» его обходит |

**Ещё не сделано и ни к чему здесь не привязано:** журнал команд с номерами шагов (спека 9.3) и запрос разведки — в плане 3; поля `loadout`, `modState` и `dayTicksLeft` в состоянии и сохранении уже есть и пока пусты.
