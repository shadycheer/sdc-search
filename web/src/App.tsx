import { Button, ModeSwitch, Notice, Pagination, PixelText, TextField, toast } from '@shadycheer/sdc-ui';
import { type FormEvent, useEffect, useState, useSyncExternalStore } from 'react';
import { type Item, type Result, search, typeName } from './api.ts';

// 搜索词放在地址栏（?q=），这样可以收藏、分享，也能用浏览器的后退
const subscribe = (fn: () => void) => {
  addEventListener('popstate', fn);
  return () => removeEventListener('popstate', fn);
};
const useQuery = () => useSyncExternalStore(subscribe, () => new URLSearchParams(location.search).get('q')?.trim() ?? '');
const go = (q: string) => {
  history.pushState(null, '', q ? `?q=${encodeURIComponent(q)}` : location.pathname);
  dispatchEvent(new PopStateEvent('popstate'));
};

// 最近搜过的词只记在这台设备的浏览器里；浏览器不让存就当没有
const RECENT = 'sdc-search-recent';
const recent = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(RECENT) ?? '[]');
  } catch {
    return [];
  }
};
const remember = (q: string) => {
  try {
    localStorage.setItem(RECENT, JSON.stringify([q, ...recent().filter((r) => r !== q)].slice(0, 8)));
  } catch {}
};

type State = { status: 'idle' } | { status: 'loading' } | { status: 'error' } | { status: 'done'; result: Result };
const PAGE = 20;

const copy = (text: string, done: string) => navigator.clipboard.writeText(text).then(() => toast(done));
/** 标题里常带“[夸克网盘]”这样的前缀、表情和结尾的冒号，类型已经单独标出来了，这些都去掉 */
export const clean = (title: string) =>
  title
    .replace(/^(?:\s*[[【][^\]】]{0,8}盘[\]】])+/, '')
    .replace(/^(?:\p{Extended_Pictographic}|️|\s)+/u, '')
    .replace(/[：:\s]+$/, '') || title;

function Hit({ item, showType }: { item: Item; showType: boolean }) {
  return (
    <li className="hit">
      <a
        className="hit__title"
        href={item.url}
        target="_blank"
        rel="noreferrer"
        // 有提取码的，打开的同时把提取码放进剪贴板，到了网盘页面直接粘贴
        onClick={() => item.password && copy(item.password, `已复制提取码 ${item.password}`)}
      >
        {clean(item.title) || item.url}
      </a>
      <div className="hit__meta">
        {item.password && <code title="提取码">{item.password}</code>}
        {showType && <span>{typeName(item.type)}</span>}
        {item.time && <time>{item.time.slice(0, 10)}</time>}
      </div>
      <button
        className="hit__copy"
        type="button"
        aria-label="复制链接"
        title="复制链接"
        onClick={() => copy(item.password ? `${item.url} 提取码：${item.password}` : item.url, '已复制链接')}
      >
        <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
          <path d="M4.5 4.5h6v6h-6z M1.5 7.5v-6h6" fill="none" stroke="currentColor" />
        </svg>
      </button>
    </li>
  );
}

function Results({ result }: { result: Result }) {
  const [type, setType] = useState('all');
  const [page, setPage] = useState(1);
  if (result.total === 0) return <p className="blank">没有结果</p>;
  const items = type === 'all' ? result.items : result.items.filter((i) => i.type === type);
  return (
    <>
      <fieldset className="tabs">
        <legend>网盘类型</legend>
        {[{ type: 'all', count: result.total }, ...result.types].map((t) => (
          <button
            key={t.type}
            className="tab"
            type="button"
            aria-pressed={type === t.type}
            onClick={() => {
              setType(t.type);
              setPage(1);
            }}
          >
            {t.type === 'all' ? '全部' : typeName(t.type)}
            <span>{t.count}</span>
          </button>
        ))}
      </fieldset>
      {result.aliases.length > 0 && <p className="also">同时搜了 {result.aliases.map((a) => `“${a}”`).join('、')}</p>}
      {result.failed.length > 0 && <Notice>部分来源没有返回，结果可能不全</Notice>}
      <ul className="hits">
        {items.slice((page - 1) * PAGE, page * PAGE).map((it) => (
          <Hit key={`${it.type}|${it.url}`} item={it} showType={type === 'all'} />
        ))}
      </ul>
      <div className="more">
        <Pagination
          label="翻页"
          labels={{ prev: '上一页', next: '下一页' }}
          page={page}
          pageCount={Math.ceil(items.length / PAGE)}
          onChange={(p) => {
            setPage(p);
            scrollTo(0, 0);
          }}
        />
      </div>
    </>
  );
}

const SKELETON = [62, 38, 71, 45, 54, 33];

export function App() {
  const q = useQuery();
  const [text, setText] = useState(q);
  const [state, setState] = useState<State>({ status: 'idle' });
  // 同一个词再搜一次时地址不变，靠这个计数让搜索重新跑
  const [again, setAgain] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: again 变了就是要重新搜，函数体里用不到它
  useEffect(() => {
    setText(q);
    document.title = q ? `${q} · SDC Search` : 'SDC Search';
    if (!q) return setState({ status: 'idle' });
    const abort = new AbortController();
    setState({ status: 'loading' });
    search(q, abort.signal)
      .then((result) => {
        if (result.total) remember(q);
        setState({ status: 'done', result });
      })
      .catch(() => abort.signal.aborted || setState({ status: 'error' }));
    return () => abort.abort();
  }, [q, again]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next = text.trim();
    if (next === q) setAgain((n) => n + 1);
    else if (next) go(next);
  };
  const home = state.status === 'idle';
  const mode = <ModeSwitch labels={{ dark: '深色', light: '浅色', system: '跟随系统' }} label="外观" />;
  const form = (
    <form className="search" onSubmit={submit}>
      <TextField
        label="搜什么"
        type="search"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="片名、剧名、书名…"
        maxLength={80}
        autoFocus={home}
        enterKeyHint="search"
      />
      <Button type="submit">搜索</Button>
    </form>
  );
  if (home)
    return (
      <>
        <header className="top top--home">{mode}</header>
        <main className="home">
          <PixelText text="sdc search" cell={10} />
          <p className="home__sub">Search · Disk · Cloud</p>
          {form}
          {recent().length > 0 && (
            <div className="recent">
              <span>最近搜过</span>
              {recent().map((r) => (
                <button key={r} className="recent__item" type="button" onClick={() => go(r)}>
                  {r}
                </button>
              ))}
            </div>
          )}
        </main>
      </>
    );
  return (
    <>
      <header className="top">
        <div className="wrap">
          <a
            className="top__mark"
            href="/"
            aria-label="回到首页"
            onClick={(e) => {
              e.preventDefault();
              go('');
            }}
          >
            <PixelText text="sdc" cell={4} />
          </a>
          {form}
          {mode}
        </div>
        {state.status === 'loading' && <div className="top__busy" />}
      </header>
      <main className="wrap page">
        {state.status === 'loading' && (
          <div className="wait" role="status" aria-label="搜索中">
            {SKELETON.map((w) => (
              <i key={w} style={{ width: `${w}%` }} />
            ))}
          </div>
        )}
        {state.status === 'error' && <Notice tone="danger">搜索失败，稍后重试</Notice>}
        {state.status === 'done' && <Results key={state.result.query} result={state.result} />}
      </main>
    </>
  );
}
