// 数据源：每个数据源就是“给一个词，返回一批结果”的函数。想加新的来源，照着写一个放进 app.ts 的列表里就行。
import type { Item } from './merge.ts';

export interface Source {
  name: string;
  search(keyword: string, signal: AbortSignal): Promise<Item[]>;
}

interface Upstream {
  code: number;
  message?: string;
  data?: {
    merged_by_type?: Record<string, { url: string; password?: string; note?: string; datetime?: string; source?: string }[]>;
  };
}

/** 上游盘搜后端（fish2018/pansou）：原样部署，我们只调它的搜索接口。 */
export function pansou(base: string, fetcher: typeof fetch = fetch): Source {
  return {
    name: 'pansou',
    async search(keyword, signal) {
      const res = await fetcher(`${base}/api/search?res=merge&kw=${encodeURIComponent(keyword)}`, { signal });
      if (!res.ok) throw new Error(`pansou ${res.status}`);
      const body = (await res.json()) as Upstream;
      if (body.code !== 0) throw new Error(`pansou: ${body.message ?? body.code}`);
      return Object.entries(body.data?.merged_by_type ?? {}).flatMap(([type, list]) =>
        list.map((r) => ({
          type,
          url: r.url,
          password: r.password ?? '',
          title: r.note ?? '',
          // 上游不知道时间时，有的给公元 1 年，有的给它自己抓取的那一刻（还可能标错时区，落在未来）。
          // 所以一天之内的时间都不可信，当作不知道
          time: r.datetime && !r.datetime.startsWith('0001') && Date.parse(r.datetime) < Date.now() - 86_400_000 ? r.datetime : '',
          source: r.source ?? 'pansou',
        })),
      );
    },
  };
}
