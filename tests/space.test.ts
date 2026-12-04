import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../src/data/db';
import { addItem, getItem, setItemSize } from '../src/data/items';
import { distanceInches, projectToScreen } from '../src/domain/space';

describe('distance in the room', () => {
  it('converts metres to inches', () => {
    expect(distanceInches({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 })).toBeCloseTo(39.3701);
    // A credit card is 85.6 mm long.
    expect(distanceInches({ x: 0.2, y: 0, z: -0.5 }, { x: 0.2856, y: 0, z: -0.5 })).toBeCloseTo(3.37, 2);
  });

  it('measures along any direction, in either order', () => {
    const a = { x: 0.1, y: -0.3, z: -0.6 };
    const b = { x: 0.1 + 0.06, y: -0.3 + 0.08, z: -0.6 + 0.24 }; // 0.26 m apart
    expect(distanceInches(a, b)).toBeCloseTo(0.26 * 39.3701);
    expect(distanceInches(b, a)).toBeCloseTo(distanceInches(a, b));
    expect(distanceInches(a, a)).toBe(0);
  });
});

describe('placing a point in the room on the screen', () => {
  // A camera at the origin looking down the negative z axis, as AR systems arrange it.
  const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  /** A simple lens: 90 degrees top to bottom, on a screen `aspect` times as wide as tall. */
  const lens = (aspect: number) => {
    const near = 0.1;
    const far = 100;
    return [1 / aspect, 0, 0, 0, 0, 1, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0];
  };

  it('puts a point straight ahead in the middle of the screen', () => {
    const at = projectToScreen({ x: 0, y: 0, z: -1 }, identity, lens(0.5))!;
    expect(at.x).toBeCloseTo(0.5);
    expect(at.y).toBeCloseTo(0.5);
  });

  it('puts points to the right and above where they should appear', () => {
    // With a 90 degree lens, a point as far up as it is ahead sits on the top edge.
    const top = projectToScreen({ x: 0, y: 1, z: -1 }, identity, lens(1))!;
    expect(top.x).toBeCloseTo(0.5);
    expect(top.y).toBeCloseTo(0);
    const right = projectToScreen({ x: 0.5, y: 0, z: -1 }, identity, lens(1))!;
    expect(right.x).toBeCloseTo(0.75);
    expect(right.y).toBeCloseTo(0.5);
    const lowLeft = projectToScreen({ x: -0.5, y: -0.5, z: -1 }, identity, lens(1))!;
    expect(lowLeft.x).toBeCloseTo(0.25);
    expect(lowLeft.y).toBeCloseTo(0.75);
  });

  it('follows the camera when it moves', () => {
    // The camera has stepped 0.5 m to the right, so the same point now appears left of centre.
    const steppedRight = [...identity];
    steppedRight[12] = -0.5;
    const at = projectToScreen({ x: 0, y: 0, z: -1 }, steppedRight, lens(1))!;
    expect(at.x).toBeCloseTo(0.25);
  });

  it('hides points behind the camera or far off screen', () => {
    expect(projectToScreen({ x: 0, y: 0, z: 1 }, identity, lens(1))).toBeNull();
    expect(projectToScreen({ x: 0, y: 0, z: 0 }, identity, lens(1))).toBeNull();
    expect(projectToScreen({ x: 5, y: 0, z: -1 }, identity, lens(1))).toBeNull();
    // Just off the edge still gets a position, so a line to it can run off screen.
    expect(projectToScreen({ x: 1.2, y: 0, z: -1 }, identity, lens(1))).not.toBeNull();
  });
});

describe('saving one measurement at a time', () => {
  beforeEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('saves just a width and keeps the height already recorded', async () => {
    const item = await addItem({ kind: 'receptacle', name: 'Vase', details: { heightIn: 9, notes: 'n' }, reusable: true });
    await setItemSize(item.id, { widthIn: 4.2 });
    expect((await getItem(item.id))?.details).toEqual({ heightIn: 9, notes: 'n', widthIn: 4.2 });
    await setItemSize(item.id, { heightIn: 9.4 });
    expect((await getItem(item.id))?.details).toEqual({ heightIn: 9.4, notes: 'n', widthIn: 4.2 });
  });

  it('refuses nothing at all, zero, and negative sizes', async () => {
    const item = await addItem({ kind: 'receptacle', name: 'Vase', details: { heightIn: 9 }, reusable: true });
    await expect(setItemSize(item.id, {})).rejects.toThrow();
    await expect(setItemSize(item.id, { widthIn: 0 })).rejects.toThrow();
    await expect(setItemSize(item.id, { widthIn: 4, heightIn: -1 })).rejects.toThrow();
    expect((await getItem(item.id))?.details).toEqual({ heightIn: 9 });
  });
});
