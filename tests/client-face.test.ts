import { describe, expect, it } from 'vitest';
import { ClientFace } from '../src/application/client-face';
import type { Emotion } from '../src/domain/ids';

const delighted: Emotion = 'delighted';
const doubtful: Emotion = 'doubtful';
const neutral: Emotion = 'neutral';
const happy: Emotion = 'happy';

describe('ClientFace', () => {
  it('shows the mood while nothing was picked', () => {
    const face = new ClientFace(() => 1500);
    expect(face.current(neutral, 0)).toBe(neutral);
    expect(face.remainingMs(0)).toBe(0);
  });

  it('holds the reaction for the hold time, then returns to the mood', () => {
    const face = new ClientFace(() => 1500);
    face.react(delighted, 1000);
    expect(face.current(happy, 1000)).toBe(delighted);
    expect(face.current(happy, 2499)).toBe(delighted);
    expect(face.remainingMs(1500)).toBe(1000);
    expect(face.current(happy, 2500)).toBe(happy);
    expect(face.remainingMs(2500)).toBe(0);
  });

  it('restarts the count on a new pick and shows the newest reaction', () => {
    const face = new ClientFace(() => 1500);
    face.react(delighted, 0);
    face.react(doubtful, 1000);
    expect(face.current(neutral, 2000)).toBe(doubtful);
    expect(face.current(neutral, 2400)).toBe(doubtful);
    expect(face.current(neutral, 2500)).toBe(neutral);
  });

  it('follows the mood as it changes after the hold; asking does not extend the hold', () => {
    const face = new ClientFace(() => 1500);
    face.react(delighted, 0);
    expect(face.current(neutral, 1000)).toBe(delighted);
    expect(face.current(happy, 1600)).toBe(happy);
    expect(face.current(neutral, 1700)).toBe(neutral);
  });

  it('reads the hold time live, so the slider acts on a reaction already shown', () => {
    let hold = 1500;
    const face = new ClientFace(() => hold);
    face.react(delighted, 0);
    hold = 500;
    expect(face.current(neutral, 600)).toBe(neutral);
    hold = 5000;
    expect(face.current(neutral, 600)).toBe(delighted);
  });

  it('forgets the reaction on reset', () => {
    const face = new ClientFace(() => 1500);
    face.react(delighted, 0);
    face.reset();
    expect(face.current(neutral, 10)).toBe(neutral);
  });
});
