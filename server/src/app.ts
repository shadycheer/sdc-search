// SDC Search 的中间层：收到一个搜索词，查别名，去每个数据源搜，合并去重排序后返回。
// 只管搜索；登录由前面的 mmjn 网关负责，这里不认人。
import type { IncomingMessage, ServerResponse } from 'node:http';
import { type Merged, merge } from './merge.ts';
import type { Source } from './sources.ts';

export interface Options {
  sources: Source[];
  /** 查片名别名；不给就不查 */
  aliases?: (title: string) => Promise<string[]>;
  /** 每个数据源最多等多久（毫秒） */
  timeout?: number;
  log?: (line: string) => void;
}
export interface SearchResult {
  query: string;
  aliases: string[];
  total: number;
  /** 每种网盘各有多少条，按数量从多到少 */
  types: { type: string; count: number }[];
  items: Merged[];
  /** 没搜成功的数据源，前端用来提示“结果可能不全” */
  failed: string[];
}

export function createApp({ sources, aliases, timeout = 45_000, log = console.log }: Options) {
  async function search(query: string): Promise<SearchResult> {
    const failed = new Set<string>();
    const run = (kw: string) =>
      Promise.all(
        sources.map((s) =>
          s.search(kw, AbortSignal.timeout(timeout)).catch((e: unknown) => {
            failed.add(s.name);
            log(`source ${s.name} failed for "${kw}": ${e instanceof Error ? e.message : e}`);
            return [];
          }),
        ),
      );
    // 查别名和搜原名同时进行，互不耽误；别名查到了再用它补搜一轮
    const [first, also] = await Promise.all([run(query), aliases ? aliases(query) : []]);
    const batches = [...first, ...(await Promise.all(also.map(run))).flat()];
    const items = merge(batches.flat(), query, also);
    const count = new Map<string, number>();
    for (const it of items) count.set(it.type, (count.get(it.type) ?? 0) + 1);
    return {
      query,
      aliases: also,
      total: items.length,
      types: [...count].map(([type, n]) => ({ type, count: n })).sort((a, b) => b.count - a.count),
      items,
      failed: [...failed],
    };
  }

  const json = (res: ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify(body));
  };

  async function handle(req: IncomingMessage, res: ServerResponse) {
    try {
      const url = new URL(req.url ?? '/', 'http://x');
      if (req.method !== 'GET') return json(res, 405, { error: 'method' });
      if (url.pathname === '/api/health') return json(res, 200, { ok: true, sources: sources.map((s) => s.name) });
      if (url.pathname === '/api/search') {
        const q = (url.searchParams.get('q') ?? '').trim().replace(/\s+/g, ' ');
        if (!q || q.length > 80) return json(res, 400, { error: 'query' });
        return json(res, 200, await search(q));
      }
      json(res, 404, { error: 'not_found' });
    } catch (e) {
      log(`error: ${e instanceof Error ? (e.stack ?? e.message) : e}`);
      if (!res.headersSent) json(res, 500, { error: 'server' });
      else res.end();
    }
  }
  return { search, handle };
}
