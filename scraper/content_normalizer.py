"""Deterministic, conservative HTML-to-text normalization for scraper inputs."""

from bs4 import BeautifulSoup, NavigableString, Tag

_DROP = {"script", "style", "noscript", "svg", "canvas", "template", "iframe", "nav", "footer"}


def html_to_markdown(html: str) -> str:
    if not html:
        return ""
    soup = BeautifulSoup(html, "html.parser")
    for node in soup.find_all(_DROP):
        node.decompose()

    root = soup.body or soup
    lines: list[str] = []

    def render(node):
        if isinstance(node, NavigableString):
            return str(node).replace("\xa0", " ")
        if not isinstance(node, Tag):
            return ""
        name = node.name.lower()
        if name in {"code", "tt", "kbd"}:
            value = "".join(render(child) for child in node.children).strip()
            return f"`{value}`" if value else ""
        if name == "pre":
            value = node.get_text("\n", strip=False).strip("\n")
            return f"\n```\n{value}\n```\n" if value else ""
        if name in {"br", "hr"}:
            return "\n"
        if name in {"ul", "ol"}:
            items = []
            for index, item in enumerate(node.find_all("li", recursive=False), 1):
                value = " ".join(render(child) for child in item.children).strip()
                if value:
                    items.append(f"{index}. {value}" if name == "ol" else f"- {value}")
            return "\n" + "\n".join(items) + "\n"
        if name == "table":
            rows = []
            for row in node.find_all("tr"):
                cells = [" ".join(cell.stripped_strings) for cell in row.find_all(["th", "td"], recursive=False)]
                if cells:
                    rows.append(" | ".join(cells))
            return "\n" + "\n".join(rows) + "\n"
        content = "".join(render(child) for child in node.children)
        if name in {"h1", "h2", "h3", "h4", "h5", "h6"}:
            return f"\n{'#' * int(name[1])} {content.strip()}\n"
        if name in {"p", "div", "section", "article", "blockquote", "tr"}:
            return f"\n{content.strip()}\n" if content.strip() else ""
        if name in {"strong", "b"}:
            return f"**{content.strip()}**"
        if name in {"em", "i"}:
            return f"*{content.strip()}*"
        return content

    rendered = "".join(render(child) for child in root.children)
    normalized = []
    for line in rendered.splitlines():
        line = " ".join(line.split())
        if line:
            normalized.append(line)
        elif normalized and normalized[-1] != "":
            normalized.append("")
    return "\n".join(normalized).strip()


def normalize_text(text: str) -> str:
    return "\n".join(" ".join(line.split()) for line in (text or "").splitlines()).strip()
