import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { cached, wikidata } from '../src/alias.ts';
import { createApp } from '../src/app.ts';
import { type Item, linkKey, merge, passwordOf } from '../src/merge.ts';
import { pansou, type Source } from '../src/sources.ts';

const item = (over: Partial<Item>): Item => ({
  type: 'quark',
  url: 'https://pan.quark.cn/s/abc',
  password: '',
  title: '沙丘',
  time: '',
  source: 'a',
  ...over,
});
const NOW = Date.parse('2026-11-30T00:00:00Z');

test('同一个分享的不同写法算同一条', () => {
  assert.equal(linkKey('https://pan.quark.cn/s/abc'), linkKey('http://www.pan.quark.cn/s/abc/?entry=x#top'));
  assert.equal(linkKey('magnet:?xt=urn:btih:ABCDEF&dn=x'), linkKey('magnet:?xt=urn:btih:abcdef'));
  assert.notEqual(linkKey('https://pan.quark.cn/s/abc'), linkKey('https://pan.quark.cn/s/abd'));
  // 移动云盘的分享码在 # 后面，不能丢
  assert.notEqual(linkKey('https://yun.139.com/shareweb/#/w/i/AAA'), linkKey('https://yun.139.com/shareweb/#/w/i/BBB'));
});

test('提取码写在链接里也能取到', () => {
  assert.equal(passwordOf({ url: 'https://pan.baidu.com/s/1x?pwd=32xb', password: '' }), '32xb');
  assert.equal(passwordOf({ url: 'https://pan.baidu.com/s/1x?pwd=32xb', password: 'abcd' }), 'abcd');
  assert.equal(passwordOf({ url: 'not a url', password: '' }), '');
});

test('重复的链接合成一条：记下所有来源，标题取最完整的，时间取最新的，提取码补上', () => {
  const out = merge(
    [
      item({ source: 'tg:a', title: '沙丘', time: '2026-01-01T00:00:00Z' }),
      item({
        source: 'plugin:b',
        title: '沙丘 Dune (2021) 4K',
        time: '2026-06-01T00:00:00Z',
        url: 'https://pan.quark.cn/s/abc/',
        password: 'k1',
      }),
      item({ source: 'tg:a', title: '沙丘' }),
      item({ type: 'baidu', url: 'https://pan.baidu.com/s/1x?pwd=32xb', source: 'c' }),
    ],
    '沙丘',
    [],
    NOW,
  );
  assert.equal(out.length, 2);
  const quark = out.find((o) => o.type === 'quark');
  assert.deepEqual(quark?.sources, ['tg:a', 'plugin:b']);
  assert.equal(quark?.title, '沙丘 Dune (2021) 4K');
  assert.equal(quark?.time, '2026-06-01T00:00:00Z');
  assert.equal(quark?.password, 'k1');
  assert.equal(out.find((o) => o.type === 'baidu')?.password, '32xb');
});

test('排序：标题带搜索词的在前，其次是带别名的，不相干的垫底；同分时新的在前', () => {
  const out = merge(
    [
      item({ url: 'https://pan.quark.cn/s/1', title: '别的电影' }),
      item({ url: 'https://pan.quark.cn/s/2', title: 'Dune.Part.Two.2024' }),
      item({ url: 'https://pan.quark.cn/s/3', title: '【沙丘】合集', time: '2020-01-01T00:00:00Z' }),
      item({ url: 'https://pan.quark.cn/s/4', title: '沙丘 2', time: '2026-11-20T00:00:00Z' }),
    ],
    '沙丘',
    ['Dune'],
    NOW,
  );
  assert.deepEqual(
    out.map((o) => o.url.at(-1)),
    ['4', '3', '2', '1'],
  );
});

test('上游返回的数据能读进来：时间未知的记成空，出错时报错', async () => {
  const sample = readFileSync(new URL('./upstream.sample.json', import.meta.url), 'utf8');
  const ok = pansou('http://x', async () => new Response(sample));
  const items = await ok.search('沙丘', AbortSignal.timeout(1000));
  assert.equal(items.length, 32);
  assert.ok(items.every((i) => i.type && i.url && !i.time.startsWith('0001')));
  assert.ok(items.some((i) => i.time === ''));
  await assert.rejects(() => pansou('http://x', async () => new Response('', { status: 502 })).search('a', AbortSignal.timeout(1000)));
  await assert.rejects(() =>
    pansou('http://x', async () => new Response('{"code":500,"message":"boom"}')).search('a', AbortSignal.timeout(1000)),
  );
});

