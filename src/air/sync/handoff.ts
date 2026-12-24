import { validateHandoffUrl } from 'Air/sync/progressSync';
import { parseDeepLink } from 'Api/linking';
import { FILM_SCREEN } from 'Navigation/navigationRoutes';

// Pass only a film path to the configured mirror. Never forward the sender's host or query.
export function resolveHandoff(url: string, positionSec: number) {
  const safeUrl = validateHandoffUrl(url);
  if (!safeUrl || !Number.isFinite(positionSec) || positionSec < 0 || positionSec > 86400) {
    return null;
  }
  const target = parseDeepLink(safeUrl);
  if (target?.kind !== 'navigate' || target.screen !== FILM_SCREEN) {
    return null;
  }
  const episode = safeUrl.match(/[#&?](?:t:\d+-)?s[:=](\d+)[-&]e[:=](\d+)(?:$|[&#-])/i);

  return {
    link: target.params.link,
    handoff: { positionSec, season: episode?.[1], episode: episode?.[2] },
  };
}
