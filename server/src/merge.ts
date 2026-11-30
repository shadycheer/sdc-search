// 把各个来源、各个搜索词搜回来的结果合成一份：同一个链接只留一条，再按相关度排序。
export interface Item {
  /** 网盘类型：quark、baidu、magnet … */
  type: string;
  url: string;
  password: string;
  title: string;
  /** 发布时间（ISO），不知道就是空字符串 */
  time: string;
  /** 来自哪里，比如 tg:频道名、plugin:站名 */
  source: string;
}
export interface Merged extends Omit<Item, 'source'> {
  /** 有多少个来源给出了这个链接 */
  sources: string[];
  score: number;
}

/** 同一个分享的不同写法算同一条：去掉协议、www、结尾斜杠和无关参数；磁力只看哈希值。 */
export function linkKey(url: string): string {
  const magnet = url.match(/btih:([0-9a-z]+)/i);
  if (magnet) return `magnet:${magnet[1].toLowerCase()}`;
  const u = URL.parse(url);
  if (!u) return url.trim().toLowerCase();
  return `${u.host.replace(/^www\./, '')}${u.pathname.replace(/\/+$/, '')}${u.hash.startsWith('#/') ? u.hash : ''}`;
}

/** 提取码有时写在链接里（?pwd=xxxx），取出来。 */
export const passwordOf = (item: Pick<Item, 'url' | 'password'>) => item.password || URL.parse(item.url)?.searchParams.get('pwd') || '';

const clean = (s: string) => s.toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');

/**
 * 相关度：标题里完整出现搜索词最重要，其次是别名，再其次是多个来源都给了同一个链接、发布时间新。
 * now 传进来是为了测试时结果固定。
 */
export function score(item: Pick<Merged, 'title' | 'time' | 'sources'>, query: string, aliases: string[], now = Date.now()): number {
  const title = clean(item.title);
  let s = 0;
  if (title.includes(clean(query))) s += 10;
  else if (aliases.some((a) => clean(a) && title.includes(clean(a)))) s += 7;
  else if (query.split(/\s+/).every((w) => title.includes(clean(w)))) s += 4;
  s += Math.min(item.sources.length - 1, 3);
  const days = item.time ? (now - Date.parse(item.time)) / 86_400_000 : Number.POSITIVE_INFINITY;
  if (days < 30) s += 2;
  else if (days < 365) s += 1;
  return s;
}

export function merge(items: Item[], query: string, aliases: string[] = [], now = Date.now()): Merged[] {
  const map = new Map<string, Merged>();
  for (const it of items) {
    const key = `${it.type}|${linkKey(it.url)}`;
    const title = it.title.trim();
    const had = map.get(key);
    if (!had) {
      map.set(key, { type: it.type, url: it.url, password: passwordOf(it), title, time: it.time, sources: [it.source], score: 0 });
      continue;
    }
    if (!had.sources.includes(it.source)) had.sources.push(it.source);
    had.password ||= passwordOf(it);
    if (title.length > had.title.length) had.title = title;
    if (it.time > had.time) had.time = it.time;
  }
  const out = [...map.values()];
  for (const m of out) m.score = score(m, query, aliases, now);
  return out.sort((a, b) => b.score - a.score || b.time.localeCompare(a.time));
}
