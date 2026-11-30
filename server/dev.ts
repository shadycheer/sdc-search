// 本地开发用：没有上游后端时，用一份录下来的真实返回当数据源。
// 设了 UPSTREAM（比如通过 SSH 隧道连到服务器上的盘搜）就用真的。
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { cached, wikidata } from './src/alias.ts';
import { createApp } from './src/app.ts';
import { pansou } from './src/sources.ts';

const sample = readFileSync(new URL('./test/upstream.sample.json', import.meta.url), 'utf8');
const fake: typeof fetch = async () => new Response(sample, { headers: { 'content-type': 'application/json' } });
const upstream = process.env.UPSTREAM;
const app = createApp({
  sources: [upstream ? pansou(upstream) : pansou('http://sample', fake)],
  aliases: process.env.ALIASES === 'off' ? undefined : cached(wikidata()),
});
createServer(app.handle).listen(13200, '127.0.0.1', () => console.log(`sdc-search dev on :13200 (${upstream ?? '用录下来的样例数据'})`));
