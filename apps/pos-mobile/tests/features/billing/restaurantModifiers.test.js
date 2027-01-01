import { expect, test } from 'bun:test';
import {
  modifierAdjustment,
  restaurantModifiers,
  toggleRestaurantModifier,
} from '@indyzai/feature-billing/domain/restaurantModifiers';

const modifiers = [
  { id: 'small', label: 'Small', group: 'size', price: 0, singleSelect: true },
  { id: 'large', label: 'Large', group: 'size', price: 20, singleSelect: true },
  { id: 'cheese', label: 'Cheese', group: 'addon', price: 10 },
];

test('uses configured modifiers and rejects invalid or duplicate records', () => {
  expect(restaurantModifiers({ modifiers: [...modifiers, modifiers[0], { id: '', label: '' }] })).toEqual(
    modifiers,
  );
  expect(restaurantModifiers(undefined)).toEqual([]);
});

test('single-select groups replace their previous selection', () => {
  expect(toggleRestaurantModifier(['small', 'cheese'], modifiers[1], modifiers)).toEqual(['cheese', 'large']);
  expect(toggleRestaurantModifier(['cheese'], modifiers[2], modifiers)).toEqual([]);
});

test('offers the store groups after the modifiers of the dish', () => {
  const groups = [
    {
      id: 'g',
      name: 'Spice',
      selection: 'SINGLE',
      sortOrder: 0,
      modifiers: [{ id: 'mild', name: 'Mild', priceDelta: -5, sortOrder: 0 }],
    },
  ];
  expect(restaurantModifiers({ modifiers: [modifiers[2]] }, groups)).toEqual([
    modifiers[2],
    { id: 'mild', label: 'Mild', group: 'Spice', price: -5, singleSelect: true },
  ]);
});

test('choices never take a dish below zero', () => {
  expect(modifierAdjustment(100, [modifiers[1], modifiers[2]])).toBe(30);
  expect(modifierAdjustment(3, [{ id: 'mild', label: 'Mild', price: -5 }])).toBe(-3);
});
