import type { Metadata, Viewport } from "next";
import JsonLd from "@/components/seo/JsonLd";
import Sea, { type ExhibitGroup } from "@/components/sea/Sea";
import { thinkingContent } from "@/lib/data/generated/content";
import { goalkeeperLandscapeContent, subtitleWorkbenchContent, thinkingLabContent } from "@/lib/data/thinkingLabContent";
import { creditedAuthor, openingParagraphs } from "@/lib/markdown/opening";
import { collectionJsonLd, dateUpdateMeta } from "@/lib/site/structuredData";

const TITLE = "工具与思考";
const DESCRIPTION = "Lucas Yin 关于经营分析、工具实践、市场观察和个人复盘的思考样本。";
const dateMeta = dateUpdateMeta(...thinkingLabContent.map((item) => item.date));

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/thinking-lab" },
  other: dateMeta,
};

export const viewport: Viewport = { themeColor: "#081a4d" };

const groups: ExhibitGroup[] = [
  {
    id: "tools",
    label: "工具",
    items: [
      {
        kind: "screen",
        id: "goalkeeper",
        name: goalkeeperLandscapeContent.title,
        href: goalkeeperLandscapeContent.href,
        picture: "/images/product-stage/goalkeeper-preview.webp",
        alt: "守门小游戏的点球大战，球员正在助跑，门将守在球门里",
        line: "用 AI 做的 3D 点球大战，也能练扑救和射门。",
        action: "打开游戏",
      },
      {
        kind: "screen",
        id: "subtitles",
        name: "字幕工作台",
        href: subtitleWorkbenchContent.href,
        standalone: true,
        picture: "/images/product-stage/subtitle-workbench-preview.webp",
        alt: "视频字幕与总结工作台的导入框、处理列表和带时间的字幕",
        line: "把视频转成字幕和总结，需要密码。",
        action: "打开工具",
      },
    ],
  },
  {
    id: "articles",
    label: "文章",
    items: thinkingContent.map(({ slug, title, href, date, description, legacyCategory, content }) => {
      // 不是自己写的要说清楚
      const credit = creditedAuthor(content) ?? (legacyCategory === "ai" ? "AI 创作" : "Lucas Yin");
      const lead = description && description !== title ? `${description.replace(/。$/, "")}。` : "";
      return { kind: "book", id: slug, name: title, href, date, credit, line: `${lead}${credit}。`, opening: openingParagraphs(content), action: "读全文" };
    }),
  },
];

export default function ThinkingLabPage() {
  return (
    <>
      <JsonLd data={collectionJsonLd({ title: TITLE, description: DESCRIPTION, href: "/thinking-lab", date: dateMeta.dateUpdate })} />
      <Sea path="/thinking-lab" title={TITLE} intro={`${"零一两三四五六七八九十"[groups[0].items.length] ?? groups[0].items.length}个用 AI 做的小工具，和几篇文章。`} groups={groups} />
    </>
  );
}
