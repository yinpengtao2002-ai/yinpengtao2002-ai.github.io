import { mountHomeStage } from "./scene.js";

export { mountHomeStage };

/** 什么都不画。HomeStage 用 next/dynamic 渲染它，网页的 HTML 里就会带上 3D 脚本的预加载，不用等页面脚本跑完才开始下载。 */
export default function StagePreload() {
    return null;
}
