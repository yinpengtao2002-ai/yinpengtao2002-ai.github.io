/** 书页上只排得下这么多字，多出来的在页脚淡掉。 */
const ENOUGH = 420;

/** 文章开头的几段正文，去掉标题、分割线、列表、表格和 Markdown 记号。 */
export function openingParagraphs(markdown: string) {
  const paragraphs: string[] = [];
  let length = 0;
  for (const block of markdown.split(/\n{2,}/)) {
    const text = block
      .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/<[^>]+>/g, "")
      .replace(/(\*\*|__|`)/g, "")
      .replace(/\s*\n\s*/g, "")
      .trim();
    if (!text || /^(#|>|\||[-*+] |\d+\. |-{3,}|\$\$)/.test(text) || /^作者[：:]/.test(text)) continue;
    paragraphs.push(text);
    length += text.length;
    if (length >= ENOUGH) break;
  }
  return paragraphs;
}

/** 别人写的文章，开头会写明“作者：某某”；返回“译文，作者 某某”这样的说明。 */
export function creditedAuthor(markdown: string) {
  const head = markdown.slice(0, 400).replace(/\*\*/g, "");
  const author = head.match(/作者[：:]\s*([^\s｜|（(·\n][^｜|（(·\n]*)/)?.[1].trim();
  return author && `${/译本|译文|翻译/.test(head) ? "译文" : "转载"}，作者 ${author}`;
}
