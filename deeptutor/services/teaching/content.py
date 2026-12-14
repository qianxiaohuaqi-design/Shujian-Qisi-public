"""Publication accepts portable HTML and embedded images, not private URLs."""

import base64
import json
from html.parser import HTMLParser
import re
from urllib.parse import urlparse
from .repository import fail

CDNS = {"cdn.jsdelivr.net", "cdnjs.cloudflare.com", "cdn.tailwindcss.com", "unpkg.com"}
CDN_SOURCES = " ".join("https://" + host for host in sorted(CDNS))
CONTENT_POLICY = (
    "sandbox allow-scripts; default-src 'none'; "
    f"script-src 'unsafe-inline' {CDN_SOURCES}; style-src 'unsafe-inline' {CDN_SOURCES}; "
    f"img-src data: blob:; font-src data: {CDN_SOURCES}; connect-src 'none'; "
    "frame-src 'none'; media-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'"
)


def check_url(value, script=False):
    if value in (
        "three",
        "three/addons/controls/OrbitControls.js",
        "three/addons/renderers/CSS2DRenderer.js",
    ) or value.startswith(("#", "data:", "blob:")):
        return
    parsed = urlparse(value)
    if parsed.scheme == "https" and parsed.hostname in CDNS:
        return
    fail(422, "课件包含私人/相对路径或未支持的外部依赖，请先导出为自包含课件")


class DependencyParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.imports = {}
        self.reading_importmap = False

    def handle_starttag(self, tag, attrs):
        self.reading_importmap = tag == "script" and dict(attrs).get("type") == "importmap"
        for name, value in attrs:
            if name in ("src", "href", "poster") and value:
                if tag in ("iframe", "object", "embed", "video", "audio", "source", "base"):
                    fail(422, "课件包含不支持的嵌入资源")
                if tag == "img" or name == "poster":
                    if not value.startswith(("data:image/", "blob:")):
                        fail(422, "课件配图需嵌入，不能引用外部图片")
                elif tag in ("script", "link"):
                    parsed = urlparse(value)
                    if parsed.scheme != "https" or parsed.hostname not in CDNS:
                        fail(422, "脚本和样式必须来自支持的HTTPS依赖源")
                else:
                    check_url(value)
            if name == "srcset" and value:
                fail(422, "请将课件响应式图片嵌入为单个图片")

    def handle_data(self, data):
        if not self.reading_importmap:
            return
        try:
            imports = json.loads(data).get("imports", {})
            if not isinstance(imports, dict):
                raise ValueError()
            for name, value in imports.items():
                if not isinstance(value, str):
                    raise ValueError()
                parsed = urlparse(value)
                if parsed.scheme != "https" or parsed.hostname not in CDNS:
                    raise ValueError()
                self.imports[name] = value
        except (ValueError, AttributeError):
            fail(422, "模块映射包含不支持的依赖")

    def handle_endtag(self, tag):
        if tag == "script":
            self.reading_importmap = False


def validate_html(html):
    parser = DependencyParser()
    parser.feed(html)
    for url in re.findall(r"url\(\s*[\"\']?([^\s\)\"\']+)", html, re.I):
        if not url.startswith(("data:", "blob:", "#")):
            fail(422, "内联样式引用的图片或字体需嵌入课件")
    for url in re.findall(r"(?:\bfrom\s+|\bimport\s*\()\s*[\"\']([^\"\']+)", html):
        if url.startswith("three") and not any(
            url == key or (key.endswith("/") and url.startswith(key)) for key in parser.imports
        ):
            fail(422, "课件缺少模块依赖映射")
        check_url(url)


def images(values):
    if not isinstance(values, list) or len(values) > 8:
        fail(422, "最多8张配图")
    result = []
    for item in values:
        if not isinstance(item, dict):
            fail(422, "图片格式错误")
        src = item.get("src", "")
        if (
            not isinstance(src, str)
            or not re.match(r"^data:image/(png|jpeg|webp);base64,", src)
            or len(src) > 700000
        ):
            fail(422, "配图须为500KB以内的PNG/JPEG/WebP图片")
        try:
            raw = base64.b64decode(src.split(",", 1)[1], validate=True)
        except ValueError:
            fail(422, "图片编码错误")
        if not (
            raw.startswith(b"\x89PNG\r\n\x1a\n")
            or raw.startswith(b"\xff\xd8\xff")
            or (raw.startswith(b"RIFF") and raw[8:12] == b"WEBP")
        ):
            fail(422, "图片内容格式不匹配")
        result.append({"name": str(item.get("name", "配图"))[:200], "src": src})
    return result
