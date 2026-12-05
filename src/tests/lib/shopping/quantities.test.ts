import { dimensionOf, sumQuantities } from '@/lib/shopping/quantities';
import { describe, expect, it } from 'vitest';

const q = (
  quantity: number | null,
  unit: 'KG' | 'G' | 'L' | 'ML' | 'PCS' | null
) => ({
  quantity,
  unit,
});

describe('sumQuantities', () => {
  it('adds grams to kilograms and shows the larger unit from 1 of it', () => {
    expect(sumQuantities([q(1, 'KG'), q(400, 'G')])).toEqual([
      { quantity: 1.4, unit: 'KG' },
    ]);
  });

  it('stays in grams below 1 kg', () => {
    expect(sumQuantities([q(0.5, 'KG'), q(400, 'G')])).toEqual([
      { quantity: 900, unit: 'G' },
    ]);
  });

  it('adds without float drift', () => {
    expect(sumQuantities([q(0.1, 'KG'), q(0.2, 'KG')])).toEqual([
      { quantity: 300, unit: 'G' },
    ]);
    expect(sumQuantities([q(0.5, 'KG'), q(0.5, 'KG')])).toEqual([
      { quantity: 1, unit: 'KG' },
    ]);
  });

  it('keeps grams when kilograms would need a 4th decimal', () => {
    expect(sumQuantities([q(1000.5, 'G')])).toEqual([
      { quantity: 1000.5, unit: 'G' },
    ]);
  });

  it('adds millilitres to litres', () => {
    expect(sumQuantities([q(0.3, 'L'), q(200, 'ML')])).toEqual([
      { quantity: 500, unit: 'ML' },
    ]);
  });

  it('gives one sum per dimension, mass before count', () => {
    expect(sumQuantities([q(2, 'PCS'), q(1, 'KG'), q(0.25, 'PCS')])).toEqual([
      { quantity: 1, unit: 'KG' },
      { quantity: 2.25, unit: 'PCS' },
    ]);
  });

  it('adds nothing for parts without a quantity or a unit', () => {
    expect(sumQuantities([q(null, null)])).toEqual([]);
    expect(sumQuantities([])).toEqual([]);
    expect(sumQuantities([q(3, null)])).toEqual([]);
  });
});

describe('dimensionOf', () => {
  it('maps each unit to its dimension', () => {
    expect(dimensionOf('KG')).toBe('mass');
    expect(dimensionOf('G')).toBe('mass');
    expect(dimensionOf('L')).toBe('volume');
    expect(dimensionOf('ML')).toBe('volume');
    expect(dimensionOf('PCS')).toBe('count');
  });
});
