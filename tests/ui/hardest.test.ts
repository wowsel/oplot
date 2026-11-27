import { describe, expect, it } from 'vitest';
import { hardestLine } from '../../src/ui/Result';
import { UI } from '../../src/ui/strings';

describe('the hardest night of the result', () => {
  it('is the night the castle was left weakest, when the castle was hurt', () => {
    expect(hardestLine({ night: 7, castleLeft: 0.42 }, [0, 0, 250])).toBe(UI.hardestNight(7, 42));
  });

  it('with the castle never hurt is the night that cost the most points — not the first night «with 100%»', () => {
    // The owner's battle: nights 7, 9 and 10 carried penalties, the castle kept all its health.
    const losses = [0, 0, 0, 0, 0, 0, 50, 0, 50, 250];
    expect(hardestLine({ night: 1, castleLeft: 1 }, losses)).toBe(UI.hardestByLoss(10, 250));
    // The first of equal losses.
    expect(hardestLine({ night: 1, castleLeft: 1 }, [0, 50, 50])).toBe(UI.hardestByLoss(2, 50));
  });

  it('with nothing lost at all says the castle was never touched', () => {
    expect(hardestLine({ night: 1, castleLeft: 1 }, [0, 0, 0])).toBe(UI.castleUntouched);
    expect(hardestLine({ night: 1, castleLeft: 0.999 }, [])).toBe(UI.castleUntouched);
  });
});
