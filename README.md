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

界面用的组件库 `@shadycheer/sdc-ui` 目前是私有仓库，没有权限的话装不上依赖，只能看代码。

```bash
pnpm install
pnpm dev      # 界面 http://localhost:5174，中间层 :13200，用录下来的样例数据
pnpm check    # 代码规范和类型
pnpm test     # 中间层的测试
```

想连真实的后端：先开一条到服务器的隧道，再带上 `UPSTREAM` 启动。

```bash
ssh -N -L 127.0.0.1:18899:127.0.0.1:8888 你的服务器
```

```bash
UPSTREAM=http://127.0.0.1:18899 pnpm dev
```

查别名要访问维基数据。连不出去的机器上，给 Node 设 `NODE_USE_ENV_PROXY=1` 和 `HTTPS_PROXY`，或者设 `ALIASES=off` 关掉。

## 部署

服务器上跑三样东西：上游盘搜后端、这个中间层（只听本机）、一个反向代理（负责 HTTPS、登录，把 `/api/*` 转给中间层，其余当静态文件）。

第一次：建一个服务账号，照 `deploy/sdc-search.env.example` 写 `/etc/sdc-search.env`，装上 `deploy/sdc-search.service`。之后每次：

```bash
DEPLOY_HOST=你的服务器 DEPLOY_SITE=https://你的域名 pnpm deploy
```

脚本会先跑检查和测试，上传成一个新版本再切换；中间层没起来或公网检查不过，会自动切回上一个版本。

## 还没做

- 链接有效性检查（先做夸克）。
- 中英文切换。
