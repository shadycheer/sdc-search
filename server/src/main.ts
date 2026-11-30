// 入口。配置都从环境变量来：
//   PORT      监听端口，默认 13200，只听本机
//   UPSTREAM  上游盘搜后端的地址，默认 http://127.0.0.1:8888
//   ALIASES   设成 off 就不查片名别名（查别名要访问维基数据，服务器要能连出去）
import { createServer } from 'node:http';
import { cached, wikidata } from './alias.ts';
import { createApp } from './app.ts';
import { pansou } from './sources.ts';

const port = Number(process.env.PORT ?? 13200);
const app = createApp({
  sources: [pansou(process.env.UPSTREAM ?? 'http://127.0.0.1:8888')],
  aliases: process.env.ALIASES === 'off' ? undefined : cached(wikidata()),
});
createServer(app.handle).listen(port, '127.0.0.1', () => console.log(`sdc-search listening on 127.0.0.1:${port}`));
