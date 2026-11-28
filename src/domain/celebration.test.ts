import { describe, expect, it } from "vitest";
import {
  CELEBRATION_MS,
  celebrationParticles,
  PARTICLE_COUNTS,
  PARTICLE_MS,
} from "./celebration";

describe("celebrationParticles", () => {
  it("大きめは30個、小さめは12個", () => {
    expect(celebrationParticles("big")).toHaveLength(30);
    expect(celebrationParticles("small")).toHaveLength(12);
    expect(PARTICLE_COUNTS).toEqual({ big: 30, small: 12 });
  });

  it("同じ種なら毎回同じ並びで、種が違えば並びも違う", () => {
    expect(celebrationParticles("big", 7)).toEqual(celebrationParticles("big", 7));
    expect(celebrationParticles("big", 7)).not.toEqual(celebrationParticles("big", 8));
    expect(celebrationParticles("small")).toEqual(celebrationParticles("small", 1));
  });

  it("どの値も決まった範囲にあり、最後の粒も演出の時間内に消える", () => {
    for (const particle of celebrationParticles("big", 3)) {
      expect(particle.x).toBeGreaterThanOrEqual(0);
      expect(particle.x).toBeLessThan(1.001);
      expect(particle.y).toBeGreaterThanOrEqual(0);
      expect(particle.y).toBeLessThan(1.001);
      expect(particle.scale).toBeGreaterThanOrEqual(0.6);
      expect(particle.scale).toBeLessThanOrEqual(1.4);
      expect(particle.delay).toBeGreaterThanOrEqual(0);
      expect(particle.delay + PARTICLE_MS).toBeLessThanOrEqual(CELEBRATION_MS);
      expect(Math.abs(particle.drift)).toBeLessThanOrEqual(1);
      expect(Math.abs(particle.turn)).toBeLessThanOrEqual(1);
    }
  });

  it("位置がばらけていて、3種類の粒が順に混ざる", () => {
    const particles = celebrationParticles("big", 5);
    const xs = particles.map((particle) => particle.x);
    expect(Math.min(...xs)).toBeLessThan(0.2);
    expect(Math.max(...xs)).toBeGreaterThan(0.8);
    expect(new Set(particles.map((particle) => particle.delay)).size).toBeGreaterThan(10);
    expect(particles.slice(0, 6).map((particle) => particle.variant)).toEqual([0, 1, 2, 0, 1, 2]);
  });
});
