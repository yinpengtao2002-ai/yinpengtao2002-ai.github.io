"""从原生页面源码生成可直接打开的单文件预算看板。"""

from pathlib import Path


ROOT = Path(__file__).resolve().parent
TARGET = ROOT.parents[1] / "public" / "design" / "index.html"
SRC = ROOT / "src"
STYLES = (
    "native-page.css", "TransactionLedger.css", "ProjectComparison.css",
    "detail.css", "items-grid.css", "base-frame.css", "monthly-cups.css",
    "month-picker.css", "year-picker.css", "budget-copy.css", "cross-table.css",
)
SCRIPTS = (
    "vendor/sql-asm.js", "data.js", "sql-reader.js", "overlay.js", "budget-copy.js",
    "br-directory.js", "detail.js", "ledger-native.js", "comparison-native.js",
    "cross-table.js", "items-grid.js", "monthly-cups.js", "month-picker.js", "year-picker.js",
    "native-page.js",
)


def read(name):
    return (SRC / name).read_text(encoding="utf-8")


def main():
    page = read("native-page.html")
    styles = "\n".join(read(name) for name in STYLES)
    notice = ("<!-- sql.js and SQLite\n" + read("vendor/sql.js-version.txt")
              + "\n" + read("vendor/sql.js-LICENSE") + "\n-->\n")
    scripts = []
    for name in SCRIPTS:
        code = read(name)
        if "</script" in code.lower():
            raise ValueError(f"{name} 包含 HTML 脚本结束标记")
        scripts.append("<script>\n" + code + "\n</script>")
    for marker, content in (("/* INLINE STYLES */", styles),
                            ("<!-- INLINE SCRIPTS -->", notice + "\n".join(scripts))):
        if page.count(marker) != 1:
            raise ValueError(f"页面模板需要一个 {marker} 标记")
        page = page.replace(marker, content)
    # 网站的模型导航，和 scripts/add-model-nav.mjs 加的是同一行
    page = page.replace("</head>", '<script src="/model-nav.js" defer data-auto></script>\n</head>', 1)
    target = TARGET
    temp = target.with_suffix(".html.tmp")
    temp.write_bytes(page.encode("utf-8"))
    temp.replace(target)
    print(target)


if __name__ == "__main__":
    main()
