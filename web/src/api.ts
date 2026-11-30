// 和中间层说话：只有一个搜索接口。
export interface Item {
  type: string;
  url: string;
  password: string;
  title: string;
  time: string;
  sources: string[];
  score: number;
}
export interface Result {
  query: string;
  aliases: string[];
  total: number;
  types: { type: string; count: number }[];
  items: Item[];
  failed: string[];
}

export async function search(q: string, signal: AbortSignal): Promise<Result> {
  const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal });
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

/** 网盘类型的中文名；不认识的原样显示 */
export const TYPE: Record<string, string> = {
  quark: '夸克',
  baidu: '百度',
  aliyun: '阿里',
  uc: 'UC',
  xunlei: '迅雷',
  mobile: '移动',
  tianyi: '天翼',
  '115': '115',
  '123': '123',
  pikpak: 'PikPak',
  magnet: '磁力',
  ed2k: '电驴',
  others: '其他',
};
export const typeName = (t: string) => TYPE[t] ?? t;
