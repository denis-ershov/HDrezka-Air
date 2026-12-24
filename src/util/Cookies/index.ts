import { Cookie, parse, splitCookiesString } from 'set-cookie-parser';
import { isCloudflareCookie } from 'Util/Cloudflare/challenge';
import { storage } from 'Util/Storage';

export function parseCookies(cookieString: string): Record<string, Cookie> {
  const cookies: Record<string, Cookie> = {};

  if (!cookieString) {
    return cookies;
  }

  // RN merges multiple Set-Cookie headers into one comma-joined string.
  // set-cookie-parser splits it correctly even when cookie names contain
  // '.' or '-' (e.g. techaro.lol-anubis-auth), which a plain regex cannot.
  parse(splitCookiesString(cookieString), { decodeValues: false }).forEach((cookie) => {
    cookies[cookie.name] = cookie;
  });

  return cookies;
}

export function buildCookieString(cookies: Record<string, Cookie>): string {
  return Object.entries(cookies)
    .map(([name, cookie]) => `${name}=${cookie.value}`)
    .join('; ');
}

export function isCookieExpired(cookie: Cookie): boolean {
  if (cookie.expires) {
    return new Date(cookie.expires) <= new Date();
  }

  return false;
}

export class CookiesManager {
  private cookieMap = new Map<string, Record<string, Cookie>>();

  constructor() {
    this.cookieMap = new Map();
  }

  public get(hostname: string) {
    if (!this.cookieMap.has(hostname)) {
      const dbCookies = (storage.getCookiesStorage().load(hostname) || {}) as Record<string, Cookie>;
      this.cookieMap.set(hostname, dbCookies);
    }

    return this.cookieMap.get(hostname);
  }

  public set(hostname: string, cookies: Record<string, Cookie>) {
    this.cookieMap.set(hostname, cookies);
    storage.getCookiesStorage().save(hostname, cookies);
  }

  public reset() {
    this.cookieMap.clear();
    storage.resetCookies();
  }
}

export const cookiesManager = new CookiesManager();

export function clearChallengeCookies(hostname: string) {
  const jar = cookiesManager.get(hostname) ?? {};
  cookiesManager.set(hostname, Object.fromEntries(
    Object.entries(jar).filter(([key]) => !isCloudflareCookie(key))
  ));
}

export const setCookies = (hostname: string, res: Response) => {
  const existingCookies = cookiesManager.get(hostname) || {};

  const newCookies = parseCookies(res.headers.get('Set-Cookie') || '');

  // Update the existing cookies with new ones
  const combinedCookies = { ...existingCookies, ...newCookies };

  // Filter out expired cookies
  const validNewCookies = Object.entries(combinedCookies)
    .filter(([, cookie]) => !isCookieExpired(cookie))
    .reduce(
      (acc, [name, cookie]) => {
        acc[name] = cookie;

        return acc;
      },
      {} as Record<string, Cookie>
    );

  cookiesManager.set(hostname, validNewCookies);
};

/**
 * Seeds a cookie the server never sent us. `customFetch` builds the `Cookie`
 * header from the jar and overwrites whatever a caller passed in its headers,
 * so this is the only way to add one for an endpoint that gates on it.
 */
export const setCookie = (hostname: string, name: string, value: string) => {
  const cookies = cookiesManager.get(hostname) || {};

  if (cookies[name]?.value === value) {
    return;
  }

  cookiesManager.set(hostname, {
    ...cookies,
    [name]: { name, value },
  });
};

export const buildCookies = (hostname: string) => {
  return buildCookieString(cookiesManager.get(hostname) || {});
};