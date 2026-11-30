# SDC Search

Search · Disk · Cloud。网盘资源搜索：自己的界面和中间层，后端用 [fish2018/pansou](https://github.com/fish2018/pansou)（MIT）原样部署，不改它的代码。

```
web/      界面：React + SDC UI
server/   中间层：零依赖的 Node 程序（Node 24 直接跑 TypeScript）
            │
       上游盘搜后端（原样不动）
```

## 中间层做的事

- **片名别名**：搜中文名时顺便查出英文原名一起搜，反过来也一样（`server/src/alias.ts`，数据来自维基数据）。查不到、超时都不影响正常搜索。
- **去重**：同一个分享链接被多个来源转发，只留一条，并记下有几个来源（`server/src/merge.ts`）。
- **排序**：标题里有搜索词的在前，其次是带别名的；多个来源都给出的、发布时间新的加分。
- **提取码**：写在链接里的 `?pwd=` 也会取出来。
- **可插拔的数据源**：一个数据源就是“给一个词，返回一批结果”的函数（`server/src/sources.ts`）。加新来源时照着写一个，放进 `server/src/main.ts` 的列表。某个来源出错不影响别的，界面会提示结果可能不全。

登录不在这里做，由前面的 mmjn 网关负责。

## 开发

```bash
pnpm install
pnpm dev      # 界面 http://localhost:5174，中间层 :13200，用录下来的样例数据
pnpm check    # 代码规范和类型
pnpm test     # 中间层的测试
```

想连真实的后端：先开一条到服务器的隧道，再带上 `UPSTREAM` 启动。

```bash
ssh -N -L 127.0.0.1:18899:127.0.0.1:8888 tencent2-tail
```

```bash
UPSTREAM=http://127.0.0.1:18899 pnpm dev
```

查别名要访问维基数据。连不出去的机器上，给 Node 设 `NODE_USE_ENV_PROXY=1` 和 `HTTPS_PROXY`，或者设 `ALIASES=off` 关掉。

## 还没做

- 部署脚本和线上配置（计划地址 search.mmjn.cn）。
- 链接有效性检查（先做夸克）。
- 中英文切换。
