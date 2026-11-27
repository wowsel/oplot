# План 2: механизм модификаторов — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Один механизм, через который перки, мутации и варианты зданий меняют правила игры, — в объёме, который спека требует заложить до боя: флаги правил, поправки к числам, подмена записей, перехват урона, преобразование расписания волн, собственное состояние, таймеры и ограничение дня.

**Architecture:** Модификатор — это описание (`ModDef`): данные (флаги, поправки, записи) и несколько необязательных функций (перехват урона, преобразование расписания, обработчик таймера). Модификаторы живут в `src/content`; симуляция знает только их типы. В каждый момент действует упорядоченный список: перки и мутации набора, затем варианты стоящих зданий. Правила из `rules.ts` (план 1) перестают читать особые поля вариантов и вместо этого задают вопросы механизму: «какое число получится», «включён ли флаг», «какая запись в этом месте». Поведение игры при этом не меняется: все тесты плана 1 остаются как есть и проходят.

**Tech Stack:** TypeScript 7.0.2, Vitest 5.0.3, Node 24. Новых зависимостей нет.

**Spec:** `docs/superpowers/specs/2026-10-02-game-concept-and-vertical-slice-design.md` — раздел 9.5 (весь), 5.3 (варианты замка и рудника), 7.3 и 7.4 (перки и мутации — как проверка, что механизм их выдержит), 9.6 (что попадает в сохранение).

Это второй из восьми планов этапа 1а. Он выполняется после плана 1 (`2026-10-02-plan-1-core-and-day-cycle.md`) и до плана боя: бой — главный потребитель механизма, и писать его лучше сразу поверх готовых запросов.

## Global Constraints

- Все ограничения плана 1 остаются в силе: `src/sim` импортирует только себя; состояние — простые данные; числа баланса — в `src/content`; здания перебираются через `buildingsInOrder`; события — через `emit`.
- **Тесты плана 1 не редактируются.** Если после задачи падает тест из `tests/sim`, `tests/content/greenford.test.ts` или `tests/architecture.test.ts` — ошибка в новом коде, а не в тесте.
- Модификатор не хранит ничего вне `GameState`: ни в переменных модуля, ни в замыканиях. Своё состояние он держит в `state.modState[<свой id>]`, и оно должно переживать `JSON.stringify`.
- Функции модификатора не меняют то, что им передали (удар, расписание), а возвращают новое значение.
- Порядок действия модификаторов фиксирован и не зависит от того, в какие ячейки набора игрок их положил: перки, затем мутации — и те и другие в порядке, в котором они перечислены в данных игры (`createGame` сам расставляет набор в этом порядке), затем варианты стоящих зданий в порядке `buildingsInOrder`. Одно исключение: расписание ночи сначала меняют варианты зданий, потом набор — чтобы то, что добавило здание, тоже попало под мутации. Результат поправки к числу от порядка не зависит вовсе (см. ниже).
- Сами перки и мутации в этом плане не пишутся (этап 3). В `src/content` появляются только эффекты вариантов зданий. Перки и мутации для проверки механизма существуют только в тестах.
- Работа ведётся в ветке `feat/modifiers`, созданной от `feat/sim-core`. Коммит после каждой задачи.

## Как считается число

Каждая поправка — это «что, как, сколько, для кого». Способов четыре, и применяются они всегда в одном порядке, как бы ни стояли модификаторы:

| Шаг | Способ | В коде | Пример из спеки |
|---|---|---|---|
| 1 | сложение | `add` | Казна: стартовое золото +6 |
| 2 | умножение | `mul` | Цитадель: здоровье ×1,3; Нищета: стартовое золото ×0,5 «после всех прибавок» |
| 3 | «наибольшая из» — число не ниже указанного | `atLeast` | Каменоломня: скидка не меньше 25%; две каменоломни дают большую из скидок, а не сумму |
| 4 | «не больше» | `atMost` | Нищета: доход замка не больше 0 |

Итог: `min(max((основа + Σ сложений) × Π умножений, наибольший «не ниже»), наименьший «не больше»)`. Округляет не механизм, а правило, которое спросило число.

Два следствия, о которых стоит знать заранее:
- Процентные прибавки из спеки («+25% урона», «+40% здоровья») записываются умножением, и два таких модификатора перемножаются: +25% и +50% дают ×1,875, а не +75%. Это принятое решение.
- Прибавка «+15% за каждую пекарню, но не больше +30%» умножением не выражается. Она делается вспомогательным числом, как скидка каменоломни: `add 15` от каждой пекарни, `atMost 30`, и уже правило превращает проценты в множитель.

## Что из раздела 9.5 делает этот план

| Возможность | Здесь | Примечание |
|---|---|---|
| Флаги правил | да | `allBuildingsRuin`, `unlock.<вариант>`; остальные флаги добавит бой |
| Поправки к характеристикам | да | все четыре способа; числа зданий и боя в целом. Числа юнитов добавит план 3 |
| Подмена записи | да | место `building.attack` (выстрел Цитадели). Оружие и способность короля добавит план 3 |
| Перехват до урона и до гибели | да | две точки: изменить или отменить удар по зданию; не дать зданию пасть от уже окончательного удара. Для юнитов ту же пару добавит план боя |
| Источник в событиях урона и гибели | уже есть | сделано в плане 1 |
| Собственное состояние | да | ячейка на модификатор, проверка при загрузке |
| Таймеры | да | ночные таймеры модификаторов и отсчёт дня |
| Цепочка преобразования волны | да | цепочка есть и проверена; расписание земли появится в плане 3 |
| Условные поправки | нет, этап 3 | условие, зависящее от положения юнитов |
| События для модификаторов, действия (создать юнита, выдать золото) | нет, этап 3 | рассылка будет отдельной системой шага, которая читает накопленные `state.events`; сигнатура `emit` для этого не меняется |

## Review Focus

1. **Порядок модификаторов в наборе.** Казна и Нищета в любом порядке дают (12 + 6) × 0,5 = 9. Ожидание: число не зависит от порядка. Тест — в задаче 1.
2. **Вариант, который меняет собственное здание.** Здоровье постройки должно учитывать её же вариант при постройке, при загрузке сохранения, утром после разрушения и после ремонта — хотя во все эти моменты здание ещё «не стоит». Тесты — в задачах 1 и 2.
3. **Сохранение, не согласованное с набором:** неизвестный перк, лишняя или недостающая ячейка состояния, закрытый вариант без перка, руина мельницы без мутации, отсчёт дня без «Песочных часов». Ожидание: `fromSave` возвращает `null`. Тесты — в задачах 2, 3 и 4.
4. **Неисправный модификатор и «одноразовое спасение».** Перехват вернул `NaN` или отрицательное число — удар считается отменённым, здание не меняется, события нет. Удар, который другой модификатор ослабил до несмертельного, не должен тратить единственное спасение замка. Тесты — в задаче 3.
5. **Таймер без хозяина и таймер днём.** Ожидание: таймер неизвестного модификатора молча снимается; попытка завести таймер днём — исключение (ночь не сохраняется, день сохраняется, и дневной таймер пропал бы при загрузке). Тесты — в задаче 4.

## Структура файлов

```
src/sim/mods/
  types.ts     типы: ModDef, поправки, флаги, записи, удар, расписание, таймер
  active.ts    список действующих модификаторов; «для кого» и «по уровню»
  stats.ts     stat — число после всех поправок
  flags.ts     flag — включён ли флаг; record — какая запись в месте
  hooks.ts     перехват урона по зданию; преобразование расписания
  own.ts       набор: проверка, начальное состояние, проверка сохранённого
  timers.ts    ночные таймеры модификаторов
  index.ts
src/sim/       меняются: defs.ts, rules.ts, state.ts, damage.ts, night.ts, save.ts, index.ts
src/content/
  variant-mods.ts   эффекты вариантов: Цитадель, Королевский двор, Каменоломня
  buildings.ts, index.ts   меняются
tests/mods/
  fixtures.ts  перки и мутации для тестов, тестовое содержимое
  stats.test.ts, flags.test.ts, hooks.test.ts, loadout.test.ts, timers.test.ts
tests/content/content.test.ts   дополняется
```

---

### Task 1: Типы, действующие модификаторы и поправки к числам

**Files:**
- Create: `src/sim/mods/types.ts`, `src/sim/mods/active.ts`, `src/sim/mods/stats.ts`, `src/sim/mods/index.ts`
- Create: `src/content/variant-mods.ts`
- Modify: `src/sim/defs.ts`, `src/sim/rules.ts`, `src/sim/state.ts`, `src/sim/save.ts`, `src/sim/index.ts`, `src/content/buildings.ts`, `src/content/index.ts`
- Test: `tests/mods/fixtures.ts`, `tests/mods/stats.test.ts`, `tests/content/content.test.ts`

**Interfaces:**
- Consumes (план 1): `buildingsInOrder`, `isStanding`, `variantOf`, `GameState`, `BuildingState`, `World`, `createGame`, `applyCommand`, `toSave`, `fromSave`.
- Produces (из `mods/types.ts`): `Json`, `StatKey`, `StatOp`, `Only`, `StatRule`, `FlagKey`, `AttackDef`, `RecordSlots`, `RecordRule`, `SubwaveDef`, `NightSchedule`, `BuildingHit`, `Timer`, `ModCtx`, `ModDef`.
- Produces (из `mods/active.ts`):
  - `interface ActiveMod { def: ModDef; owner: BuildingState | null }`
  - `activeMods(state: GameState, world: World): ActiveMod[]`
  - `ctxOf(state, world, m: ActiveMod): ModCtx`
  - `applies(only: Only | undefined, m: ActiveMod, subject: BuildingState | null): boolean`
  - `byLevel<T>(value: T | readonly [T, T, T], m: ActiveMod, subject: BuildingState | null): T`
- Produces (из `mods/stats.ts`):
  - `statIn(mods: readonly ActiveMod[], key: StatKey, base: number, subject?: BuildingState | null): number` — число по заранее построенному списку
  - `stat(state: GameState, world: World, key: StatKey, base: number, subject?: BuildingState | null): number` — то же по действующим сейчас модификаторам
- Produces (из `rules.ts`, новое): `startGold(state, world): number`. Сигнатуры остальных функций `rules.ts` не меняются.
- Меняется в `defs.ts`: у `VariantDef` исчезают `stoneDiscountPct`, `hpPct`, `incomeBonus` и появляются `mod?: ModDef`, `locked?: boolean`; у `Content` появляется `mods: Readonly<Record<string, ModDef>>`.
- Меняется в `state.ts`: `modState: Record<string, Json>`; новое поле `timers: Timer[]` (пока всегда пустое); `createGame` копирует набор и считает стартовое золото и здоровье замка через правила.
- Produces (в `tests/mods/fixtures.ts`): `MODS`, `TEST_CONTENT`, `world`, `HIT`, `game(perks?, mutations?, gold?)`, `accept`, `refuse`, `quietNight`.

Тестовые модификаторы вырезаны из настоящих перков и мутаций этапа 3: Каменщики (здоровье стен и башен), Казна, Нищета, Страховка (бесплатный ремонт рудника) и другие. Их задача — доказать, что механизм выдержит настоящие.

- [ ] **Step 1: Создать ветку и записать типы**

```bash
cd /home/ubuntu/git/thegame
git checkout feat/sim-core && git checkout -b feat/modifiers
mkdir -p src/sim/mods tests/mods
```

`src/sim/mods/types.ts`:

