import { Button, ModeSwitch, Notice, PixelText, TextField, toast } from '@shadycheer/sdc-ui';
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
const PAGE = 40;

const copy = (text: string, done: string) => navigator.clipboard.writeText(text).then(() => toast(done));
/** 标题里常带“[夸克网盘]”这样的前缀、表情和结尾的冒号，类型已经单独标出来了，这些都去掉 */
export const clean = (title: string) =>
  title
    .replace(/^(?:\s*[[【][^\]】]{0,8}盘[\]】])+/, '')
    .replace(/^(?:\p{Extended_Pictographic}|️|\s)+/u, '')
    .replace(/[：:\s]+$/, '') || title;

function Row({ item, showType }: { item: Item; showType: boolean }) {
  return (
    <li className="hit">
      {showType && <span className="hit__type">{typeName(item.type)}</span>}
      <div className="hit__main">
        <a className="hit__title" href={item.url} target="_blank" rel="noreferrer">
          {clean(item.title) || item.url}
        </a>
        <p className="hit__meta">
          {showType && <span className="hit__type-inline">{typeName(item.type)}</span>}
          {item.time && <time>{item.time.slice(0, 10)}</time>}
          {item.sources.length > 1 && <span>{item.sources.length} 个来源</span>}
        </p>
      </div>
      {item.password && (
        <button type="button" className="hit__pwd" title="复制提取码" onClick={() => copy(item.password, '已复制提取码')}>
          <span>提取码</span>
          <b>{item.password}</b>
        </button>
      )}
      <Button
        variant="ghost"
        size="sm"
        onClick={() => copy(item.password ? `${item.url} 提取码：${item.password}` : item.url, '已复制链接')}
      >
        复制链接
      </Button>
    </li>
  );
}

function Results({ result }: { result: Result }) {
  const [type, setType] = useState('all');
  const [shown, setShown] = useState(PAGE);
  const items = type === 'all' ? result.items : result.items.filter((i) => i.type === type);
  if (result.total === 0)
    return (
      <div className="empty">
        <PixelText text="0" cell={8} />
        <p>没有结果</p>
      </div>
    );
  return (
    <div className="res">
      <aside className="rail">
        <div className="count">
          <PixelText text={String(result.total)} cell={7} />
          <span>条结果</span>
        </div>
        {result.aliases.length > 0 && <p className="also">同时搜了 {result.aliases.map((a) => `“${a}”`).join('、')}</p>}
        <fieldset className="types">
          <legend>网盘类型</legend>
          {[{ type: 'all', count: result.total }, ...result.types].map((t) => (
            <button
              key={t.type}
              type="button"
              aria-pressed={type === t.type}
              onClick={() => {
                setType(t.type);
                setShown(PAGE);
              }}
            >
              <span>{t.type === 'all' ? '全部' : typeName(t.type)}</span>
              <span className="num">{t.count}</span>
            </button>
          ))}
        </fieldset>
      </aside>
      <div className="list">
        {result.failed.length > 0 && <Notice>部分来源没有返回，结果可能不全</Notice>}
        <ul className="hits">
          {items.slice(0, shown).map((it) => (
            <Row key={`${it.type}|${it.url}`} item={it} showType={type === 'all'} />
          ))}
        </ul>
        {items.length > shown && (
          <div className="more">
            <Button variant="secondary" onClick={() => setShown(shown + PAGE)}>
              再显示 {Math.min(PAGE, items.length - shown)} 条
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

const CELLS = Array.from({ length: 16 }, (_, i) => i);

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
      <Button type="submit" disabled={state.status === 'loading'}>
        搜索
      </Button>
    </form>
  );
  return (
    <>
      <header className={home ? 'nav nav--home' : 'nav'}>
        {!home && (
          <a
            className="nav__mark"
            href="/"
            aria-label="回到首页"
            onClick={(e) => {
              e.preventDefault();
              go('');
            }}
          >
            <PixelText text="sdc" cell={4} />
          </a>
        )}
        {!home && form}
        <ModeSwitch labels={{ dark: '深色', light: '浅色', system: '跟随系统' }} label="外观" />
      </header>
      {home ? (
        <main className="home">
          <PixelText text="sdc search" cell={10} />
          <p className="home__sub">Search · Disk · Cloud</p>
          {form}
          {recent().length > 0 && (
            <div className="recent">
              <span>最近搜过</span>
              {recent().map((r) => (
                <button key={r} type="button" onClick={() => go(r)}>
                  {r}
                </button>
              ))}
            </div>
          )}
        </main>
      ) : (
        <main className="page">
          {state.status === 'loading' && (
            <div className="scan" role="status">
              <span className="scan__cells" aria-hidden="true">
                {CELLS.map((i) => (
                  <i key={i} style={{ animationDelay: `${i * 90}ms` }} />
                ))}
              </span>
              <p>搜索中</p>
            </div>
          )}
          {state.status === 'error' && <Notice tone="danger">搜索失败，稍后重试</Notice>}
          {state.status === 'done' && <Results key={state.result.query} result={state.result} />}
        </main>
      )}
    </>
  );
}
