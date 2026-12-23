"""从原生页面源码生成单文件预算看板。

python3 build.py                    生成网站页面
python3 build.py --standalone 路径   另存一份不依赖网站、带修改指引的副本
"""

import re
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parent
TARGET = ROOT.parents[1] / "public" / "design" / "index.html"
SRC = ROOT / "src"
STYLES = (
    "native-page.css", "TransactionLedger.css", "ProjectComparison.css",
    "detail.css", "items-grid.css", "monthly-cups.css",
    "month-picker.css", "year-picker.css", "filter-menu.css", "budget-copy.css",
)
SCRIPTS = (
    "vendor/sql-asm.js", "data.js", "sql-reader.js", "overlay.js", "budget-copy.js",
    "br-directory.js", "detail.js", "ledger-native.js", "comparison-native.js",
    "items-grid.js", "monthly-cups.js", "month-picker.js", "year-picker.js", "filter-menu.js",
    "native-page.js",
)


GUIDE = """<!--
部门预算看板 · 单文件副本
双击即可打开，不需要联网。样式、脚本和模拟数据都在本文件里，用文本编辑器搜索下面的标记就能找到要改的地方。

改颜色：搜「样式：native-page.css」，开头 :root 里的 --brand（主色）、--brand-deep（年度卡片）、--brand-soft（浅底）、
        --pending（预计待验收）、--alert（落后和超支提醒）。小米橙可用 --brand:#d95300; --brand-deep:#cf4e00; --brand-soft:#fff0e4;
改标题和版面：搜「部门预算看板」和「<main class="paper">」；数字和文字的拼接在「脚本：native-page.js」。
换数据：看文末「数据接口说明」。按其中示例挂一段 CircleBudgetReader，内置的模拟数据就不再使用。
        模拟数据本身在「脚本：data.js」。金额单位是元，页面自动换算成万元。
不用动：「脚本：vendor/sql-asm.js」是数据库引擎，文件里最长的一段。
-->
"""


def read(name):
    return (SRC / name).read_text(encoding="utf-8")


def assemble(standalone=False):
    page = read("native-page.html")
    styles = "\n".join((f"/* ========== 样式：{name} ========== */\n" if standalone else "") + read(name)
                       for name in STYLES)
    notice = ("<!-- sql.js and SQLite\n" + read("vendor/sql.js-version.txt")
              + "\n" + read("vendor/sql.js-LICENSE") + "\n-->\n")
    scripts = []
    for name in SCRIPTS:
        code = read(name)
        if "</script" in code.lower():
            raise ValueError(f"{name} 包含 HTML 脚本结束标记")
        title = f"<!-- ========== 脚本：{name} ========== -->\n" if standalone else ""
        scripts.append(title + "<script>\n" + code + "\n</script>")
    for marker, content in (("/* INLINE STYLES */", styles),
                            ("<!-- INLINE SCRIPTS -->", notice + "\n".join(scripts))):
        if page.count(marker) != 1:
            raise ValueError(f"页面模板需要一个 {marker} 标记")
        page = page.replace(marker, content)
    if standalone:
        page = re.sub(r'<meta name="dateUpdate".*?</script>\n', "", page, count=1, flags=re.S)
        page = page.replace("      <div data-switch-slot></div>\n", "", 1)
        page = page.replace("<!doctype html>\n", "<!doctype html>\n" + GUIDE, 1)
        notes = read("数据接口.md").replace("-->", "-- >")
        return page.replace("</html>", "<!-- ========== 数据接口说明 ==========\n" + notes + "\n-->\n</html>", 1)
    # 网站的模型导航，和 scripts/add-model-nav.mjs 加的是同一行
    page = page.replace("</head>", '<script src="/model-nav.js" defer data-auto></script>\n</head>', 1)
    return page


def main():
    standalone = len(sys.argv) == 3 and sys.argv[1] == "--standalone"
    if len(sys.argv) > 1 and not standalone:
        raise SystemExit(__doc__)
    page = assemble(standalone)
    target = Path(sys.argv[2]).expanduser() if standalone else TARGET
    temp = target.with_suffix(".html.tmp")
    temp.write_bytes(page.encode("utf-8"))
    temp.replace(target)
    print(target)


if __name__ == "__main__":
    main()
