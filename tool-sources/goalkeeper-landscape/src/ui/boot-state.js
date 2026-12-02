const notices = {
  loading: "正在准备球场…",
  asset: "游戏文件未能载入。请检查网络后重试。",
  graphics: "无法启动 3D 画面。请确认浏览器已开启硬件加速，或换个浏览器再试。",
  engine: "球场未能启动，请重新载入。",
};

export function setKeeperBootState(stage, state) {
  if (!stage) return;
  stage.dataset.keeperLoad = state;
  const notice = stage.querySelector("#keeperBootMessage");
  if (notice) notice.textContent = notices[state] || "";
}
