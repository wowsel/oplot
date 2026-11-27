# План 6: отряды казарм — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Казарма держит отряд: бойцы появляются вместе с ней, стоят у своего места, ночью сами дерутся с врагами — копейщики и щитоносцы вблизи, лучники и арбалетчики стрельбой, — а утром отряд снова в полном составе.

**Architecture:** Боец — обычный юнит стороны `ally` в `state.units` с записью `soldier` (отряд, место в строю, цель); враги уже умеют воевать с людьми и берут бойцов в цели без правок. Отряд — запись в `state.squads` с точкой, которую он держит. Состав и числа отряда отвечает правило `squadOf`; `muster` приводит поле в соответствие с ним (при постройке, улучшении, починке, начале ночи, утром и после загрузки). Поведение бойца — `soldierWish` (куда идти) и `soldierStrikes` (удар или выстрел), по образцу врагов. Стрелки выпускают те же снаряды, что и башни.

**Tech Stack:** TypeScript 7.0.2, Vitest 5.0.3, Node 24. Новых зависимостей нет.

**Spec:** `docs/superpowers/specs/2026-10-02-game-concept-and-vertical-slice-design.md` — раздел 4 («Отряды»), 5.1 (бойцы по уровням), 5.3 (казармы), 6.2 (провокация щитоносцев), 6.3 (движение вне линии, расталкивание), 9.9 (до 40 своих), приложение (числа бойцов).

Это шестой план этапа 1а. Он выполняется после плана 5 (`2026-10-02-plan-5-towers-and-projectiles.md`).

| План | Что делает |
|---|---|
| 1 | каркас, сутки, экономика, сохранение |
| 2 | механизм модификаторов |
| 3 | ночь: шаг, движение, враги, волны, журнал команд |
| 4 | король: движение, оружие, «Натиск», падение и возвращение; враги против людей |
| 5 | башни и Цитадель, снаряды |
| 6 (этот) | отряды казарм: бойцы на поле, строй у казармы, ближний бой и стрельба, утро |
| 7 | приказы отрядам (в точку, за королём, к казарме), отряды в сохранении |
| 8 | боты, прогон баланса, настройка чисел |

Отряды разделены на два плана. Этот план ставит бойцов на поле и учит их драться, держа место у своей казармы; им можно играть и мерить баланс. Приказы — отдельные команды, отдельное состояние (место, заданное игроком, и режим «за королём») и правка формата сохранения; они идут следующим планом и поведение боя не меняют.

## Global Constraints

- Все ограничения планов 1–5 остаются в силе: `src/sim` импортирует только себя; состояние — простые данные; числа баланса — в `src/content`; никакой случайности, кроме `nextRandom`, и никаких часов; секунды переводятся в шаги через `ticks`.
- Пакеты ставятся только без установочных скриптов (`.npmrc` с `ignore-scripts=true`). Этот план ничего не ставит.
- Состав и числа отряда спрашиваются только через `squadOf` из `rules.ts`.
- Номера: король — 0, враги — с 1 каждую ночь, бойцы — отрицательные и постоянные (`soldierId`). Номер бойца выводится из казармы и места в строю, поэтому он один и тот же до и после загрузки.
- Бойцы и отряды не сохраняются: загруженный бой собирает отряды заново у их казарм. Формат сохранения в этом плане не меняется (его меняет план 7).
- **Тесты планов 1–3 остаются проверкой врагов «без помех»**: их общий мир — без короля, без выстрелов башен и без отрядов у казарм. Ни одно ожидание в них не меняется. В `tests/king/king.test.ts` одно ожидание получает новое поле юнита `soldier: null`.
- Своих на поле не больше 40 (спека 9.9): четыре отряда третьего уровня — 22 бойца и король.
- Названия — свои; ничего из чужих игр.
- Работа ведётся в ветке `feat/squads`, созданной от `feat/towers`. Коммит после каждой задачи.

## Как устроены отряды

**Данные.** У варианта казармы — `squad: { unit, size }`: кто бойцы и сколько их на первом уровне. Бойцы — записи в `units`, как король и враги. Новое в описаниях юнитов: `attack.projectileSpeed` (юнит стреляет, а не бьёт), `attack.bonus` (множитель урона по юнитам с признаком), `traits` (признаки: гончая — `fast`, таран — `siege`), `taunt` (радиус провокации).

**Состав по уровням.** На каждом уровне казармы бойцов на одного больше; здоровье и урон — ×1,25 и ×1,5 (`squadLevelMul`), затем обычные поправки модификаторов (`unit.maxHp`, `unit.damage`, `unit.speed`).

**Место отряда.** `state.squads[казарма].post` — точка, которую отряд держит. Пока игрок не приказал иначе (план 7), это открытая клетка рядом с казармой: для бойцов с клинком — ближайшая к линии врага, чтобы встречать его; для стрелков — самая дальняя от линий, чтобы стрелять из-за казармы, а не стоять первым рядом. Открытая клетка — не камень, не вода и не место под постройку (стена, башня, замок). Бойцы стоят вокруг точки, каждый на своём месте (`slotPoint`), в 0,7 клетки друг от друга; места, которые пришлись на неоткрытую клетку, пропускаются, и боец берёт следующее. Так никто не стоит в проходе, где вырастет стена.

**Сбор (`muster`).** Приводит поле к тому, что должно быть: у каждой казармы, которая не лежит в руинах, — полный отряд с числами её уровня и полным здоровьем. Боец, который уже на поле, остаётся там, где стоит; недостающий появляется на своём месте у точки. Отряд разрушенной в руины казармы с поля убирается. Зовётся при постройке, улучшении и починке (любого здания: варианты других зданий могут менять числа бойцов), в начале ночи, утром и после загрузки. Ночью не зовётся: павшие возвращаются утром. Повторный сбор ничего не меняет. Бойцов, чей отряд — не место под постройку (ополчение перка «Резерв», этап 2), сбор не трогает; номера ниже −(число мест × 8) для них свободны. В конце сбор расставляет бойцов казарм в `state.units` по порядку номеров: от порядка юнитов зависит расталкивание, и бой после загрузки должен идти так же, как шёл бы без неё.

**Ходьба.** Бойцы ходят кратчайшим путём по сетке, сквозь свои стены и в обход остального — по полям расстояний до клетки цели, как враги, но со своей картой (`costAlly`). Днём и ночью боец, который не на своём месте и ни с кем не дерётся, идёт на место.

**Ближний бой.** Боец без выстрела берёт ближайшего врага не дальше 3 клеток от себя (`soldierSense`), если тот не дальше 4 клеток от точки отряда (`soldierLeash`) и путь до него не длиннее 8 клеток (`soldierPathMax`): врага за скалой, до которого идти в обход, боец не замечает. Идёт к нему, пока до края врага не останется дальность удара, и бьёт раз в интервал. Цель отпускает, когда она пала или ушла дальше 4 клеток от точки. Урон считает `blowDamage` в `rules.ts`: урон бойца, умноженный, если у цели есть признак из `bonus` (копейщик по гончей — ×1,5).

**Стрельба.** Боец с `projectileSpeed` за врагом не ходит: стреляет в ближайшего врага в дальности (до края врага), держится этой цели, пока она в дальности, потом берёт следующую ближайшую. Если он не на своём месте, он идёт на место и стреляет на ходу. Выстрел — снаряд плана 5 с источником-юнитом: он летит за целью и не промахивается. Предел снарядов в воздухе общий с башнями.

**Провокация.** Мародёр, латник и Вожак, оказавшись в 2,5 клетки от щитоносца, идут на него раньше, чем на кого бы то ни было, — в том числе бросают короля, за которым гнались. Щитоносец, до которого рейдеру не дойти (путь длиннее `peoplePathMax`, например он за стоящей стеной), не провоцирует: рейдер ломает стену. Гончие и тараны на провокацию не отвечают. Гончая, раненная стрелой, идёт на стрелка: источник урона стрелы — юнит.

**Свои не мешают своим.** Свои расталкивают друг друга впятеро слабее, чем врагов (`allyPush` 0,2): король и боец проходят сквозь строй, и строй смыкается обратно. Короля бойцы не сдвигают вовсе: уступает всегда боец. Врагов свои расталкивают как раньше.

## Порядок систем на шаге

Ночью:
1. таймеры модификаторов; появление врагов;
2. выбор целей: враги (`decide`) и бойцы (`soldierWish`);
3. движение: все юниты, король, эффекты, расталкивание, учёт пути врагов;
4. удары: король, **бойцы (`soldierStrikes`)**, враги;
5. выстрелы зданий, полёт снарядов;
6. уборка павших; судьба короля;
7. конец ночи.

Днём: вынос своих из-под построенного, **ходьба бойцов к своим местам**, шаг короля, **расталкивание**, отсчёт ограниченного дня.

## Решения и отступления от спеки

- **Отрицательные номера бойцов.** Враги нумеруются с 1 каждую ночь, а бойцы живут весь бой; общий счётчик пришлось бы сохранять и согласовывать с журналом. Номер из казармы и места в строю не требует состояния вовсе.
- **«Радиус обнаружения» из спеки — 3 клетки для бойцов с клинком** (как у врагов на людей), а для стрелков — их дальность. Число лежит в данных.
- **Стрелки не преследуют.** Спека говорит «отряд атакует врагов в радиусе обнаружения и не отходит дальше 4 клеток». Для стрелка это значило бы подходить к врагу, который вне дальности, — то есть покидать место, куда его поставил игрок, и идти под удар. Стрелок, стоящий на месте, предсказуем: игрок ставит его там, откуда он должен стрелять.
- **Поводок считается от точки отряда до врага**, а не до бойца: боец не начинает преследование, которое увело бы его дальше 4 клеток от точки, и не дёргается у границы.
- **Путь не пересчитывается по таймеру.** Спека ограничивает пересчёт пути двумя разами в секунду на юнита. Поля расстояний считаются один раз на клетку цели и живут, пока не изменится набор зданий, так что бойцу пересчитывать нечего.
- **Свои расталкивают друг друга слабо.** Спека говорит «юниты отталкиваются друг от друга как круги». С равной силой строй из четырёх бойцов не пропускал своего же пятого и короля (проверено: боец застревал перед своим строем навсегда). Слабое расталкивание оставляет бойцов раздельными в покое и пропускает идущего.
- **Бой бойца и взмах короля остаются разным кодом.** У короля дуга, поворот и рывок; у бойца одна цель и преследование. Общая часть — поиск ближайших врагов (`nearestEnemies`, план 5) и урон (`damageUnit`).
- **Числа, которых нет в спеке:** радиусы бойцов 0,28–0,3 клетки; скорость стрелы 12 и арбалетного болта 14 клеток в секунду; расстояние между бойцами в строю 0,7.
- **Отряд держится до утра без казармы.** Если казарму разрушили ночью, её отряд продолжает драться; спека об этом молчит.
- **Стрелки стоят за казармой, клинки — перед ней.** Спека не говорит, где стоит отряд до приказа. Лучники с 30 здоровья в клетке от линии были бы первым рядом; за казармой до линии три клетки при дальности пять.
- **Провокация не сильнее досягаемости.** Рейдер, которого щитоносец «зовёт» из-за стоящей стены, метался бы между стеной и щитоносцем и не бил никого. Провокация проверяет тот же путь, что и обычный выбор человека (`withinReach`).
- **Путь бойца к врагу ограничен 8 клетками** (`soldierPathMax`, как `peoplePathMax` у врагов). В спеке этого числа нет.
- **Отряд идёт к точке гурьбой, а не строем.** Каждый боец идёт к своему месту кратчайшим путём; по дороге они сходятся на одни и те же клетки и расталкиваются слабо. Как это выглядит, решит план сцены: если плохо — путь бойца сдвигается на его место в строю.
- **Поводок без запаса.** Боец отпускает врага ровно на 4 клетках от точки и может взять его снова, когда тот вернётся. Враги идут к замку, а не стоят на границе, поэтому запас не заведён.
- **Событий о появлении и уходе бойцов нет.** Сцена сверяет `state.units` каждый кадр; события нужны только для того, чего в состоянии не видно.
- **Егеря и рыцари (третьи варианты) — этап 3.** Под них заведены только признаки `fast` и `siege`; «летающих» нет до этапа 4. Приоритет целей егерей («сначала быстрые») ляжет в выбор цели стрелка в `soldierWish`.
- **Из переданного планом 4 не сделано:** общий `refreshUnit` для короля и бойцов и расчёт `activeMods` раз на шаг. Числа бойца пересчитывает `muster` (он зовётся при каждом изменении построек), короля — `refreshKing`; на шаге модификаторы бойцов не читаются. Оба пункта остаются на этап 2, когда появятся модификаторы с таймерами.

## Review Focus

1. **Казарма построена, улучшена, разрушена, лежит в руинах, починена.** Ожидание: отряд появляется сразу; после улучшения в нём на бойца больше и числа выше; ночью без казармы дерётся дальше; утром при руинах его нет; после починки он снова есть. Тесты — в задаче 1.
2. **Боец не на своём месте:** утром после ночи, за своей стеной, за чужим зданием, под ногами у короля. Ожидание: доходит до места сам, сквозь свою стену и в обход здания; король проходит сквозь строй. Тесты — в задаче 2.
3. **Враг у границы поводка и за скалой.** Ожидание: боец не идёт на врага, который дальше 4 клеток от точки отряда, даже если тот рядом с бойцом; отпускает врага, ушедшего за эту границу; держит врага, который в 4 клетках от точки, хотя и дальше 3 от бойца; не идёт на врага в двух клетках за скалой. Тесты — в задаче 3.
4. **Воздух полон снарядов.** Ожидание: стрелки ждут и стреляют, как только появляется место; предел не превышается. Тест — в задаче 4.
5. **Щитоносец рядом с врагом, который уже гонится за королём; щитоносец за стоящей стеной; гончая и таран рядом со щитоносцем.** Ожидание: рейдер переключается на щитоносца; из-за стены щитоносец не провоцирует, и рейдер ломает стену; гончая и таран не отвечают. Тесты — в задаче 5.
6. **Точка отряда у прохода; место под постройку рядом с точкой.** Ожидание: ни один боец не стоит в клетке стены; у бойцов разные места. Тест — в задаче 1.

## Структура файлов

```
src/sim/
  squads.ts     отряды: номера бойцов, точка отряда, места в строю, сбор
  soldiers.ts   поведение бойца: куда идти, кого бить, удар и выстрел
  меняются: defs.ts, state.ts, rules.ts, game.ts, save.ts, units.ts, king.ts, commands.ts, night.ts,
            frame.ts, movement.ts, step.ts, enemies.ts, index.ts
src/content/
  меняются: units.ts (четыре бойца; признаки гончей и тарана), buildings.ts (отряды казарм),
            combat.ts, strings.ru.ts
tests/squads/
  helpers.ts
  muster.test.ts, walk.test.ts, blades.test.ts, shooters.test.ts, enemies.test.ts
tests/combat/helpers.ts, tests/king/king.test.ts   правки из задачи 1
```

---

### Task 1: Отряд в данных и на поле

**Files:**
- Create: `src/sim/squads.ts`
- Modify: `src/sim/defs.ts`, `src/sim/state.ts`, `src/sim/rules.ts`, `src/sim/game.ts`, `src/sim/save.ts`, `src/sim/units.ts`, `src/sim/king.ts`, `src/sim/commands.ts`, `src/sim/night.ts`, `src/sim/index.ts`
- Modify: `src/content/units.ts`, `src/content/buildings.ts`, `src/content/combat.ts`, `src/content/strings.ru.ts`
- Modify (тесты прежних планов): `tests/combat/helpers.ts`, `tests/king/king.test.ts`
- Test: `tests/squads/helpers.ts`, `tests/squads/muster.test.ts`

**Interfaces:**
- Consumes (планы 1–5): `variantOf`, `buildingAt`, `unitStats`, `buildingsInOrder`, `unitById`, `footprintOf`, `cellsOf`, `centreOf`, `project`, `cellIndex`, `refillHp`, `restoreKing`; помощники `tests/towers/helpers.ts`.
- Produces (в `defs.ts`): `type Trait = 'fast' | 'siege'`; у `UnitAttackDef` — `projectileSpeed?: number` и `bonus?: { trait: Trait; mul: number }`; у `UnitDef` — `traits?: readonly Trait[]` и `taunt?: number`; у `VariantDef` — `squad?: { unit: string; size: number }`; у `CombatDef` — `squadLevelMul: PerLevel`, `soldierSense`, `soldierLeash`, `soldierPathMax`, `squadSpacing`, `allyPush`.
- Produces (в `state.ts`): `interface SoldierMind { squad: string; slot: number; targetUnit: number | null }`; `UnitState.soldier: SoldierMind | null`; `interface SquadState { post: Vec }`; `GameState.squads: Record<string, SquadState>`; событие `{ type: 'unitShot'; unitId; projectileId; targetId }`.
- Produces (из `rules.ts`): `squadOf(state, world, b: BuildingState): { unit: UnitDef; size: number; maxHp: number; speed: number; damage: number } | null`; `blowDamage(state, world, attacker: UnitState, attack: UnitAttackDef, target: UnitState): number` — урон одного удара или выстрела юнита по цели (используется с задачи 3).
- Produces (из `squads.ts`):
  - `SQUAD_SLOTS = 8` — больше бойцов в отряде не бывает
  - `soldierId(world, spotId, slot): number` — отрицательный номер бойца; бросает исключение для места, которого нет на земле, и для места в строю вне 0…7
  - `defaultPost(state, world, spotId): Vec` — точка отряда у казармы (зависит от того, стрелки в ней или клинки)
  - `slotPoint(world, post: Vec, slot): Vec` — место бойца у точки, всегда на открытой клетке (или сама точка, если открытых мест вокруг нет)
  - `muster(state, world): void` — сбор всех отрядов
  - `soldiersOf(state, spotId): UnitState[]` — бойцы отряда на поле, по местам
- Меняется: `spawnEnemy` и `placeKing` создают юнит с `soldier: null`; `createGame` и `fromSave` заводят `squads: {}`, `fromSave` в конце зовёт `muster`; команды `build`, `upgrade`, `repair` после успеха зовут `muster`; `startNight` и утро зовут `muster`.
- Produces (в `tests/squads/helpers.ts`): всё из `tests/towers/helpers.ts` и ещё `squad(state, spotId)`, `at(unit): [x, y]` (с округлением до сотых).
- Меняется `tests/combat/helpers.ts`: `QUIET` — ещё и без отрядов у казарм.

Типы и данные всего плана заводятся здесь. В этой задаче бойцы стоят там, где появились: ходить и драться они начнут в задачах 2–4. Враги их уже замечают и бьют — это умение плана 4.

- [ ] **Step 1: Создать ветку и написать помощников и падающий тест**

```bash
cd /home/ubuntu/git/thegame
git checkout feat/towers && git checkout -b feat/squads
mkdir -p tests/squads
```

`tests/squads/helpers.ts`:

```ts
import { soldiersOf, type GameState, type UnitState } from '../../src/sim';

export * from '../towers/helpers';

/** The soldiers of a barracks on the field, by slot. */
export const squad = (state: GameState, spotId: string): UnitState[] => soldiersOf(state, spotId);

/** Rounded to two places, for comparing positions. */
export const at = (u: UnitState): [number, number] => [Math.round(u.x * 100) / 100, Math.round(u.y * 100) / 100];
```

