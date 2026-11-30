// 在第一帧之前套上上次选的深浅色和主题，避免闪一下。CSP 不允许内联脚本，所以单独一个文件。
{
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem('sdc-theme') || '{}');
  } catch {}
  const root = document.documentElement;
  if (saved.mode === 'light' || saved.mode === 'dark') root.dataset.sdcMode = saved.mode;
  if (saved.theme) root.dataset.sdcTheme = saved.theme;
}
