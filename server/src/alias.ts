// 片名别名：一部片子常常有中文名、英文原名，只搜其中一个会漏。这里去维基数据查出另一种语言的名字，一起搜。
// 查不到、超时、出错都当作没有别名，不影响正常搜索。
export type Aliases = (title: string, signal: AbortSignal) => Promise<string[]>;

// 只认影视作品：电影、电视剧、动画、系列片等
const SCREEN = new Set([
  'Q11424',
  'Q5398426',
  'Q24856',
  'Q24862',
  'Q202866',
  'Q63952888',
  'Q1259759',
  'Q117467246',
  'Q29168811',
  'Q506240',
]);
const LANGS = ['zh-cn', 'zh-hans', 'zh', 'en'];
const API = 'https://www.wikidata.org/w/api.php?format=json&origin=*';

interface Entity {
  labels?: Record<string, { value: string }>;
  claims?: { P31?: { mainsnak?: { datavalue?: { value?: { id?: string } } } }[] };
}

export function wikidata(fetcher: typeof fetch = fetch): Aliases {
  const once = async (query: string, signal: AbortSignal) => {
    const res = await fetcher(`${API}&${query}`, { signal, headers: { 'user-agent': 'sdc-search/0.1 (self-hosted search)' } });
    if (!res.ok) throw new Error(`wikidata ${res.status}`);
    return res.json();
  };
  // 经代理访问时连接偶尔会断，断了马上再试一次；被对方拒绝（比如限流）就不试了
  const get = (query: string, signal: AbortSignal) =>
    once(query, signal).catch((e: unknown) => (e instanceof TypeError && !signal.aborted ? once(query, signal) : Promise.reject(e)));
  return async (title, signal) => {
    const lang = /[一-鿿]/.test(title) ? 'zh' : 'en';
    const found = (await get(
      `action=wbsearchentities&type=item&limit=10&language=${lang}&uselang=${lang}&search=${encodeURIComponent(title)}`,
      signal,
    )) as { search?: { id: string }[] };
    const ids = (found.search ?? []).map((s) => s.id);
    if (!ids.length) return [];
    const got = (await get(`action=wbgetentities&props=labels|claims&languages=${LANGS.join('|')}&ids=${ids.join('|')}`, signal)) as {
      entities?: Record<string, Entity>;
    };
    // 按搜索结果的顺序取第一个影视作品，避免把同名的人、地方的译名也拿来搜
    const hit = ids
      .map((id) => got.entities?.[id])
      .find((e) => e?.claims?.P31?.some((c) => SCREEN.has(c.mainsnak?.datavalue?.value?.id ?? '')));
    // 搜的是中文就只要英文名，搜的是英文就只要一个中文名；繁体和简体互为别名没有意义
    const label = (l: string) => hit?.labels?.[l]?.value;
    const other = lang === 'zh' ? label('en') : (label('zh-cn') ?? label('zh-hans') ?? label('zh'));
    return other && other.trim().toLowerCase() !== title.trim().toLowerCase() ? [other] : [];
  };
}

/** 给查别名加上缓存和时限：同一个片名一天内只查一次，超过时限就不等了。 */
export function cached(inner: Aliases, { ttl = 86_400_000, timeout = 6000, max = 500 } = {}): (title: string) => Promise<string[]> {
  const cache = new Map<string, { at: number; names: string[] }>();
  return async (title) => {
    const key = title.trim().toLowerCase();
    const had = cache.get(key);
    if (had && Date.now() - had.at < ttl) return had.names;
    let names: string[] = [];
    try {
      names = await inner(title, AbortSignal.timeout(timeout));
    } catch {
      return []; // 失败不缓存，下次再试
    }
    if (cache.size >= max) cache.delete(cache.keys().next().value as string);
    cache.set(key, { at: Date.now(), names });
    return names;
  };
}
