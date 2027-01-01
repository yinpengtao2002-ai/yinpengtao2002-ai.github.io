export type SkyName = "dawn" | "day" | "dusk" | "night";

/** 北京时间几点起换成哪种天色；0 点到第一行之间还是夜里。 */
export const SKY_HOURS: [from: number, sky: SkyName][] = [[5, "dawn"], [8, "day"], [17, "dusk"], [19, "night"]];

/** 不管访客在哪个时区、电脑设的什么时区，都按北京时间算。 */
export const skyAt = (now: number): SkyName => {
  const hour = new Date(now + 8 * 3600_000).getUTCHours();
  return SKY_HOURS.reduce<SkyName>((sky, [from, name]) => (hour >= from ? name : sky), "night");
};

/**
 * 页面是提前生成好的，不知道访客几点来。这段脚本写在场景的最前面，赶在画出来之前把天色换对，
 * 不会先闪一下夜景。算法和 skyAt 一样（tests/sea.test.mjs 逐小时对过）。
 */
export const SKY_SCRIPT = `{const h=new Date(Date.now()+288e5).getUTCHours();document.currentScript.parentElement.dataset.sky=${JSON.stringify(SKY_HOURS)}.reduce((s,[f,n])=>h>=f?n:s,"night")}`;
