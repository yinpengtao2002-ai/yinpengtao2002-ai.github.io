type MarkdownNode = {
    type: string;
    value?: string;
    children?: MarkdownNode[];
};

const HTML_LINE_BREAK = /^<br\s*\/?>$/i;

function convertLineBreaks(node: MarkdownNode) {
    if (!node.children) return;

    node.children = node.children.map((child) =>
        child.type === "html" && HTML_LINE_BREAK.test((child.value ?? "").trim())
            ? { type: "break" }
            : child,
    );
    node.children.forEach(convertLineBreaks);
}

/**
 * Notion exports line breaks inside table cells as `<br>`. The article reader does not
 * render raw HTML, so turn just that tag into a Markdown line break; other HTML stays text.
 */
export function remarkHtmlLineBreaks() {
    return (tree: unknown) => convertLineBreaks(tree as MarkdownNode);
}
