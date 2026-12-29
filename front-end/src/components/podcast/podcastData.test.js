// @vitest-environment jsdom
// front-end/src/components/podcast/podcastData.test.js
import { describe, expect, it } from 'vitest';
import { clock, isTranscriptPublished, podcastForSave, podcastShelves } from './podcastData';

const one = (id, day, project = null, extra = {}) => ({
  id_article: id, project_id: project, status_article: 'published', date_published: `2026-12-${day}T10:00:00Z`, podcast: { episode: null, duration: 60 }, ...extra
});
const ids = (list) => list.map((a) => a.id_article);

describe('podcastShelves', () => {
  it('has nothing to show without podcasts', () => {
    expect(podcastShelves([], [])).toEqual({ latest: null, series: [], loose: [] });
    expect(podcastShelves([one(1, '10', null, { podcast: null })]).latest).toBe(null);
  });
  it('leaves drafts out', () => {
    const { latest, loose } = podcastShelves([one(1, '10'), one(2, '20', null, { status_article: 'draft' })]);
    expect(latest.id_article).toBe(1);
    expect(loose).toEqual([]);
  });
  it('gives the newest, the series by their last episode and the loose ones', () => {
    const { latest, series, loose } = podcastShelves([
      one(1, '01', 7), one(2, '05', 7), one(3, '02', 8), one(4, '20', 8), one(5, '10'), one(6, '03', 9)
    ], [{ id_project: 9, format_project: 'poesía' }]);
    expect(latest.id_article).toBe(4);
    expect(series.map((s) => [s.id, ids(s.episodes)])).toEqual([[8, [4, 3]], [7, [2, 1]]]);
    expect(ids(loose)).toEqual([5, 6]); // one podcast in a poetry project isn't a series
  });
  it('doesn’t say the newest twice when it stands alone', () => {
    const only = podcastShelves([one(1, '10', 7)], [{ id_project: 7, format_project: 'podcast' }]);
    expect(only.series).toEqual([]);
    expect(only.loose).toEqual([]);
    const two = podcastShelves([one(1, '10', 7), one(2, '12')], [{ id_project: 7, format_project: 'podcast' }]);
    expect(two.series.map((s) => s.id)).toEqual([7]);
  });
});

describe('publishing the transcript', () => {
  it('is yes until its author says no', () => {
    expect([null, {}, '{"audioId":"a"}', { transcript: true }].map(isTranscriptPublished)).toEqual([true, true, true, true]);
    expect([{ transcript: false }, '{"audioId":"a","transcript":false}'].map(isTranscriptPublished)).toEqual([false, false]);
  });
  it('is saved, and written the same way before and after going to the server', () => {
    const editing = { audioId: 'a', episode: 2, reviewed: true, transcript: false };
    const saved = podcastForSave(editing);
    expect(JSON.parse(saved)).toEqual(editing);
    expect(podcastForSave('{"v":1,"audioId":"a","episode":2,"reviewed":true,"transcript":false}')).toBe(saved);
  });
  it('opening one from before the choice changes nothing', () => {
    expect(podcastForSave('{"v":1,"audioId":"a","episode":2,"reviewed":false}'))
      .toBe(podcastForSave('{"v":1,"audioId":"a","episode":2,"reviewed":false,"transcript":true}'));
  });
});

it('writes the time', () => {
  expect([0, 65, 3725].map(clock)).toEqual(['0:00', '1:05', '1:02:05']);
});
