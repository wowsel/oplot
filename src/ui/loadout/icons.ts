/**
 * The signs of the perks: line drawings in a field of 40 by 40, as path data. The only thing the
 * screen knows about a perk by its id; a perk without a sign here gets the first letter of its name.
 */
export const ICONS: Readonly<Record<string, string>> = {
  // A bow drawn, the arrow on the string.
  royalBow: 'M13 6 Q31 20 13 34 M13 6 L13 34 M6 20 H32 M27 15 L32 20 L27 25',
  // A soldier coming round again.
  reserve: 'M31 20 A11 11 0 1 1 26 11 M26 4 V11 H19 M20 16 V24 M16 20 H24',
  // A tower behind a shield.
  lastStand: 'M20 5 L33 10 V20 Q33 30 20 36 Q7 30 7 20 V10 Z M14 26 V17 H17 V20 H23 V17 H26 V26 Z',
  // A banner on its pole.
  banner: 'M11 5 V36 M11 7 H31 L25 13 L31 19 H11',
  // A whirl.
  whirlwind: 'M20 20 A3 3 0 1 1 23 23 A7 7 0 1 1 13 20 A11 11 0 1 1 31 24',
  // A heart in a shield.
  unbreakable: 'M20 5 L33 10 V20 Q33 30 20 36 Q7 30 7 20 V10 Z M20 28 L14 21 A3.4 3.4 0 0 1 20 17 A3.4 3.4 0 0 1 26 21 Z',
  // A spear thrown forward.
  charge: 'M7 33 L33 7 M33 7 L24 9 M33 7 L31 16 M5 22 H13 M9 14 H16',
  // Laid bricks.
  masons: 'M6 13 H34 V31 H6 Z M6 22 H34 M20 13 V22 M13 22 V31 M27 22 V31',
  // Three stakes.
  stakes: 'M8 35 L12 10 L16 35 M17 35 L21 5 L25 35 M26 35 L30 12 L33 35',
  // An ear of wheat.
  farming: 'M20 36 V10 M20 10 Q16 6 20 3 Q24 6 20 10 M20 17 Q13 16 12 10 Q18 10 20 17 M20 17 Q27 16 28 10 Q22 10 20 17 M20 25 Q13 24 12 18 Q18 18 20 25 M20 25 Q27 24 28 18 Q22 18 20 25',
  // A coin handed over.
  loan: 'M20 5 A11 11 0 1 0 20.01 5 M20 10 V22 M16 13 H22 A2.5 2.5 0 0 1 22 18 H17 M8 33 H32 M27 29 L32 33 L27 37',
  treasury: 'M20 7 A12 12 0 1 0 20.01 7 M20 12 V26 M16 15 H22 A3 3 0 0 1 22 21 H17',
  // A cup.
  trophies: 'M13 7 H27 V15 A7 7 0 0 1 13 15 Z M13 9 H8 A5 5 0 0 0 13 17 M27 9 H32 A5 5 0 0 1 27 17 M20 22 V30 M13 33 H27',
  // A coin kept safe.
  insurance: 'M20 7 A12 12 0 1 0 20.01 7 M14 20 L18 25 L27 14',
};

/** The sign of a perk, or null when it has none of its own. */
export const iconOf = (id: string): string | null => (Object.hasOwn(ICONS, id) ? ICONS[id] : null);
