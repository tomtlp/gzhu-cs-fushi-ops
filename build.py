#!/usr/bin/env python3
"""把 src/ 的样式、逻辑、模板、应用合成单文件 index.html。

运行：python build.py
运行后的 index.html 可直接放 GitHub Pages；不需要任何构建步骤。
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "src"


def read(name: str) -> str:
    return (SRC / name).read_text(encoding="utf-8").rstrip() + "\n"


def build() -> None:
    css = read("styles.css")
    logic = read("logic.js")
    app = read("app.js")
    template = read("template.html")

    html = """<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, nofollow">
  <meta name="referrer" content="strict-origin-when-cross-origin">
  <meta name="theme-color" content="#14313c">
  <title>2027 广州大学计算机复试 · 团队项目台</title>
  <meta name="description" content="2027 广州大学计算机复试辅导项目 · 4 人团队项目与分账系统（内部使用）">
  <link rel="icon" href="./favicon.svg" type="image/svg+xml">
  <link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin>
  <link rel="dns-prefetch" href="https://api.github.com">
  <style>
__CSS__
  </style>
  <!-- Vue 3（全局构建）、Lucide 图标（UMD）、Tailwind CSS 浏览器版 -->
  <script src="https://cdn.jsdelivr.net/npm/vue@3.5.13/dist/vue.global.prod.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/lucide@0.468.0/dist/umd/lucide.min.js"></script>
  <script defer src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4.3.5/dist/index.global.js"></script>
</head>
<body>
  <div id="app">
    <div class="boot-screen"><div class="boot-mark">复</div><p>正在载入项目台…</p></div>
  </div>

__TEMPLATE__

  <script>
__LOGIC__
  </script>
  <script>
__APP__
  </script>
  <script>
    // CDN 失败时给出可读提示（正常情况不会走到这里）
    if (typeof Vue === 'undefined' || typeof FUSHI_LOGIC === 'undefined' || typeof lucide === 'undefined') {
      document.getElementById('app').innerHTML = '<div class="boot-screen"><div class="boot-mark">!</div><p>Vue 3 / Lucide CDN 没有加载成功，请检查网络后刷新。此页面需要访问 cdn.jsdelivr.net。</p></div>';
    }
  </script>
</body>
</html>
"""
    html = html.replace("__CSS__", css).replace("__TEMPLATE__", template).replace("__LOGIC__", logic).replace("__APP__", app)
    out = ROOT / "index.html"
    out.write_text(html, encoding="utf-8", newline="\n")
    print(f"built {out} ({out.stat().st_size} bytes)")


if __name__ == "__main__":
    build()
