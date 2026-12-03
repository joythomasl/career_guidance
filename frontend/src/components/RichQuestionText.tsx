import { useMemo } from "react";

const allowedTags = new Set([
  "p", "ul", "ol", "li", "strong", "b", "em", "i", "code", "pre",
  "br", "hr", "h2", "h3", "h4", "blockquote", "table", "thead",
  "tbody", "tr", "th", "td", "a", "div", "span",
]);
const contentToDrop = new Set(["script", "style", "iframe", "object", "embed", "svg", "math", "template"]);
const voidTags = new Set(["br", "hr"]);

function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function normalizeEscapedMarkup(value: string) {
  let normalized = value.replace(/\\+(?=[<>])/g, "").trim();
  for (let pass = 0; pass < 2; pass += 1) {
    if (/<\/?(?:p|ul|ol|li|strong|b|em|i|code|pre|br|hr|h[2-4]|blockquote|table|thead|tbody|tr|th|td)\b/i.test(normalized)) break;
    const decoded = new DOMParser().parseFromString(normalized, "text/html").body.textContent || "";
    if (/<\/?(?:p|ul|ol|li|strong|b|em|i|code|pre|br|hr|h[2-4]|blockquote|table|thead|tbody|tr|th|td)\b/i.test(decoded)) {
      normalized = decoded;
    } else if (pass === 0 && /&(?:lt|#0*60);/i.test(decoded)) {
      normalized = decoded;
    } else {
      break;
    }
  }
  return normalized;
}

function sanitizeQuestionMarkup(value: string) {
  const document = new DOMParser().parseFromString(normalizeEscapedMarkup(value), "text/html");
  const render = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return escapeHtml(node.textContent || "");
    if (node.nodeType !== Node.ELEMENT_NODE) return "";
    const element = node as Element;
    const tag = element.tagName.toLowerCase();
    if (contentToDrop.has(tag)) return "";
    const children = Array.from(element.childNodes, render).join("");
    if (!allowedTags.has(tag)) return children;
    if (tag === "a") {
      const rawHref = element.getAttribute("href") || "";
      try {
        const url = new URL(rawHref, window.location.origin);
        if (["http:", "https:", "mailto:"].includes(url.protocol)) {
          return `<a href="${escapeHtml(url.href)}" rel="noopener noreferrer">${children}</a>`;
        }
      } catch {
        // Show the link text without making an unsafe or malformed link clickable.
      }
      return children;
    }
    if (voidTags.has(tag)) return `<${tag}>`;
    return `<${tag}>${children}</${tag}>`;
  };
  return Array.from(document.body.childNodes, render).join("");
}

export default function RichQuestionText({
  text,
  className,
}: {
  text: string;
  className?: string;
}) {
  const html = useMemo(() => sanitizeQuestionMarkup(text || ""), [text]);
  return <div className={className} dangerouslySetInnerHTML={{ __html: html }} />;
}