`tests/squads/muster.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import {
  CASTLE_SPOT, SQUAD_SLOTS, createGame, createWorld, defaultPost, footprintOf, fromSave, muster, slotPoint, soldierId, squadOf, toSave,
  type ModDef, type UnitState,
} from '../../src/sim';
import { WORLD, at, battle, build, emptyNight, foe, order, run, squad, withMods } from './helpers';

describe('the squad of a barracks', () => {
  it('is four spearmen, three shieldbearers, four bowmen or three crossbowmen, with the numbers of the design', () => {
    const s = battle();
    build(s, ['BI1:spearmen', 'BI2:shieldbearers', 'BA1:bowmen', 'BA2:crossbowmen']);
    const of = (spotId: string) => squad(s, spotId).map((u) => [u.kind, u.side, u.hp, u.maxHp, u.damage, u.speed]);
    expect(of('BI1')).toEqual(Array(4).fill(['spearman', 'ally', 70, 70, 8, 2.1]));
    expect(of('BI2')).toEqual(Array(3).fill(['shieldbearer', 'ally', 160, 160, 5, 1.8]));
    expect(of('BA1')).toEqual(Array(4).fill(['bowman', 'ally', 30, 30, 6, 2.1]));
    expect(of('BA2')).toEqual(Array(3).fill(['crossbowman', 'ally', 35, 35, 14, 1.9]));
    expect(s.units).toHaveLength(1 + 14);
  });

  it('appears with its barracks, by a post beside it on the side of the lane, each soldier at a place of its own', () => {
    const s = battle();
    expect(s.squads).toEqual({});
    build(s, ['BI1:spearmen']);
    expect(s.squads).toEqual({ BI1: { post: { x: 4.5, y: 8.5 } } });
    expect(squad(s, 'BI1').map(at)).toEqual([[4.15, 8.15], [4.85, 8.15], [4.15, 8.85], [4.85, 8.85]]);
    expect(squad(s, 'BI1')[0]).toMatchObject({
      cooldown: 0, attacking: false, effects: [], enemy: null, soldier: { squad: 'BI1', slot: 0, targetUnit: null },
    });
    // Blades stand between their barracks and the lane, shooters behind theirs.
    build(s, ['BI2:shieldbearers', 'BA1:bowmen', 'BA2:crossbowmen']);
    for (const [spotId, post] of [['BI2', [19.5, 6.5]], ['BA1', [19.5, 10.5]], ['BA2', [4.5, 4.5]]] as const) {
      expect(defaultPost(s, WORLD, spotId)).toEqual({ x: post[0], y: post[1] });
      expect(s.squads[spotId].post).toEqual({ x: post[0], y: post[1] });
    }
  });

  it('has ids below zero that never change and never meet an enemy\'s', () => {
    const s = battle();
    build(s, ['BI1:spearmen', 'BA2:crossbowmen']);
    const ids = squad(s, 'BI1').map((u) => u.id);
    expect(ids).toEqual([0, 1, 2, 3].map((slot) => soldierId(WORLD, 'BI1', slot)));
    expect(new Set(s.units.map((u) => u.id)).size).toBe(s.units.length);
    expect(Math.max(...s.units.filter((u) => u.soldier).map((u) => u.id))).toBeLessThan(0);
    emptyNight(s);
    expect(foe(s, 'marauder', 'east', 2).id).toBe(1);
    run(s, 1);
    expect(squad(s, 'BI1').map((u) => u.id)).toEqual(ids);
  });

  it('has no id for a spot the land does not have, nor for a place a squad does not have', () => {
    expect(() => soldierId(WORLD, 'nowhere', 0)).toThrow('no soldier 0 at nowhere');
    expect(() => soldierId(WORLD, 'BI1', SQUAD_SLOTS)).toThrow();
    expect(() => soldierId(WORLD, 'BI1', -1)).toThrow();
  });

  it('never stands where something may be built: by a pass, the places in the wall\'s cells are left out', () => {
    const inWall = (p: { x: number; y: number }): boolean => {
      const r = footprintOf(WORLD, 'W2')!;
      return p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h;
    };
    const post = { x: 19.5, y: 8.5 };                     // the cell east of the east pass
    const places = [0, 1, 2, 3, 4, 5, 6].map((slot) => slotPoint(WORLD, post, slot));
    expect(places.some(inWall)).toBe(false);
    expect(new Set(places.map((p) => `${p.x} ${p.y}`)).size).toBe(7);
    // The fifth place would be (18.45, 8.5), in the wall: the soldier takes the next one.
    expect(slotPoint(WORLD, post, 4)).toEqual({ x: 19.5 + 1.5 * 0.7, y: 8.5 });
    // With seven places for eight soldiers the last shares the first one's.
    expect(slotPoint(WORLD, post, 7)).toEqual(slotPoint(WORLD, post, 0));
  });

  it('is mustered again without a change: the post it was given and a soldier on its way stay as they are', () => {
    const s = battle();
    build(s, ['BI1:spearmen', 'BA2:bowmen']);
    s.squads.BI1.post = { x: 9.5, y: 8.5 };
    squad(s, 'BI1')[1].x = 7.25;                          // on its way to the new post
    const before = JSON.parse(JSON.stringify(s));
    muster(s, WORLD);
    expect(s).toEqual(before);
    build(s, [], 2);
    order(s, { type: 'upgrade', spotId: 'BI1' });
    expect(s.squads.BI1.post).toEqual({ x: 9.5, y: 8.5 });
    expect(squad(s, 'BI1')[1].x).toBe(7.25);
    expect(at(squad(s, 'BI1')[4])).toEqual([8.45, 8.5]);  // the new soldier appears by the post the squad has now
  });

  it('leaves alone a soldier that belongs to no barracks', () => {
    const s = battle();
    build(s, ['BI1:spearmen']);
    const lone: UnitState = { ...JSON.parse(JSON.stringify(squad(s, 'BI1')[0])), id: -1000, soldier: { squad: 'militia', slot: 0, targetUnit: null } };
    s.squads.militia = { post: { x: 12.5, y: 10.5 } };
    s.units.push(lone);
    build(s, ['BA2:bowmen']);
    emptyNight(s);
    expect(s.units.map((u) => u.id)).toContain(-1000);
    expect(squad(s, 'militia')).toEqual([lone]);
    expect(Math.min(...WORLD.land.spots.map((spot) => soldierId(WORLD, spot.id, SQUAD_SLOTS - 1)))).toBeGreaterThan(-1000);
  });

  it('is nobody for a building that is not a barracks', () => {
    const s = battle();
    build(s, ['M1:windmill', 'T1:arrowtower', 'W1:wall', 'R1:goldmine']);
    for (const b of Object.values(s.buildings)) expect(squadOf(s, WORLD, b), b.spotId).toBeNull();
    expect(s.units).toHaveLength(1);
    expect(s.squads).toEqual({});
  });

  it('gains a soldier with every level, and a quarter and a half of health and damage', () => {
    const s = battle();
    build(s, ['BI1:spearmen'], 2);
    expect(squad(s, 'BI1').map((u) => [u.maxHp, u.hp, u.damage])).toEqual(Array(5).fill([88, 88, 10]));
    expect(at(squad(s, 'BI1')[4])).toEqual([3.45, 8.5]);
    build(s, [], 3);
    order(s, { type: 'upgrade', spotId: 'BI1' });
    expect(squad(s, 'BI1').map((u) => [u.maxHp, u.hp, u.damage])).toEqual(Array(6).fill([105, 105, 12]));
    expect(squadOf(s, WORLD, s.buildings.BI1)).toMatchObject({ size: 6, maxHp: 105, damage: 12, speed: 2.1 });
  });

  it('takes what modifiers make of its soldiers', () => {
    const mods: Record<string, ModDef> = {
      bakery: { id: 'bakery', stats: [{ stat: 'unit.maxHp', op: 'mul', value: 1.15, only: { units: ['spearman', 'bowman'] } }] },
    };
    const world = createWorld(withMods(mods), 'greenford');
    const s = createGame(world, { seed: 1, loadout: { perks: ['bakery'], mutations: [] } });
    s.gold = 999;
    build(s, ['BI1:spearmen', 'BI2:shieldbearers'], 1, world);
    expect(squad(s, 'BI1')[0].maxHp).toBe(81);            // 70 × 1.15, rounded
    expect(squad(s, 'BI2')[0].maxHp).toBe(160);
  });
});

describe('the morning', () => {
  it('brings the fallen back to their places and heals the rest where they stand', () => {
    const s = battle();
    build(s, ['BI1:spearmen']);
    emptyNight(s);
    const [a, b, c] = squad(s, 'BI1');
    a.hp = 0;                                             // falls
    b.hp = 12;
    c.x = 5.5; c.y = 7.5;
    s.spawns = [];
    const m = foe(s, 'marauder', 'east', 1);
    m.hp = 0;                                             // the night ends on the next step
    run(s, 1 / 30);
    expect(s).toMatchObject({ phase: 'day', day: 2 });
    const now = squad(s, 'BI1');
    expect(now.map((u) => u.hp)).toEqual([70, 70, 70, 70]);
    expect(at(now[0])).toEqual([4.15, 8.15]);             // back at its place
    expect(Math.hypot(now[2].x - 5.5, now[2].y - 7.5)).toBeLessThan(0.2);   // where the night left it: it walks home by itself
    expect(s.units.map((u) => u.id)).toEqual([0, -81, -82, -83, -84]);
  });

  it('leaves a squad off the field while its barracks lies in ruins, and has it back after the repair', () => {
    const mods: Record<string, ModDef> = { harsh: { id: 'harsh', flags: ['allBuildingsRuin'] } };
    const world = createWorld(withMods(mods), 'greenford');
    const s = createGame(world, { seed: 1, loadout: { perks: [], mutations: ['harsh'] } });
    s.gold = 999;
    build(s, ['BI1:spearmen'], 1, world);
    emptyNight(s, world);
    s.buildings.BI1.hp = 0;
    s.buildings.BI1.destroyedTonight = true;
    expect(squad(s, 'BI1')).toHaveLength(4);              // the squad fights on through the night
    s.spawns = [];
    foe(s, 'marauder', 'east', 1, world).hp = 0;
    run(s, 1 / 30, world);
    expect(s.buildings.BI1.ruined).toBe(true);
    expect(squad(s, 'BI1')).toEqual([]);
    order(s, { type: 'repair', spotId: 'BI1' }, world);
    expect(squad(s, 'BI1')).toHaveLength(4);
  });
});

describe('a loaded battle', () => {
  it('finds every squad at its post, in full number', () => {
    const s = battle();
    build(s, ['BI1:spearmen', 'BA1:bowmen'], 2);
    squad(s, 'BI1')[0].x = 9.5;
    const loaded = fromSave(JSON.parse(JSON.stringify(toSave(s, WORLD))), CONTENT)!;
    expect(squad(loaded, 'BI1').map(at)).toEqual([[4.15, 8.15], [4.85, 8.15], [4.15, 8.85], [4.85, 8.85], [3.45, 8.5]]);
    expect(squad(loaded, 'BA1')).toHaveLength(5);
    expect(loaded.squads).toEqual(s.squads);
    expect(loaded.buildings[CASTLE_SPOT].level).toBe(2);
  });
});

describe('the data of the squads', () => {
  it('names soldiers that exist, are the player\'s, and fit into the places a squad has', () => {
    const fastest = Math.max(...Object.values(CONTENT.units).filter((u) => u.side === 'enemy').map((u) => u.speed));
    for (const kind of ['archers', 'infantry'] as const) {
      for (const v of CONTENT.buildings[kind].variants.filter((x) => !x.locked)) {
        const unit = CONTENT.units[v.squad!.unit];
        expect(unit, v.id).toBeDefined();
        expect([unit.side, unit.behaviour], v.id).toEqual(['ally', undefined]);
        expect(v.squad!.size + 2, v.id).toBeLessThanOrEqual(SQUAD_SLOTS);
        // A shooter's arrow must not fall behind the fastest enemy.
        if (kind === 'archers') expect(unit.attack.projectileSpeed!, v.id).toBeGreaterThan(fastest);
        else expect(unit.attack.projectileSpeed, v.id).toBeUndefined();
      }
    }
  });

  it('gives squads to barracks only', () => {
    for (const def of Object.values(CONTENT.buildings)) {
      if (def.kind !== 'archers' && def.kind !== 'infantry') for (const v of def.variants) expect(v.squad, v.id).toBeUndefined();
    }
  });

  it('marks the hound as fast and the ram as a siege engine', () => {
    expect(CONTENT.units.hound.traits).toEqual(['fast']);
    expect(CONTENT.units.ram.traits).toEqual(['siege']);
    expect(CONTENT.units.shieldbearer.taunt).toBe(2.5);
  });
});
```

- [ ] **Step 2: Запустить и убедиться, что падает**

Run: `npx vitest run tests/squads/muster.test.ts`
Expected: FAIL, `soldiersOf`, `squadOf`, `defaultPost` не экспортируются из `src/sim`.

- [ ] **Step 3: Типы и данные**

`src/sim/defs.ts` целиком (признаки, выстрел и бонус в атаке юнита, провокация, отряд у варианта, числа отрядов в `CombatDef`):

```ts
/** Definition types: the shape of game data. Data itself lives in src/content. */
import type { ModDef, NightSchedule } from './mods/types';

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

/** A shot a building makes: a thing that flies after the enemy it was aimed at. */
export interface BuildingAttackDef {
  damage: number;
  damageType: DamageType;
  intervalSec: number;
  /** From the nearest point of the building to the target's edge, in cells. */
  range: number;
  /** Enemies whose centre is nearer to the building's centre than this are not shot at. */
  minRange?: number;
  /** How many enemies one volley is aimed at, one shot each; 1 when omitted. */
  targets?: number;
  /** Every enemy whose middle is within this many cells of where the shot lands is hit, not only the one aimed at. */
  splash?: number;
  /** How fast the shot flies, in cells per second. */
  speed: number;
}

export interface VariantDef {
  id: string;
  income?: IncomeDef;
  /** The soldiers a barracks of this variant keeps: which, and how many at level 1. One more with every level. */
  squad?: { unit: string; size: number };
  /** The variant's shot at level 1; the damage grows with the level by `CombatDef.shotDamageByLevel`. */
  attack?: BuildingAttackDef;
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

export type Side = 'ally' | 'enemy';
export type Armor = 'light' | 'heavy' | 'structure';
export type DamageType = 'normal' | 'piercing' | 'siege';

/**
 * How an enemy picks what to attack.
 * - raider: keeps to its lane and attacks buildings near it.
 * - hound: leaves the lane for a mill or a mine nearby; ignores every other building but walls.
 * - ram: like a raider, and never looks at people.
 */
export type Behaviour = 'raider' | 'hound' | 'ram';

/** What sets a unit apart for those who fight it. */
export type Trait = 'fast' | 'siege';

export interface UnitAttackDef {
  damage: number;
  damageType: DamageType;
  intervalSec: number;
  /** From the unit's centre to the nearest point of the target, in cells. */
  range: number;
  /** A blow on a person also hits everyone of that side within this many cells of the one struck. */
  area?: number;
  /** A swing this many degrees wide: everyone within range inside it is hit, not just the nearest. */
  arcDeg?: number;
  /** A shot instead of a blow: the unit looses a projectile that flies this many cells a second. */
  projectileSpeed?: number;
  /** The damage is multiplied against units with this trait. */
  bonus?: { trait: Trait; mul: number };
}

/** A rush in a straight line that hits and throws back everyone on the way. */
export interface DashDef {
  kind: 'dash';
  /** Cells covered, and the seconds it takes. */
  distance: number;
  durationSec: number;
  damage: number;
  damageType: DamageType;
  /** Enemies within this many cells of the king's path are hit. */
  width: number;
  /** How far the hit are thrown, and for how long they cannot act. */
  knockback: number;
  knockbackSec: number;
  cooldownSec: number;
}

/** What the king can do on command. Other kinds come with the perks that bring them. */
export type AbilityDef = DashDef;

export interface KingDef {
  /** The king's entry among the units; his weapon is that unit's attack. */
  unit: string;
  ability: AbilityDef;
  /** Seconds a fallen king is away. */
  respawnSec: number;
}

export interface UnitDef {
  id: string;
  side: Side;
  hp: number;
  armor: Exclude<Armor, 'structure'>;
  /** Cells per second. */
  speed: number;
  /** Units push each other apart as circles of this radius, in cells. */
  radius: number;
  attack: UnitAttackDef;
  /** How an enemy picks what to attack. Enemies have it; the player's units do not. */
  behaviour?: Behaviour;
  traits?: readonly Trait[];
  /** Raiders within this many cells of the unit go for it before anyone else. */
  taunt?: number;
}

export interface CombatDef {
  /** Share of the damage that gets through, by damage type and by what is hit. */
  damageTable: Readonly<Record<DamageType, Readonly<Record<Armor, number>>>>;
  /** Enemies walk within this many cells to either side of the middle of their lane. */
  laneScatter: number;
  /** Seconds between two enemies of one group coming through a gate. */
  spawnGapSec: number;
  /** A raider goes for the king or a soldier within this many cells of it... */
  peopleSense: number;
  /** ...and lets go of one that has got further away than this. */
  peopleLeash: number;
  /** A person is within an enemy's reach when the way to them is no longer than this. Less than the cost of a wall: someone behind a standing wall is not. */
  peoplePathMax: number;
  /** Raiders and rams attack buildings whose centre is within this many cells of their lane. */
  buildingReach: number;
  /** A raider or a ram turns on such a building when it is this close to it, measured along the lane. */
  levelWith: number;
  /** A hound turns to a mill or a mine once it is within this many cells of it. */
  houndSense: number;
  /** An enemy within this many cells of its lane's wall or of the lane's end goes for the wall or the castle. */
  engageAhead: number;
  /** What it costs an enemy to plan a way through a standing wall, in cells of open ground. */
  wallPathCost: number;
  /** An enemy that neither gets nearer to its goal nor attacks for this long is helped out. */
  stuckSec: number;
  /** Enemies this close to their target, beyond their reach, are a crowd waiting its turn, not stuck. */
  crowdDepth: number;
  /** Soldiers of a barracks have this many times their health and damage at levels 1, 2 and 3. */
  squadLevelMul: PerLevel;
  /** A soldier with a blade goes for an enemy within this many cells of it... */
  soldierSense: number;
  /** ...as long as that enemy is within this many cells of the squad's post. */
  soldierLeash: number;
  /** Cells between two soldiers standing at their post. */
  squadSpacing: number;
  /** A soldier with a blade goes for an enemy only when the way to it is no longer than this. */
  soldierPathMax: number;
  /** How firmly the player's units push each other apart, from 0 (not at all) to 1 (as enemies do): low enough for one to walk through the others. */
  allyPush: number;
  /** A building's own shot does this many times its damage at levels 1, 2 and 3. */
  shotDamageByLevel: PerLevel;
  /** No more than this many shots are in the air at once: a building that would add one waits. */
  maxProjectiles: number;
  /** A night's schedule may hold at most this many enemies, and its last group comes no later than this. */
  maxNightEnemies: number;
  maxNightSec: number;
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
  /** Where the king stands when a battle begins and where he returns after a fall. */
  kingStart: Vec;
  /** What comes each night: entry 0 is night 1. */
  nights: readonly NightSchedule[];
}

export interface Content {
  economy: EconomyDef;
  buildings: Readonly<Record<BuildingKind, BuildingDef>>;
  lands: Readonly<Record<string, LandDef>>;
  /** Perks and mutations by id. */
  mods: Readonly<Record<string, ModDef>>;
  units: Readonly<Record<string, UnitDef>>;
  combat: CombatDef;
  /** Null in a game without a king: tests use it to watch the enemies alone. */
  king: KingDef | null;
}

/** The castle is not a build spot; its building is stored under this id. */
export const CASTLE_SPOT = 'castle';
```

`src/content/units.ts` целиком (четыре бойца; гончая — быстрая, таран — осадный):

```ts
import type { UnitDef } from '../sim/defs';

/** Starting values; tuned later by the balance runner. Speeds and ranges are in cells. */
export const UNITS: Record<string, UnitDef> = {
  king: {
    id: 'king', side: 'ally',
    hp: 200, armor: 'light', speed: 3.4, radius: 0.35,
    attack: { damage: 14, damageType: 'normal', intervalSec: 0.7, range: 1.5, arcDeg: 120 },
  },
  bowman: {
    id: 'bowman', side: 'ally',
    hp: 30, armor: 'light', speed: 2.1, radius: 0.28,
    attack: { damage: 6, damageType: 'normal', intervalSec: 0.9, range: 5, projectileSpeed: 12 },
  },
  crossbowman: {
    id: 'crossbowman', side: 'ally',
    hp: 35, armor: 'light', speed: 1.9, radius: 0.28,
    attack: { damage: 14, damageType: 'piercing', intervalSec: 2.2, range: 4.5, projectileSpeed: 14 },
  },
  spearman: {
    id: 'spearman', side: 'ally',
    hp: 70, armor: 'light', speed: 2.1, radius: 0.28,
    attack: { damage: 8, damageType: 'normal', intervalSec: 1.0, range: 1.3, bonus: { trait: 'fast', mul: 1.5 } },
  },
  shieldbearer: {
    id: 'shieldbearer', side: 'ally', taunt: 2.5,
    hp: 160, armor: 'heavy', speed: 1.8, radius: 0.3,
    attack: { damage: 5, damageType: 'normal', intervalSec: 1.2, range: 1.0 },
  },
  marauder: {
    id: 'marauder', side: 'enemy', behaviour: 'raider',
    hp: 30, armor: 'light', speed: 1.6, radius: 0.3,
    attack: { damage: 5, damageType: 'normal', intervalSec: 1.0, range: 1.0 },
  },
  hound: {
    id: 'hound', side: 'enemy', behaviour: 'hound', traits: ['fast'],
    hp: 18, armor: 'light', speed: 2.9, radius: 0.25,
    attack: { damage: 4, damageType: 'normal', intervalSec: 0.6, range: 0.8 },
  },
  armored: {
    id: 'armored', side: 'enemy', behaviour: 'raider',
    hp: 110, armor: 'heavy', speed: 1.1, radius: 0.35,
    attack: { damage: 12, damageType: 'normal', intervalSec: 1.4, range: 1.0 },
  },
  ram: {
    id: 'ram', side: 'enemy', behaviour: 'ram', traits: ['siege'],
    hp: 220, armor: 'heavy', speed: 0.9, radius: 0.45,
    attack: { damage: 60, damageType: 'siege', intervalSec: 2.5, range: 1.2 },
  },
  chief: {
    id: 'chief', side: 'enemy', behaviour: 'raider',
    hp: 1500, armor: 'heavy', speed: 1.0, radius: 0.45,
    attack: { damage: 40, damageType: 'normal', intervalSec: 1.8, range: 1.6, area: 1.5 },
  },
};
```