test('别名：只取影视作品的另一种语言的名字，同名的不要', async () => {
  const calls: string[] = [];
  const fake: typeof fetch = async (input) => {
    const url = String(input);
    calls.push(url);
    if (url.includes('wbsearchentities')) return Response.json({ search: [{ id: 'Q1' }, { id: 'Q2' }] });
    return Response.json({
      entities: {
        Q1: { labels: { en: { value: 'Dune (place)' } }, claims: { P31: [{ mainsnak: { datavalue: { value: { id: 'Q515' } } } }] } },
        Q2: {
          labels: { zh: { value: '沙丘（繁）' }, 'zh-cn': { value: '沙丘' }, en: { value: 'Dune' } },
          claims: { P31: [{ mainsnak: { datavalue: { value: { id: 'Q11424' } } } }] },
        },
      },
    });
  };
  assert.deepEqual(await wikidata(fake)('沙丘', AbortSignal.timeout(1000)), ['Dune']);
  assert.match(calls[0], /language=zh/);
  // 搜英文名只要一个中文名，不要繁体那个
  assert.deepEqual(await wikidata(fake)('Dune', AbortSignal.timeout(1000)), ['沙丘']);
  assert.deepEqual(await wikidata(fake)('沙丘', AbortSignal.timeout(1000)), ['Dune']);
  assert.deepEqual(await wikidata(async () => Response.json({ search: [] }))('xyz', AbortSignal.timeout(1000)), []);
});

test('别名：连接断了会再试一次，被拒绝不重试', async () => {
  let n = 0;
  const flaky: typeof fetch = async () => (++n === 1 ? Promise.reject(new TypeError('fetch failed')) : Response.json({ search: [] }));
  assert.deepEqual(await wikidata(flaky)('x', AbortSignal.timeout(1000)), []);
  assert.equal(n, 2);
  n = 0;
  const limited: typeof fetch = async () => (n++, new Response('', { status: 429 }));
  await assert.rejects(() => wikidata(limited)('x', AbortSignal.timeout(1000)));
  assert.equal(n, 1);
});

test('别名查询有缓存；出错当作没有别名，而且不缓存', async () => {
  let n = 0;
  const get = cached(async () => (++n === 1 ? Promise.reject(new Error('down')) : ['Dune']));
  assert.deepEqual(await get('沙丘'), []);
  assert.deepEqual(await get('沙丘'), ['Dune']);
  assert.deepEqual(await get(' 沙丘 '), ['Dune']);
  assert.equal(n, 2);
});

test('搜索：原名和别名都去搜，结果合并；一个数据源坏了不影响别的，并且会告诉前端', async () => {
  const asked: string[] = [];
  const good: Source = {
    name: 'good',
    search: async (kw) => {
      asked.push(kw);
      return [
        item({ url: `https://pan.quark.cn/s/${kw === '沙丘' ? 'cn' : 'en'}`, title: kw }),
        item({ type: 'magnet', url: 'magnet:?xt=urn:btih:AA', title: '沙丘' }),
      ];
    },
  };
  const bad: Source = { name: 'bad', search: async () => Promise.reject(new Error('timeout')) };
  const app = createApp({ sources: [good, bad], aliases: async () => ['Dune'], log: () => {} });
  const r = await app.search('沙丘');
  assert.deepEqual(asked.sort(), ['Dune', '沙丘']);
  assert.deepEqual(r.aliases, ['Dune']);
  assert.equal(r.total, 3);
  assert.deepEqual(r.types, [
    { type: 'quark', count: 2 },
    { type: 'magnet', count: 1 },
  ]);
  assert.deepEqual(r.failed, ['bad']);
});

test('接口：空的或太长的搜索词拒绝，不认识的路径 404，只接受 GET', async () => {
  const app = createApp({ sources: [], log: () => {} });
  const call = async (method: string, url: string) => {
    let status = 0;
    let body = '';
    const res = {
      writeHead: (s: number) => {
        status = s;
      },
      end: (b = '') => {
        body = b;
      },
      headersSent: false,
    };
    await app.handle({ method, url } as never, res as never);
    return { status, body: body ? JSON.parse(body) : null };
  };
  assert.equal((await call('GET', '/api/search?q=')).status, 400);
  assert.equal((await call('GET', `/api/search?q=${'a'.repeat(81)}`)).status, 400);
  assert.equal((await call('GET', '/api/search?q=%20a%20%20b%20')).body.query, 'a b');
  assert.equal((await call('GET', '/api/nope')).status, 404);
  assert.equal((await call('POST', '/api/search?q=a')).status, 405);
  assert.equal((await call('GET', '/api/health')).body.ok, true);
});