```ts
/**
 * Shapes of modifiers: perks, mutations and the effects of building variants. A modifier is a module
 * in src/content; the simulation only knows these types.
 */
import type { BuildingKind, PerLevel } from '../defs';
import type { BuildingState, DamageSource, GameState } from '../state';
import type { World } from '../world';

/** Values that survive JSON: what a modifier may keep in the game state. */
export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

/** Numbers a modifier may change. A later plan adds the stats of units. */
export type StatKey =
  | 'building.maxHp'
  | 'building.income'
  | 'building.repairCost'
  | 'stoneDiscountPct'
  | 'startGold'
  | 'dayLimitTicks';

/**
 * How a rule changes a number. They are applied in this order whatever the order of the modifiers:
 * every `add`, then every `mul`, then `atLeast` (the largest wins), then `atMost` (the smallest wins).
 */
export type StatOp = 'add' | 'mul' | 'atLeast' | 'atMost';

/** Which subjects a rule applies to. An empty filter means all of them. */
export interface Only {
  /** Only the building that carries the modifier (for effects of building variants). */
  owner?: true;
  /** Only buildings of these kinds. */
  kinds?: readonly BuildingKind[];
}

export interface StatRule {
  stat: StatKey;
  op: StatOp;
  /** One number, or one per level: of the owner if the modifier has one, otherwise of the subject. */
  value: number | PerLevel;
  only?: Only;
}

/** Switches that the rules read. On when any active modifier lists it. */
export type FlagKey = 'allBuildingsRuin' | `unlock.${string}`;

/** An attack a building makes. Provisional: the plan that brings defenders settles the final shape. */
export interface AttackDef {
  damage: number;
  damageType: 'normal' | 'piercing' | 'siege';
  intervalSec: number;
  range: number;
  /** How many enemies one volley hits; 1 when omitted. */
  targets?: number;
}

/** Records a modifier may put in place of the usual one. A later plan adds the king's weapon and ability. */
export interface RecordSlots {
  'building.attack': AttackDef | null;
}

export type RecordRule = {
  [K in keyof RecordSlots]: {
    slot: K;
    /** One record, or one per level of the owner (or of the subject, when there is no owner). */
    value: RecordSlots[K] | readonly [RecordSlots[K], RecordSlots[K], RecordSlots[K]];
    only?: Only;
  };
}[keyof RecordSlots];

/** One group of enemies entering together through one gate. */
export interface SubwaveDef {
  /** Seconds from the start of the night. */
  atSec: number;
  gateId: string;
  units: readonly { enemy: string; count: number }[];
}

export type NightSchedule = readonly SubwaveDef[];

export interface BuildingHit {
  building: BuildingState;
  amount: number;
  source: DamageSource;
}

/** A countdown a modifier started during a night. */
export interface Timer {
  modId: string;
  ticksLeft: number;
  data: Json;
}

export interface ModCtx {
  state: GameState;
  world: World;
  /** The building whose variant carries this modifier; null for perks and mutations. */
  owner: BuildingState | null;
}

export interface ModDef {
  id: string;
  flags?: readonly FlagKey[];
  stats?: readonly StatRule[];
  records?: readonly RecordRule[];
  /** Called before a building loses health. Returns the amount to take; zero or less cancels the hit. */
  beforeBuildingDamage?(ctx: ModCtx, hit: BuildingHit): number;
  /**
   * Called when a hit, after every `beforeBuildingDamage`, would bring a building down. Returning
   * true keeps the building at one point of health.
   */
  beforeBuildingDestroyed?(ctx: ModCtx, hit: BuildingHit): boolean;
  /**
   * Returns the night's schedule, changed. Must not change the one it was given, nor the game state:
   * it is also called by day, for the scouts' report.
   */
  transformSchedule?(ctx: ModCtx, schedule: NightSchedule): NightSchedule;
  /** Called when a timer this modifier started runs out. */
  onTimer?(ctx: ModCtx, timer: Timer): void;
  /**
   * The modifier's own cell in `GameState.modState`, under its id. Only for perks and mutations.
   * `isValid` guards the value read back from a save.
   */
  ownState?: { initial(): Json; isValid(raw: unknown): boolean };
}
```

- [ ] **Step 2: Написать тестовые модификаторы и падающие тесты**

`tests/mods/fixtures.ts` (в задаче 4 сюда добавится ещё один модификатор):

```ts
import { expect } from 'vitest';
import { CONTENT } from '../../src/content';
import {
  CASTLE_SPOT, applyCommand, createGame, createWorld, endNight,
  type Command, type Content, type DamageSource, type GameState, type ModDef, type Reject,
} from '../../src/sim';

/**
 * Perks and mutations that exist only in tests. They are cut from the real ones of stage 3 and are
 * here to prove that the mechanism can carry them.
 */
export const MODS: Record<string, ModDef> = {
  masons: {
    id: 'masons',
    stats: [{ stat: 'building.maxHp', op: 'mul', value: 1.4, only: { kinds: ['wall', 'tower'] } }],
  },
  treasury: {
    id: 'treasury',
    stats: [
      { stat: 'startGold', op: 'add', value: 6 },
      { stat: 'building.income', op: 'add', value: 1, only: { kinds: ['castle'] } },
    ],
  },
  poverty: {
    id: 'poverty',
    stats: [
      { stat: 'startGold', op: 'mul', value: 0.5 },
      { stat: 'building.income', op: 'atMost', value: 0, only: { kinds: ['castle'] } },
    ],
  },
  insurance: {
    id: 'insurance',
    stats: [{ stat: 'building.repairCost', op: 'atMost', value: 0, only: { kinds: ['mine'] } }],
  },
  ruinAll: { id: 'ruinAll', flags: ['allBuildingsRuin'] },
  bakers: { id: 'bakers', flags: ['unlock.bakery'] },
  hourglass: { id: 'hourglass', stats: [{ stat: 'dayLimitTicks', op: 'add', value: 1800 }] },
  // Once per battle the castle survives a hit that would have destroyed it.
  lastStand: {
    id: 'lastStand',
    ownState: { initial: () => ({ used: false }), isValid: (raw) => isUsed(raw) },
    beforeBuildingDestroyed({ state }, hit) {
      const cell = state.modState.lastStand as { used: boolean };
      if (hit.building.spotId !== CASTLE_SPOT || cell.used) return false;
      cell.used = true;
      return true;
    },
  },
  thickWalls: {
    id: 'thickWalls',
    beforeBuildingDamage: (_ctx, hit) => (hit.building.kind === 'wall' ? hit.amount / 2 : hit.amount),
  },
  // Listed after lastStand on purpose: a hit this makes survivable must not use up the castle's one rescue.
  moat: {
    id: 'moat',
    beforeBuildingDamage: (_ctx, hit) => (hit.building.spotId === CASTLE_SPOT ? hit.amount / 10 : hit.amount),
  },
  // A faulty modifier: its answer is not a number.
  brokenTowers: {
    id: 'brokenTowers',
    beforeBuildingDamage: (_ctx, hit) => (hit.building.kind === 'tower' ? NaN : hit.amount),
  },
  ghostMills: {
    id: 'ghostMills',
    beforeBuildingDamage: (_ctx, hit) => (hit.building.kind === 'mill' ? 0 : hit.amount),
  },
  horde: {
    id: 'horde',
    transformSchedule: (_ctx, schedule) =>
      schedule.map((w) => ({ ...w, units: w.units.map((u) => ({ ...u, count: Math.ceil(u.count * 1.4) })) })),
  },
  stragglers: {
    id: 'stragglers',
    transformSchedule: (_ctx, schedule) =>
      schedule.map((w) => ({ ...w, units: w.units.map((u) => ({ ...u, count: u.count + 1 })) })),
  },
};

function isUsed(raw: unknown): boolean {
  return typeof raw === 'object' && raw !== null && typeof (raw as { used?: unknown }).used === 'boolean';
}

const mill = CONTENT.buildings.mill;

/** The real game plus the test modifiers and two more mill variants: one locked, one that doubles its own health. */
export const TEST_CONTENT: Content = {
  ...CONTENT,
  buildings: {
    ...CONTENT.buildings,
    mill: {
      ...mill,
      variants: [
        ...mill.variants,
        { id: 'bakery', locked: true, income: { type: 'flat', perLevel: [3, 5, 8] } },
        {
          id: 'stonemill',
          mod: {
            id: 'variant.stonemill',
            stats: [{ stat: 'building.maxHp', op: 'mul', value: 2, only: { owner: true } }],
            // A stone mill draws a pack of hounds every night.
            transformSchedule: (_ctx, schedule) => [...schedule, { atSec: 5, gateId: 'west', units: [{ enemy: 'hound', count: 2 }] }],
          },
        },
      ],
    },
  },
  mods: MODS,
};

export const world = createWorld(TEST_CONTENT, 'greenford');
export const HIT: DamageSource = { via: 'effect' };

/** A battle with the given perks and mutations. `gold` overrides the starting gold. */
export function game(perks: string[] = [], mutations: string[] = [], gold?: number): GameState {
  const state = createGame(world, { seed: 42, loadout: { perks, mutations } });
  if (gold !== undefined) state.gold = gold;
  return state;
}

export function accept(state: GameState, cmd: Command): void {
  expect(applyCommand(state, world, cmd)).toEqual({ ok: true });
}

export function refuse(state: GameState, cmd: Command, reason: Reject): void {
  const before = structuredClone(state);
  expect(applyCommand(state, world, cmd)).toEqual({ ok: false, reason });
  expect(state).toEqual(before);
}

export function quietNight(state: GameState): void {
  accept(state, { type: 'startNight' });
  endNight(state, world);
}
```

`tests/mods/stats.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  CASTLE_SPOT, activeMods, fromSave, incomeOf, maxHp, price, repairCost, stat, statIn, stoneDiscountPct, toSave,
} from '../../src/sim';
import { TEST_CONTENT, accept, game, quietNight, world } from './fixtures';

describe('stat', () => {
  it('returns the base when no modifier touches it', () => {
    expect(stat(game(), world, 'startGold', 12)).toBe(12);
  });

  it('adds first and multiplies second, whatever the order of the modifiers: (12 + 6) × 0.5 = 9', () => {
    expect(game(['treasury'], ['poverty']).gold).toBe(9);
    expect(game(['poverty', 'treasury']).gold).toBe(9);
    expect(game(['treasury']).gold).toBe(18);
    expect(game([], ['poverty']).gold).toBe(6);
  });

  it('applies a ceiling after everything else: the castle of a pauper pays nothing even with a treasury', () => {
    const s = game(['treasury'], ['poverty']);
    expect(incomeOf(s, world, s.buildings[CASTLE_SPOT])).toBe(0);
    const before = s.gold;
    quietNight(s);
    expect(s.gold).toBe(before);
  });

  it('gives the castle of a treasurer one more gold, and nobody else', () => {
    const s = game(['treasury'], [], 100);
    accept(s, { type: 'build', spotId: 'M1', variantId: 'windmill' });
    expect(incomeOf(s, world, s.buildings[CASTLE_SPOT])).toBe(4);
    expect(incomeOf(s, world, s.buildings.M1)).toBe(2);
  });

  it('limits a rule to kinds of buildings: masons strengthen walls and towers only', () => {
    const s = game(['masons'], [], 100);
    accept(s, { type: 'build', spotId: 'W1', variantId: 'wall' });
    accept(s, { type: 'build', spotId: 'T1', variantId: 'arrowtower' });
    accept(s, { type: 'build', spotId: 'M1', variantId: 'windmill' });
    expect([s.buildings.W1.hp, s.buildings.T1.hp, s.buildings.M1.hp, s.buildings[CASTLE_SPOT].hp]).toEqual([420, 350, 150, 800]);
    accept(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'court' });
    accept(s, { type: 'upgrade', spotId: 'W1' });
    expect(s.buildings.W1.hp).toBe(840);
  });

  it('never applies a rule limited to kinds when the number belongs to no building', () => {
    expect(stat(game(['masons']), world, 'building.maxHp', 100)).toBe(100);
  });

  it('gives the same answer from a list built once', () => {
    const s = game(['treasury'], ['poverty']);
    const mods = activeMods(s, world);
    expect(mods.map((m) => m.def.id)).toEqual(['treasury', 'poverty']);
    expect(statIn(mods, 'startGold', 12)).toBe(stat(s, world, 'startGold', 12));
  });

  it('knows a building by its spot, not by the object: a copy of the owner is still the owner', () => {
    const s = game([], [], 100);
    accept(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'court' });
    expect(incomeOf(s, world, { ...s.buildings[CASTLE_SPOT] })).toBe(7);
  });

  it('refuses a value by level where there is no level to take it from', () => {
    const s = game([], [], 100);
    accept(s, { type: 'build', spotId: 'R1', variantId: 'quarry' });
    const perk = { def: { id: 'odd', stats: [{ stat: 'startGold' as const, op: 'add' as const, value: [1, 2, 3] as const }] }, owner: null };
    expect(() => statIn([perk], 'startGold', 0)).toThrow(/odd: a value by level/);
  });

  it('multiplies multipliers of different modifiers: a citadel is ×1.3 on top of nothing else', () => {
    const s = game(['masons'], [], 100);
    accept(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'citadel' });
    expect(maxHp(s, world, s.buildings[CASTLE_SPOT])).toBe(1690);
  });
});

describe('effects of building variants', () => {
  it('act only while the building stands and follow its level', () => {
    const s = game([], [], 100);
    accept(s, { type: 'build', spotId: 'R1', variantId: 'quarry' });
    expect(stoneDiscountPct(s, world)).toBe(25);
    accept(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'court' });
    accept(s, { type: 'upgrade', spotId: 'R1' });
    expect(stoneDiscountPct(s, world)).toBe(35);
    expect(price(s, world, 'tower', 1)).toBe(3);     // 4 × 0.65 = 2.6
    s.buildings.R1.hp = 0;
    expect(stoneDiscountPct(s, world)).toBe(0);
  });

  it('take the larger of two floors instead of adding them up', () => {
    const s = game([], [], 100);
    accept(s, { type: 'build', spotId: 'R1', variantId: 'quarry' });
    accept(s, { type: 'build', spotId: 'R2', variantId: 'quarry' });
    expect(stoneDiscountPct(s, world)).toBe(25);
  });

  it('shape the building\'s own health from the moment it is built, and again when it is loaded', () => {
    const s = game([], [], 100);
    accept(s, { type: 'build', spotId: 'M1', variantId: 'stonemill' });
    accept(s, { type: 'build', spotId: 'M2', variantId: 'windmill' });
    expect([s.buildings.M1.hp, s.buildings.M2.hp]).toEqual([300, 150]);
    const loaded = fromSave(JSON.parse(JSON.stringify(toSave(s, world))), TEST_CONTENT)!;
    expect([loaded.buildings.M1.hp, loaded.buildings.M2.hp]).toEqual([300, 150]);
  });

  it('marked for the owner touch the owner only: the court pays more, a mill beside it does not', () => {
    const s = game([], [], 100);
    accept(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'court' });
    accept(s, { type: 'build', spotId: 'M1', variantId: 'windmill' });
    expect(incomeOf(s, world, s.buildings[CASTLE_SPOT])).toBe(7);
    expect(incomeOf(s, world, s.buildings.M1)).toBe(2);
  });
});

describe('repair cost', () => {
  it('can be capped by a modifier: insurance repairs a mine for nothing', () => {
    const s = game(['insurance'], [], 9);
    accept(s, { type: 'build', spotId: 'R1', variantId: 'goldmine' });
    s.buildings.R1.ruined = true;
    s.buildings.R1.hp = 0;
    expect(repairCost(s, world, s.buildings.R1)).toBe(0);
    accept(s, { type: 'repair', spotId: 'R1' });
    expect(s).toMatchObject({ gold: 0 });
    expect(s.buildings.R1).toMatchObject({ ruined: false, hp: 200 });
  });
});
```