`src/content/buildings.ts` целиком (отряды казарм):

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
    variants: [{ id: 'bowmen', squad: { unit: 'bowman', size: 4 } }, { id: 'crossbowmen', squad: { unit: 'crossbowman', size: 3 } }],
  },
  infantry: {
    kind: 'infantry',
    costs: [5, 6, 9],
    hp: [250, 375, 550],
    economic: false,
    stone: false,
    ruinsWhenDestroyed: false,
    variants: [{ id: 'spearmen', squad: { unit: 'spearman', size: 4 } }, { id: 'shieldbearers', squad: { unit: 'shieldbearer', size: 3 } }],
  },
  tower: {
    kind: 'tower',
    costs: [4, 5, 8],
    hp: [250, 375, 550],
    economic: false,
    stone: true,
    ruinsWhenDestroyed: false,
    variants: [
      { id: 'arrowtower', attack: { damage: 12, damageType: 'normal', intervalSec: 0.7, range: 5.5, speed: 12 } },
      { id: 'catapult', attack: { damage: 30, damageType: 'normal', intervalSec: 3, range: 6.5, minRange: 2, splash: 1.2, speed: 6 } },
    ],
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

`src/content/combat.ts` целиком (числа отрядов):

```ts
import type { CombatDef } from '../sim/defs';

export const COMBAT: CombatDef = {
  damageTable: {
    normal: { light: 1.0, heavy: 0.6, structure: 0.5 },
    piercing: { light: 1.0, heavy: 1.3, structure: 0.3 },
    siege: { light: 0.6, heavy: 1.0, structure: 2.0 },
  },
  laneScatter: 0.9,
  spawnGapSec: 0.4,
  peopleSense: 3,
  peopleLeash: 4,
  peoplePathMax: 8,
  buildingReach: 2,
  levelWith: 1,
  houndSense: 5,
  engageAhead: 3,
  wallPathCost: 10,
  stuckSec: 5,
  crowdDepth: 4,
  squadLevelMul: [1, 1.25, 1.5],
  soldierSense: 3,
  soldierLeash: 4,
  soldierPathMax: 8,
  squadSpacing: 0.7,
  allyPush: 0.2,
  shotDamageByLevel: [1, 1.5, 2.2],
  maxProjectiles: 60,
  maxNightEnemies: 150,
  maxNightSec: 300,
};
```

`src/content/strings.ru.ts` целиком (названия бойцов):

```ts
/** Every text the player sees. Keys: building.<kind>, variant.<id>.name, variant.<id>.desc, land.<id>, unit.<id>. */
export const STR: Record<string, string> = {
  'land.greenford': 'Зелёный брод',

  'unit.king': 'Король',
  'ability.dash': 'Натиск',
  'unit.bowman': 'Лучник',
  'unit.crossbowman': 'Арбалетчик',
  'unit.spearman': 'Копейщик',
  'unit.shieldbearer': 'Щитоносец',
  'unit.marauder': 'Мародёр',
  'unit.hound': 'Гончая',
  'unit.armored': 'Латник',
  'unit.ram': 'Таран',
  'unit.chief': 'Вожак',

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

- [ ] **Step 4: Состояние, правило и сбор отрядов**

`src/sim/state.ts` целиком (добавлены `SoldierMind`, `SquadState`, поле `soldier` у юнита, `squads` у боя, событие `unitShot`):

```ts
import type { BuildingKind, DamageType, Level, Side, Vec } from './defs';
import type { Json, Timer } from './mods/types';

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

/** What an enemy is doing: walking its lane, going for a target, or walking back to its lane. */
export type EnemyMode = 'lane' | 'chase' | 'return';

/** `stuckBest` before anything was measured. A plain number, so that the state survives JSON. */
export const NOT_MEASURED = 1e9;

/** What an enemy keeps in mind from step to step. */
export interface EnemyMind {
  /** Gate id of the lane the enemy belongs to. */
  lane: string;
  /** How far along the lane the enemy has got. */
  progress: number;
  /** Where across the lane the enemy walks: negative to the right of the middle, positive to the left. */
  offset: number;
  mode: EnemyMode;
  /** The building the enemy is going for or attacking. */
  targetSpot: string | null;
  /** The king or a soldier the enemy is going for or attacking. At most one of the two targets is set. */
  targetUnit: number | null;
  /** The last of the player's units to have hurt this enemy. */
  provokedBy: number | null;
  /** Buildings the enemy got stuck on the way to and will not go for again. */
  givenUp: string[];
  /** The nearest the enemy has been to its goal, and for how many steps it has not got nearer. */
  stuckBest: number;
  stuckTicks: number;
  /** Whether the first remedy, a fresh start from the lane, has been tried. */
  stuckRetried: boolean;
}

/** What a soldier of a barracks keeps in mind from step to step. */
export interface SoldierMind {
  /** Spot id of the barracks the soldier belongs to. */
  squad: string;
  /** The soldier's place in the squad, from 0. */
  slot: number;
  /** The enemy the soldier is going for or attacking. */
  targetUnit: number | null;
}

/** What the game keeps about the squad of a barracks besides its soldiers. */
export interface SquadState {
  /** The point the squad holds. */
  post: Vec;
}

/** The king's unit always has this id; enemies are numbered from 1, soldiers have negative ids. */
export const KING_ID = 0;

/** A unit thrown back: it moves by (dx, dy) on every step and cannot act until the effect runs out. */
export interface KnockbackEffect {
  kind: 'knockback';
  ticksLeft: number;
  dx: number;
  dy: number;
}

/** A unit in a rush: it cannot be hurt, and it passes through other units instead of pushing them. */
export interface RushEffect {
  kind: 'rush';
  ticksLeft: number;
}

/** Something that acts on a unit for a while. Slow-downs and burns come with the buildings that cause them. */
export type UnitEffect = KnockbackEffect | RushEffect;

/** What the game keeps about the king besides his unit. */
export interface KingState {
  /** Whether the king is on the field. While he is, his unit is in `units` under KING_ID. */
  onField: boolean;
  /** The direction the player holds; no longer than 1. */
  moveX: number;
  moveY: number;
  /** The way the king last moved or struck: a vector of length 1. */
  faceX: number;
  faceY: number;
  /** Steps until the ability is ready again. */
  abilityCooldown: number;
  /** The rush in progress: steps left, the move per step, the damage it deals, and whom it has hit already. */
  dash: { ticksLeft: number; dx: number; dy: number; damage: number; hit: number[] } | null;
  /** Steps until a fallen king returns; null while he is on the field, and when he does not return before the morning. */
  respawnTicks: number | null;
  /** What dealt the blow the king fell to; kept from the blow until his fall is announced. */
  felledBy: DamageSource | null;
}

export interface UnitState {
  /** Unique among the units on the field. Enemies are numbered from 1 every night; the king is KING_ID; soldiers have negative ids. */
  id: number;
  kind: string;
  side: Side;
  /** Position in cells. Cell (x, y) spans from (x, y) to (x + 1, y + 1). */
  x: number;
  y: number;
  hp: number;
  /** Fixed when the unit appears, after modifiers. */
  maxHp: number;
  speed: number;
  damage: number;
  /** Steps until the unit may attack again. */
  cooldown: number;
  /** Whether the unit stands at its target and strikes it; the view shows the swing. */
  attacking: boolean;
  effects: UnitEffect[];
  /** Null for a unit that is not an enemy. */
  enemy: EnemyMind | null;
  /** Null for a unit that is not a soldier of a barracks. */
  soldier: SoldierMind | null;
}

/** A shot in the air. It follows the enemy it was aimed at and lands where that enemy is, or was last seen. */
export interface ProjectileState {
  /** Unique among the shots of one night. */
  id: number;
  /** Who shot: the hits are credited to it. */
  source: DamageSource;
  x: number;
  y: number;
  targetId: number;
  /** Where the target was last seen. */
  toX: number;
  toY: number;
  /** Cells per step. */
  speed: number;
  damage: number;
  damageType: DamageType;
  /** Radius of the damage around the landing point; zero for a shot that hits its target alone. */
  splash: number;
}

/** One enemy waiting to come through a gate. */
export interface Spawn {
  atTick: number;
  gateId: string;
  enemy: string;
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
  | { type: 'unitSpawned'; unitId: number; kind: string; gateId: string }
  | { type: 'unitAttacked'; unitId: number; spotId: string }
  /** A unit dealt a blow to other units. */
  | { type: 'unitStruck'; unitId: number; targetIds: number[] }
  /** A unit loosed a shot. */
  | { type: 'unitShot'; unitId: number; projectileId: number; targetId: number }
  | { type: 'buildingShot'; spotId: string; projectileId: number; targetId: number }
  /** A shot came down at (x, y) and hit these units. */
  | { type: 'projectileLanded'; projectileId: number; x: number; y: number; hitIds: number[] }
  | { type: 'abilityUsed'; unitId: number; ability: string; dirX: number; dirY: number }
  | { type: 'kingFell'; source: DamageSource }
  | { type: 'kingReturned' }
  /** A unit lost this much health. */
  | { type: 'unitHit'; unitId: number; amount: number; source: DamageSource }
  | { type: 'unitDied'; unitId: number; kind: string; x: number; y: number; source: DamageSource }
  /** An enemy was stuck and has been put back on its lane: where it stood and which building it gave up on. */
  | { type: 'unitUnstuck'; unitId: number; x: number; y: number; spotId: string | null }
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
  /** Steps since the day or the night began. Not saved. */
  tick: number;
  /** Everyone on the field, in the order they appeared. Not saved. */
  units: UnitState[];
  nextUnitId: number;
  /** Enemies still to come tonight, soonest first. Not saved. */
  spawns: Spawn[];
  /** Squads by the spot id of their barracks. Not saved: a loaded battle finds every squad by its barracks. */
  squads: Record<string, SquadState>;
  /** Shots in the air, oldest first. Empty by day; not saved. */
  projectiles: ProjectileState[];
  nextProjectileId: number;
  /** Steps until a building may shoot again, by spot id. Empty by day; not saved. */
  reload: Record<string, number>;
  /** Not saved: a loaded battle finds the king at his starting point. */
  king: KingState;
  /** Things that happened since the last drain. Not saved. */
  events: GameEvent[];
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

`src/sim/units.ts` целиком (враг создаётся с `soldier: null`):

```ts
import { dist, distToRect, leftAt, pointAt } from './geometry';
import { isBlocked } from './grid';
import { nextRandom } from './rng';
import { unitStats } from './rules';
import { interceptUnitDamage } from './mods/hooks';
import { KING_ID, NOT_MEASURED, emit, type DamageSource, type GameState, type UnitState } from './state';
import type { DamageType, Rect, Vec } from './defs';
import type { World } from './world';

/** Brings an enemy through a gate, a little to one side of the middle of its lane. */
export function spawnEnemy(state: GameState, world: World, kind: string, gateId: string): UnitState {
  const def = world.content.units[kind];
  const lane = world.lanes.get(gateId);
  if (!def || !def.behaviour || !lane) throw new Error(`cannot spawn ${kind} at ${gateId}`);
  const at = pointAt(lane.track, 0), left = leftAt(lane.track, 0);
  let offset = (nextRandom(state) * 2 - 1) * world.content.combat.laneScatter;
  // A gate narrower than the scatter: the enemy comes through its middle.
  if (isBlocked(world.grid, Math.floor(at.x + left.x * offset), Math.floor(at.y + left.y * offset))) offset = 0;
  const stats = unitStats(state, world, def);
  const unit: UnitState = {
    id: state.nextUnitId,
    kind,
    side: def.side,
    x: at.x + left.x * offset,
    y: at.y + left.y * offset,
    hp: stats.maxHp,
    maxHp: stats.maxHp,
    speed: stats.speed,
    damage: stats.damage,
    cooldown: 0,
    attacking: false,
    effects: [],
    enemy: {
      lane: gateId,
      progress: 0,
      offset,
      mode: 'lane',
      targetSpot: null,
      targetUnit: null,
      provokedBy: null,
      givenUp: [],
      stuckBest: NOT_MEASURED,
      stuckTicks: 0,
      stuckRetried: false,
    },
    soldier: null,
  };
  state.nextUnitId += 1;
  state.units.push(unit);
  emit(state, { type: 'unitSpawned', unitId: unit.id, kind, gateId });
  return unit;
}

export function unitById(state: GameState, id: number): UnitState | undefined {
  return state.units.find((u) => u.id === id);
}

/** How far a unit's edge is from a point, or from the nearest point of a block of cells. */
export function gapTo(world: World, from: Vec | Rect, u: UnitState): number {
  return ('w' in from ? distToRect(u, from) : dist(from, u)) - world.content.units[u.kind].radius;
}

/**
 * The living enemies nearest to a point or to a block of cells, the nearest first: those whose edge
 * is within `range`, as many as `count` (one when omitted). Of two equally near, the one that came
 * to the field earlier. `minRange` leaves out those whose centre is nearer than that to the point, or
 * to the middle of the block.
 */
export function nearestEnemies(
  state: GameState, world: World, from: Vec | Rect, opts: { range: number; minRange?: number; count?: number },
): UnitState[] {
  const count = opts.count ?? 1, minRange = opts.minRange ?? 0;
  const middle: Vec = 'w' in from ? { x: from.x + from.w / 2, y: from.y + from.h / 2 } : from;
  const found: UnitState[] = [], gaps: number[] = [];
  for (const u of state.units) {
    if (u.side !== 'enemy' || u.hp <= 0) continue;
    const g = gapTo(world, from, u);
    if (g > opts.range || (minRange > 0 && dist(middle, u) < minRange)) continue;
    let i = found.length;
    while (i > 0 && gaps[i - 1] > g) i -= 1;
    if (i >= count) continue;
    found.splice(i, 0, u);
    gaps.splice(i, 0, g);
    if (found.length > count) { found.pop(); gaps.pop(); }
  }
  return found;
}

/** A unit thrown back cannot choose, walk or strike until it has landed. */
export const isStunned = (u: UnitState): boolean => u.effects.some((e) => e.kind === 'knockback');

/** A unit in a rush cannot be hurt and passes through other units. */
export const isRushing = (u: UnitState): boolean => u.effects.some((e) => e.kind === 'rush');

/**
 * Takes health off a unit, after its armour and after the modifiers had their say. A unit at zero
 * stays on the field until the end of the step, when the fallen are removed. A unit in a rush
 * cannot be hurt.
 */
export function damageUnit(
  state: GameState, world: World, unitId: number, amount: number, damageType: DamageType, source: DamageSource,
): void {
  const u = unitById(state, unitId);
  if (!u || u.hp <= 0 || !(amount > 0)) return;
  if (isRushing(u)) return;
  const through = amount * world.content.combat.damageTable[damageType][world.content.units[u.kind].armor];
  const taken = interceptUnitDamage(state, world, { unit: u, amount: through, damageType, source });
  if (taken === 0) return;
  u.hp = taken === u.hp ? 0 : u.hp - taken;
  // An enemy remembers who of the player's units hurt it last.
  if (u.enemy && source.unitId !== undefined && unitById(state, source.unitId)?.side === 'ally') u.enemy.provokedBy = source.unitId;
  if (taken > 0) emit(state, { type: 'unitHit', unitId: u.id, amount: taken, source });
  if (u.hp > 0) return;
  if (u.id === KING_ID) state.king.felledBy = source;
  emit(state, { type: 'unitDied', unitId: u.id, kind: u.kind, x: u.x, y: u.y, source });
}

/** Removes the fallen. */
export function removeDead(state: GameState): void {
  if (state.units.some((u) => u.hp <= 0)) state.units = state.units.filter((u) => u.hp > 0);
}
```

`src/sim/king.ts` целиком (король создаётся с `soldier: null`):

```ts
/**
 * The king: one unit of the player's side that the player moves himself. He strikes by himself at
 * whoever is nearest, rushes on command, and returns some time after a fall.
 */
import type { AbilityDef, KingDef, UnitAttackDef } from './defs';
import type { Reject } from './commands';
import type { Frame } from './frame';
import { dist } from './geometry';
import { record } from './mods/flags';
import { stat } from './mods/stats';
import { nudge } from './movement';
import { kingRespawnTicks, unitStats } from './rules';
import { KING_ID, emit, type GameState, type KingState, type UnitState } from './state';
import { TICKS_PER_SECOND, ticks } from './time';
import { damageUnit, gapTo, nearestEnemies, unitById } from './units';
import type { World } from './world';

export const newKingState = (): KingState => ({
  onField: false, moveX: 0, moveY: 0, faceX: 0, faceY: 1, abilityCooldown: 0, dash: null, respawnTicks: null, felledBy: null,
});

/** The king's weapon: his unit's attack, unless a modifier puts another in its place. */
export function kingWeapon(state: GameState, world: World, king: KingDef): UnitAttackDef {
  return record(state, world, 'king.weapon', world.content.units[king.unit].attack);
}

export function kingAbility(state: GameState, world: World, king: KingDef): AbilityDef {
  return record(state, world, 'king.ability', king.ability);
}

/** The king's unit, while he is on the field. */
export function kingOf(state: GameState): UnitState | undefined {
  return state.king.onField ? unitById(state, KING_ID) : undefined;
}

/** Puts the king on the field at the land's starting point, in full health. Does nothing in a game without a king. */
export function placeKing(state: GameState, world: World): UnitState | undefined {
  const king = world.content.king;
  if (!king) return undefined;
  const def = world.content.units[king.unit];
  const stats = unitStats(state, world, def, kingWeapon(state, world, king));
  const { kingStart } = world.land;
  const unit: UnitState = {
    id: KING_ID,
    kind: def.id,
    side: def.side,
    x: kingStart.x,
    y: kingStart.y,
    hp: stats.maxHp,
    maxHp: stats.maxHp,
    speed: stats.speed,
    damage: stats.damage,
    cooldown: 0,
    attacking: false,
    effects: [],
    enemy: null,
    soldier: null,
  };
  state.units.push(unit);
  state.king.onField = true;
  state.king.respawnTicks = null;
  state.king.dash = null;
  return unit;
}

/**
 * The king as a night or a day begins: back on the field if he was down, in full health, his
 * numbers brought up to date with the modifiers in force, his ability ready.
 */
export function restoreKing(state: GameState, world: World): void {
  const king = world.content.king;
  const u = kingOf(state) ?? placeKing(state, world);
  if (!king || !u) return;
  const def = world.content.units[king.unit];
  const stats = unitStats(state, world, def, kingWeapon(state, world, king));
  u.maxHp = stats.maxHp;
  u.hp = stats.maxHp;
  u.speed = stats.speed;
  u.damage = stats.damage;
  u.cooldown = 0;
  u.attacking = false;
  u.effects = [];
  state.king.abilityCooldown = 0;
  state.king.dash = null;
}

/** Takes the direction the player holds. A longer vector is cut to length 1; (0, 0) stops the king. */
export function setKingMove(state: GameState, x: number, y: number): Reject | null {
  if (state.phase !== 'day' && state.phase !== 'night') return 'wrong-phase';
  if (!Number.isFinite(x) || !Number.isFinite(y)) return 'bad-direction';
  const len = Math.hypot(x, y);
  state.king.moveX = len > 1 ? x / len : x;
  state.king.moveY = len > 1 ? y / len : y;
  return null;
}

/** Starts the king's ability: a rush in the direction he moves in, or faces when he stands. */
export function useAbility(state: GameState, world: World): Reject | null {
  if (state.phase !== 'night') return 'wrong-phase';
  const k = state.king;
  const king = world.content.king;
  const u = kingOf(state);
  if (!king || !u) return 'king-down';
  if (k.dash || k.abilityCooldown > 0) return 'not-ready';
  const ability = kingAbility(state, world, king);
  const len = Math.hypot(k.moveX, k.moveY);
  if (len > 0) { k.faceX = k.moveX / len; k.faceY = k.moveY / len; }
  const steps = Math.max(1, ticks(ability.durationSec));
  // What strengthens the king's blows strengthens his rush, and what shortens the wait shortens it.
  const subject = { unit: u.kind, side: u.side };
  const damage = Math.max(0, stat(state, world, 'unit.damage', ability.damage, subject));
  k.dash = { ticksLeft: steps, dx: (k.faceX * ability.distance) / steps, dy: (k.faceY * ability.distance) / steps, damage, hit: [] };
  k.abilityCooldown = Math.max(steps, ticks(stat(state, world, 'king.abilityCooldownSec', ability.cooldownSec)));
  // One step longer than the rush: the blows of its last step still find him untouchable.
  u.effects.push({ kind: 'rush', ticksLeft: steps + 1 });
  emit(state, { type: 'abilityUsed', unitId: u.id, ability: ability.kind, dirX: k.faceX, dirY: k.faceY });
  return null;
}

/** Moves the king for one step: along his rush while it lasts, otherwise where the player holds. */
export function moveKing(state: GameState, world: World, frame: Frame): void {
  const k = state.king;
  const u = kingOf(state);
  if (!u) return;
  if (k.dash) {
    nudge(world, frame, u, k.dash.dx, k.dash.dy);
    return;
  }
  const len = Math.hypot(k.moveX, k.moveY);
  if (len === 0) return;
  nudge(world, frame, u, (k.moveX * u.speed) / TICKS_PER_SECOND, (k.moveY * u.speed) / TICKS_PER_SECOND);
  k.faceX = k.moveX / len;
  k.faceY = k.moveY / len;
}

/** The king's blows of this step: the hits of his rush, or a swing of his weapon at the nearest enemy. */
export function kingStrikes(state: GameState, world: World): void {
  const k = state.king;
  const king = world.content.king;
  const u = kingOf(state);
  if (!king || !u || u.hp <= 0) return;
  if (u.cooldown > 0) u.cooldown -= 1;
  if (k.abilityCooldown > 0) k.abilityCooldown -= 1;
  const enemies = state.units.filter((e) => e.side === 'enemy' && e.hp > 0);

  if (k.dash) {
    u.attacking = false;
    const ability = kingAbility(state, world, king);
    const dash = k.dash;
    for (const e of enemies) {
      if (dash.hit.includes(e.id) || gapTo(world, u, e) > ability.width) continue;
      dash.hit.push(e.id);
      // Thrown straight away from the king; one standing on the very same spot, along the rush.
      const d = dist(u, e);
      const ax = d > 0 ? (e.x - u.x) / d : k.faceX, ay = d > 0 ? (e.y - u.y) / d : k.faceY;
      const steps = Math.max(1, ticks(ability.knockbackSec));
      e.effects = e.effects.filter((f) => f.kind !== 'knockback');
      e.effects.push({ kind: 'knockback', ticksLeft: steps, dx: (ax * ability.knockback) / steps, dy: (ay * ability.knockback) / steps });
      damageUnit(state, world, e.id, dash.damage, ability.damageType, { unitId: u.id, via: 'ability' });
    }
    dash.ticksLeft -= 1;
    if (dash.ticksLeft <= 0) k.dash = null;
    return;
  }

  const weapon = kingWeapon(state, world, king);
  const nearest = nearestEnemies(state, world, u, { range: weapon.range }).at(0);
  u.attacking = nearest !== undefined;
  if (!nearest || u.cooldown > 0) return;
  const d = dist(u, nearest);
  if (d > 0) { k.faceX = (nearest.x - u.x) / d; k.faceY = (nearest.y - u.y) / d; }
  // Everyone within reach inside the swing; a weapon without a swing hits the nearest alone.
  const half = weapon.arcDeg === undefined ? -1 : Math.cos((weapon.arcDeg / 2) * (Math.PI / 180));
  const targets = enemies.filter((e) => {
    if (e === nearest) return true;
    if (weapon.arcDeg === undefined || gapTo(world, u, e) > weapon.range) return false;
    const de = dist(u, e);
    return de === 0 || ((e.x - u.x) * k.faceX + (e.y - u.y) * k.faceY) / de >= half;
  });
  emit(state, { type: 'unitStruck', unitId: u.id, targetIds: targets.map((e) => e.id) });
  for (const e of targets) damageUnit(state, world, e.id, u.damage, weapon.damageType, { unitId: u.id, via: 'attack' });
  u.cooldown = ticks(weapon.intervalSec);
}

/** Notices that the king has fallen, and brings him back when his time away is over. */
export function kingFate(state: GameState, world: World): void {
  const k = state.king;
  if (k.onField) {
    if (unitById(state, KING_ID)) return;
    k.onField = false;
    k.dash = null;
    k.respawnTicks = kingRespawnTicks(state, world);
    emit(state, { type: 'kingFell', source: k.felledBy ?? { via: 'effect' } });
    k.felledBy = null;
    return;
  }
  if (k.respawnTicks === null) return;
  k.respawnTicks -= 1;
  if (k.respawnTicks > 0) return;
  restoreKing(state, world);
  emit(state, { type: 'kingReturned' });
}
```

`src/sim/rules.ts` целиком (добавлено `squadOf`):

```ts
/**
 * Every question whose answer a perk, a mutation or a building variant may change is asked here and
 * nowhere else. Each answer starts from the game data and then goes through the modifiers.
 */
import type { BuildingAttackDef, BuildingKind, Level, UnitAttackDef, UnitDef, VariantDef } from './defs';
import { variantOf } from './buildings';
import { activeMods, type ActiveMod } from './mods/active';
import { flag, recordIn } from './mods/flags';
import { stat, statIn } from './mods/stats';
import type { BuildingState, GameState, UnitState } from './state';
import { TICKS_PER_SECOND } from './time';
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

/**
 * The shot a building makes, or null for one that does not shoot. The variant's own shot grows with
 * the building's level; one that a modifier puts in its place is taken as written. Whoever asks about
 * many buildings on one step passes the list of modifiers in force.
 */
export function buildingAttack(
  state: GameState, world: World, b: BuildingState, mods: readonly ActiveMod[] = activeMods(state, world),
): BuildingAttackDef | null {
  const own = variantOf(world, b)?.attack;
  const grown = own ? { ...own, damage: own.damage * world.content.combat.shotDamageByLevel[b.level - 1] } : null;
  const attack = recordIn(mods, 'building.attack', grown, b);
  if (!attack) return null;
  return { ...attack, damage: Math.max(0, statIn(mods, 'building.damage', attack.damage, b)) };
}

/**
 * Health, speed and damage of a unit of this kind as it enters the field. `attack` is given when a
 * modifier may have put another weapon in place of the unit's own.
 */
export function unitStats(
  state: GameState, world: World, def: UnitDef, attack: UnitAttackDef = def.attack,
): { maxHp: number; speed: number; damage: number } {
  const subject = { unit: def.id, side: def.side };
  return {
    maxHp: Math.max(1, Math.round(stat(state, world, 'unit.maxHp', def.hp, subject))),
    speed: Math.max(0, stat(state, world, 'unit.speed', def.speed, subject)),
    damage: Math.max(0, stat(state, world, 'unit.damage', attack.damage, subject)),
  };
}

/**
 * The damage of one blow or shot of a unit at a target: the unit's damage, times what its weapon
 * has against units of the target's sort. What depends on where the two stand comes here as well.
 */
export function blowDamage(_state: GameState, world: World, attacker: UnitState, attack: UnitAttackDef, target: UnitState): number {
  const strong = attack.bonus !== undefined && world.content.units[target.kind].traits?.includes(attack.bonus.trait);
  return attacker.damage * (strong ? attack.bonus!.mul : 1);
}

/** The squad a barracks keeps: who its soldiers are, how many, and their numbers at its level. Null for a building without one. */
export function squadOf(
  state: GameState, world: World, b: BuildingState,
): { unit: UnitDef; size: number; maxHp: number; speed: number; damage: number } | null {
  const squad = variantOf(world, b)?.squad;
  if (!squad) return null;
  const unit = world.content.units[squad.unit];
  const mul = world.content.combat.squadLevelMul[b.level - 1];
  const stats = unitStats(state, world, { ...unit, hp: unit.hp * mul }, { ...unit.attack, damage: unit.attack.damage * mul });
  return { unit, size: squad.size + b.level - 1, ...stats };
}

/** Steps a fallen king is away, or null when he does not return before the morning. */
export function kingRespawnTicks(state: GameState, world: World): number | null {
  const king = world.content.king;
  if (!king || flag(state, world, 'kingStaysFallen')) return null;
  return Math.max(1, Math.round(stat(state, world, 'king.respawnSec', king.respawnSec) * TICKS_PER_SECOND));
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

`src/sim/squads.ts`:

```ts
/**
 * Squads: the soldiers a barracks keeps. A squad has a post on the field; its soldiers stand around
 * the post, one to a slot, and are back in full number and health every morning.
 */
import { CASTLE_SPOT, type Vec } from './defs';
import { buildingAt, buildingsInOrder, variantOf } from './buildings';
import { project } from './geometry';
import { cellIndex } from './grid';
import { squadOf } from './rules';
import type { GameState, UnitState } from './state';
import { unitById } from './units';
import { cellsOf, centreOf, footprintOf, type World } from './world';

/** Where the soldiers of a squad stand around its post, slot by slot, in units of the spacing between them. */
const SLOTS: readonly Vec[] = [
  { x: -0.5, y: -0.5 }, { x: 0.5, y: -0.5 }, { x: -0.5, y: 0.5 }, { x: 0.5, y: 0.5 },
  { x: -1.5, y: 0 }, { x: 1.5, y: 0 }, { x: 0, y: -1.5 }, { x: 0, y: 1.5 },
];
/** The most soldiers a squad may ever have. */
export const SQUAD_SLOTS = SLOTS.length;

/**
 * The id of the soldier in a slot of a barracks' squad. Soldiers have negative ids, the same through
 * the whole battle: the king is 0 and the enemies are numbered from 1 every night. Ids below those of
 * the land's last spot are free for soldiers that belong to no barracks.
 */
export function soldierId(world: World, spotId: string, slot: number): number {
  const index = world.land.spots.findIndex((s) => s.id === spotId);
  if (index < 0 || !(slot >= 0 && slot < SQUAD_SLOTS)) throw new Error(`no soldier ${slot} at ${spotId}`);
  return -(1 + index * SQUAD_SLOTS + slot);
}

const openGround = new WeakMap<World, Uint8Array>();

/** The cells of a land where a soldier may be told to stand: no rock or water, and nothing may ever be built there. */
function open(world: World): Uint8Array {
  let cells = openGround.get(world);
  if (!cells) {
    const { grid, land } = world;
    cells = Uint8Array.from(grid.blocked, (v) => (v ? 0 : 1));
    for (const id of [...land.spots.map((s) => s.id), CASTLE_SPOT]) {
      for (const c of cellsOf(footprintOf(world, id)!)) cells[cellIndex(grid, c.x, c.y)] = 0;
    }
    openGround.set(world, cells);
  }
  return cells;
}

function isOpen(world: World, x: number, y: number): boolean {
  const { w, h } = world.grid;
  const cx = Math.floor(x), cy = Math.floor(y);
  return cx >= 0 && cy >= 0 && cx < w && cy < h && open(world)[cy * w + cx] === 1;
}

/**
 * Where a squad stands until told otherwise: an open cell beside its barracks. Soldiers with blades
 * take the one nearest to a lane, to meet the enemy; soldiers who shoot take the one furthest from
 * every lane, to shoot from behind their barracks.
 */
export function defaultPost(state: GameState, world: World, spotId: string): Vec {
  const r = footprintOf(world, spotId)!;
  const b = buildingAt(state, spotId);
  const squad = b ? variantOf(world, b)?.squad : undefined;
  const shooters = squad !== undefined && world.content.units[squad.unit].attack.projectileSpeed !== undefined;
  let best = centreOf(r), bestScore = Infinity;
  for (let y = r.y - 1; y <= r.y + r.h; y += 1) {
    for (let x = r.x - 1; x <= r.x + r.w; x += 1) {
      if (!isOpen(world, x, y)) continue;
      const p = { x: x + 0.5, y: y + 0.5 };
      let d = Infinity;
      for (const lane of world.lanes.values()) d = Math.min(d, project(lane.track, p).distance);
      // Nearer is better for blades, further for shooters.
      const score = shooters ? -d : d;
      if (score < bestScore) { best = p; bestScore = score; }
    }
  }
  return best;
}

/**
 * Where the soldier of a slot stands. The places around the post are taken in their order, leaving
 * out those that are not open ground: a soldier is never told to stand where a wall may rise. With
 * fewer places than soldiers some share one, and with none everybody stands on the post.
 */
export function slotPoint(world: World, post: Vec, slot: number): Vec {
  const { squadSpacing } = world.content.combat;
  const places: Vec[] = [];
  for (const at of SLOTS) {
    const p = { x: post.x + at.x * squadSpacing, y: post.y + at.y * squadSpacing };
    if (isOpen(world, p.x, p.y)) places.push(p);
  }
  return places.length === 0 ? post : places[slot % places.length];
}

/** Puts the soldier of a slot on the field, at its place by the post, with nothing yet of its numbers. */
function enlist(state: GameState, world: World, spotId: string, slot: number, kind: string): UnitState {
  const at = slotPoint(world, state.squads[spotId].post, slot);
  const u: UnitState = {
    id: soldierId(world, spotId, slot), kind, side: 'ally', x: at.x, y: at.y, hp: 0, maxHp: 0, speed: 0, damage: 0,
    cooldown: 0, attacking: false, effects: [], enemy: null, soldier: { squad: spotId, slot, targetUnit: null },
  };
  state.units.push(u);
  return u;
}

/**
 * Brings every squad to full number and health, with the numbers its barracks gives it now. A soldier
 * still on the field stays where it is; one that is missing appears at its place by the post. A squad
 * whose barracks lies in ruins is off the field. Soldiers that belong to no barracks are left alone.
 */
export function muster(state: GameState, world: World): void {
  const present = new Set<number>();
  for (const b of buildingsInOrder(state, world)) {
    const squad = b.ruined ? null : squadOf(state, world, b);
    if (!squad) continue;
    state.squads[b.spotId] ??= { post: defaultPost(state, world, b.spotId) };
    for (let slot = 0; slot < Math.min(squad.size, SQUAD_SLOTS); slot += 1) {
      const id = soldierId(world, b.spotId, slot);
      present.add(id);
      const u = unitById(state, id) ?? enlist(state, world, b.spotId, slot, squad.unit.id);
      u.maxHp = squad.maxHp;
      u.hp = squad.maxHp;
      u.speed = squad.speed;
      u.damage = squad.damage;
      u.cooldown = 0;
      u.attacking = false;
      u.effects = [];
      u.soldier!.targetUnit = null;
    }
  }
  // Soldiers stand in the list of units in the order of their ids, whenever each of them came to the
  // field: a loaded battle then lists them exactly as the saved one did.
  const ofBarracks = (u: UnitState): boolean => u.soldier !== null && world.spots.has(u.soldier.squad);
  const soldiers = state.units.filter((u) => ofBarracks(u) && present.has(u.id)).sort((a, b) => b.id - a.id);
  let next = 0;
  state.units = state.units.filter((u) => !ofBarracks(u) || present.has(u.id)).map((u) => (ofBarracks(u) ? soldiers[next++] : u));
}

/** The soldiers of a squad on the field, by slot. */
export function soldiersOf(state: GameState, spotId: string): UnitState[] {
  return state.units.filter((u) => u.soldier?.squad === spotId).sort((a, b) => a.soldier!.slot - b.soldier!.slot);
}
```

`src/sim/game.ts` целиком (новый бой — без отрядов):

```ts
import { CASTLE_SPOT } from './defs';
import { newKingState, placeKing } from './king';
import { inContentOrder, initialModState, loadoutProblem } from './mods/own';
import { nightSeed } from './rng';
import { dayLimit, refillHp, startGold } from './rules';
import type { BuildingState, GameState, Loadout } from './state';
import type { World } from './world';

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
    tick: 0,
    units: [],
    nextUnitId: 1,
    spawns: [],
    squads: {},
    projectiles: [],
    nextProjectileId: 1,
    reload: {},
    king: newKingState(),
    events: [],
  };
  // Everything a modifier may change is filled in once the loadout is in place.
  state.gold = startGold(state, world);
  refillHp(state, world, [castle]);
  state.dayTicksLeft = dayLimit(state, world);
  placeKing(state, world);
  return state;
}
```

`src/sim/save.ts` целиком (загруженный бой собирает отряды у казарм):

```ts
import { CASTLE_SPOT, type BuildingKind, type Content, type Level } from './defs';
import { buildingsInOrder } from './buildings';
import { inContentOrder, isValidModState, loadoutProblem } from './mods/own';
import type { Json } from './mods/types';
import { newKingState, placeKing } from './king';
import { nightSeed } from './rng';
import { allowedVariants, dayLimit, refillHp, staysRuined } from './rules';
import { muster } from './squads';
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
    tick: 0,
    units: [],
    nextUnitId: 1,
    spawns: [],
    squads: {},
    projectiles: [],
    nextProjectileId: 1,
    reload: {},
    king: newKingState(),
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
  placeKing(state, world);
  muster(state, world);
  return state;
}
```

`src/sim/commands.ts` целиком (после постройки, улучшения и починки — сбор):

```ts
import { CASTLE_SPOT, type Level } from './defs';
import { buildingAt } from './buildings';
import { setKingMove, useAbility } from './king';
import { startNight } from './night';
import { allowedVariants, price, refillHp, repairCost } from './rules';
import { muster } from './squads';
import { emit, type GameState } from './state';
import type { World } from './world';

