import test from "node:test";
import assert from "node:assert/strict";

const { getInternalRouteCards, getMarkdownRouteBlocks } = await import(
  "../src/lib/chatRouteCards.ts"
);

test("chat route cards are attached to the paragraph that mentions the model", () => {
  const markdown = [
    "单款车型的利润测算先看 [BC 经济性分析](/checkmi)。",
    "",
    "如果只想解释两期单车指标为什么变了，可以看 [单车指标变动归因模型](/finance/margin-analysis)。",
  ].join("\n");

  const blocks = getMarkdownRouteBlocks(markdown);

  assert.equal(blocks.length, 2);
  assert.equal(blocks[0].cards.length, 1);
  assert.equal(blocks[0].cards[0].href, "/checkmi");
  assert.equal(blocks[1].cards.length, 1);
  assert.equal(blocks[1].cards[0].href, "/finance/margin-analysis");
});

test("chat route cards dedupe repeated links inside the same paragraph", () => {
  const cards = getInternalRouteCards(
    "可以先打开 [单车指标变动归因模型](/finance/margin-analysis)，也就是 [/finance/margin-analysis](/finance/margin-analysis)。",
  );

  assert.equal(cards.length, 1);
  assert.equal(cards[0].title, "单车指标变动归因模型");
});

test("chat route cards also attach thinking article links to the paragraph", () => {
  const blocks = getMarkdownRouteBlocks(
    "如果你想看 AI 使用方法，可以读 [给人文工作者的 AI 使用指南](/thinking-lab/humanities-ai-guide)。",
  );

  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].cards.length, 1);
  assert.equal(blocks[0].cards[0].href, "/thinking-lab/humanities-ai-guide");
  assert.equal(blocks[0].cards[0].title, "给人文工作者的 AI 使用指南");
  assert.match(blocks[0].cards[0].description, /工具与思考文章/);
});

test("chat route cards cover standalone models outside /finance", () => {
  const cards = getInternalRouteCards("可以看 [BC 经济性分析](/checkmi) 、[部门预算看板](/design/) 和 [图表制作工具](/charts)。");

  assert.deepEqual(cards.map((card) => card.href), ["/checkmi", "/design", "/charts"]);
});
