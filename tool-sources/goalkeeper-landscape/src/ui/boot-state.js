const notices = {
  loading: "正在准备球场…",
  asset: "游戏文件未能载入。请检查网络后重试。",
  graphics: "浏览器没能用上显卡，画不出 3D 球场。请在浏览器设置里打开「图形加速」，再完全退出浏览器重开。已经打开的话，多半是显卡驱动或远程桌面的限制，请换个浏览器或换台电脑。",
  "graphics-policy": "这个浏览器的 3D 功能被关闭了，通常是公司或学校的管理设置，重新载入也没用。请换台电脑，或用手机打开。",
  "graphics-outdated": "这个浏览器版本太旧，不支持 3D 画面。请更新浏览器，或换个浏览器再试。",
  engine: "球场未能启动，请重新载入。",
  "context-lost": "画面暂时中断，正在恢复…",
  "context-failed": "画面仍未恢复。可以继续等待，或重新载入球场。",
};

export function setKeeperBootState(stage, state) {
  if (!stage) return;
  stage.dataset.keeperLoad = state;
  const notice = stage.querySelector?.("#keeperBootMessage");
  if (notice) notice.textContent = notices[state] || "";
}