export type Command =
  | { type: 'build'; spotId: string; variantId: string }
  /** `variantId` is given only for the castle's upgrade to level 2, which is when it picks its variant. */
  | { type: 'upgrade'; spotId: string; variantId?: string }
  | { type: 'repair'; spotId: string }
  | { type: 'startNight' }
  /** The direction the player holds for the king, no longer than 1; (0, 0) stops him. By day and by night. */
  | { type: 'move'; x: number; y: number }
  /** The king's ability. Only by night. */
  | { type: 'ability' };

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
  | 'no-gold'
  | 'bad-direction'
  | 'king-down'
  | 'not-ready';

export type CommandResult = { ok: true } | { ok: false; reason: Reject };

const no = (reason: Reject): CommandResult => ({ ok: false, reason });
const yes: CommandResult = { ok: true };
const result = (reject: Reject | null): CommandResult => (reject === null ? yes : no(reject));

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
    case 'move':
      return result(setKingMove(state, cmd.x, cmd.y));
    case 'ability':
      return result(useAbility(state, world));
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
  // A barracks comes with its squad.
  muster(state, world);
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
  // A barracks of a higher level keeps more and stronger soldiers; other upgrades may change their numbers too.
  muster(state, world);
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
  muster(state, world);
  emit(state, { type: 'repaired', spotId });
  return yes;
}
```

`src/sim/night.ts` целиком (сбор в начале ночи и утром):

```ts
import { CASTLE_SPOT } from './defs';
import { buildingsInOrder, variantOf } from './buildings';
import { frameOf } from './frame';
import { restoreKing } from './king';
import { freeAllies } from './movement';
import { nightSeed } from './rng';
import { dayLimit, incomeOf, maxHp, nextGrowth, refillHp, staysRuined } from './rules';
import { muster } from './squads';
import { emit, type GameState } from './state';
import { nightSchedule, spawnsOf } from './waves';
import type { World } from './world';

/** Turns the day into the night. The generator restarts, so the same night always plays the same way. */
export function startNight(state: GameState, world: World): void {
  if (state.phase !== 'day') throw new Error(`startNight called during ${state.phase}`);
  // Modifiers that change the schedule draw from the night's own generator. A faulty schedule is
  // refused here, and the battle is left as it was.
  const dayRng = state.rng;
  state.rng = nightSeed(state.seed, state.day);
  try {
    state.spawns = spawnsOf(world, nightSchedule(state, world));
  } catch (fault) {
    state.rng = dayRng;
    throw fault;
  }
  state.phase = 'night';
  state.dayTicksLeft = null;
  state.tick = 0;
  restoreKing(state, world);
  muster(state, world);
  // Whatever was built since the last step may stand where one of the player's units does.
  freeAllies(state, world, frameOf(state, world));
  emit(state, { type: 'nightStarted', day: state.day });
}

/**
 * Closes the current night: defeat if the castle fell, otherwise the night's score, then either
 * victory (after the last night) or the morning.
 */
