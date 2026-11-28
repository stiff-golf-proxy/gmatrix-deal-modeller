import { describe, expect, it } from 'vitest';
import { niceTicks, spreadLabels } from './chart-scale';

describe('chart helpers', () => {
  it('nice ticks include zero and round steps', () => {
    expect(niceTicks(-280_000, 676_000)).toEqual([-400000, -200000, 0, 200000, 400000, 600000, 800000]);
    expect(niceTicks(0, 95)).toEqual([0, 20, 40, 60, 80, 100]);
    expect(niceTicks(0, 0)).toEqual([0]);
  });
  it('spreads labels that collide, keeping order', () => {
    expect(spreadLabels([100, 104, 300])).toEqual([100, 114, 300]);
    expect(spreadLabels([50, 40, 45])).toEqual([68, 40, 54]);
  });
});
