import { Button, ModeSwitch, Notice, PixelText, Segmented, Tag, TextField, toast } from '@shadycheer/sdc-ui';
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

type State = { status: 'idle' } | { status: 'loading' } | { status: 'error' } | { status: 'done'; result: Result };
const PAGE = 40;

const day = (iso: string) => (iso ? iso.slice(0, 10) : '');
const copy = (text: string, done: string) => navigator.clipboard.writeText(text).then(() => toast(done));

function Row({ item }: { item: Item }) {
  return (
    <li className="hit">
      <div className="hit__main">
        <p className="hit__title">{item.title || item.url}</p>
        <div className="hit__meta">
          <Tag tone={item.type === 'magnet' || item.type === 'ed2k' ? 'muted' : undefined}>{typeName(item.type)}</Tag>
          {day(item.time) && <span>{day(item.time)}</span>}
          {item.sources.length > 1 && <span>{item.sources.length} 个来源</span>}
          {item.password && (
            <button type="button" className="hit__pwd" onClick={() => copy(item.password, '已复制提取码')}>
              提取码 <b>{item.password}</b>
            </button>
          )}
        </div>
      </div>
      <div className="hit__acts">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => copy(item.password ? `${item.url} 提取码：${item.password}` : item.url, '已复制链接')}
        >
          复制
        </Button>
        <Button variant="secondary" size="sm" href={item.url} target="_blank" rel="noreferrer">
          打开
        </Button>
      </div>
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
        <p>没有搜到“{result.query}”。</p>
        <p className="sdc-muted">换个名字试试，比如片子的英文原名，或者去掉年份和季数。</p>
      </div>
    );
  return (
    <>
      <p className="summary">
        找到 {result.total} 条{result.aliases.length > 0 && <>，同时搜了 {result.aliases.map((a) => `“${a}”`).join('、')}</>}。
      </p>
      {result.failed.length > 0 && <Notice>有一部分来源这次没搜成功，结果可能不全，过一会儿再搜一次试试。</Notice>}
      <div className="filter">
        <Segmented
          label="网盘类型"
          value={type}
          onChange={(t) => {
            setType(t);
            setShown(PAGE);
          }}
          options={[
            { value: 'all', label: `全部 ${result.total}` },
            ...result.types.map((t) => ({ value: t.type, label: `${typeName(t.type)} ${t.count}` })),
          ]}
        />
      </div>
      <ul className="hits">
        {items.slice(0, shown).map((it) => (
          <Row key={`${it.type}|${it.url}`} item={it} />
        ))}
      </ul>
      {items.length > shown && (
        <div className="more">
          <Button variant="secondary" onClick={() => setShown(shown + PAGE)}>
            再显示 {Math.min(PAGE, items.length - shown)} 条
          </Button>
        </div>
      )}
    </>
  );
}

export function App() {
  const q = useQuery();
  const [text, setText] = useState(q);
  const [state, setState] = useState<State>({ status: 'idle' });

  useEffect(() => {
    setText(q);
    document.title = q ? `${q} · SDC Search` : 'SDC Search';
    if (!q) return setState({ status: 'idle' });
    const abort = new AbortController();
    setState({ status: 'loading' });
    search(q, abort.signal)
      .then((result) => setState({ status: 'done', result }))
      .catch(() => abort.signal.aborted || setState({ status: 'error' }));
    return () => abort.abort();
  }, [q]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    go(text.trim());
  };
  const home = state.status === 'idle';
  return (
    <>
      <header className="nav">
        <a
          href="/"
          aria-label="回到首页"
          onClick={(e) => {
            e.preventDefault();
            go('');
          }}
        >
          <PixelText text="sdc search" cell={4} />
        </a>
        <ModeSwitch labels={{ dark: '深色', light: '浅色', system: '跟随系统' }} label="外观" />
      </header>
      <main className={home ? 'page page--home' : 'page'}>
        {home && (
          <div className="brand">
            <PixelText text="sdc search" cell={9} />
            <p className="sdc-lead">Search · Disk · Cloud</p>
          </div>
        )}
        <form className="search" onSubmit={submit}>
          <TextField
            label="搜什么"
            type="search"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="片名、剧名、书名…"
            maxLength={80}
            autoFocus
            enterKeyHint="search"
          />
          <Button type="submit" disabled={!text.trim() || state.status === 'loading'}>
            搜索
          </Button>
        </form>
        {state.status === 'loading' && (
          <p className="loading" role="status">
            正在搜“{q}”… 第一次搜一个词要等十几秒，同一个词再搜就很快。
          </p>
        )}
        {state.status === 'error' && <Notice tone="danger">搜索没成功。过一会儿再试；一直不行的话告诉 Shady。</Notice>}
        {state.status === 'done' && <Results key={state.result.query} result={state.result} />}
      </main>
    </>
  );
}