export function endNight(state: GameState, world: World): void {
  if (state.phase !== 'night') throw new Error(`endNight called during ${state.phase}`);
  state.timers = [];
  // The enemies leave the field, and the shots in the air with them; the player's units stay on it by day.
  state.units = state.units.filter((u) => u.side !== 'enemy');
  state.spawns = [];
  state.nextUnitId = 1;
  state.projectiles = [];
  state.nextProjectileId = 1;
  state.reload = {};
  state.tick = 0;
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
  restoreKing(state, world);
  // The fallen soldiers are back; those still on the field walk to their posts by themselves.
  muster(state, world);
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

`src/sim/index.ts` целиком (добавился `./squads`):

```ts
export * from './buildings';
export * from './commands';
export * from './damage';
export * from './defs';
export * from './effects';
export * from './enemies';
export * from './fields';
export * from './frame';
export * from './game';
export * from './geometry';
export * from './grid';
export * from './king';
export * from './lanes';
export * from './log';
export * from './mods';
export * from './movement';
export * from './night';
export * from './projectiles';
export * from './rng';
export * from './rules';
export * from './squads';
export * from './save';
export * from './state';
export * from './step';
export * from './time';
export * from './towers';
export * from './units';
export * from './waves';
export * from './world';
```

- [ ] **Step 5: Привести тесты прежних планов**

`tests/combat/helpers.ts` целиком (в мире этих тестов у казарм нет отрядов):

```ts
import { expect } from 'vitest';
import { CONTENT } from '../../src/content';
import {
  CASTLE_SPOT, applyCommand, createGame, createWorld, drainEvents, step,
  type BuildingDef, type Command, type Content, type GameEvent, type GameState, type World,
} from '../../src/sim';

const bare = (def: BuildingDef): BuildingDef => ({ ...def, variants: def.variants.map(({ attack: _a, squad: _s, ...variant }) => variant) });
const { tower, archers, infantry } = CONTENT.buildings;
const unarmed = { ...CONTENT.buildings, tower: bare(tower), archers: bare(archers), infantry: bare(infantry) };

/** The real game without the king, with towers that do not shoot and barracks without soldiers: these tests watch the enemies alone. */
export const QUIET: Content = { ...CONTENT, king: null, buildings: unarmed };

export const WORLD = createWorld(QUIET, 'greenford');

/** A battle on the first land, on the given day, with plenty of gold and a castle of the given level. */
export function battle(day = 1, castleLevel: 1 | 2 | 3 = 1, world: World = WORLD, seed = 42): GameState {
  const s = createGame(world, { seed });
  s.gold = 999;
  if (castleLevel >= 2) order(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'court' }, world);
  if (castleLevel >= 3) order(s, { type: 'upgrade', spotId: CASTLE_SPOT }, world);
  s.day = day;
  s.events = [];
  return s;
}

export function order(state: GameState, cmd: Command, world: World = WORLD): void {
  expect(applyCommand(state, world, cmd)).toEqual({ ok: true });
}

/** Builds on the listed spots, each as "spot:variant". */
export function build(state: GameState, ...spots: string[]): void {
  for (const entry of spots) {
    const [spotId, variantId] = entry.split(':');
    order(state, { type: 'build', spotId, variantId });
  }
}

/** Steps for the given number of seconds, or until the night is over. Returns the events of that time. */
export function run(state: GameState, seconds: number, world: World = WORLD): GameEvent[] {
  const events: GameEvent[] = [];
  for (let i = 0; i < Math.round(seconds * 30) && state.phase === 'night'; i += 1) {
    step(state, world);
    events.push(...drainEvents(state));
  }
  return events;
}

/** Starts the night with only the given groups coming, whatever the land's schedule says. */
export function nightWith(state: GameState, groups: [gateId: string, enemy: string, count: number][], world: World = WORLD): void {
  order(state, { type: 'startNight' }, world);
  state.spawns = groups.flatMap(([gateId, enemy, count]) =>
    Array.from({ length: count }, (_, i) => ({ atTick: 1 + i * 12, gateId, enemy })));
  state.spawns.sort((a, b) => a.atTick - b.atTick);
  state.events = [];
}

export const hp = (state: GameState, spotId: string): number => state.buildings[spotId].hp;

/** The game of these tests with other modifiers. */
export const withMods = (mods: Content['mods']): Content => ({ ...QUIET, mods });
```

В `tests/king/king.test.ts` в тесте `stands at the starting point of the land when a battle begins, with the numbers of the design` ожидаемый юнит получает новое поле:

```ts
      cooldown: 0, attacking: false, effects: [], enemy: null, soldier: null,
```

- [ ] **Step 6: Запустить весь набор и проверку типов**

Run: `npm test && npm run typecheck`
Expected: PASS, 34 файла, 415 тестов (16 новых).

- [ ] **Step 7: Commit**

```bash
git add src tests
git commit -m "feat(sim): squads of the barracks in data and on the field; the morning brings them back"
```

---

### Task 2: Бойцы ходят к своим местам

**Files:**
- Create: `src/sim/soldiers.ts`
- Modify: `src/sim/frame.ts`, `src/sim/movement.ts`, `src/sim/step.ts`, `src/sim/index.ts`
- Test: `tests/squads/walk.test.ts`

**Interfaces:**
- Consumes: `slotPoint`, `SquadState`, `SoldierMind` (задача 1); `downhill`, `distanceField`, `walk`, `separate`, `Wish` (план 3); `Frame.solidAlly` (план 4).
- Produces (в `frame.ts`): `Frame.costAlly: Float32Array` — цена шага для своих (1 или `Infinity`); `Frame.allyFields`; `fieldToCellAlly(world, frame, cell): Float64Array`.
- Produces (из `soldiers.ts`): `soldierWish(state, world, frame, u): Wish` — куда боец хочет шагнуть: к своему месту, если он не на нём. (В задаче 3 у неё появится параметр `enemies`.)
- Меняется `separate`: пара своих расталкивается с силой `allyPush`; в паре «король и боец» сдвигается только боец.
- Меняется `step`: днём бойцы идут к местам и все расталкиваются; ночью желание бойца — `soldierWish`, врага — `decide`.

- [ ] **Step 1: Написать падающий тест**

`tests/squads/walk.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { at, battle, build, king, order, put, run, squad } from './helpers';

describe('soldiers off their places', () => {
  it('walk back by day, at their own pace, and stand still once there', () => {
    const s = battle();
    build(s, ['BI1:spearmen']);
    const [a] = squad(s, 'BI1');
    a.x = 4.15; a.y = 4.15;                               // 4 cells north
    run(s, 1);
    expect(a.y).toBeCloseTo(4.15 + 2.1, 1);
    run(s, 2);
    expect(at(a)).toEqual([4.15, 8.15]);
    const before = squad(s, 'BI1').map(at);
    run(s, 1);
    expect(squad(s, 'BI1').map(at)).toEqual(before);
  });

  it('go through their own wall and round a building in the way', () => {
    const s = battle();
    build(s, ['BI1:spearmen', 'W1:wall', 'T3:arrowtower']);
    const [a, b] = squad(s, 'BI1');
    a.x = 9.5; a.y = 7.5;                                 // in the yard, behind the wall
    b.x = 3.5; b.y = 10.5;                                // south of the tower on T3: the tower is in the way
    run(s, 5);
    expect(at(a)).toEqual([4.15, 8.15]);
    expect(at(b)).toEqual([4.85, 8.15]);
  });

  it('make room for the king who walks through them, and close up again', () => {
    const s = battle();
    build(s, ['BI1:spearmen']);
    put(s, 4.5, 7.2);
    order(s, { type: 'move', x: 0, y: 1 });
    run(s, 0.6);
    order(s, { type: 'move', x: 0, y: 0 });
    expect(king(s).y).toBeGreaterThan(8.5);
    put(s, 13, 9.5);
    run(s, 2);
    expect(squad(s, 'BI1').map(at)).toEqual([[4.15, 8.15], [4.85, 8.15], [4.15, 8.85], [4.85, 8.85]]);
  });
});
```

- [ ] **Step 2: Запустить и убедиться, что падает**

Run: `npx vitest run tests/squads/walk.test.ts`
Expected: FAIL: бойцы стоят там, куда их поставили; король упирается в строй.

- [ ] **Step 3: Реализовать**

`src/sim/frame.ts` целиком (карта цен и поля расстояний для своих):

```ts
/**
 * What the units need to know about the ground, worked out from the set of standing buildings and
 * kept until that set changes. It is a pure function of the land and of that set, so keeping it
 * changes nothing about how a night plays out, and battles that share a world may share it.
 */
import { buildingsInOrder, isStanding } from './buildings';
import { distanceField } from './fields';
import { cellIndex } from './grid';
import type { GameState } from './state';
import { cellsOf, footprintOf, type World } from './world';

export interface Frame {
  /** 1 where an enemy cannot stand: terrain and standing buildings, walls included. */
  solid: Uint8Array;
  /** 1 where the player's units cannot stand: the same, except that they walk through their own walls. */
  solidAlly: Uint8Array;
  /** What it costs one of the player's units to plan a step into each cell: 1, or Infinity where it cannot go. */
  costAlly: Float32Array;
  /** What it costs an enemy to plan a step into each cell: Infinity where it cannot go, extra through a standing wall. */
  cost: Float32Array;
  /** Standing walls by cell. */
  wallAt: Map<number, string>;
  /** Distances for walking up to a building, by spot id, and to a cell, by its index; worked out on first use. */
  spotFields: Map<string, Float64Array>;
  cellFields: Map<number, Float64Array>;
  /** The same for the player's units walking to a cell. */
  allyFields: Map<number, Float64Array>;
}

/** The last frame built for each world, with the set of standing buildings it was built for. */
const kept = new WeakMap<World, { key: string; frame: Frame }>();

export function frameOf(state: GameState, world: World): Frame {
  const standing = buildingsInOrder(state, world).filter(isStanding);
  const key = standing.map((b) => b.spotId).join(',');
  const last = kept.get(world);
  if (last && last.key === key) return last.frame;

  const { grid } = world;
  const solid = Uint8Array.from(grid.blocked);
  const solidAlly = Uint8Array.from(grid.blocked);
  const cost = new Float32Array(grid.w * grid.h);
  for (let i = 0; i < cost.length; i += 1) cost[i] = grid.blocked[i] ? Infinity : 1;
  const wallAt = new Map<number, string>();
  for (const b of standing) {
    for (const c of cellsOf(footprintOf(world, b.spotId)!)) {
      const i = cellIndex(grid, c.x, c.y);
      solid[i] = 1;
      if (b.kind === 'wall') {
        cost[i] = 1 + world.content.combat.wallPathCost;
        wallAt.set(i, b.spotId);
      } else {
        cost[i] = Infinity;
        solidAlly[i] = 1;
      }
    }
  }
  const costAlly = Float32Array.from(solidAlly, (v) => (v ? Infinity : 1));
  const frame: Frame = { solid, solidAlly, costAlly, cost, wallAt, spotFields: new Map(), cellFields: new Map(), allyFields: new Map() };
  kept.set(world, { key, frame });
  return frame;
}

/** Throws the kept frame away; the next `frameOf` builds it again. Nothing in a battle may depend on this. */
export function forgetFrame(world: World): void {
  kept.delete(world);
}

/** Distances for walking up to a building (or the castle). */
export function fieldToSpot(world: World, frame: Frame, spotId: string): Float64Array {
  let field = frame.spotFields.get(spotId);
  if (!field) {
    const goals = cellsOf(footprintOf(world, spotId)!).map((c) => cellIndex(world.grid, c.x, c.y));
    field = distanceField(world.grid.w, world.grid.h, frame.cost, goals);
    frame.spotFields.set(spotId, field);
  }
  return field;
}

/** Distances for walking to a cell. */
export function fieldToCell(world: World, frame: Frame, cell: number): Float64Array {
  let field = frame.cellFields.get(cell);
  if (!field) {
    field = distanceField(world.grid.w, world.grid.h, frame.cost, [cell]);
    frame.cellFields.set(cell, field);
  }
  return field;
}

/** Distances for one of the player's units walking to a cell: through its own walls, round everything else. */
export function fieldToCellAlly(world: World, frame: Frame, cell: number): Float64Array {
  let field = frame.allyFields.get(cell);
  if (!field) {
    field = distanceField(world.grid.w, world.grid.h, frame.costAlly, [cell]);
    frame.allyFields.set(cell, field);
  }
  return field;
}
```

`src/sim/movement.ts` целиком (свои расталкивают своих слабо):

```ts
import type { Side } from './defs';
import type { Frame } from './frame';
import { KING_ID, type GameState, type UnitState } from './state';
import { TICKS_PER_SECOND } from './time';
import { isRushing } from './units';
import type { World } from './world';
import type { Wish } from './enemies';

/** Whether a unit of this side may stand at the point. */
function free(world: World, frame: Frame, side: Side, x: number, y: number): boolean {
  const cx = Math.floor(x), cy = Math.floor(y);
  if (cx < 0 || cy < 0 || cx >= world.grid.w || cy >= world.grid.h) return false;
  return (side === 'ally' ? frame.solidAlly : frame.solid)[cy * world.grid.w + cx] === 0;
}

/** Whether a straight move to another cell is open; a move across a corner needs both cells beside it open. */
function open(world: World, frame: Frame, side: Side, x0: number, y0: number, x1: number, y1: number): boolean {
  if (!free(world, frame, side, x1, y1)) return false;
  if (Math.floor(x0) === Math.floor(x1) || Math.floor(y0) === Math.floor(y1)) return true;
  return free(world, frame, side, x1, y0) && free(world, frame, side, x0, y1);
}

/** Moves a unit by (dx, dy) as far as the ground allows: the whole way, or along one axis, or not at all. */
export function nudge(world: World, frame: Frame, u: UnitState, dx: number, dy: number): void {
  if (open(world, frame, u.side, u.x, u.y, u.x + dx, u.y + dy)) { u.x += dx; u.y += dy; }
  else if (dx !== 0 && free(world, frame, u.side, u.x + dx, u.y)) u.x += dx;
  else if (dy !== 0 && free(world, frame, u.side, u.x, u.y + dy)) u.y += dy;
}

/**
 * Moves each of the player's units that stands where it cannot — a building has just gone up under
 * it — to the middle of the nearest free cell.
 */
export function freeAllies(state: GameState, world: World, frame: Frame): void {
  const { w } = world.grid;
  for (const u of state.units) {
    if (u.side !== 'ally' || free(world, frame, 'ally', u.x, u.y)) continue;
    let best = -1, bestD = Infinity;
    for (let i = 0; i < frame.solidAlly.length; i += 1) {
      if (frame.solidAlly[i]) continue;
      const dx = (i % w) + 0.5 - u.x, dy = Math.floor(i / w) + 0.5 - u.y;
      const d = dx * dx + dy * dy;
      if (d < bestD) { best = i; bestD = d; }
    }
    if (best >= 0) { u.x = (best % w) + 0.5; u.y = Math.floor(best / w) + 0.5; }
  }
}

/** Walks every unit toward where it wants to be, at its own speed. */
export function walk(world: World, frame: Frame, units: readonly UnitState[], wishes: readonly Wish[]): void {
  units.forEach((u, i) => {
    const wish = wishes[i];
    if (!wish) return;
    const dx = wish.x - u.x, dy = wish.y - u.y;
    const d = Math.hypot(dx, dy);
    if (d === 0) return;
    const step = Math.min(u.speed / TICKS_PER_SECOND, d);
    nudge(world, frame, u, (dx / d) * step, (dy / d) * step);
  });
}

/**
 * Pushes overlapping units apart as circles, each by half of the overlap. Nobody is pushed into a wall
 * or a rock. A unit in a rush neither pushes nor is pushed: it goes through. The player's own units
 * push each other only lightly.
 */
export function separate(state: GameState, world: World, frame: Frame): void {
  const units = state.units;
  const radius = units.map((u) => world.content.units[u.kind].radius);
  const { allyPush } = world.content.combat;
  for (let i = 0; i < units.length; i += 1) {
    if (isRushing(units[i])) continue;
    for (let j = i + 1; j < units.length; j += 1) {
      const a = units[i], b = units[j];
      if (isRushing(b)) continue;
      const dx = b.x - a.x, dy = b.y - a.y;
      const reach = radius[i] + radius[j];
      if (Math.abs(dx) >= reach || Math.abs(dy) >= reach) continue;
      const d = Math.hypot(dx, dy);
      if (d >= reach) continue;
      // Two units on the very same spot are pushed apart sideways, the older one to the left.
      const nx = d === 0 ? 1 : dx / d, ny = d === 0 ? 0 : dy / d;
      // The player's own units give way to each other: one walks through the others, and they close up
      // again. And it is the soldiers who give way to the king, never he to them.
      const own = a.side === 'ally' && b.side === 'ally';
      const push = ((reach - d) / 2) * (own ? allyPush : 1);
      if (!(own && a.id === KING_ID)) nudge(world, frame, a, -nx * push, -ny * push);
      if (!(own && b.id === KING_ID)) nudge(world, frame, b, nx * push, ny * push);
    }
  }
}
```

`src/sim/soldiers.ts`:

```ts
/**
 * What each soldier does on a step. A squad holds its post: a soldier that is off its place walks back to it.
 */
import type { Vec } from './defs';
import { downhill } from './fields';
import { fieldToCellAlly, type Frame } from './frame';
import { dist } from './geometry';
import { cellIndex } from './grid';
import { slotPoint } from './squads';
import type { GameState, UnitState } from './state';
import type { World } from './world';
import type { Wish } from './enemies';

/** A soldier this close to its place stands still. */
const AT_PLACE = 1e-6;

/** One step of the shortest way to a point for one of the player's units: through its own walls, round everything else. */
function toward(world: World, frame: Frame, u: UnitState, p: Vec): Vec {
  const { grid } = world;
  const cell = cellIndex(grid, Math.floor(u.x), Math.floor(u.y));
  const goal = cellIndex(grid, Math.floor(p.x), Math.floor(p.y));
  if (cell === goal) return p;
  const next = downhill(grid.w, grid.h, frame.costAlly, fieldToCellAlly(world, frame, goal), cell);
  if (next === -1 || next === goal) return p;
  return { x: (next % grid.w) + 0.5, y: Math.floor(next / grid.w) + 0.5 };
}

/** Where one soldier wants to move on this step: to its place by the post, unless it is there. */
export function soldierWish(state: GameState, world: World, frame: Frame, u: UnitState): Wish {
  const m = u.soldier;
  if (!m || u.hp <= 0) return null;
  const place = slotPoint(world, state.squads[m.squad].post, m.slot);
  return dist(u, place) > AT_PLACE ? toward(world, frame, u, place) : null;
}
```

`src/sim/step.ts` целиком (бойцы ходят днём и ночью):

```ts
import { CASTLE_SPOT } from './defs';
import { applyEffects } from './effects';
import { decide, noteProgress, strike } from './enemies';
import { frameOf } from './frame';
import { kingFate, kingStrikes, moveKing } from './king';
import { tickTimers } from './mods/timers';
import { freeAllies, separate, walk } from './movement';
import { endNight, tickDay } from './night';
import { fly } from './projectiles';
import { soldierWish } from './soldiers';
import type { GameState } from './state';
import { shoot } from './towers';
import { removeDead, spawnEnemy } from './units';
import type { World } from './world';

/**
 * Advances the game by one step of 1/30 s. By day the king and the soldiers walk and a limited day counts down. By
 * night the systems run in a fixed order: timers, arrivals, choice of targets, movement, strikes,
 * shots, the fallen, the king's fall and return, and the check for the end of the night.
 */
export function step(state: GameState, world: World): void {
  if (state.phase === 'day') {
    state.tick += 1;
    const frame = frameOf(state, world);
    freeAllies(state, world, frame);
    walk(world, frame, state.units, state.units.map((u) => soldierWish(state, world, frame, u)));
    moveKing(state, world, frame);
    separate(state, world, frame);
    tickDay(state, world);
    return;
  }
  if (state.phase !== 'night') return;
  state.tick += 1;

  tickTimers(state, world);

  while (state.spawns.length > 0 && state.spawns[0].atTick <= state.tick) {
    const s = state.spawns.shift()!;
    spawnEnemy(state, world, s.enemy, s.gateId);
  }

  // Buildings only fall during the strikes, so the ground is the same for everyone until then.
  // `decide`, `noteProgress` and `strike` act on enemies only; other units pass through untouched.
  const frame = frameOf(state, world);
  const people = state.units.filter((u) => u.side === 'ally' && u.hp > 0);
  const wishes = state.units.map((u) => (u.soldier ? soldierWish(state, world, frame, u) : decide(state, world, frame, people, u)));
  walk(world, frame, state.units, wishes);
  moveKing(state, world, frame);
  applyEffects(state, world, frame);
  separate(state, world, frame);
  for (const u of state.units) noteProgress(world, u);

  kingStrikes(state, world);
  for (const u of state.units) strike(state, world, u);
  shoot(state, world);
  fly(state, world);

  removeDead(state);
  kingFate(state, world);

  if (state.buildings[CASTLE_SPOT].hp <= 0 || (state.spawns.length === 0 && state.units.every((u) => u.side !== 'enemy'))) {
    endNight(state, world);
  }
}
```

`src/sim/index.ts` целиком (добавился `./soldiers`):

```ts
export * from './buildings';
export * from './commands';
export * from './damage';
export * from './defs';
export * from './effects';
export * from './enemies';
export * from './fields';
export * from './frame';
export * from './game';
export * from './geometry';
export * from './grid';
export * from './king';
export * from './lanes';
export * from './log';
export * from './mods';
export * from './movement';
export * from './night';
export * from './projectiles';
export * from './rng';
export * from './rules';
export * from './soldiers';
export * from './squads';
export * from './save';
export * from './state';
export * from './step';
export * from './time';
export * from './towers';
export * from './units';
export * from './waves';
export * from './world';
```

- [ ] **Step 4: Запустить весь набор и проверку типов**

Run: `npm test && npm run typecheck`
Expected: PASS, 35 файлов, 418 тестов (3 новых).

- [ ] **Step 5: Commit**

```bash
git add src tests/squads/walk.test.ts
git commit -m "feat(sim): soldiers walk to their places, through their own walls and through each other"
```

---

### Task 3: Ближний бой

**Files:**
- Modify: `src/sim/soldiers.ts`, `src/sim/step.ts`
- Test: `tests/squads/blades.test.ts`

**Interfaces:**
- Consumes: `soldierWish` (задача 2); `soldierSense`, `soldierLeash`, `soldierPathMax`, `blowDamage` (задача 1); `fieldToCellAlly` (задача 2); `gapTo`, `damageUnit`, `unitById` (планы 3–5).
- Produces: `soldierWish(state, world, frame, enemies: readonly UnitState[], u): Wish` — новый параметр: живые враги на поле (днём — пустой список); боец выбирает цель, идёт к ней и помечается `attacking`, когда она в досягаемости. `soldierStrikes(state, world, u): void` — удар бойца раз в интервал.
- Меняется `step`: список врагов собирается раз на шаг; в фазе ударов после короля бьют бойцы, потом враги.

В этой задаче все бойцы дерутся вблизи — и лучники тоже; стрелять их научит задача 4.

- [ ] **Step 1: Написать падающий тест**

`tests/squads/blades.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../../src/sim';
import { at, hitsOn, nightWith, post, run, squad } from './helpers';

// Spearmen of BI1 hold the post (4.5, 8.5), a cell south of the west lane.

const struck = (events: GameEvent[], unitId: number) =>
  events.filter((e) => e.type === 'unitStruck' && e.unitId === unitId) as Extract<GameEvent, { type: 'unitStruck' }>[];

describe('soldiers with blades', () => {
  it('go for an enemy that comes within 3 cells and strike it: a spearman takes 8 off a marauder once a second', () => {
    const s = nightWith(['BI1:spearmen']);
    const [a] = squad(s, 'BI1');
    for (const other of squad(s, 'BI1').slice(1)) other.cooldown = 100000;
    const m = post(s, 'ram', 4.15, 6.0);                  // 2.15 cells north of the first spearman
    const events = run(s, 3);
    expect(a.soldier!.targetUnit).toBe(m.id);
    expect(a.attacking).toBe(true);
    const reach = Math.hypot(a.x - m.x, a.y - m.y) - 0.45; // from the spearman to the ram's edge
    expect(reach).toBeLessThanOrEqual(1.3);
    expect(reach).toBeGreaterThan(0.5);                   // it stopped at its spear's length, not at the ram's side
    const blows = struck(events, a.id);
    expect(blows.length).toBeGreaterThanOrEqual(2);
    expect(blows[0]).toEqual({ type: 'unitStruck', unitId: a.id, targetIds: [m.id] });
    expect(hitsOn(events, m.id)[0]).toEqual({ type: 'unitHit', unitId: m.id, amount: 8 * 0.6, source: { unitId: a.id, via: 'attack' } });
  });

  it('are credited with those they kill, and go back to their places when nobody is left', () => {
    const s = nightWith(['BI1:spearmen']);
    const m = post(s, 'marauder', 4.5, 6.6);
    const events = run(s, 4);
    const died = events.find((e) => e.type === 'unitDied')!;
    expect(died).toMatchObject({ unitId: m.id });
    expect((died as Extract<GameEvent, { type: 'unitDied' }>).source.unitId).toBeLessThan(0);
    run(s, 3);
    expect(squad(s, 'BI1').map(at)).toEqual([[4.15, 8.15], [4.85, 8.15], [4.15, 8.85], [4.85, 8.85]]);
    expect(squad(s, 'BI1').every((u) => !u.attacking && u.soldier!.targetUnit === null)).toBe(true);
  });

  it('do half as much again to the fast: a spearman takes 12 off a hound', () => {
    const s = nightWith(['BI1:spearmen']);
    const h = post(s, 'hound', 4.5, 7.6);
    h.maxHp = h.hp = 1000;
    const events = run(s, 2);
    expect(hitsOn(events, h.id).length).toBeGreaterThan(0);
    for (const hit of hitsOn(events, h.id)) expect(hit.amount).toBe(12);
  });

  it('take no notice of an enemy further than 3 cells from them', () => {
    const s = nightWith(['BI1:spearmen']);
    post(s, 'ram', 4.5, 4.4);                             // 3.75 cells from the nearest spearman
    run(s, 2);
    expect(squad(s, 'BI1').map(at)).toEqual([[4.15, 8.15], [4.85, 8.15], [4.15, 8.85], [4.85, 8.85]]);
  });

  it('do not go for an enemy further than 4 cells from their post, however near it is to them', () => {
    const s = nightWith(['BI1:spearmen']);
    const [a] = squad(s, 'BI1');
    for (const other of squad(s, 'BI1').slice(1)) other.hp = 0;
    a.x = 7.0; a.y = 8.5;                                 // on its way back from somewhere
    const far = post(s, 'ram', 8.7, 8.5);                 // 4.2 cells from the post, 1.7 from the spearman
    far.cooldown = 100000;
    run(s, 0.5);
    expect(a.soldier!.targetUnit).toBeNull();
    expect(a.x).toBeLessThan(6.5);                        // it walks home
    const near = post(s, 'ram', 8.3, 8.5);                // 3.8 cells from the post
    near.cooldown = 100000;
    a.x = 7.0;
    run(s, 0.5);
    expect(a.soldier!.targetUnit).toBe(near.id);
    expect(a.x).toBeGreaterThan(6.4);
  });

  it('let go of an enemy that has got further than 4 cells from their post', () => {
    const s = nightWith(['BI1:spearmen']);
    const [a] = squad(s, 'BI1');
    const m = post(s, 'ram', 4.5, 6.6);
    m.cooldown = 100000;
    run(s, 1);
    expect(a.soldier!.targetUnit).toBe(m.id);
    m.x = 9.5; m.y = 8.5;                                 // 5 cells from the post
    run(s, 2);
    expect(squad(s, 'BI1').every((u) => u.soldier!.targetUnit === null)).toBe(true);
    expect(at(a)).toEqual([4.15, 8.15]);
  });

  it('keep to an enemy that is further than 3 cells from them while it is within 4 of their post', () => {
    const s = nightWith(['BI1:spearmen']);
    const [a] = squad(s, 'BI1');
    const m = post(s, 'ram', 4.5, 6.6);
    m.cooldown = 100000;
    run(s, 1);
    expect(a.soldier!.targetUnit).toBe(m.id);
    m.x = 8.3; m.y = 8.5;                                 // 3.8 cells from the post
    expect(Math.hypot(a.x - m.x, a.y - m.y)).toBeGreaterThan(3);
    run(s, 1 / 30);
    expect(a.soldier!.targetUnit).toBe(m.id);
    run(s, 3);
    expect(a.attacking).toBe(true);                       // it has walked up to the ram
  });

  it('do not go for an enemy behind a rock: 2 cells away, and more than 8 to walk', () => {
    const s = nightWith(['BI1:spearmen']);
    const [a] = squad(s, 'BI1');
    for (const other of squad(s, 'BI1').slice(1)) other.hp = 0;
    s.squads.BI1.post = { x: 6.5, y: 13.5 };
    a.x = 6.15; a.y = 13.15;                              // at its place by the new post
    const m = post(s, 'ram', 8.5, 13.5);                  // across the rocks of the west pass
    m.cooldown = 100000;
    run(s, 1);
    expect(a.soldier!.targetUnit).toBeNull();
    expect(at(a)).toEqual([6.15, 13.15]);
    m.x = 5.5; m.y = 11.5;                                // as far, on the soldier's side of the rocks
    run(s, 1 / 30);
    expect(a.soldier!.targetUnit).toBe(m.id);
  });

  it('are stronger at a higher level: 10 a blow at level 2', () => {
    const s = nightWith(['BI1:spearmen'], 2);
    const m = post(s, 'marauder', 4.5, 7.2);
    m.maxHp = m.hp = 1000;
    const events = run(s, 1);
    expect(hitsOn(events, m.id)[0].amount).toBe(10);
  });
});
```

- [ ] **Step 2: Запустить и убедиться, что падает**

Run: `npx vitest run tests/squads/blades.test.ts`
Expected: FAIL: бойцы стоят на местах и никого не бьют. Тест про врага дальше 3 клеток проходит и раньше.

- [ ] **Step 3: Реализовать**

`src/sim/soldiers.ts` целиком:

```ts
/**
 * What each soldier does on a step. A squad holds its post: its soldiers go for an enemy that comes
 * near, as long as it is not too far from the post, and come back when nobody is left.
 */
import type { Vec } from './defs';
import { downhill } from './fields';
import { fieldToCellAlly, type Frame } from './frame';
import { dist } from './geometry';
import { cellIndex } from './grid';
import { blowDamage } from './rules';
import { slotPoint } from './squads';
import { emit, type GameState, type UnitState } from './state';
import { ticks } from './time';
import { damageUnit, gapTo, unitById } from './units';
import type { World } from './world';
import type { Wish } from './enemies';

/** A soldier this close to its place stands still. */
const AT_PLACE = 1e-6;

/** One step of the shortest way to a point for one of the player's units: through its own walls, round everything else. */
function toward(world: World, frame: Frame, u: UnitState, p: Vec): Vec {
  const { grid } = world;
  const cell = cellIndex(grid, Math.floor(u.x), Math.floor(u.y));
  const goal = cellIndex(grid, Math.floor(p.x), Math.floor(p.y));
  if (cell === goal) return p;
  const next = downhill(grid.w, grid.h, frame.costAlly, fieldToCellAlly(world, frame, goal), cell);
  if (next === -1 || next === goal) return p;
  return { x: (next % grid.w) + 0.5, y: Math.floor(next / grid.w) + 0.5 };
}

/**
 * The nearest of the enemies that a soldier may go for: near enough to it, not too far
 * from the post, and with a way to it that is not much longer than the straight line.
 */
function nearestToCharge(world: World, frame: Frame, post: Vec, u: UnitState, enemies: readonly UnitState[]): UnitState | undefined {
  const { soldierSense, soldierLeash, soldierPathMax } = world.content.combat;
  const { grid } = world;
  const here = cellIndex(grid, Math.floor(u.x), Math.floor(u.y));
  let best: UnitState | undefined, bestD = soldierSense;
  for (const e of enemies) {
    const d = dist(u, e);
    if (d > bestD || (best !== undefined && d >= bestD) || dist(post, e) > soldierLeash) continue;
    if (fieldToCellAlly(world, frame, cellIndex(grid, Math.floor(e.x), Math.floor(e.y)))[here] > soldierPathMax) continue;
    best = e;
    bestD = d;
  }
  return best;
}

/**
 * Decides what one soldier is after on this step and where it wants to move. A soldier that has its
 * target within reach is marked as attacking; `soldierStrikes` deals the blow later in the step.
 * `enemies` are the enemies alive on the field: none by day.
 */
export function soldierWish(state: GameState, world: World, frame: Frame, enemies: readonly UnitState[], u: UnitState): Wish {
  const m = u.soldier;
  if (!m || u.hp <= 0) return null;
  u.attacking = false;
  const { combat, units } = world.content;
  const attack = units[u.kind].attack;
  const { post } = state.squads[m.squad];

  let target = m.targetUnit === null ? undefined : enemies.find((e) => e.id === m.targetUnit);
  // A soldier goes for an enemy that comes near, and lets go of one that has got too far from the post.
  if (target && dist(post, target) > combat.soldierLeash) target = undefined;
  target ??= nearestToCharge(world, frame, post, u, enemies);
  m.targetUnit = target?.id ?? null;
  if (target) {
    u.attacking = gapTo(world, u, target) <= attack.range;
    // It stands at its enemy or walks up to it.
    return u.attacking ? null : toward(world, frame, u, target);
  }
  const place = slotPoint(world, post, m.slot);
  return dist(u, place) > AT_PLACE ? toward(world, frame, u, place) : null;
}

/** The blow of a soldier that has its target within reach, once per attack interval. */
export function soldierStrikes(state: GameState, world: World, u: UnitState): void {
  const m = u.soldier;
  if (!m || u.hp <= 0) return;
  if (u.cooldown > 0) u.cooldown -= 1;
  if (!u.attacking || m.targetUnit === null) return;
  const target = unitById(state, m.targetUnit);
  // Somebody else brought the target down earlier in this step.
  if (!target || target.hp <= 0) { u.attacking = false; return; }
  if (u.cooldown > 0) return;
  const attack = world.content.units[u.kind].attack;
  const damage = blowDamage(state, world, u, attack, target);
  emit(state, { type: 'unitStruck', unitId: u.id, targetIds: [target.id] });
  damageUnit(state, world, target.id, damage, attack.damageType, { unitId: u.id, via: 'attack' });
  u.cooldown = ticks(attack.intervalSec);
}
```

`src/sim/step.ts` целиком (враги — в `soldierWish`; удары бойцов после короля):

```ts
import { CASTLE_SPOT } from './defs';
import { applyEffects } from './effects';
import { decide, noteProgress, strike } from './enemies';
import { frameOf } from './frame';
import { kingFate, kingStrikes, moveKing } from './king';
import { tickTimers } from './mods/timers';
import { freeAllies, separate, walk } from './movement';
import { endNight, tickDay } from './night';
import { fly } from './projectiles';
import { soldierStrikes, soldierWish } from './soldiers';
import type { GameState, UnitState } from './state';
import { shoot } from './towers';
import { removeDead, spawnEnemy } from './units';
import type { World } from './world';

/**
 * Advances the game by one step of 1/30 s. By day the king and the soldiers walk and a limited day counts down. By
 * night the systems run in a fixed order: timers, arrivals, choice of targets, movement, strikes,
 * shots, the fallen, the king's fall and return, and the check for the end of the night.
 */
const NOBODY: readonly UnitState[] = [];

export function step(state: GameState, world: World): void {
  if (state.phase === 'day') {
    state.tick += 1;
    const frame = frameOf(state, world);
    freeAllies(state, world, frame);
    walk(world, frame, state.units, state.units.map((u) => soldierWish(state, world, frame, NOBODY, u)));
    moveKing(state, world, frame);
    separate(state, world, frame);
    tickDay(state, world);
    return;
  }
  if (state.phase !== 'night') return;
  state.tick += 1;

  tickTimers(state, world);

  while (state.spawns.length > 0 && state.spawns[0].atTick <= state.tick) {
    const s = state.spawns.shift()!;
    spawnEnemy(state, world, s.enemy, s.gateId);
  }

  // Buildings only fall during the strikes, so the ground is the same for everyone until then.
  // `decide`, `noteProgress` and `strike` act on enemies only; other units pass through untouched.
  const frame = frameOf(state, world);
  const people = state.units.filter((u) => u.side === 'ally' && u.hp > 0);
  const enemies = state.units.filter((u) => u.side === 'enemy' && u.hp > 0);
  const wishes = state.units.map((u) => (u.soldier ? soldierWish(state, world, frame, enemies, u) : decide(state, world, frame, people, u)));
  walk(world, frame, state.units, wishes);
  moveKing(state, world, frame);
  applyEffects(state, world, frame);
  separate(state, world, frame);
  for (const u of state.units) noteProgress(world, u);

  kingStrikes(state, world);
  for (const u of state.units) soldierStrikes(state, world, u);
  for (const u of state.units) strike(state, world, u);
  shoot(state, world);
  fly(state, world);

  removeDead(state);
  kingFate(state, world);

  if (state.buildings[CASTLE_SPOT].hp <= 0 || (state.spawns.length === 0 && state.units.every((u) => u.side !== 'enemy'))) {
    endNight(state, world);
  }
}
```

- [ ] **Step 4: Запустить весь набор и проверку типов**

Run: `npm test && npm run typecheck`
Expected: PASS, 36 файлов, 427 тестов (9 новых).

- [ ] **Step 5: Commit**

```bash
git add src tests/squads/blades.test.ts
git commit -m "feat(sim): soldiers with blades go for enemies near their post and strike them"
```

---

### Task 4: Стрелки

**Files:**
- Modify: `src/sim/soldiers.ts`
- Test: `tests/squads/shooters.test.ts`

**Interfaces:**
- Consumes: `launch`, `nearestEnemies` (план 5); `attack.projectileSpeed`, событие `unitShot` (задача 1).
- Меняется `soldierWish`: боец с `projectileSpeed` выбирает ближайшего врага в дальности, держится его, пока тот в дальности, и за ним не ходит; если боец не на своём месте, он идёт на место и стреляет на ходу. Меняется `soldierStrikes`: такой боец выпускает снаряд с источником `{ unitId, via: 'attack' }` и событием `unitShot`; если в воздухе нет места, остаётся заряженным.

Четыре лучника первого уровня дают сорок стрел за девять секунд — 26,7 урона в секунду по лёгкой цели, как в приложении спеки.

- [ ] **Step 1: Написать падающий тест**

`tests/squads/shooters.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { createWorld, type Content, type GameEvent } from '../../src/sim';
import { at, foe, hitsOn, landings, nightWith, post, run, squad } from './helpers';

// Shooters of BA2 hold the post (4.5, 4.5), behind their barracks and three cells north of the west lane.

const loosed = (events: GameEvent[]) => events.filter((e) => e.type === 'unitShot') as Extract<GameEvent, { type: 'unitShot' }>[];

describe('soldiers who shoot', () => {
  it('shoot from where they stand at an enemy within their range: a bowman\'s arrow takes 6 off a marauder', () => {
    const s = nightWith(['BA2:bowmen']);
    const m = post(s, 'marauder', 4.5, 8.5);
    m.maxHp = m.hp = 1000;
    const first = run(s, 1 / 30);
    const ids = squad(s, 'BA2').map((u) => u.id);
    expect(loosed(first).map((e) => [e.unitId, e.targetId])).toEqual(ids.map((id) => [id, m.id]));
    expect(s.projectiles[0]).toMatchObject({ source: { unitId: ids[0], via: 'attack' }, damage: 6, damageType: 'normal', splash: 0 });
    expect(s.projectiles[0].speed).toBeCloseTo(12 / 30);
    const events = run(s, 1);
    const hits = hitsOn(events, m.id);
    expect(hits[0]).toMatchObject({ type: 'unitHit', unitId: m.id, amount: 6 });
    expect(hits.slice(0, 4).map((h) => h.source.unitId).sort()).toEqual([...ids].sort());
    expect(squad(s, 'BA2').map(at)).toEqual([[4.15, 4.15], [4.85, 4.15], [4.15, 4.85], [4.85, 4.85]]);
    expect(squad(s, 'BA2').every((u) => u.attacking)).toBe(true);
  });

  it('shoot once in 0.9 seconds each: forty arrows from a squad of four in nine seconds', () => {
    const s = nightWith(['BA2:bowmen']);
    const m = post(s, 'ram', 4.5, 8.5);
    m.maxHp = m.hp = 1e6;
    expect(loosed(run(s, 9))).toHaveLength(40);
  });

  it('do not leave their places for an enemy out of range: 5 cells to its edge', () => {
    const s = nightWith(['BA2:bowmen']);
    post(s, 'ram', 4.5, 10.45);                            // edge 5.16 cells from the nearest bowman
    const events = run(s, 2);
    expect(loosed(events)).toEqual([]);
    expect(squad(s, 'BA2').map(at)).toEqual([[4.15, 4.15], [4.85, 4.15], [4.15, 4.85], [4.85, 4.85]]);
    post(s, 'ram', 4.5, 10.2);                             // edge 4.91 cells from the nearest
    expect(loosed(run(s, 1 / 30)).length).toBeGreaterThan(0);
  });

  it('shoot on their way back to their places', () => {
    const s = nightWith(['BA2:bowmen']);
    const [a] = squad(s, 'BA2');
    for (const other of squad(s, 'BA2').slice(1)) other.hp = 0;
    a.x = 1.5; a.y = 4.5;                                 // 2.65 cells from its place
    const m = post(s, 'ram', 4.5, 8.5);
    m.maxHp = m.hp = 1e6;
    const events = run(s, 1);
    expect(loosed(events).length).toBe(2);                // steps 1 and 28
    expect(a.x).toBeGreaterThan(3);                       // walking all the while
    run(s, 1);
    expect(at(a)).toEqual([4.15, 4.15]);
    expect(a.attacking).toBe(true);
  });

  it('pierce armour when they are crossbowmen: 14 becomes 18.2 on a latnik, once in 2.2 seconds', () => {
    const s = nightWith(['BA2:crossbowmen']);
    const m = post(s, 'armored', 4.5, 7.5);
    m.maxHp = m.hp = 1e6;
    const events = run(s, 4.5);
    expect(squad(s, 'BA2')).toHaveLength(3);
    expect(loosed(events)).toHaveLength(9);               // three volleys: steps 1, 67, 133
    expect(hitsOn(events, m.id)[0].amount).toBeCloseTo(14 * 1.3);
  });

  it('keep to the enemy they shoot at while it is within range, and take the nearest when it is gone', () => {
    const s = nightWith(['BA2:bowmen']);
    const first = post(s, 'ram', 4.5, 7.0);
    run(s, 1 / 30);
    const nearer = post(s, 'ram', 4.5, 5.8);
    run(s, 1);
    expect(squad(s, 'BA2').every((u) => u.soldier!.targetUnit === first.id)).toBe(true);
    first.hp = 0;
    run(s, 1);
    expect(squad(s, 'BA2').every((u) => u.soldier!.targetUnit === nearer.id)).toBe(true);
  });

  it('bring a hound on themselves by hitting it', () => {
    const s = nightWith(['BA2:bowmen']);
    const h = foe(s, 'hound', 'west', 3);
    h.maxHp = h.hp = 1000;
    const events = run(s, 1);
    expect(landings(events).length).toBeGreaterThan(0);
    expect(h.enemy!.targetUnit).toBeLessThan(0);
    expect(squad(s, 'BA2').map((u) => u.id)).toContain(h.enemy!.targetUnit);
  });

  it('wait when the air is full of shots', () => {
    const content: Content = { ...CONTENT, combat: { ...CONTENT.combat, maxProjectiles: 2 } };
    const world = createWorld(content, 'greenford');
    const s = nightWith(['BA2:bowmen'], 1, world);
    const m = post(s, 'ram', 4.5, 2.0, world);
    m.maxHp = m.hp = 1e6;
    const who: number[] = [];
    for (let i = 0; i < 20; i += 1) {
      who.push(...loosed(run(s, 1 / 30, world)).map((e) => e.unitId));
      expect(s.projectiles.length).toBeLessThanOrEqual(2);
    }
    const ids = squad(s, 'BA2').map((u) => u.id);
    expect(who.slice(0, 4)).toEqual(ids);                 // two at once, the other two as soon as there is room
  });
});
```

- [ ] **Step 2: Запустить и убедиться, что падает**

Run: `npx vitest run tests/squads/shooters.test.ts`
Expected: FAIL: лучники не стреляют (нет событий `unitShot`), а идут на врага с кулаками.

- [ ] **Step 3: Реализовать**

`src/sim/soldiers.ts` целиком:

```ts
/**
 * What each soldier does on a step. A squad holds its post: soldiers with blades go for an enemy
 * that comes near, as long as it is not too far from the post, and come back when nobody is left;
 * soldiers who shoot keep to their places and shoot from them at whoever is within range.
 */
import type { Vec } from './defs';
import { downhill } from './fields';
import { fieldToCellAlly, type Frame } from './frame';
import { dist } from './geometry';
import { cellIndex } from './grid';
import { launch } from './projectiles';
import { blowDamage } from './rules';
import { slotPoint } from './squads';
import { emit, type GameState, type UnitState } from './state';
import { ticks } from './time';
import { damageUnit, gapTo, nearestEnemies, unitById } from './units';
import type { World } from './world';
import type { Wish } from './enemies';

/** A soldier this close to its place stands still. */
const AT_PLACE = 1e-6;

/** One step of the shortest way to a point for one of the player's units: through its own walls, round everything else. */
function toward(world: World, frame: Frame, u: UnitState, p: Vec): Vec {
  const { grid } = world;
  const cell = cellIndex(grid, Math.floor(u.x), Math.floor(u.y));
  const goal = cellIndex(grid, Math.floor(p.x), Math.floor(p.y));
  if (cell === goal) return p;
  const next = downhill(grid.w, grid.h, frame.costAlly, fieldToCellAlly(world, frame, goal), cell);
  if (next === -1 || next === goal) return p;
  return { x: (next % grid.w) + 0.5, y: Math.floor(next / grid.w) + 0.5 };
}

/**
 * The nearest of the enemies that a soldier with a blade may go for: near enough to it, not too far
 * from the post, and with a way to it that is not much longer than the straight line.
 */
function nearestToCharge(world: World, frame: Frame, post: Vec, u: UnitState, enemies: readonly UnitState[]): UnitState | undefined {
  const { soldierSense, soldierLeash, soldierPathMax } = world.content.combat;
  const { grid } = world;
  const here = cellIndex(grid, Math.floor(u.x), Math.floor(u.y));
  let best: UnitState | undefined, bestD = soldierSense;
  for (const e of enemies) {
    const d = dist(u, e);
    if (d > bestD || (best !== undefined && d >= bestD) || dist(post, e) > soldierLeash) continue;
    if (fieldToCellAlly(world, frame, cellIndex(grid, Math.floor(e.x), Math.floor(e.y)))[here] > soldierPathMax) continue;
    best = e;
    bestD = d;
  }
  return best;
}

/**
 * Decides what one soldier is after on this step and where it wants to move. A soldier that has its
 * target within reach is marked as attacking; `soldierStrikes` deals the blow later in the step.
 * `enemies` are the enemies alive on the field: none by day.
 */
export function soldierWish(state: GameState, world: World, frame: Frame, enemies: readonly UnitState[], u: UnitState): Wish {
  const m = u.soldier;
  if (!m || u.hp <= 0) return null;
  u.attacking = false;
  const { combat, units } = world.content;
  const attack = units[u.kind].attack;
  const { post } = state.squads[m.squad];

  const shoots = attack.projectileSpeed !== undefined;
  let target = m.targetUnit === null ? undefined : enemies.find((e) => e.id === m.targetUnit);
  if (shoots) {
    // A shooter keeps to the enemy it shoots at while that one is within range, and never leaves its place for one.
    if (target && gapTo(world, u, target) > attack.range) target = undefined;
    target ??= nearestEnemies(state, world, u, { range: attack.range }).at(0);
  } else {
    // A blade goes for an enemy that comes near, and lets go of one that has got too far from the post.
    if (target && dist(post, target) > combat.soldierLeash) target = undefined;
    target ??= nearestToCharge(world, frame, post, u, enemies);
  }
  m.targetUnit = target?.id ?? null;
  if (target) {
    u.attacking = gapTo(world, u, target) <= attack.range;
    // A blade stands at its enemy or walks up to it; a shooter shoots on its way to its place.
    if (!shoots) return u.attacking ? null : toward(world, frame, u, target);
  }
  const place = slotPoint(world, post, m.slot);
  return dist(u, place) > AT_PLACE ? toward(world, frame, u, place) : null;
}

/** The blow or the shot of a soldier that has its target within reach, once per attack interval. */
export function soldierStrikes(state: GameState, world: World, u: UnitState): void {
  const m = u.soldier;
  if (!m || u.hp <= 0) return;
  if (u.cooldown > 0) u.cooldown -= 1;
  if (!u.attacking || m.targetUnit === null) return;
  const target = unitById(state, m.targetUnit);
  // Somebody else brought the target down earlier in this step.
  if (!target || target.hp <= 0) { u.attacking = false; return; }
  if (u.cooldown > 0) return;
  const attack = world.content.units[u.kind].attack;
  const damage = blowDamage(state, world, u, attack, target);
  const source = { unitId: u.id, via: 'attack' as const };
  if (attack.projectileSpeed !== undefined) {
    const shot = launch(state, world, { source, from: u, speed: attack.projectileSpeed, damage, damageType: attack.damageType }, target);
    // The air is full: the soldier stays ready.
    if (!shot) return;
    emit(state, { type: 'unitShot', unitId: u.id, projectileId: shot.id, targetId: target.id });
  } else {
    emit(state, { type: 'unitStruck', unitId: u.id, targetIds: [target.id] });
    damageUnit(state, world, target.id, damage, attack.damageType, source);
  }
  u.cooldown = ticks(attack.intervalSec);
}
```

- [ ] **Step 4: Запустить весь набор и проверку типов**

Run: `npm test && npm run typecheck`
Expected: PASS, 37 файлов, 435 тестов (8 новых).

- [ ] **Step 5: Commit**

```bash
git add src/sim/soldiers.ts tests/squads/shooters.test.ts
git commit -m "feat(sim): bowmen and crossbowmen shoot from their places"
```

---

### Task 5: Провокация щитоносцев и целые ночи

**Files:**
- Modify: `src/sim/enemies.ts`
- Test: `tests/squads/enemies.test.ts`

**Interfaces:**
- Consumes: `UnitDef.taunt` (задача 1); `decide`, `pickPerson`, `setTarget`, `fieldToCell`, `peoplePathMax` (планы 3–4).
- Меняется `decide`: после обычного выбора человека рейдер (`behaviour: 'raider'`) смотрит, нет ли среди своих игрока того, кто провоцирует и до кого не дальше его радиуса провокации; если есть и текущая цель — не такой же провокатор, цель меняется на ближайшего провокатора. Проверка «дойдёт ли враг до человека» вынесена из `pickPerson` в `withinReach` и применяется к провокаторам тоже.

Провокация сильнее близости, но не досягаемости: в 2,5 клетки рейдер идёт на щитоносца мимо короля, который ближе; щитоносец за стоящей стеной его не зовёт, и рейдер ломает стену, как ломал бы без щитоносца.

Тесты целых ночей, журнала и времени шага в этом файле проходят и до правки `decide`; они здесь потому, что это первая точка, где на поле есть всё: король, отряды, башни, Цитадель.

- [ ] **Step 1: Написать падающий тест**

`tests/squads/enemies.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { CASTLE_SPOT, KING_ID, createWorld, damageUnit, issue, replay, sealLog, startLog, step, type GameEvent } from '../../src/sim';
import { WORLD, battle, build, foe, king, nightWith, order, post, put, run, shots, squad } from './helpers';

// Shieldbearers of BI2 hold the post (19.5, 6.5), a cell north of the east lane; the lane runs west along y = 7.5.

describe('raiders and the shieldbearers', () => {
  it('go for a shieldbearer within 2.5 cells before anyone else, however near the king is', () => {
    const s = nightWith(['BI2:shieldbearers']);
    put(s, 21, 8.2);
    king(s).cooldown = 100000;
    const m = foe(s, 'marauder', 'east', 5);              // at (20.5, 7.5): 0.9 from the king, 1.5 from a shieldbearer
    run(s, 1 / 30);
    expect(squad(s, 'BI2').map((u) => u.id)).toContain(m.enemy!.targetUnit);
  });

  it('turn from the king to a shieldbearer they come near', () => {
    const s = nightWith(['BI2:shieldbearers']);
    for (const u of squad(s, 'BI2')) u.cooldown = 100000;
    put(s, 23.5, 8.5);
    king(s).cooldown = 100000;
    const m = foe(s, 'marauder', 'east', 1.5);            // at (24, 7.5): 4.6 cells from the shieldbearers
    run(s, 0.3);
    expect(m.enemy!.targetUnit).toBe(KING_ID);
    put(s, 21, 8.2);
    m.x = 20.5; m.y = 7.5;
    run(s, 1 / 30);
    expect(m.enemy!.targetUnit).toBeLessThan(0);
  });

  it('do not draw a hound or a ram: a hound minds only the one who hurt it, a ram minds nobody', () => {
    const s = nightWith(['BI2:shieldbearers']);
    for (const u of squad(s, 'BI2')) u.cooldown = 100000;
    put(s, 21, 8.2);
    king(s).cooldown = 100000;
    const h = foe(s, 'hound', 'east', 5);
    const r = foe(s, 'ram', 'east', 4);
    h.maxHp = h.hp = 1000;
    damageUnit(s, WORLD, h.id, 1, 'normal', { unitId: KING_ID, via: 'attack' });
    run(s, 0.2);
    expect(h.enemy!.targetUnit).toBe(KING_ID);
    expect(r.enemy!.targetUnit).toBeNull();
  });

  it('take the blows meant for others: with the king a step away, every blow of a marauder falls on a shieldbearer, 5 × 0.6 each', () => {
    const s = nightWith(['BI2:shieldbearers']);
    for (const u of squad(s, 'BI2')) u.cooldown = 100000;
    put(s, 21, 8.2);
    king(s).cooldown = 100000;
    const m = foe(s, 'marauder', 'east', 5);              // 0.9 from the king, 1.5 from a shieldbearer
    const events = run(s, 3);
    const hits = events.filter((e) => e.type === 'unitHit' && e.unitId <= 0) as Extract<GameEvent, { type: 'unitHit' }>[];
    expect(hits.length).toBeGreaterThanOrEqual(2);
    for (const hit of hits) {
      expect(hit.unitId).toBeLessThan(0);
      expect(hit).toMatchObject({ amount: 5 * 0.6, source: { unitId: m.id, via: 'attack' } });
    }
    expect(king(s).hp).toBe(king(s).maxHp);
  });

  it('do not draw a raider through a standing wall: it breaks the wall instead of turning to and fro', () => {
    const s = nightWith(['W2:wall', 'BI2:shieldbearers']);
    // The squad stands inside the yard, right behind the wall of the east pass, and does not come out.
    s.squads.BI2.post = { x: 16.5, y: 7.5 };
    for (const [i, u] of squad(s, 'BI2').entries()) { u.x = [16.85, 16.85, 16.15][i]; u.y = [7.15, 7.85, 7.15][i]; u.speed = 0; }
    const m = foe(s, 'marauder', 'east', 6.2);            // at (19.3, 7.5), at the wall: 2.5 cells from two shieldbearers
    m.maxHp = m.hp = 1000;
    const before = s.buildings.W2.hp;
    const events = run(s, 5);
    expect(m.enemy).toMatchObject({ targetUnit: null, targetSpot: 'W2' });
    const blows = events.filter((e) => e.type === 'unitAttacked' && e.unitId === m.id && e.spotId === 'W2').length;
    expect(blows).toBeGreaterThanOrEqual(4);              // once a second, never losing a blow to a change of mind
    expect(s.buildings.W2.hp).toBe(before - 5 * 0.5 * blows);
    // With the wall down the way is open, and the shieldbearers draw it.
    s.buildings.W2.hp = 0;
    run(s, 0.5);
    expect(m.enemy!.targetUnit).toBeLessThan(0);
  });
});

describe('enemies and the squads', () => {
  it('the chief\'s blow takes everyone within 1.5 cells of the soldier he strikes', () => {
    const s = nightWith(['BI2:shieldbearers']);
    const c = foe(s, 'chief', 'east', 5);
    const events = run(s, 4);
    const blow = events.find((e) => e.type === 'unitStruck' && e.unitId === c.id) as Extract<GameEvent, { type: 'unitStruck' }>;
    expect(blow.targetIds).toHaveLength(3);
    const blows = events.filter((e) => e.type === 'unitStruck' && e.unitId === c.id).length;
    expect(squad(s, 'BI2').map((u) => u.hp)).toEqual(Array(3).fill(160 - 40 * 0.6 * blows));
  });

  it('a fallen soldier is off the field, and the enemy that felled the last one turns on their barracks', () => {
    const s = nightWith(['BI2:shieldbearers']);
    for (const u of squad(s, 'BI2')) { u.hp = 1; u.cooldown = 100000; }
    const m = foe(s, 'armored', 'east', 5);
    const events = run(s, 14);
    expect(events.filter((e) => e.type === 'unitDied' && e.kind === 'shieldbearer')).toHaveLength(3);
    expect(squad(s, 'BI2')).toEqual([]);
    expect(m.enemy).toMatchObject({ targetUnit: null, targetSpot: 'BI2' });
    expect(s.buildings.BI2.hp).toBeLessThan(250);
  });
});

describe('whole nights with squads', () => {
  const everything = [
    'W1:wall', 'W2:wall', 'W3:wall', 'T1:arrowtower', 'T2:catapult', 'T3:arrowtower', 'T4:catapult',
    'BI1:spearmen', 'BI2:shieldbearers', 'BA1:bowmen', 'BA2:crossbowmen', 'R1:goldmine', 'M1:windmill',
  ];

  for (let day = 1; day <= 10; day += 1) {
    it(`night ${day} ends by itself with four squads and four towers fighting, and nobody gets stuck`, () => {
      const s = battle();
      order(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'citadel' });
      build(s, everything, 1);
      s.day = day;
      order(s, { type: 'startNight' });
      const events = run(s, 300);
      expect(s.phase).not.toBe('night');
      // The remedy for the stuck is for the rare one shoved off its way by a crowd, not for a night's every enemy.
      expect(events.filter((e) => e.type === 'unitUnstuck').length).toBeLessThanOrEqual(1);
      expect(events.some((e) => e.type === 'unitShot')).toBe(true);
      if (s.phase === 'day') {
        // In the morning every squad is whole again.
        expect(s.units.filter((u) => u.soldier).length).toBe(4 + 3 + 4 + 3);
        expect(s.units.every((u) => u.hp === u.maxHp)).toBe(true);
      }
    });
  }

  it('plays back from the journal blow for blow: a whole night with four squads', () => {
    const s = battle();
    s.day = 4;
    const log = startLog(s);
    for (const entry of ['W1:wall', 'T3:arrowtower', 'BI1:spearmen', 'BI2:shieldbearers', 'BA1:bowmen', 'BA2:crossbowmen']) {
      const [spotId, variantId] = entry.split(':');
      issue(s, WORLD, log, { type: 'build', spotId, variantId });
    }
    issue(s, WORLD, log, { type: 'startNight' });
    let shot = false, struck = false;
    for (let i = 0; i < 9000 && s.phase === 'night'; i += 1) {
      step(s, WORLD);
      for (const e of s.events) {
        if (e.type === 'unitShot') shot = true;
        if (e.type === 'unitStruck' && e.unitId < 0) struck = true;
      }
      s.events = [];
    }
    sealLog(s, log);
    expect(s.phase).not.toBe('night');
    expect([shot, struck]).toEqual([true, true]);
    expect(replay(CONTENT, JSON.parse(JSON.stringify(log))).state).toEqual({ ...s, events: expect.anything() });
  });

  it('keep a step well under four milliseconds with 150 enemies, 22 soldiers, four towers and a Citadel', () => {
    // Nobody falls while the time is taken: the field stays full.
    const tough = Object.fromEntries(Object.entries(CONTENT.units).map(([id, def]) => [id, { ...def, hp: 1e9 }]));
    const world = createWorld({ ...CONTENT, units: tough }, 'greenford');
    const s = battle(world);
    order(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'citadel' }, world);
    order(s, { type: 'upgrade', spotId: CASTLE_SPOT }, world);
    build(s, everything, 3, world);
    s.day = 9;
    order(s, { type: 'startNight' }, world);
    put(s, 13.5, 13.5);
    const gates = ['west', 'east', 'north'];
    s.spawns = Array.from({ length: 150 }, (_, i) => ({ atTick: 1 + i, gateId: gates[i % 3], enemy: i % 5 === 0 ? 'armored' : 'marauder' }));
    for (const b of Object.values(s.buildings)) b.hp = 1e9;
    run(s, 5, world);
    const started = performance.now();
    let most = 0;
    for (let i = 0; i < 300; i += 1) {
      run(s, 1 / 30, world);
      most = Math.max(most, s.projectiles.length);
    }
    expect((performance.now() - started) / 300).toBeLessThan(4);
    expect(s.units).toHaveLength(1 + 22 + 150);
    expect(most).toBeGreaterThan(0);
    expect(most).toBeLessThanOrEqual(60);
  });

  it('a squad of spearmen by the west lane and the king at the east pass win the first night without a scratch on the castle', () => {
    const s = battle();
    build(s, ['BI1:spearmen']);
    put(s, 16.5, 7.5);
    order(s, { type: 'startNight' });
    const events = run(s, 120);
    expect(s).toMatchObject({ phase: 'day', day: 2 });
    expect(events.filter((e) => e.type === 'unitDied' && e.kind === 'marauder' && (e.source.unitId ?? 0) < 0).length).toBeGreaterThanOrEqual(3);
    expect(s.buildings[CASTLE_SPOT].hp).toBe(800);
    expect(shots(events)).toEqual([]);
  });
});
```

- [ ] **Step 2: Запустить и убедиться, что падает**

Run: `npx vitest run tests/squads/enemies.test.ts`
Expected: FAIL в трёх тестах: мародёр рядом со щитоносцем идёт на короля; мародёр, гнавшийся за королём, не переключается; удары мародёра достаются королю. Остальные проходят и раньше.

- [ ] **Step 3: Реализовать**

`src/sim/enemies.ts` целиком (добавлены `withinReach`, `pickTaunter` и её место в `decide`):

```ts
/**
 * What each enemy does on a step: whom it goes for, where it wants to move, and whether it strikes.
 * The rules are those of the "whom enemies attack" table of the design, section 6.2.
 */
import { CASTLE_SPOT, type Vec } from './defs';
import { buildingAt, isStanding } from './buildings';
import { hitBuilding } from './damage';
import { downhill } from './fields';
import { fieldToCell, fieldToSpot, type Frame } from './frame';
import { dist, distToRect, leftAt, nearestInRect, pointAt, project } from './geometry';
import { cellIndex } from './grid';
import { NOT_MEASURED, emit, type EnemyMind, type GameState, type UnitState } from './state';
import { TICKS_PER_SECOND, ticks } from './time';
import { damageUnit, isStunned, unitById } from './units';
import { centreOf, footprintOf, type LaneInfo, type World } from './world';

/** How far ahead along the lane a walking enemy aims. */
const LOOK_AHEAD = 0.75;
/** A walking enemy keeps up with the point it heads for while it is within this distance of it. */
const KEEPS_UP = 1;
/** An enemy walking back to its lane has arrived when it is this close to it. */
const BACK_ON_LANE = 0.7;
/** Getting nearer to the goal by less than this does not count as getting on. */
const NEARER = 0.05;
/** Where an enemy wants to be after this step, or null when it stays where it is. */
export type Wish = Vec | null;

function setTarget(m: EnemyMind, spotId: string | null, mode: EnemyMind['mode'], unitId: number | null = null): void {
  m.targetSpot = spotId;
  m.targetUnit = unitId;
  m.mode = mode;
  m.stuckBest = NOT_MEASURED;
  m.stuckTicks = 0;
}

/** A standing building is a valid target; anything else is not. */
function standing(state: GameState, spotId: string): boolean {
  const b = buildingAt(state, spotId);
  return b !== undefined && isStanding(b);
}

/** Whether the way from an enemy to a person is short enough for the enemy to go for that person. */
function withinReach(world: World, frame: Frame, u: UnitState, p: UnitState): boolean {
  const { grid } = world;
  const here = cellIndex(grid, Math.floor(u.x), Math.floor(u.y));
  return fieldToCell(world, frame, cellIndex(grid, Math.floor(p.x), Math.floor(p.y)))[here] <= world.content.combat.peoplePathMax;
}

/**
 * The king or the soldier an enemy should go for now, if any. Raiders go for the nearest within
 * their sense; a hound only for the one that hurt it; a ram for nobody. Someone the way to whom is
 * too long — as it is through a standing wall — is left alone: the enemy would turn on the wall and
 * never strike.
 */
function pickPerson(world: World, frame: Frame, people: readonly UnitState[], u: UnitState, m: EnemyMind): UnitState | undefined {
  const { combat, units } = world.content;
  const behaviour = units[u.kind].behaviour;
  if (behaviour === 'ram' || people.length === 0) return undefined;
  const reachable = (p: UnitState): boolean => withinReach(world, frame, u, p);

  if (behaviour === 'hound') {
    const p = m.provokedBy === null ? undefined : people.find((x) => x.id === m.provokedBy);
    if (!p) { m.provokedBy = null; return undefined; }
    return dist(u, p) <= combat.peopleLeash && reachable(p) ? p : undefined;
  }
  let best: UnitState | undefined, bestD = combat.peopleSense + 1e-9;
  for (const p of people) {
    const d = dist(u, p);
    if (d < bestD && reachable(p)) { best = p; bestD = d; }
  }
  return best;
}

/**
 * The nearest of those who draw a raider on themselves and have it within their taunt, if any. One
 * the raider cannot get to, as behind a standing wall, does not draw it.
 */
function pickTaunter(world: World, frame: Frame, people: readonly UnitState[], u: UnitState): UnitState | undefined {
  const { units } = world.content;
  if (units[u.kind].behaviour !== 'raider') return undefined;
  let best: UnitState | undefined, bestD = Infinity;
  for (const p of people) {
    const taunt = units[p.kind].taunt;
    if (taunt === undefined) continue;
    const d = dist(u, p);
    if (d <= taunt && d < bestD && withinReach(world, frame, u, p)) { best = p; bestD = d; }
  }
  return best;
}

/** The building an enemy without a target should go for now, if any. */
function pickTarget(state: GameState, world: World, u: UnitState, m: EnemyMind, lane: LaneInfo): string | null {
  const { combat, units } = world.content;
  const open = (spotId: string): boolean => standing(state, spotId) && !m.givenUp.includes(spotId);
  const wallAhead = lane.wallAt - m.progress;
  const wallNear = open(lane.def.wallSpotId) && wallAhead >= 0 && wallAhead <= combat.engageAhead;
  const endNear = lane.track.length - m.progress <= combat.engageAhead;

  if (units[u.kind].behaviour === 'hound') {
    if (wallNear) return lane.def.wallSpotId;
    // The nearest standing mill or mine within the hound's sense; the land's order breaks ties.
    let best: string | null = null, bestD = combat.houndSense + 1e-9;
    for (const spot of world.land.spots) {
      if (!world.content.buildings[spot.kind].economic || !open(spot.id)) continue;
      const d = dist(u, centreOf(footprintOf(world, spot.id)!));
      if (d < bestD) { best = spot.id; bestD = d; }
    }
    if (best) return best;
    return endNear ? CASTLE_SPOT : null;
  }

  // Raiders and rams take the buildings within reach of the lane one by one, in the order they
  // come along it: each when the enemy is level with it.
  let level: string | null = null, levelD = combat.levelWith + 1e-9;
  /** How far along the lane the next such building still to come stands. */
  let next = Infinity;
  for (const near of lane.near) {
    if (!open(near.spotId)) continue;
    const d = Math.abs(near.at - m.progress);
    if (d < levelD) { level = near.spotId; levelD = d; }
    else if (near.at > m.progress && near.at < next) next = near.at;
  }
  if (level) return level;
  // The wall and the castle wait until nothing within reach is left before them.
  if (wallNear && next > lane.wallAt) return lane.def.wallSpotId;
  if (endNear && next === Infinity) return CASTLE_SPOT;
  return null;
}

/** One step toward a building by the distance field; a standing wall in the way becomes the target instead. */
function towardSpot(world: World, frame: Frame, u: UnitState, m: EnemyMind, spotId: string): Wish {
  const { grid } = world;
  const cell = cellIndex(grid, Math.floor(u.x), Math.floor(u.y));
  const next = downhill(grid.w, grid.h, frame.cost, fieldToSpot(world, frame, spotId), cell);
  const rect = footprintOf(world, spotId)!;
  // Next to the building, or nowhere better to go: walk straight at it.
  if (next === -1 || frame.solid[next]) {
    const wall = next === -1 ? undefined : frame.wallAt.get(next);
    if (wall && wall !== spotId) {
      setTarget(m, wall, 'chase');
      return nearestInRect(u, footprintOf(world, wall)!);
    }
    return nearestInRect(u, rect);
  }
  return { x: (next % grid.w) + 0.5, y: Math.floor(next / grid.w) + 0.5 };
}

function towardPoint(world: World, frame: Frame, u: UnitState, m: EnemyMind, p: Vec): Wish {
  const { grid } = world;
  const cell = cellIndex(grid, Math.floor(u.x), Math.floor(u.y));
  const goal = cellIndex(grid, Math.floor(p.x), Math.floor(p.y));
  if (cell === goal) return p;
  const next = downhill(grid.w, grid.h, frame.cost, fieldToCell(world, frame, goal), cell);
  if (next === -1 || next === goal) return p;
  const wall = frame.wallAt.get(next);
  if (wall) {
    setTarget(m, wall, 'chase');
    return nearestInRect(u, footprintOf(world, wall)!);
  }
  return { x: (next % grid.w) + 0.5, y: Math.floor(next / grid.w) + 0.5 };
}

/**
 * The point a walking enemy heads for: a little ahead of where it has got to along its lane, on its
 * own side of the middle.
 */
function aimAlong(lane: LaneInfo, m: EnemyMind): Vec {
  const ahead = Math.min(m.progress + LOOK_AHEAD, lane.track.length);
  const mid = pointAt(lane.track, ahead), left = leftAt(lane.track, ahead);
  return { x: mid.x + left.x * m.offset, y: mid.y + left.y * m.offset };
}

/**
 * Decides what one enemy is after on this step and where it wants to move. An enemy that has its
 * target within reach stays where it is and is marked as attacking; `strike` deals the blow later
 * in the step. Units that are not enemies, the fallen and the thrown back are left alone.
 * `people` are the player's units alive on the field.
 */
export function decide(state: GameState, world: World, frame: Frame, people: readonly UnitState[], u: UnitState): Wish {
  const m = u.enemy;
  if (!m || u.hp <= 0) return null;
  u.attacking = false;
  if (isStunned(u)) return null;
  const lane = world.lanes.get(m.lane)!;
  const { combat, units } = world.content;
  const def = units[u.kind];

  // A person is let go when fallen or too far away; a building, when it is down.
  let person = m.targetUnit === null ? undefined : people.find((p) => p.id === m.targetUnit);
  if (m.targetUnit !== null && (!person || dist(u, person) > combat.peopleLeash)) {
    setTarget(m, null, 'return');
    person = undefined;
    // The grudge goes with the chase: a hound turns again only when hurt again.
    m.provokedBy = null;
  }
  if (m.targetSpot !== null && !standing(state, m.targetSpot)) setTarget(m, null, 'return');
  // An enemy sent back to its lane for getting stuck chooses again only once it is there.
  const sentBack = m.mode === 'return' && m.stuckRetried;
  // People come before buildings: an enemy at a wall turns on the king who comes near.
  if (!person && !sentBack) {
    person = pickPerson(world, frame, people, u, m);
    if (person) setTarget(m, null, 'chase', person.id);
  }
  // And those who draw the raiders on themselves come before other people.
  if (!sentBack) {
    const taunter = pickTaunter(world, frame, people, u);
    if (taunter && taunter !== person && (!person || units[person.kind].taunt === undefined)) {
      person = taunter;
      setTarget(m, null, 'chase', taunter.id);
    }
  }
  if (!person && m.targetSpot === null && !sentBack) {
    const target = pickTarget(state, world, u, m, lane);
    if (target !== null) setTarget(m, target, 'chase');
  }

  // What the enemy is after now; if that changes below, the distance measured is to the old goal.
  const mode = m.mode, target = m.targetSpot, targetUnit = m.targetUnit;
  let wish: Wish;
  let goalDistance: number;
  if (person) {
    goalDistance = dist(u, person) - units[person.kind].radius;
    if (goalDistance <= def.attack.range) {
      u.attacking = true;
      wish = null;
    } else {
      wish = towardPoint(world, frame, u, m, person);
    }
  } else if (m.targetSpot !== null) {
    const rect = footprintOf(world, m.targetSpot)!;
    goalDistance = distToRect(u, rect);
    if (goalDistance <= def.attack.range) {
      u.attacking = true;
      wish = null;
    } else {
      wish = towardSpot(world, frame, u, m, m.targetSpot);
    }
  } else if (m.mode === 'return') {
    // Back to the nearest point of the lane, and on from there.
    const nearest = project(lane.track, u);
    goalDistance = nearest.distance;
    if (goalDistance <= BACK_ON_LANE) {
      m.progress = nearest.d;
      setTarget(m, null, 'lane');
      wish = null;
    } else {
      wish = towardPoint(world, frame, u, m, pointAt(lane.track, nearest.d));
    }
  } else {
    wish = aimAlong(lane, m);
    goalDistance = lane.track.length - m.progress;
  }

  // A chase after a person is not watched: the one chased moves, and the leash ends the chase anyway.
  if (!person && m.mode === mode && m.targetSpot === target && m.targetUnit === targetUnit) {
    watchStuck(state, world, frame, u, m, lane, goalDistance);
  }
  return wish;
}

/** The blow of an enemy that stands at its target, once per attack interval. */
export function strike(state: GameState, world: World, u: UnitState): void {
  const m = u.enemy;
  if (!m || u.hp <= 0) return;
  if (u.cooldown > 0) u.cooldown -= 1;
  if (!u.attacking) return;
  const attack = world.content.units[u.kind].attack;
  if (m.targetUnit !== null) {
    const person = unitById(state, m.targetUnit);
    if (!person || person.hp <= 0) { u.attacking = false; return; }
    if (u.cooldown > 0) return;
    // A blow over an area takes everyone of that side around the one struck.
    const area = attack.area;
    const hit = area === undefined
      ? [person]
      : state.units.filter((p) => p.side === person.side && p.hp > 0 && dist(p, person) <= area);
    emit(state, { type: 'unitStruck', unitId: u.id, targetIds: hit.map((p) => p.id) });
    for (const p of hit) damageUnit(state, world, p.id, u.damage, attack.damageType, { unitId: u.id, via: 'attack' });
    u.cooldown = ticks(attack.intervalSec);
    return;
  }
  if (m.targetSpot === null) return;
  // Somebody else brought the target down earlier in this step.
  if (!standing(state, m.targetSpot)) { u.attacking = false; return; }
  if (u.cooldown > 0) return;
  emit(state, { type: 'unitAttacked', unitId: u.id, spotId: m.targetSpot });
  hitBuilding(state, world, m.targetSpot, u.damage, attack.damageType, { unitId: u.id, via: 'attack' });
  u.cooldown = ticks(attack.intervalSec);
}

/** Helps out an enemy that neither gets nearer to its goal nor attacks. */
function watchStuck(
  state: GameState, world: World, frame: Frame, u: UnitState, m: EnemyMind, lane: LaneInfo, goalDistance: number,
): void {
  const { combat, units } = world.content;
  // Close to a target that somebody is striking: a crowd waiting its turn.
  const waitingInCrowd =
    m.targetSpot !== null &&
    goalDistance <= units[u.kind].attack.range + combat.crowdDepth &&
    state.units.some((other) => other.attacking && other.enemy?.targetSpot === m.targetSpot);
  if (u.attacking || waitingInCrowd || goalDistance < m.stuckBest - NEARER) {
    // Striking, or getting on along the lane: whatever held the enemy up is behind it. The first
    // measurement after a change of goal says nothing yet.
    if (u.attacking || (m.mode === 'lane' && m.stuckBest !== NOT_MEASURED)) m.stuckRetried = false;
    if (goalDistance < m.stuckBest) m.stuckBest = goalDistance;
    m.stuckTicks = 0;
    return;
  }
  m.stuckTicks += 1;
  if (m.stuckTicks < ticks(combat.stuckSec)) return;
  if (!m.stuckRetried) {
    // First remedy: forget the target, walk back to the lane and choose again from there.
    m.stuckRetried = true;
    setTarget(m, null, 'return');
    return;
  }
  // Second remedy: give the target up for good and put the enemy on the nearest free point of its lane.
  const given = m.targetSpot;
  if (given !== null && given !== CASTLE_SPOT) m.givenUp.push(given);
  emit(state, { type: 'unitUnstuck', unitId: u.id, x: u.x, y: u.y, spotId: given });
  let d = project(lane.track, u).d;
  let back = pointAt(lane.track, d);
  while (d > 0 && frame.solid[cellIndex(world.grid, Math.floor(back.x), Math.floor(back.y))]) {
    d = Math.max(0, d - 0.5);
    back = pointAt(lane.track, d);
  }
  u.x = back.x;
  u.y = back.y;
  m.progress = d;
  m.stuckRetried = false;
  setTarget(m, null, 'lane');
}

/**
 * Moves a walking enemy's place along its lane forward, at the enemy's own speed, for as long as the
 * enemy keeps up with the point it heads for. The place is counted along the lane rather than
 * measured from where the enemy stands: on the inside of a bend the nearest point of the lane lies
 * behind, and an enemy that measured would never get round.
 */
export function noteProgress(world: World, u: UnitState): void {
  const m = u.enemy;
  if (!m || m.mode !== 'lane' || u.hp <= 0 || isStunned(u)) return;
  const lane = world.lanes.get(m.lane)!;
  if (dist(u, aimAlong(lane, m)) <= KEEPS_UP) m.progress = Math.min(m.progress + u.speed / TICKS_PER_SECOND, lane.track.length);
}
```

- [ ] **Step 4: Запустить весь набор и проверку типов**

Run: `npm test && npm run typecheck`
Expected: PASS, 38 файлов, 455 тестов (20 новых).

- [ ] **Step 5: Commit**

```bash
git add src/sim/enemies.ts tests/squads/enemies.test.ts
git commit -m "feat(sim): shieldbearers draw the raiders on themselves; whole nights with squads"
```

---

## Что получает план 7

**Готово:**
- Отряд как запись `state.squads[казарма]` с точкой `post`; бойцы стоят вокруг неё и возвращаются к ней сами. Приказ «в точку» — это смена `post`; приказ «к казарме» — `post = defaultPost(state, world, spotId)`. Места в строю вокруг любой точки всегда на открытых клетках (`slotPoint`).
- `muster` уважает уже существующую запись отряда: точку, заданную игроком, он не трогает; повторный сбор ничего не меняет; порядок бойцов в `state.units` после сбора всегда один и тот же.
- Короля бойцы не сдвигают: отряд, идущий за королём, не толкает его вперёд.
- Ходьба своих по сетке (`fieldToCellAlly`), проход своих сквозь своих.

**Что план 7 меняет и добавляет:**

| Что | Сейчас | В плане 7 |
|---|---|---|
| `SquadState` | `{ post }` | добавляется режим: держит место или идёт за королём |
| Команды | `move`, `ability` | приказ отряду или всем отрядам: в точку, за королём, к казарме; отказ для точки, куда нельзя встать |
| Сохранение | отряды не сохраняются | места и режимы отрядов; версия формата |
| Точка отряда на непроходимой клетке | не бывает | здание построено на точке отряда — точка сдвигается |
| Поводок | от точки отряда | в режиме «за королём» — от короля |

**О чём помнить:**
- Баланс этим планом не настраивается. Пробный прогон (три расстановки, все десять ночей, по 12 зёрен — 360 ночей; король стоит на месте): ни одной зависшей ночи, защита от зависания не сработала ни разу, самая длинная ночь — 179 секунд. Четыре отряда первого уровня без башен и без короля выигрывают ночи 1–4 и 7 и проигрывают 5, 6, 8–10; с четырьмя башнями и стенами — все, кроме 8 и 10. Исход ночи от зерна не зависел ни разу: случайность расписания мала, и план 8 должен решить, хватает ли её. Цели темпа проверяет план 8.
- До правок ревью в таком же прогоне один раз сработала защита от зависания: щитоносцы и толпа латников вытолкнули таран, который людей не замечает, с его линии. Если план 8 увидит такое снова, тарану даётся вес больше, чем у людей. Тест целых ночей допускает один такой случай за ночь.
- Отряд держит место у казармы, а казармы первой земли стоят в поле у линий. Пока нет приказов, отвести отряд за стену нельзя — играть этим планом можно, но расставлять нельзя.
- Свои ходят сквозь свои стены, поэтому боец с клинком выходит на врага у стены и встаёт в проходе; там его бьют, а стену — нет. Это задумано (ворота), но в прогоне баланса стоит посмотреть, не слишком ли выгодно держать щитоносцев за стеной.
- `soldierSense` 3 клетки и радиус провокации 2,5 — стартовые числа; первое определяет, с какого расстояния отряд у линии ввязывается в бой.
