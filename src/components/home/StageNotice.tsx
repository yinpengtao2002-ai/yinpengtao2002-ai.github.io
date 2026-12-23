"use client";

import { useState } from "react";
import styles from "./HomeStage.module.css";

/** off：浏览器没有显卡加速，多半能打开；slow：有显卡但跑不动，或者 3D 启动失败。 */
export type StageNoticeReason = "off" | "slow";

const DISMISSED = "home-stage-notice";

function isDismissed() {
  try {
    return sessionStorage.getItem(DISMISSED) === "1";
  } catch {
    return false;
  }
}

/** 每个浏览器里那个开关在哪。地址只能手动粘贴，网页不允许直接跳到浏览器设置。 */
function findSwitch(): { address?: string; name: string } {
  const agent = navigator.userAgent;
  if (/Edg\//.test(agent)) return { address: "edge://settings/system", name: "在可用时使用图形加速" };
  if (/Firefox\//.test(agent)) return { address: "about:preferences", name: "自动启用硬件加速" };
  // 国产浏览器大多也自称 Chrome，这里只认 Chrome 自己报的品牌
  const brands = (navigator as Navigator & { userAgentData?: { brands: Array<{ brand: string }> } }).userAgentData?.brands ?? [];
  if (brands.some(({ brand }) => brand === "Google Chrome")) return { address: "chrome://settings/system", name: "使用图形加速功能（如果可用）" };
  return { name: "硬件加速" };
}

export default function StageNotice({ reason, film }: { reason: StageNoticeReason; film: boolean }) {
  const [closed, setClosed] = useState(isDismissed);
  const [open, setOpen] = useState(false);
  if (closed) return null;

  const shown = film ? "录好的动画" : "静态图片";
  const { address, name } = findSwitch();
  const close = () => {
    setClosed(true);
    try {
      sessionStorage.setItem(DISMISSED, "1");
    } catch {
      // 不能存就只在这一页关掉
    }
  };

  return (
    <aside className={styles.notice} aria-label="画面说明" data-nosnippet data-stage-notice={reason}>
      <div className={styles.noticeLine}>
        <p role="status">
          {reason === "off"
            ? `这个浏览器没开显卡加速，现在看到的是${shown}。原版是实时 3D，可以动手玩。`
            : `这台设备跑不动实时 3D，现在看到的是${shown}。换一台设备，可以看到能动手玩的原版。`}
        </p>
        {reason === "off" && (
          <button type="button" aria-expanded={open} aria-controls="stage-notice-steps" onClick={() => setOpen(!open)}>{open ? "收起" : "怎么打开"}</button>
        )}
        <button type="button" aria-label="关闭提示" onClick={close}>✕</button>
      </div>
      {open && (
        <div className={styles.noticeSteps} id="stage-notice-steps">
          <ol>
            {address
              ? <li>新开一个标签页，在地址栏粘贴 <code>{address}</code></li>
              : <li>打开浏览器设置，搜索“加速”</li>}
            <li>打开“{name}”</li>
            <li>重启浏览器，再回到这里</li>
          </ol>
          <p>开关本来就开着，或者找不到，多半是远程桌面、虚拟机、显卡驱动或公司管理设置的原因。用手机或别的电脑打开就能看到原版。</p>
        </div>
      )}
    </aside>
  );
}
