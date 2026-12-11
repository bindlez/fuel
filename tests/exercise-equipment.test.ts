import { describe, expect, test } from 'bun:test';
import {
  EQUIPMENT_LABELS,
  EXERCISES,
  equipmentLabel,
  exerciseEquipment,
} from '../src/data/exercises';

describe('exercise equipment', () => {
  test('every library exercise declares a supported and labelled equipment type', () => {
    const supported = new Set(Object.keys(EQUIPMENT_LABELS));
    expect(EXERCISES.every((exercise) => supported.has(exercise.equipment))).toBe(true);
    expect(new Set(EXERCISES.map((exercise) => exercise.equipment)).size).toBe(5);
  });

  test('resolves equipment by library id or imported name', () => {
    expect(exerciseEquipment({ id: 'bench-press', name: 'Ignored name' })).toBe('barbell');
    expect(exerciseEquipment({ id: 'demo-ex-0-0', name: 'Back squat' })).toBe('barbell');
    expect(exerciseEquipment({ id: 'imported-1', name: '  Incline Dumbbell Press ' })).toBe(
      'dumbbell'
    );
    expect(exerciseEquipment({ id: 'custom-1', name: 'My move' })).toBeNull();
  });

  test('labels known equipment and leaves custom moves unlabelled', () => {
    expect(equipmentLabel('barbell')).toBe('Barbell');
    expect(equipmentLabel('dumbbell')).toBe('Dumbbell');
    expect(equipmentLabel('bodyweight')).toBe('Bodyweight');
    expect(equipmentLabel(null)).toBe('');
  });

  test('a name match resolves a custom id, but an unknown move stays unknown', () => {
    expect(exerciseEquipment({ id: 'imported-bench', name: 'Bench press' })).toBe('barbell');
    expect(exerciseEquipment({ id: 'custom', name: 'Sled push' })).toBeNull();
  });
});