В `tests/content/content.test.ts` добавить перед `describe('strings', …)` новый блок. Файл целиком после правки:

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

describe('modifiers', () => {
  it('of building variants have ids of their own, apart from perks and mutations', () => {
    const variants = kinds.flatMap((k) => CONTENT.buildings[k].variants);
    const ids = variants.flatMap((v) => (v.mod ? [v.mod.id] : []));
    expect(new Set(ids).size).toBe(ids.length);
    for (const v of variants) if (v.mod) expect(v.mod.id).toBe(`variant.${v.id}`);
    for (const id of ids) expect(Object.hasOwn(CONTENT.mods, id)).toBe(false);
  });

  it('of the loadout are stored under their own id; those of variants keep no state, timers or flags', () => {
    for (const [id, mod] of Object.entries(CONTENT.mods)) expect(mod.id).toBe(id);
    for (const k of kinds) {
      for (const v of CONTENT.buildings[k].variants) {
        expect(v.mod?.ownState).toBeUndefined();
        expect(v.mod?.onTimer).toBeUndefined();
        // A save is checked against flags before its buildings are known to be valid.
        expect(v.mod?.flags).toBeUndefined();
      }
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

- [ ] **Step 3: Запустить и убедиться, что падает**

Run: `npx vitest run tests/mods tests/content/content.test.ts`
Expected: FAIL: `stat` не экспортируется из `src/sim`; в `Content` нет поля `mods`.

- [ ] **Step 4: Реализовать список действующих модификаторов и запрос числа**

`src/sim/mods/active.ts`:

```ts
import { buildingsInOrder, isStanding, variantOf } from '../buildings';
import type { BuildingState, GameState } from '../state';
import type { World } from '../world';
import type { ModCtx, ModDef, Only } from './types';

export interface ActiveMod {
  def: ModDef;
  owner: BuildingState | null;
}

/**
 * Modifiers in force right now, in a fixed order: perks, then mutations, then the variants of
 * standing buildings in building order. Building a list is cheap but not free: code that asks many
 * questions on one step builds it once and uses the `…In` forms of the queries.
 */
export function activeMods(state: GameState, world: World): ActiveMod[] {
  const out: ActiveMod[] = [];
  for (const id of [...state.loadout.perks, ...state.loadout.mutations]) {
    out.push({ def: world.content.mods[id], owner: null });
  }
  for (const b of buildingsInOrder(state, world)) {
    const def = isStanding(b) ? variantOf(world, b)?.mod : undefined;
    if (def) out.push({ def, owner: b });
  }
  return out;
}

export const ctxOf = (state: GameState, world: World, m: ActiveMod): ModCtx => ({ state, world, owner: m.owner });

/** Whether a rule of this modifier applies to the subject. A rule with a filter never applies to "no subject". */
export function applies(only: Only | undefined, m: ActiveMod, subject: BuildingState | null): boolean {
  if (!only) return true;
  if (only.owner && (m.owner === null || subject === null || subject.spotId !== m.owner.spotId)) return false;
  if (only.kinds && (subject === null || !only.kinds.includes(subject.kind))) return false;
  return true;
}

/** Picks the entry for the owner's level, or for the subject's level when the modifier has no owner. */
export function byLevel<T>(value: T | readonly [T, T, T], m: ActiveMod, subject: BuildingState | null): T {
  if (!Array.isArray(value)) return value as T;
  const level = m.owner?.level ?? subject?.level;
  if (level === undefined) throw new Error(`${m.def.id}: a value by level needs an owner or a building to take the level from`);
  return (value as readonly [T, T, T])[level - 1];
}
```

`src/sim/mods/stats.ts`:

```ts
import type { BuildingState, GameState } from '../state';
import type { World } from '../world';
import { activeMods, applies, byLevel, type ActiveMod } from './active';
import type { StatKey } from './types';

/**
 * The value of a number after every modifier in the list had its say: additions, then
 * multiplications, then floors, then ceilings. `subject` is what the number belongs to, or null for
 * numbers of the battle as a whole.
 */
export function statIn(mods: readonly ActiveMod[], key: StatKey, base: number, subject: BuildingState | null = null): number {
  let add = 0, mul = 1, floor = -Infinity, ceiling = Infinity;
  for (const m of mods) {
    for (const rule of m.def.stats ?? []) {
      if (rule.stat !== key || !applies(rule.only, m, subject)) continue;
      const v = byLevel<number>(rule.value, m, subject);
      if (rule.op === 'add') add += v;
      else if (rule.op === 'mul') mul *= v;
      else if (rule.op === 'atLeast') floor = Math.max(floor, v);
      else ceiling = Math.min(ceiling, v);
    }
  }
  return Math.min(Math.max((base + add) * mul, floor), ceiling);
}

/** `statIn` over the modifiers in force right now. */
export function stat(state: GameState, world: World, key: StatKey, base: number, subject: BuildingState | null = null): number {
  return statIn(activeMods(state, world), key, base, subject);
}
```

`src/sim/mods/index.ts`:

```ts
export * from './active';
export * from './stats';
export * from './types';
```

В `src/sim/index.ts` добавить строку `export * from './mods';` после строки про `./lanes`. Файл целиком:

```ts
export * from './buildings';
export * from './commands';
export * from './damage';
export * from './defs';
export * from './grid';
export * from './lanes';
export * from './mods';
export * from './night';
export * from './rng';
export * from './rules';
export * from './save';
export * from './state';
export * from './world';
```

- [ ] **Step 5: Перевести описания и данные на модификаторы**

`src/sim/defs.ts` целиком (изменились `VariantDef`, `Content`, комментарий у `ruinsWhenDestroyed`, добавлен импорт типа):

```ts
/** Definition types: the shape of game data. Data itself lives in src/content. */
import type { ModDef } from './mods/types';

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
  /** What the variant changes besides its own income, in force while the building stands. */
  mod?: ModDef;
  /** A locked variant is on offer only while a modifier turns on the flag `unlock.<id>`. */
  locked?: boolean;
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
  /** A destroyed building of this kind stays a ruin until repaired for gold instead of rebuilding in the morning. A modifier may make every kind do so. */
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
  /** Perks and mutations by id. */
  mods: Readonly<Record<string, ModDef>>;
}

/** The castle is not a build spot; its building is stored under this id. */
export const CASTLE_SPOT = 'castle';
```

`src/content/variant-mods.ts`:

```ts
import type { ModDef } from '../sim/mods/types';

/** What building variants change besides their own income. Each is in force while its building stands. */

export const CITADEL: ModDef = {
  id: 'variant.citadel',
  stats: [{ stat: 'building.maxHp', op: 'mul', value: 1.3, only: { owner: true } }],
  // The castle picks its variant at level 2, so the first entry is never used.
  records: [
    {
      slot: 'building.attack',
      only: { owner: true },
      value: [
        null,
        { damage: 12, damageType: 'normal', intervalSec: 0.6, range: 6.5 },
        { damage: 18, damageType: 'normal', intervalSec: 0.6, range: 6.5, targets: 2 },
      ],
    },
  ],
};

export const COURT: ModDef = {
  id: 'variant.court',
  stats: [{ stat: 'building.income', op: 'add', value: [0, 2, 3], only: { owner: true } }],
};

export const QUARRY: ModDef = {
  id: 'variant.quarry',
  // A floor rather than an addition: two quarries give the larger discount, not the sum.
  stats: [{ stat: 'stoneDiscountPct', op: 'atLeast', value: [25, 35, 50] }],
};
```

`src/content/buildings.ts` целиком:

```ts
import type { BuildingDef, BuildingKind } from '../sim/defs';
import { CITADEL, COURT, QUARRY } from './variant-mods';

/** Starting values; tuned later by the balance runner. */
export const BUILDINGS: Record<BuildingKind, BuildingDef> = {
  castle: {
    kind: 'castle',
    costs: [0, 10, 16],
    hp: [800, 1300, 1900],
    economic: false,
    stone: true,
    ruinsWhenDestroyed: false,
    variants: [{ id: 'citadel', mod: CITADEL }, { id: 'court', mod: COURT }],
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
      { id: 'quarry', income: { type: 'flat', perLevel: [3, 5, 7] }, mod: QUARRY },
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

`src/content/index.ts` целиком:

```ts
import type { Content } from '../sim/defs';
import { BUILDINGS } from './buildings';
import { ECONOMY } from './economy';
import { GREENFORD } from './lands/greenford';

export const CONTENT: Content = {
  economy: ECONOMY,
  buildings: BUILDINGS,
  lands: { [GREENFORD.id]: GREENFORD },
  // Perks and mutations arrive with stage 3.
  mods: {},
};

export { STR } from './strings.ru';
```

- [ ] **Step 6: Перевести правила и создание боя на запросы**

`src/sim/rules.ts` целиком (флаги появятся в задаче 2, ограничение дня — в задаче 4):

```ts
/**
 * Every question whose answer a perk, a mutation or a building variant may change is asked here and
 * nowhere else. Each answer starts from the game data and then goes through the modifiers.
 */
import type { BuildingKind, Level, VariantDef } from './defs';
import { variantOf } from './buildings';
import { stat } from './mods/stats';
import type { BuildingState, GameState } from './state';
import type { World } from './world';

/** Variants the player may pick for a building of this kind. */
export function allowedVariants(_state: GameState, world: World, kind: BuildingKind): readonly VariantDef[] {
  return world.content.buildings[kind].variants;
}

export function maxHp(state: GameState, world: World, b: BuildingState): number {
  return Math.round(stat(state, world, 'building.maxHp', world.content.buildings[b.kind].hp[b.level - 1], b));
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

/** Largest stone discount among standing buildings, in percent, never above 100. */
export function stoneDiscountPct(state: GameState, world: World): number {
  return Math.min(100, Math.max(0, stat(state, world, 'stoneDiscountPct', 0)));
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

export function repairCost(state: GameState, world: World, b: BuildingState): number {
  return Math.max(0, Math.ceil(stat(state, world, 'building.repairCost', invested(world, b) / 2, b)));
}

/** What a standing building pays this morning, before its growth moves. Never negative, always whole. */
export function incomeOf(state: GameState, world: World, b: BuildingState): number {
  return Math.max(0, Math.round(stat(state, world, 'building.income', ownIncome(world, b), b)));
}

function ownIncome(world: World, b: BuildingState): number {
  if (b.kind === 'castle') return world.content.economy.castleIncome[b.level - 1];
  const income = variantOf(world, b)?.income;
  if (!income) return 0;
  if (income.type === 'flat') return income.perLevel[b.level - 1];
  return Math.min(income.start + b.growth, income.capPerLevel[b.level - 1]);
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

/** Gold a battle starts with. */
export function startGold(state: GameState, world: World): number {
  return Math.max(0, Math.floor(stat(state, world, 'startGold', world.content.economy.startGold)));
}
```

`src/sim/state.ts` целиком (проверка набора появится в задаче 3, ограничение дня — в задаче 4):

```ts
import { CASTLE_SPOT, type BuildingKind, type Level } from './defs';
import { nightSeed } from './rng';
import type { Json, Timer } from './mods/types';
import { refillHp, startGold } from './rules';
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
  modState: Record<string, Json>;
  /** Countdowns started by modifiers during the night. Empty by day; not saved. */
  timers: Timer[];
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
  const loadout: Loadout = { perks: [...(opts.loadout?.perks ?? [])], mutations: [...(opts.loadout?.mutations ?? [])] };
  const castle: BuildingState = {
    spotId: CASTLE_SPOT, kind: 'castle', variantId: null, level: 1, hp: 0, ruined: false, destroyedTonight: false, growth: 0,
  };
  const state: GameState = {
    landId: world.land.id,
    seed,
    rng: nightSeed(seed, 1),
    day: 1,
    phase: 'day',
    gold: 0,
    buildings: { [CASTLE_SPOT]: castle },
    nightScores: [],
    loadout,
    modState: {},
    timers: [],
    dayTicksLeft: null,
    events: [],
  };
  // Everything a modifier may change is filled in once the loadout is in place.
  state.gold = startGold(state, world);
  refillHp(state, world, [castle]);
  return state;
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

`src/sim/save.ts` целиком (изменились тип `modState`, копирование набора и поле `timers`; проверка набора появится в задаче 3):

```ts
import { CASTLE_SPOT, type BuildingKind, type Content, type Level } from './defs';
import { buildingsInOrder } from './buildings';
import type { Json } from './mods/types';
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
  modState: Record<string, Json>;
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
  const loadout: Loadout = { perks: [...raw.loadout.perks], mutations: [...raw.loadout.mutations] };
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
    loadout,
    modState: structuredClone(raw.modState) as Record<string, Json>,
    timers: [],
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

- [ ] **Step 7: Запустить весь набор и проверку типов**

Run: `npm test && npm run typecheck`
Expected: PASS, 13 файлов, 142 теста: 125 тестов плана 1 без единой правки, 2 новых в `content.test.ts`, 15 в `stats.test.ts`.

- [ ] **Step 8: Commit**

```bash
git add src tests
git commit -m "feat(mods): modifier types, active list and stat rules; variant numbers become modifiers"
```

---

### Task 2: Флаги правил и подмена записей

**Files:**
- Create: `src/sim/mods/flags.ts`
- Modify: `src/sim/mods/index.ts`, `src/sim/rules.ts`
- Test: `tests/mods/flags.test.ts`

**Interfaces:**
- Consumes: `activeMods`, `applies`, `byLevel` из задачи 1.
- Produces (из `mods/flags.ts`):
  - `flag(state: GameState, world: World, key: FlagKey): boolean`, `flagIn(mods, key): boolean`
  - `record<K extends keyof RecordSlots>(state, world, slot: K, base: RecordSlots[K], subject?: BuildingState | null): RecordSlots[K]`, `recordIn(mods, slot, base, subject?)`
- Меняется поведение `rules.ts`: `allowedVariants` прячет закрытые варианты без флага `unlock.<id>`; `staysRuined` учитывает флаг `allBuildingsRuin` и никогда не делает руиной замок.

Этими двумя флагами пользуются перки «Хозяйство», «Армия», «Укрепления» (открывают третьи варианты) и мутация «Цена ошибки». Проверка сохранения из плана 1 уже спрашивает `allowedVariants` и `staysRuined`, поэтому она меняется вместе с правилами без единой правки в `save.ts`.

- [ ] **Step 1: Написать падающий тест**

`tests/mods/flags.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { CASTLE_SPOT, allowedVariants, damageBuilding, endNight, flag, fromSave, record, toSave } from '../../src/sim';
import { HIT, TEST_CONTENT, accept, game, quietNight, refuse, world } from './fixtures';

const throughJson = (v: unknown) => JSON.parse(JSON.stringify(v)) as Record<string, any>;

describe('flags', () => {
  it('are off unless an active modifier lists them', () => {
    expect(flag(game(), world, 'allBuildingsRuin')).toBe(false);
    expect(flag(game([], ['ruinAll']), world, 'allBuildingsRuin')).toBe(true);
  });

  it('can make every destroyed building a ruin that is repaired for gold', () => {
    const s = game([], ['ruinAll'], 100);
    accept(s, { type: 'build', spotId: 'M1', variantId: 'windmill' });
    accept(s, { type: 'startNight' });
    damageBuilding(s, world, 'M1', 9999, HIT);
    const before = s.gold;
    endNight(s, world);
    expect(s.buildings.M1).toMatchObject({ ruined: true, hp: 0 });
    expect(s.gold - before).toBe(3);
    accept(s, { type: 'repair', spotId: 'M1' });
    expect(s.gold).toBe(before + 3 - 3);                 // half of the 6 put in
    expect(s.buildings.M1).toMatchObject({ ruined: false, hp: 150 });
  });

  it('leave a variant its say in its own health, whether the building is rebuilt in the morning or repaired', () => {
    const s = game([], ['ruinAll'], 100);
    const plain = game([], [], 100);
    for (const g of [s, plain]) {
      accept(g, { type: 'build', spotId: 'M1', variantId: 'stonemill' });
      accept(g, { type: 'startNight' });
      damageBuilding(g, world, 'M1', 9999, HIT);
      endNight(g, world);
    }
    expect(plain.buildings.M1.hp).toBe(300);
    expect(s.buildings.M1).toMatchObject({ ruined: true, hp: 0 });
    accept(s, { type: 'repair', spotId: 'M1' });
    expect(s.buildings.M1.hp).toBe(300);
    for (const g of [s, plain]) {
      g.events = [];
      expect(fromSave(JSON.parse(JSON.stringify(toSave(g, world))), TEST_CONTENT)).toEqual(g);
    }
  });

  it('never make the castle a ruin: its fall is the end of the battle', () => {
    const s = game([], ['ruinAll']);
    accept(s, { type: 'startNight' });
    damageBuilding(s, world, CASTLE_SPOT, 9999, HIT);
    endNight(s, world);
    expect(s.phase).toBe('lost');
    expect(s.buildings[CASTLE_SPOT].ruined).toBe(false);
  });

  it('decide what a save may contain: a ruined mill loads only under the mutation', () => {
    const s = game([], ['ruinAll'], 100);
    accept(s, { type: 'build', spotId: 'M1', variantId: 'windmill' });
    s.buildings.M1.ruined = true;
    s.buildings.M1.hp = 0;
    const save = throughJson(toSave(s, world));
    expect(fromSave(save, TEST_CONTENT)).not.toBeNull();
    expect(fromSave({ ...save, loadout: { perks: [], mutations: [] } }, TEST_CONTENT)).toBeNull();
  });
});

describe('locked variants', () => {
  it('are on offer only while a modifier unlocks them', () => {
    expect(allowedVariants(game(), world, 'mill').map((v) => v.id)).toEqual(['windmill', 'granary', 'stonemill']);
    expect(allowedVariants(game(['bakers']), world, 'mill').map((v) => v.id)).toEqual(['windmill', 'granary', 'bakery', 'stonemill']);
  });

  it('cannot be built without the unlock, and can with it', () => {
    refuse(game(), { type: 'build', spotId: 'M1', variantId: 'bakery' }, 'unknown-variant');
    const s = game(['bakers']);
    accept(s, { type: 'build', spotId: 'M1', variantId: 'bakery' });
    const before = s.gold;
    quietNight(s);
    expect(s.gold - before).toBe(3 + 3);
  });

  it('are refused in a save whose loadout does not unlock them', () => {
    const s = game(['bakers']);
    accept(s, { type: 'build', spotId: 'M1', variantId: 'bakery' });
    const save = throughJson(toSave(s, world));
    expect(fromSave(save, TEST_CONTENT)).not.toBeNull();
    expect(fromSave({ ...save, loadout: { perks: [], mutations: [] } }, TEST_CONTENT)).toBeNull();
  });
});

describe('records', () => {
  it('keep the usual record when no modifier replaces it', () => {
    const s = game();
    expect(record(s, world, 'building.attack', null, s.buildings[CASTLE_SPOT])).toBeNull();
  });

  it('give the citadel an attack that grows with its level, and nothing to the court', () => {
    const s = game([], [], 100);
    const castle = s.buildings[CASTLE_SPOT];
    accept(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'citadel' });
    expect(record(s, world, 'building.attack', null, castle)).toEqual({ damage: 12, damageType: 'normal', intervalSec: 0.6, range: 6.5 });
    accept(s, { type: 'upgrade', spotId: CASTLE_SPOT });
    expect(record(s, world, 'building.attack', null, castle)).toMatchObject({ damage: 18, targets: 2 });

    const court = game([], [], 100);
    accept(court, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'court' });
    expect(record(court, world, 'building.attack', null, court.buildings[CASTLE_SPOT])).toBeNull();
  });

  it('replace the record of the owner only', () => {
    const s = game([], [], 100);
    accept(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'citadel' });
    accept(s, { type: 'build', spotId: 'M1', variantId: 'windmill' });
    expect(record(s, world, 'building.attack', null, s.buildings.M1)).toBeNull();
  });
});
```

- [ ] **Step 2: Запустить и убедиться, что падает**

Run: `npx vitest run tests/mods/flags.test.ts`
Expected: FAIL, `flag` не экспортируется.

- [ ] **Step 3: Реализовать флаги и записи**

`src/sim/mods/flags.ts`:

```ts
import type { BuildingState, GameState } from '../state';
import type { World } from '../world';
import { activeMods, applies, byLevel, type ActiveMod } from './active';
import type { FlagKey, RecordSlots } from './types';

/** Whether any modifier in the list turns the switch on. */
export function flagIn(mods: readonly ActiveMod[], key: FlagKey): boolean {
  return mods.some((m) => m.def.flags?.includes(key));
}

export function flag(state: GameState, world: World, key: FlagKey): boolean {
  return flagIn(activeMods(state, world), key);
}

/** The record in a slot: the usual one, unless a modifier puts another in its place. The last one wins. */
export function recordIn<K extends keyof RecordSlots>(
  mods: readonly ActiveMod[], slot: K, base: RecordSlots[K], subject: BuildingState | null = null,
): RecordSlots[K] {
  let out = base;
  for (const m of mods) {
    for (const rule of m.def.records ?? []) {
      if (rule.slot === slot && applies(rule.only, m, subject)) out = byLevel(rule.value, m, subject) as RecordSlots[K];
    }
  }
  return out;
}

export function record<K extends keyof RecordSlots>(
  state: GameState, world: World, slot: K, base: RecordSlots[K], subject: BuildingState | null = null,
): RecordSlots[K] {
  return recordIn(activeMods(state, world), slot, base, subject);
}
```

В `src/sim/mods/index.ts` добавить строку `export * from './flags';`.

`src/sim/rules.ts` целиком (изменились `allowedVariants` и `staysRuined`):

```ts
/**
 * Every question whose answer a perk, a mutation or a building variant may change is asked here and
 * nowhere else. Each answer starts from the game data and then goes through the modifiers.
 */
import type { BuildingKind, Level, VariantDef } from './defs';
import { variantOf } from './buildings';
import { flag } from './mods/flags';
import { stat } from './mods/stats';
import type { BuildingState, GameState } from './state';
import type { World } from './world';

/** Variants the player may pick for a building of this kind. */
export function allowedVariants(state: GameState, world: World, kind: BuildingKind): readonly VariantDef[] {
  return world.content.buildings[kind].variants.filter((v) => !v.locked || flag(state, world, `unlock.${v.id}`));
}

export function maxHp(state: GameState, world: World, b: BuildingState): number {
  return Math.round(stat(state, world, 'building.maxHp', world.content.buildings[b.kind].hp[b.level - 1], b));
}

/**
 * Brings buildings to full health. They count as standing while their health is worked out, so that
 * a building's own variant, and the variants of the others in the list, have a say in it.
 */
export function refillHp(state: GameState, world: World, buildings: readonly BuildingState[]): void {
  for (const b of buildings) if (b.hp <= 0) b.hp = 1;
  for (const b of buildings) b.hp = maxHp(state, world, b);
}

/** Whether a building destroyed at night stays a ruin instead of rebuilding in the morning. The castle never does. */
export function staysRuined(state: GameState, world: World, b: Pick<BuildingState, 'kind'>): boolean {
  if (b.kind === 'castle') return false;
  return world.content.buildings[b.kind].ruinsWhenDestroyed || flag(state, world, 'allBuildingsRuin');
}

/** Largest stone discount among standing buildings, in percent, never above 100. */
export function stoneDiscountPct(state: GameState, world: World): number {
  return Math.min(100, Math.max(0, stat(state, world, 'stoneDiscountPct', 0)));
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

export function repairCost(state: GameState, world: World, b: BuildingState): number {
  return Math.max(0, Math.ceil(stat(state, world, 'building.repairCost', invested(world, b) / 2, b)));
}

/** What a standing building pays this morning, before its growth moves. Never negative, always whole. */
export function incomeOf(state: GameState, world: World, b: BuildingState): number {
  return Math.max(0, Math.round(stat(state, world, 'building.income', ownIncome(world, b), b)));
}

function ownIncome(world: World, b: BuildingState): number {
  if (b.kind === 'castle') return world.content.economy.castleIncome[b.level - 1];
  const income = variantOf(world, b)?.income;
  if (!income) return 0;
  if (income.type === 'flat') return income.perLevel[b.level - 1];
  return Math.min(income.start + b.growth, income.capPerLevel[b.level - 1]);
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

/** Gold a battle starts with. */
export function startGold(state: GameState, world: World): number {
  return Math.max(0, Math.floor(stat(state, world, 'startGold', world.content.economy.startGold)));
}
```

- [ ] **Step 4: Запустить весь набор и проверку типов**

Run: `npm test && npm run typecheck`
Expected: PASS, 14 файлов, 153 теста (11 новых).

- [ ] **Step 5: Commit**

```bash
git add src/sim/mods/flags.ts src/sim/mods/index.ts src/sim/rules.ts tests/mods/flags.test.ts
git commit -m "feat(mods): rule flags and record replacement"
```

---

### Task 3: Перехват урона, преобразование расписания и собственное состояние

**Files:**
- Create: `src/sim/mods/hooks.ts`, `src/sim/mods/own.ts`
- Modify: `src/sim/mods/index.ts`, `src/sim/damage.ts`, `src/sim/state.ts`, `src/sim/save.ts`
- Test: `tests/mods/hooks.test.ts`, `tests/mods/loadout.test.ts`

**Interfaces:**
- Consumes: `activeMods`, `ctxOf` из задачи 1.
- Produces (из `mods/hooks.ts`):
  - `interceptBuildingDamage(state: GameState, world: World, hit: BuildingHit): number` — сколько здоровья снять: 0, если удар отменён; на единицу меньше здоровья здания, если модификатор не дал ему пасть
  - `transformSchedule(state: GameState, world: World, schedule: NightSchedule): NightSchedule`
- Produces (из `mods/own.ts`):
  - `loadoutProblem(content: Content, loadout: Loadout): string | null`
  - `inContentOrder(content: Content, loadout: Loadout): Loadout`
  - `initialModState(content: Content, loadout: Loadout): Record<string, Json>`
  - `isValidModState(content: Content, loadout: Loadout, raw: Record<string, unknown>): boolean`
- Меняется: `damageBuilding` пропускает удар через перехват; `createGame` бросает исключение на неизвестный или повторённый модификатор, расставляет набор в порядке данных игры и заводит ячейки состояния; `fromSave` проверяет набор, его порядок и ячейки.

Перехват устроен в две ступени. Сначала каждый модификатор может изменить или отменить удар (`beforeBuildingDamage`). Потом, если уже окончательный удар обрушил бы здание, каждого спрашивают, не спасёт ли он его (`beforeBuildingDestroyed`). Вторая ступень нужна перку «Последний рубеж» (раз за бой замок переживает смертельный удар): решать на первой нельзя — удар мог бы потом ослабить другой модификатор, и спасение сгорело бы зря. Преобразование расписания — мутациям «Орда», «Со всех сторон», «Вожаки стаи», «Туман». Собственное состояние — всему, что бывает «раз за ночь» или «раз за бой».

- [ ] **Step 1: Написать падающие тесты**

`tests/mods/hooks.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { CASTLE_SPOT, damageBuilding, drainEvents, endNight, fromSave, toSave, transformSchedule, type NightSchedule } from '../../src/sim';
import { HIT, TEST_CONTENT, accept, game, quietNight, world } from './fixtures';

describe('damage to a building', () => {
  it('can be weakened by a modifier', () => {
    const s = game(['thickWalls'], [], 100);
    accept(s, { type: 'build', spotId: 'W1', variantId: 'wall' });
    accept(s, { type: 'build', spotId: 'T1', variantId: 'arrowtower' });
    accept(s, { type: 'startNight' });
    damageBuilding(s, world, 'W1', 100, HIT);
    damageBuilding(s, world, 'T1', 100, HIT);
    expect([s.buildings.W1.hp, s.buildings.T1.hp]).toEqual([250, 150]);
  });

  it('can be cancelled: nothing is taken and nothing is reported', () => {
    const s = game(['ghostMills'], [], 100);
    accept(s, { type: 'build', spotId: 'M1', variantId: 'windmill' });
    accept(s, { type: 'startNight' });
    drainEvents(s);
    damageBuilding(s, world, 'M1', 9999, HIT);
    expect(s.buildings.M1).toMatchObject({ hp: 150, destroyedTonight: false });
    expect(drainEvents(s)).toEqual([]);
  });

  it('treats an answer that is not a number as a cancelled hit', () => {
    const s = game(['brokenTowers'], [], 100);
    accept(s, { type: 'build', spotId: 'T1', variantId: 'arrowtower' });
    accept(s, { type: 'startNight' });
    damageBuilding(s, world, 'T1', 100, HIT);
    expect(s.buildings.T1.hp).toBe(250);
  });

  it('passes through the modifiers in order, each seeing what the previous one left', () => {
    const s = game(['thickWalls', 'lastStand'], [], 100);
    accept(s, { type: 'build', spotId: 'W1', variantId: 'wall' });
    accept(s, { type: 'startNight' });
    damageBuilding(s, world, 'W1', 500, HIT);            // halved to 250, the wall has 300
    expect(s.buildings.W1.hp).toBe(50);
  });

  it('lets a modifier keep the castle alive once per battle, remembering that it did', () => {
    const s = game(['lastStand']);
    expect(s.modState).toEqual({ lastStand: { used: false } });
    accept(s, { type: 'startNight' });
    damageBuilding(s, world, CASTLE_SPOT, 300, HIT);
    expect(s.buildings[CASTLE_SPOT].hp).toBe(500);
    expect(s.modState.lastStand).toEqual({ used: false });
    damageBuilding(s, world, CASTLE_SPOT, 9999, HIT);
    expect(s.buildings[CASTLE_SPOT].hp).toBe(1);
    expect(s.modState.lastStand).toEqual({ used: true });
    endNight(s, world);
    expect(s.phase).toBe('day');

    accept(s, { type: 'startNight' });
    damageBuilding(s, world, CASTLE_SPOT, 9999, HIT);
    endNight(s, world);
    expect(s.phase).toBe('lost');
  });

  it('asks about the fall only after the hit is final: a hit made survivable does not use up the rescue', () => {
    const s = game(['lastStand', 'moat']);
    accept(s, { type: 'startNight' });
    damageBuilding(s, world, CASTLE_SPOT, 5000, HIT);     // a tenth gets through: 500 of 800
    expect(s.buildings[CASTLE_SPOT].hp).toBe(300);
    expect(s.modState.lastStand).toEqual({ used: false });
    damageBuilding(s, world, CASTLE_SPOT, 5000, HIT);
    expect(s.buildings[CASTLE_SPOT].hp).toBe(1);
    expect(s.modState.lastStand).toEqual({ used: true });
  });

  it('keeps what the modifier remembers across a save', () => {
    const s = game(['lastStand']);
    accept(s, { type: 'startNight' });
    damageBuilding(s, world, CASTLE_SPOT, 9999, HIT);
    endNight(s, world);
    const loaded = fromSave(JSON.parse(JSON.stringify(toSave(s, world))), TEST_CONTENT)!;
    expect(loaded.modState).toEqual({ lastStand: { used: true } });
    accept(loaded, { type: 'startNight' });
    damageBuilding(loaded, world, CASTLE_SPOT, 9999, HIT);
    expect(loaded.buildings[CASTLE_SPOT].hp).toBe(0);
  });
});

describe('the schedule of a night', () => {
  const schedule: NightSchedule = [
    { atSec: 0, gateId: 'west', units: [{ enemy: 'marauder', count: 6 }] },
    { atSec: 10, gateId: 'east', units: [{ enemy: 'hound', count: 5 }, { enemy: 'armored', count: 1 }] },
  ];
  const counts = (s: NightSchedule) => s.map((w) => w.units.map((u) => u.count));

  it('comes back as it was when no modifier changes it', () => {
    expect(transformSchedule(game(), world, schedule)).toBe(schedule);
  });

  it('is changed by a modifier without touching the original', () => {
    const out = transformSchedule(game([], ['horde']), world, schedule);
    expect(counts(out)).toEqual([[9], [7, 2]]);          // 6 × 1.4 = 8.4, 5 × 1.4 = 7, 1 × 1.4 = 1.4
    expect(counts(schedule)).toEqual([[6], [5, 1]]);
  });

  it('goes through the modifiers in the order of the game data, whichever slots they were put in', () => {
    const expected = [[10], [8, 3]];                      // horde first, then stragglers
    expect(counts(transformSchedule(game([], ['horde', 'stragglers']), world, schedule))).toEqual(expected);
    expect(counts(transformSchedule(game([], ['stragglers', 'horde']), world, schedule))).toEqual(expected);
  });

  it('lets building variants add to the night before perks and mutations see it', () => {
    const s = game([], ['horde'], 100);
    accept(s, { type: 'build', spotId: 'M1', variantId: 'stonemill' });
    const out = transformSchedule(s, world, schedule);
    expect(out).toHaveLength(3);
    expect(out[2]).toEqual({ atSec: 5, gateId: 'west', units: [{ enemy: 'hound', count: 3 }] });   // 2 × 1.4 = 2.8
  });

  it('is still there after a quiet night: the chain keeps no state of its own', () => {
    const s = game([], ['horde']);
    quietNight(s);
    expect(counts(transformSchedule(s, world, schedule))).toEqual([[9], [7, 2]]);
  });
});
```

`tests/mods/loadout.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { createGame, fromSave, toSave } from '../../src/sim';
import { TEST_CONTENT, game, world } from './fixtures';

describe('a loadout', () => {
  it('is refused when it names an unknown modifier, a built-in property or the same one twice', () => {
    expect(() => game(['nope'])).toThrow(/unknown modifier: nope/);
    expect(() => game(['constructor'])).toThrow(/unknown modifier: constructor/);
    expect(() => game(['masons'], ['masons'])).toThrow(/listed twice/);
  });

  it('is copied, so that later changes to the caller\'s arrays do not reach the battle', () => {
    const perks = ['masons'];
    const s = createGame(world, { seed: 1, loadout: { perks, mutations: [] } });
    perks.push('treasury');
    expect(s.loadout.perks).toEqual(['masons']);
  });

  it('is put in the order of the game data, so that the slots chosen do not change the battle', () => {
    expect(game(['treasury', 'masons'], ['horde', 'poverty']).loadout).toEqual({ perks: ['masons', 'treasury'], mutations: ['poverty', 'horde'] });
  });

  it('gives a cell of state to the modifiers that ask for one, and to no others', () => {
    expect(game(['masons', 'lastStand', 'horde']).modState).toEqual({ lastStand: { used: false } });
    expect(game().modState).toEqual({});
  });
});

describe('fromSave checks the loadout and its state', () => {
  const good = () => JSON.parse(JSON.stringify(toSave(game(['masons', 'lastStand'], ['horde']), world))) as Record<string, any>;
  const broken: [string, (s: Record<string, any>) => unknown][] = [
    ['an unknown perk', (s) => ({ ...s, loadout: { ...s.loadout, perks: ['nope'] }, modState: {} })],
    ['a modifier listed twice', (s) => ({ ...s, loadout: { perks: ['masons'], mutations: ['masons'] }, modState: {} })],
    ['a loadout out of order', (s) => ({ ...s, loadout: { ...s.loadout, perks: ['lastStand', 'masons'] } })],
    ['a missing cell', (s) => ({ ...s, modState: {} })],
    ['a cell nobody owns', (s) => ({ ...s, modState: { ...s.modState, masons: 1 } })],
    ['a cell of the wrong shape', (s) => ({ ...s, modState: { lastStand: { used: 'yes' } } })],
  ];

  it.each(broken)('%s', (_name, mutate) => {
    expect(fromSave(mutate(good()), TEST_CONTENT)).toBeNull();
  });

  it('accepts the untouched save and restores the loadout and its state', () => {
    const loaded = fromSave(good(), TEST_CONTENT)!;
    expect(loaded.loadout).toEqual({ perks: ['masons', 'lastStand'], mutations: ['horde'] });
    expect(loaded.modState).toEqual({ lastStand: { used: false } });
  });
});
```

- [ ] **Step 2: Запустить и убедиться, что падают**

Run: `npx vitest run tests/mods/hooks.test.ts tests/mods/loadout.test.ts`
Expected: FAIL, `transformSchedule` не экспортируется.

- [ ] **Step 3: Реализовать перехват, цепочку и собственное состояние**

`src/sim/mods/hooks.ts`:

```ts
import type { GameState } from '../state';
import type { World } from '../world';
import { activeMods, ctxOf } from './active';
import type { BuildingHit, NightSchedule } from './types';

/**
 * Passes a hit on a building through every modifier that wants a say. Returns the health to take:
 * zero when the hit is cancelled, and one less than the building has when a modifier refuses to let
 * it fall.
 */
export function interceptBuildingDamage(state: GameState, world: World, hit: BuildingHit): number {
  const mods = activeMods(state, world);
  let amount = hit.amount;
  for (const m of mods) {
    if (!m.def.beforeBuildingDamage) continue;
    amount = m.def.beforeBuildingDamage(ctxOf(state, world, m), { ...hit, amount });
    if (!(amount > 0)) return 0;
  }
  if (amount < hit.building.hp) return amount;
  // The hit is final and would bring the building down: the first modifier to object saves it.
  for (const m of mods) {
    if (m.def.beforeBuildingDestroyed?.(ctxOf(state, world, m), { ...hit, amount })) return hit.building.hp - 1;
  }
  return amount;
}

/**
 * The night's schedule after every modifier's transformation. Variants of buildings go first, so
 * that what they add to the night is then seen by the perks and mutations.
 */
export function transformSchedule(state: GameState, world: World, schedule: NightSchedule): NightSchedule {
  const mods = activeMods(state, world);
  let out = schedule;
  for (const m of [...mods.filter((x) => x.owner !== null), ...mods.filter((x) => x.owner === null)]) {
    if (m.def.transformSchedule) out = m.def.transformSchedule(ctxOf(state, world, m), out);
  }
  return out;
}
```

`src/sim/mods/own.ts`:

```ts
import type { Content } from '../defs';
import type { Loadout } from '../state';
import type { Json } from './types';

/** Problems with a loadout, or null when it is fine: every id known, none listed twice. */
export function loadoutProblem(content: Content, loadout: Loadout): string | null {
  const ids = [...loadout.perks, ...loadout.mutations];
  for (const id of ids) {
    if (!Object.hasOwn(content.mods, id)) return `unknown modifier: ${id}`;
  }
  if (new Set(ids).size !== ids.length) return 'a modifier is listed twice';
  return null;
}

/** The same loadout with perks and mutations in the order the game data lists them. */
export function inContentOrder(content: Content, loadout: Loadout): Loadout {
  const order = Object.keys(content.mods);
  const sorted = (ids: readonly string[]) => [...ids].sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return { perks: sorted(loadout.perks), mutations: sorted(loadout.mutations) };
}

/** The starting cells of the loadout's modifiers that keep a state of their own. */
export function initialModState(content: Content, loadout: Loadout): Record<string, Json> {
  const out: Record<string, Json> = {};
  for (const id of [...loadout.perks, ...loadout.mutations]) {
    const own = content.mods[id].ownState;
    if (own) out[id] = own.initial();
  }
  return out;
}

/** Whether stored cells match the loadout exactly: one valid cell per modifier that keeps a state, and nothing else. */
export function isValidModState(content: Content, loadout: Loadout, raw: Record<string, unknown>): boolean {
  const expected = [...loadout.perks, ...loadout.mutations].filter((id) => content.mods[id].ownState);
  const keys = Object.keys(raw);
  if (keys.length !== expected.length) return false;
  return expected.every((id) => Object.hasOwn(raw, id) && content.mods[id].ownState!.isValid(raw[id]));
}
```

В `src/sim/mods/index.ts` добавить строки `export * from './hooks';` и `export * from './own';`.

`src/sim/damage.ts` целиком:

```ts
import { buildingAt } from './buildings';
import { interceptBuildingDamage } from './mods/hooks';
import { emit, type DamageSource, type GameState } from './state';
import type { World } from './world';

/** Takes health off a building. At zero it is knocked down for the rest of the night. */
export function damageBuilding(state: GameState, world: World, spotId: string, amount: number, source: DamageSource): void {
  const b = buildingAt(state, spotId);
  // `!(amount > 0)` also stops NaN, which would otherwise make the building unkillable.
  if (!b || b.hp <= 0 || !(amount > 0)) return;
  // Modifiers may weaken or cancel the hit before any health is taken.
  const taken = interceptBuildingDamage(state, world, { building: b, amount, source });
  if (!(taken > 0)) return;
  b.hp = Math.max(0, b.hp - taken);
  if (b.hp === 0) {
    b.destroyedTonight = true;
    emit(state, { type: 'buildingDestroyed', spotId, source });
  }
}
```

`src/sim/state.ts` целиком (изменился `createGame`: проверка набора и начальные ячейки):

```ts
import { CASTLE_SPOT, type BuildingKind, type Level } from './defs';
import { nightSeed } from './rng';
import { inContentOrder, initialModState, loadoutProblem } from './mods/own';
import type { Json, Timer } from './mods/types';
import { refillHp, startGold } from './rules';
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
  modState: Record<string, Json>;
  /** Countdowns started by modifiers during the night. Empty by day; not saved. */
  timers: Timer[];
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
  const asked: Loadout = { perks: [...(opts.loadout?.perks ?? [])], mutations: [...(opts.loadout?.mutations ?? [])] };
  const problem = loadoutProblem(world.content, asked);
  if (problem) throw new Error(problem);
  // The same perks and mutations give the same battle, whichever slots the player put them in.
  const loadout = inContentOrder(world.content, asked);
  const castle: BuildingState = {
    spotId: CASTLE_SPOT, kind: 'castle', variantId: null, level: 1, hp: 0, ruined: false, destroyedTonight: false, growth: 0,
  };
  const state: GameState = {
    landId: world.land.id,
    seed,
    rng: nightSeed(seed, 1),
    day: 1,
    phase: 'day',
    gold: 0,
    buildings: { [CASTLE_SPOT]: castle },
    nightScores: [],
    loadout,
    modState: initialModState(world.content, loadout),
    timers: [],
    dayTicksLeft: null,
    events: [],
  };
  // Everything a modifier may change is filled in once the loadout is in place.
  state.gold = startGold(state, world);
  refillHp(state, world, [castle]);
  return state;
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

`src/sim/save.ts` целиком (добавилась проверка набора и ячеек):

```ts
import { CASTLE_SPOT, type BuildingKind, type Content, type Level } from './defs';
import { buildingsInOrder } from './buildings';
import { inContentOrder, isValidModState, loadoutProblem } from './mods/own';
import type { Json } from './mods/types';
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
  modState: Record<string, Json>;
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
  const loadout: Loadout = { perks: [...raw.loadout.perks], mutations: [...raw.loadout.mutations] };
  if (loadoutProblem(content, loadout) !== null) return null;
  const ordered = inContentOrder(content, loadout);
  if (ordered.perks.join() !== loadout.perks.join() || ordered.mutations.join() !== loadout.mutations.join()) return null;
  if (!isObject(raw.modState) || !isValidModState(content, loadout, raw.modState)) return null;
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
    loadout,
    modState: structuredClone(raw.modState) as Record<string, Json>,
    timers: [],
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

- [ ] **Step 4: Запустить весь набор и проверку типов**

Run: `npm test && npm run typecheck`
Expected: PASS, 16 файлов, 176 тестов (12 в `hooks.test.ts`, 11 в `loadout.test.ts`).

- [ ] **Step 5: Commit**

```bash
git add src/sim tests/mods/hooks.test.ts tests/mods/loadout.test.ts
git commit -m "feat(mods): damage interception, schedule transforms and modifier state"
```

---

### Task 4: Таймеры и ограниченный день

**Files:**
- Create: `src/sim/mods/timers.ts`
- Modify: `src/sim/mods/index.ts`, `src/sim/rules.ts`, `src/sim/state.ts`, `src/sim/night.ts`, `src/sim/save.ts`, `tests/mods/fixtures.ts`
- Test: `tests/mods/timers.test.ts`

**Interfaces:**
- Consumes: `stat` из задачи 1; `startNight` из плана 1.
- Produces (из `mods/timers.ts`):
  - `addTimer(state: GameState, modId: string, ticks: number, data?: Json): void` — только ночью; `ticks` — целое число шагов не меньше 1
  - `tickTimers(state: GameState, world: World): void` — один шаг всех таймеров
- Produces (из `rules.ts`): `dayLimit(state, world): number | null` — сколько шагов длится день, или `null`
- Produces (из `night.ts`): `tickDay(state: GameState, world: World): void` — один шаг дня; когда отсчёт кончается, ночь начинается сама
- Меняется: `createGame` и утро выставляют `dayTicksLeft` по `dayLimit`; `startNight` обнуляет отсчёт; `endNight` очищает таймеры; `fromSave` проверяет, что отсчёт дня согласуется с набором, а слишком длинный отсчёт укорачивает до предела.

Шага симуляции ещё нет — он появится в плане боя и будет вызывать `tickTimers` ночью и `tickDay` днём. Здесь эти функции вызывают тесты. Шаг — 1/30 секунды, поэтому 60 секунд «Песочных часов» — это 1800 шагов.

Таймеры модификаторов живут только ночью: ночь не сохраняется, значит таймеру не нужно переживать сохранение. Единственный отсчёт днём — `dayTicksLeft`, и он сохраняется. Сохранение пишется после действий игрока, поэтому после перезагрузки вкладки отсчёт дня возвращается к моменту последнего действия — это принято.

- [ ] **Step 1: Дополнить тестовые модификаторы**

В `tests/mods/fixtures.ts` в импорт из `'../../src/sim'` добавить `addTimer` и `type Json`, а в `MODS` после `stragglers` — ещё один модификатор:

```ts
  // Writes down every timer that runs out, and starts a follow-up when asked to.
  echo: {
    id: 'echo',
    ownState: { initial: () => [], isValid: (raw) => Array.isArray(raw) },
    onTimer({ state }, timer) {
      (state.modState.echo as Json[]).push(timer.data);
      if (timer.data === 'again') addTimer(state, 'echo', 2, 'follow-up');
    },
  },
```

Файл целиком после правки:

```ts
import { expect } from 'vitest';
import { CONTENT } from '../../src/content';
import {
  CASTLE_SPOT, addTimer, applyCommand, createGame, createWorld, endNight,
  type Command, type Content, type DamageSource, type GameState, type Json, type ModDef, type Reject,
} from '../../src/sim';

/**
 * Perks and mutations that exist only in tests. They are cut from the real ones of stage 3 and are
 * here to prove that the mechanism can carry them.
 */
export const MODS: Record<string, ModDef> = {
  masons: {
    id: 'masons',
    stats: [{ stat: 'building.maxHp', op: 'mul', value: 1.4, only: { kinds: ['wall', 'tower'] } }],
  },
  treasury: {
    id: 'treasury',
    stats: [
      { stat: 'startGold', op: 'add', value: 6 },
      { stat: 'building.income', op: 'add', value: 1, only: { kinds: ['castle'] } },
    ],
  },
  poverty: {
    id: 'poverty',
    stats: [
      { stat: 'startGold', op: 'mul', value: 0.5 },
      { stat: 'building.income', op: 'atMost', value: 0, only: { kinds: ['castle'] } },
    ],
  },
  insurance: {
    id: 'insurance',
    stats: [{ stat: 'building.repairCost', op: 'atMost', value: 0, only: { kinds: ['mine'] } }],
  },
  ruinAll: { id: 'ruinAll', flags: ['allBuildingsRuin'] },
  bakers: { id: 'bakers', flags: ['unlock.bakery'] },
  hourglass: { id: 'hourglass', stats: [{ stat: 'dayLimitTicks', op: 'add', value: 1800 }] },
  // Once per battle the castle survives a hit that would have destroyed it.
  lastStand: {
    id: 'lastStand',
    ownState: { initial: () => ({ used: false }), isValid: (raw) => isUsed(raw) },
    beforeBuildingDestroyed({ state }, hit) {
      const cell = state.modState.lastStand as { used: boolean };
      if (hit.building.spotId !== CASTLE_SPOT || cell.used) return false;
      cell.used = true;
      return true;
    },
  },
  thickWalls: {
    id: 'thickWalls',
    beforeBuildingDamage: (_ctx, hit) => (hit.building.kind === 'wall' ? hit.amount / 2 : hit.amount),
  },
  // Listed after lastStand on purpose: a hit this makes survivable must not use up the castle's one rescue.
  moat: {
    id: 'moat',
    beforeBuildingDamage: (_ctx, hit) => (hit.building.spotId === CASTLE_SPOT ? hit.amount / 10 : hit.amount),
  },
  // A faulty modifier: its answer is not a number.
  brokenTowers: {
    id: 'brokenTowers',
    beforeBuildingDamage: (_ctx, hit) => (hit.building.kind === 'tower' ? NaN : hit.amount),
  },
  ghostMills: {
    id: 'ghostMills',
    beforeBuildingDamage: (_ctx, hit) => (hit.building.kind === 'mill' ? 0 : hit.amount),
  },
  horde: {
    id: 'horde',
    transformSchedule: (_ctx, schedule) =>
      schedule.map((w) => ({ ...w, units: w.units.map((u) => ({ ...u, count: Math.ceil(u.count * 1.4) })) })),
  },
  stragglers: {
    id: 'stragglers',
    transformSchedule: (_ctx, schedule) =>
      schedule.map((w) => ({ ...w, units: w.units.map((u) => ({ ...u, count: u.count + 1 })) })),
  },
  // Writes down every timer that runs out, and starts a follow-up when asked to.
  echo: {
    id: 'echo',
    ownState: { initial: () => [], isValid: (raw) => Array.isArray(raw) },
    onTimer({ state }, timer) {
      (state.modState.echo as Json[]).push(timer.data);
      if (timer.data === 'again') addTimer(state, 'echo', 2, 'follow-up');
    },
  },
};

function isUsed(raw: unknown): boolean {
  return typeof raw === 'object' && raw !== null && typeof (raw as { used?: unknown }).used === 'boolean';
}

const mill = CONTENT.buildings.mill;

/** The real game plus the test modifiers and two more mill variants: one locked, one that doubles its own health. */
export const TEST_CONTENT: Content = {
  ...CONTENT,
  buildings: {
    ...CONTENT.buildings,
    mill: {
      ...mill,
      variants: [
        ...mill.variants,
        { id: 'bakery', locked: true, income: { type: 'flat', perLevel: [3, 5, 8] } },
        {
          id: 'stonemill',
          mod: {
            id: 'variant.stonemill',
            stats: [{ stat: 'building.maxHp', op: 'mul', value: 2, only: { owner: true } }],
            // A stone mill draws a pack of hounds every night.
            transformSchedule: (_ctx, schedule) => [...schedule, { atSec: 5, gateId: 'west', units: [{ enemy: 'hound', count: 2 }] }],
          },
        },
      ],
    },
  },
  mods: MODS,
};

export const world = createWorld(TEST_CONTENT, 'greenford');
export const HIT: DamageSource = { via: 'effect' };

/** A battle with the given perks and mutations. `gold` overrides the starting gold. */
export function game(perks: string[] = [], mutations: string[] = [], gold?: number): GameState {
  const state = createGame(world, { seed: 42, loadout: { perks, mutations } });
  if (gold !== undefined) state.gold = gold;
  return state;
}

export function accept(state: GameState, cmd: Command): void {
  expect(applyCommand(state, world, cmd)).toEqual({ ok: true });
}

export function refuse(state: GameState, cmd: Command, reason: Reject): void {
  const before = structuredClone(state);
  expect(applyCommand(state, world, cmd)).toEqual({ ok: false, reason });
  expect(state).toEqual(before);
}

export function quietNight(state: GameState): void {
  accept(state, { type: 'startNight' });
  endNight(state, world);
}
```

- [ ] **Step 2: Написать падающий тест**

`tests/mods/timers.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { addTimer, drainEvents, endNight, fromSave, tickDay, tickTimers, toSave } from '../../src/sim';
import { TEST_CONTENT, accept, game, quietNight, world } from './fixtures';

describe('timers', () => {
  it('can be started only at night and only for a whole number of steps', () => {
    const s = game(['echo']);
    expect(() => addTimer(s, 'echo', 5)).toThrow(/addTimer called during day/);
    accept(s, { type: 'startNight' });
    expect(() => addTimer(s, 'echo', 0)).toThrow(/bad number of ticks/);
    expect(() => addTimer(s, 'echo', 1.5)).toThrow(/bad number of ticks/);
  });

  it('call their modifier on the step they run out, in the order they were started', () => {
    const s = game(['echo']);
    accept(s, { type: 'startNight' });
    addTimer(s, 'echo', 3, 'slow');
    addTimer(s, 'echo', 2, 'first');
    addTimer(s, 'echo', 2, 'second');
    tickTimers(s, world);
    expect(s.modState.echo).toEqual([]);
    tickTimers(s, world);
    expect(s.modState.echo).toEqual(['first', 'second']);
    tickTimers(s, world);
    expect(s.modState.echo).toEqual(['first', 'second', 'slow']);
    expect(s.timers).toEqual([]);
  });

  it('let a modifier start another timer from its handler', () => {
    const s = game(['echo']);
    accept(s, { type: 'startNight' });
    addTimer(s, 'echo', 1, 'again');
    tickTimers(s, world);
    expect(s.timers).toEqual([{ modId: 'echo', ticksLeft: 2, data: 'follow-up' }]);
    tickTimers(s, world);
    tickTimers(s, world);
    expect(s.modState.echo).toEqual(['again', 'follow-up']);
  });

  it('are dropped quietly when nobody answers for them', () => {
    const s = game(['masons']);
    accept(s, { type: 'startNight' });
    addTimer(s, 'masons', 1);
    addTimer(s, 'constructor', 1);
    tickTimers(s, world);
    expect(s.timers).toEqual([]);
  });

  it('do not outlive the night', () => {
    const s = game(['echo']);
    accept(s, { type: 'startNight' });
    addTimer(s, 'echo', 100);
    endNight(s, world);
    expect(s.timers).toEqual([]);
  });
});

describe('a limited day', () => {
  it('does not exist without a modifier: stepping the day changes nothing', () => {
    const s = game();
    expect(s.dayTicksLeft).toBeNull();
    const before = structuredClone(s);
    tickDay(s, world);
    expect(s).toEqual(before);
  });

  it('counts down and starts the night by itself', () => {
    const s = game([], ['hourglass']);
    expect(s.dayTicksLeft).toBe(1800);
    for (let i = 0; i < 1799; i += 1) tickDay(s, world);
    expect(s).toMatchObject({ phase: 'day', dayTicksLeft: 1 });
    drainEvents(s);
    tickDay(s, world);
    expect(s).toMatchObject({ phase: 'night', dayTicksLeft: null });
    expect(drainEvents(s)).toEqual([{ type: 'nightStarted', day: 1 }]);
    tickDay(s, world);
    expect(s.phase).toBe('night');
  });

  it('starts again every morning', () => {
    const s = game([], ['hourglass']);
    quietNight(s);
    expect(s.dayTicksLeft).toBe(1800);
  });

  it('is saved where it stopped, and a save is refused when the countdown does not fit the loadout', () => {
    const s = game([], ['hourglass']);
    for (let i = 0; i < 300; i += 1) tickDay(s, world);
    const save = JSON.parse(JSON.stringify(toSave(s, world))) as Record<string, any>;
    expect(fromSave(save, TEST_CONTENT)!.dayTicksLeft).toBe(1500);
    expect(fromSave({ ...save, dayTicksLeft: null }, TEST_CONTENT)).toBeNull();
    expect(fromSave({ ...save, dayTicksLeft: 0 }, TEST_CONTENT)).toBeNull();
    // A countdown longer than the limit is cut to it: the limit is a balance number and may get shorter.
    expect(fromSave({ ...save, dayTicksLeft: 5000 }, TEST_CONTENT)!.dayTicksLeft).toBe(1800);
    expect(fromSave({ ...save, loadout: { perks: [], mutations: [] } }, TEST_CONTENT)).toBeNull();
  });
});
```

- [ ] **Step 3: Запустить и убедиться, что падает**

Run: `npx vitest run tests/mods/timers.test.ts`
Expected: FAIL, `addTimer` не экспортируется.

- [ ] **Step 4: Реализовать таймеры и отсчёт дня**

`src/sim/mods/timers.ts`:

```ts
import type { GameState } from '../state';
import type { World } from '../world';
import type { Json } from './types';

/**
 * Starts a countdown for a modifier. Timers live only within a night: the night is never saved, so
 * a timer never has to survive a save.
 */
export function addTimer(state: GameState, modId: string, ticks: number, data: Json = null): void {
  if (state.phase !== 'night') throw new Error(`addTimer called during ${state.phase}`);
  if (!Number.isInteger(ticks) || ticks < 1) throw new Error(`addTimer: bad number of ticks: ${ticks}`);
  state.timers.push({ modId, ticksLeft: ticks, data });
}

/** Moves every timer one step on and calls the modifiers whose timers ran out, in the order they were started. */
export function tickTimers(state: GameState, world: World): void {
  for (const t of state.timers) t.ticksLeft -= 1;
  const due = state.timers.filter((t) => t.ticksLeft <= 0);
  if (due.length === 0) return;
  state.timers = state.timers.filter((t) => t.ticksLeft > 0);
  for (const t of due) {
    const perk = Object.hasOwn(world.content.mods, t.modId) ? world.content.mods[t.modId] : undefined;
    perk?.onTimer?.({ state, world, owner: null }, t);
  }
}
```

`src/sim/mods/index.ts` целиком:

```ts
export * from './active';
export * from './flags';
export * from './hooks';
export * from './own';
export * from './stats';
export * from './timers';
export * from './types';
```

`src/sim/rules.ts` целиком (добавилась `dayLimit`):

```ts
/**
 * Every question whose answer a perk, a mutation or a building variant may change is asked here and
 * nowhere else. Each answer starts from the game data and then goes through the modifiers.
 */
import type { BuildingKind, Level, VariantDef } from './defs';
import { variantOf } from './buildings';
import { flag } from './mods/flags';
import { stat } from './mods/stats';
import type { BuildingState, GameState } from './state';
import type { World } from './world';

/** Variants the player may pick for a building of this kind. */
export function allowedVariants(state: GameState, world: World, kind: BuildingKind): readonly VariantDef[] {
  return world.content.buildings[kind].variants.filter((v) => !v.locked || flag(state, world, `unlock.${v.id}`));
}

export function maxHp(state: GameState, world: World, b: BuildingState): number {
  return Math.round(stat(state, world, 'building.maxHp', world.content.buildings[b.kind].hp[b.level - 1], b));
}

/**
 * Brings buildings to full health. They count as standing while their health is worked out, so that
 * a building's own variant, and the variants of the others in the list, have a say in it.
 */
export function refillHp(state: GameState, world: World, buildings: readonly BuildingState[]): void {
  for (const b of buildings) if (b.hp <= 0) b.hp = 1;
  for (const b of buildings) b.hp = maxHp(state, world, b);
}

/** Whether a building destroyed at night stays a ruin instead of rebuilding in the morning. The castle never does. */
export function staysRuined(state: GameState, world: World, b: Pick<BuildingState, 'kind'>): boolean {
  if (b.kind === 'castle') return false;
  return world.content.buildings[b.kind].ruinsWhenDestroyed || flag(state, world, 'allBuildingsRuin');
}

/** Largest stone discount among standing buildings, in percent, never above 100. */
export function stoneDiscountPct(state: GameState, world: World): number {
  return Math.min(100, Math.max(0, stat(state, world, 'stoneDiscountPct', 0)));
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

export function repairCost(state: GameState, world: World, b: BuildingState): number {
  return Math.max(0, Math.ceil(stat(state, world, 'building.repairCost', invested(world, b) / 2, b)));
}

/** What a standing building pays this morning, before its growth moves. Never negative, always whole. */
export function incomeOf(state: GameState, world: World, b: BuildingState): number {
  return Math.max(0, Math.round(stat(state, world, 'building.income', ownIncome(world, b), b)));
}

function ownIncome(world: World, b: BuildingState): number {
  if (b.kind === 'castle') return world.content.economy.castleIncome[b.level - 1];
  const income = variantOf(world, b)?.income;
  if (!income) return 0;
  if (income.type === 'flat') return income.perLevel[b.level - 1];
  return Math.min(income.start + b.growth, income.capPerLevel[b.level - 1]);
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

/** Gold a battle starts with. */
export function startGold(state: GameState, world: World): number {
  return Math.max(0, Math.floor(stat(state, world, 'startGold', world.content.economy.startGold)));
}

/** Simulation steps a day lasts, or null when the day lasts until the player starts the night. */
export function dayLimit(state: GameState, world: World): number | null {
  const ticks = Math.round(stat(state, world, 'dayLimitTicks', 0));
  return ticks > 0 ? ticks : null;
}
```

`src/sim/state.ts` целиком (в `createGame` добавилась строка с `dayLimit`):

```ts
import { CASTLE_SPOT, type BuildingKind, type Level } from './defs';
import { nightSeed } from './rng';
import { inContentOrder, initialModState, loadoutProblem } from './mods/own';
import type { Json, Timer } from './mods/types';
import { dayLimit, refillHp, startGold } from './rules';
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
  modState: Record<string, Json>;
  /** Countdowns started by modifiers during the night. Empty by day; not saved. */
  timers: Timer[];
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
  const asked: Loadout = { perks: [...(opts.loadout?.perks ?? [])], mutations: [...(opts.loadout?.mutations ?? [])] };
  const problem = loadoutProblem(world.content, asked);
  if (problem) throw new Error(problem);
  // The same perks and mutations give the same battle, whichever slots the player put them in.
  const loadout = inContentOrder(world.content, asked);
  const castle: BuildingState = {
    spotId: CASTLE_SPOT, kind: 'castle', variantId: null, level: 1, hp: 0, ruined: false, destroyedTonight: false, growth: 0,
  };
  const state: GameState = {
    landId: world.land.id,
    seed,
    rng: nightSeed(seed, 1),
    day: 1,
    phase: 'day',
    gold: 0,
    buildings: { [CASTLE_SPOT]: castle },
    nightScores: [],
    loadout,
    modState: initialModState(world.content, loadout),
    timers: [],
    dayTicksLeft: null,
    events: [],
  };
  // Everything a modifier may change is filled in once the loadout is in place.
  state.gold = startGold(state, world);
  refillHp(state, world, [castle]);
  state.dayTicksLeft = dayLimit(state, world);
  return state;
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

`src/sim/night.ts` целиком (отсчёт дня, очистка таймеров, `tickDay`):

```ts
import { CASTLE_SPOT } from './defs';
import { buildingsInOrder, variantOf } from './buildings';
import { nightSeed } from './rng';
import { dayLimit, incomeOf, maxHp, nextGrowth, refillHp, staysRuined } from './rules';
import { emit, type GameState } from './state';
import type { World } from './world';

/** Turns the day into the night. The generator restarts, so the same night always plays the same way. */
export function startNight(state: GameState, _world: World): void {
  if (state.phase !== 'day') throw new Error(`startNight called during ${state.phase}`);
  state.phase = 'night';
  state.dayTicksLeft = null;
  state.rng = nightSeed(state.seed, state.day);
  emit(state, { type: 'nightStarted', day: state.day });
}

/**
 * Closes the current night: defeat if the castle fell, otherwise the night's score, then either
 * victory (after the last night) or the morning.
 */
export function endNight(state: GameState, world: World): void {
  if (state.phase !== 'night') throw new Error(`endNight called during ${state.phase}`);
  state.timers = [];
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
  state.dayTicksLeft = dayLimit(state, world);
  emit(state, { type: 'dayStarted', day: state.day });
}

/**
 * One simulation step of a day. Does nothing unless a modifier limits the day; when the limit runs
 * out, the night starts by itself.
 */
export function tickDay(state: GameState, world: World): void {
  if (state.phase !== 'day' || state.dayTicksLeft === null) return;
  state.dayTicksLeft -= 1;
  if (state.dayTicksLeft <= 0) startNight(state, world);
}
```

`src/sim/save.ts` целиком (добавилась проверка отсчёта дня):

```ts
import { CASTLE_SPOT, type BuildingKind, type Content, type Level } from './defs';
import { buildingsInOrder } from './buildings';
import { inContentOrder, isValidModState, loadoutProblem } from './mods/own';
import type { Json } from './mods/types';
import { nightSeed } from './rng';
import { allowedVariants, dayLimit, refillHp, staysRuined } from './rules';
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
  modState: Record<string, Json>;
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
  const loadout: Loadout = { perks: [...raw.loadout.perks], mutations: [...raw.loadout.mutations] };
  if (loadoutProblem(content, loadout) !== null) return null;
  const ordered = inContentOrder(content, loadout);
  if (ordered.perks.join() !== loadout.perks.join() || ordered.mutations.join() !== loadout.mutations.join()) return null;
  if (!isObject(raw.modState) || !isValidModState(content, loadout, raw.modState)) return null;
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
    loadout,
    modState: structuredClone(raw.modState) as Record<string, Json>,
    timers: [],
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

  // The day's countdown exists exactly when a modifier limits the day. A countdown longer than the
  // limit is cut to it rather than refused: the limit is a balance number and may change between versions.
  const limit = dayLimit(state, world);
  const left = state.dayTicksLeft;
  if (limit === null ? left !== null : left === null || left < 1) return null;
  if (limit !== null) state.dayTicksLeft = Math.min(left!, limit);
  return state;
}
```

- [ ] **Step 5: Запустить весь набор и проверку типов**

Run: `npm test && npm run typecheck`
Expected: PASS, 17 файлов, 185 тестов (9 новых). Среди них — тест правила зависимостей из плана 1: `src/content/variant-mods.ts` импортирует только типы из `src/sim`, а `src/sim/mods` — только файлы `src/sim`.

- [ ] **Step 6: Commit**

```bash
git add src tests/mods
git commit -m "feat(mods): night timers and the limited day"
```

---

## Что получает план боя

Бой разделён на четыре плана: план 3 — ночь и враги, план 4 — король, план 5 — башни и снаряды, план 6 — отряды. Числа юнитов, расписание волн и вызовы `tickTimers` и `tickDay` приходятся на план 3; оружие и способность короля, перехват урона по юниту и флаг «король не возвращается» — на план 4.

**Готово:**
- `stat`, `flag`, `record` и их формы `statIn`, `flagIn`, `recordIn` по готовому списку; `interceptBuildingDamage`, `transformSchedule`, `addTimer`, `tickTimers`, `tickDay`.
- `activeMods` — единственное место, где определяется, какие модификаторы действуют.
- Запись `building.attack` для замка: `record(state, world, 'building.attack', null, castle)` возвращает выстрел Цитадели или `null`.

**Что план боя добавляет тем же способом:**

| Что | Как |
|---|---|
| Числа юнитов (здоровье, скорость, урон, перезарядка, время возрождения короля) | новые ключи в `StatKey`; субъект запроса расширяется с «здание или ничего» до «здание, юнит или ничего»; `Only` получает фильтр по виду юнита. Быстрое возрождение короля при Королевском дворе — поправка `atMost` в `COURT` |
| Оружие и способность короля | новые места в `RecordSlots` |
| Перехват урона по юниту и его гибели | пара `beforeUnitDamage` / `beforeUnitDeath` рядом с `interceptBuildingDamage`, по тому же образцу |
| Расписание волн | данные земли типа `NightSchedule`; перед ночью проходят через `transformSchedule` |
| Вызовы `tickTimers` и `tickDay` | из шага симуляции, в порядке систем из спеки 9.3 |
| Флаги «разведка отключена», «король не возвращается» | новые значения `FlagKey` |

**Про скорость.** `activeMods` строит список при каждом запросе. Для экономики это незаметно; в бою так делать нельзя. Правила для плана боя:
1. Числа юнита (здоровье, скорость, урон) считаются один раз, когда юнит выходит на поле, и лежат в его состоянии обычными полями. В горячих циклах `stat` не вызывается.
2. Там, где на одном шаге нужно много запросов, список строится один раз (`activeMods`) и передаётся в `statIn`, `flagIn`, `recordIn`.
3. Список нельзя хранить ни в `World` (он общий для многих боёв — тестов и прогонов баланса), ни в `GameState` (в нём функции, а состояние должно клонироваться).
4. Условные поправки этапа 3 («рядом с королём») считаются в момент удара, по заранее отобранным модификаторам, у которых такие поправки есть.

**Не сделано и остаётся этапу 3:** условные поправки, рассылка событий модификаторам, действия (создать юнита, выдать золото, наложить эффект), сами перки и мутации, проверка числа перков и мутаций в наборе (5 и 3), половинный доход разрушенного здания при «Страховке» (сейчас утро платит разрушенному ноль без вопросов к правилам), признак «элитный» у врага в расписании.
