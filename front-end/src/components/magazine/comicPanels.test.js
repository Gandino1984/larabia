import { describe, it, expect } from 'vitest';
import { panelRatio, hasImage, panelsToWaitFor } from './comicPanels';

const strip = (id, width = 16000, height = 1000) => ({ id_block: id, image_url: `/uploads/${id}.webp`, image_size: { width, height } });
const ids = (list) => list.map((p) => p.id_block);

describe('panelRatio', () => {
  it('is width / height, or null when unknown', () => {
    expect(panelRatio(strip(1))).toBe(16);
    expect(panelRatio({ image_url: '/x.webp' })).toBeNull();
    expect(panelRatio({ image_size: null })).toBeNull();
    expect(panelRatio({ image_size: { width: 0, height: 10 } })).toBeNull();
  });
});

describe('panelsToWaitFor', () => {
  it('long strips: only the first one', () => {
    expect(ids(panelsToWaitFor([strip(1), strip(2), strip(3)], 0, 2))).toEqual([1]);
  });
  it('from where the reading was left', () => {
    expect(ids(panelsToWaitFor([strip(1), strip(2), strip(3)], 1, 2))).toEqual([2]);
  });
  it('a saved place that no longer exists: from the start', () => {
    expect(ids(panelsToWaitFor([strip(1), strip(2)], 9, 2))).toEqual([1]);
    expect(ids(panelsToWaitFor([strip(1), strip(2)], -1, 2))).toEqual([1]);
  });
  it('small panels: as many as fill the screen', () => {
    const page = (id) => strip(id, 700, 1000);
    expect(ids(panelsToWaitFor([page(1), page(2), page(3), page(4)], 0, 2))).toEqual([1, 2, 3]);
  });
  it('panels of unknown size are always waited for', () => {
    expect(ids(panelsToWaitFor([strip(1), strip(2), { id_block: 3, image_url: 'https://x/3.jpg' }], 0, 2))).toEqual([1, 3]);
  });
  it('embeds and paisajes have no image to wait for', () => {
    const embed = { id_block: 1, image_url: '/a.webp', interaction_type: 'iframe' };
    const paisaje = { id_block: 2, image_url: '/b.webp', soundscape_data: '{}' };
    expect(hasImage(embed) || hasImage(paisaje) || hasImage({ image_url: '' })).toBe(false);
    expect(ids(panelsToWaitFor([embed, paisaje, strip(3)], 0, 1.5))).toEqual([]);
    expect(ids(panelsToWaitFor([embed, paisaje, strip(3)], 0, 2.5))).toEqual([3]);
  });
});
