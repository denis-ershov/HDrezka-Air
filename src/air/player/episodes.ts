import type { FilmVoiceInterface } from 'Type/FilmVoice.interface';

export function adjacentEpisode(voice: FilmVoiceInterface, direction: 1 | -1) {
  const { seasons = [], lastSeasonId, lastEpisodeId } = voice;
  let index = seasons.findIndex((s) => s.seasonId === lastSeasonId);
  let episode = seasons[index]?.episodes.findIndex((e) => e.episodeId === lastEpisodeId) ?? -1;
  if (episode < 0) {
    return null;
  }
  episode += direction;
  while (seasons[index]) {
    const { seasonId, episodes } = seasons[index];
    if (episodes[episode]) {
      return { seasonId, episodeId: episodes[episode].episodeId };
    }
    index += direction;
    episode = direction === 1 ? 0 : (seasons[index]?.episodes.length ?? 0) - 1;
  }

  return null;
}
