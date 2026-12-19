import { describe, it, expect } from 'vitest';
import config from '../vite.config.js';
import { autoQualityFor } from '../src/render/scene.js';

describe('production build configuration', () => {
  it('uses relative asset paths so dist/ works from any subpath', () => {
    expect(config.base).toBe('./');
    expect(config.build?.outDir).toBe('dist');
  });
});

describe('renderer auto quality', () => {
  it('returns medium on WebGL2 without WebGPU and high on WebGPU', () => {
    expect(autoQualityFor('webgl2')).toBe('medium');
    expect(autoQualityFor('webgpu')).toBe('high');
    expect(autoQualityFor(undefined)).toBe('medium');
  });
});
