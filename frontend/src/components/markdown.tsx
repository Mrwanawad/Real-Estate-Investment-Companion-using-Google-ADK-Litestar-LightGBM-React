import type { ReactNode } from "react";

function inline(text: string, keyPrefix: string): ReactNode[] {
  // Odd parts are the marked ones. Emphasis must hug its text, so "5 * 3" and a_b_c stay plain.
  return text
    .split(/(\*\*[^*]+\*\*|(?<![\w*])\*[^\s*](?:[^*]*[^\s*])?\*(?![\w*])|(?<!\w)_[^\s_](?:[^_]*[^\s_])?_(?!\w))/g)
    .map((part, i) => {
      if (i % 2 === 0) return part;
      const key = `${keyPrefix}${i}`;
      return part.startsWith("**") ? (
        <strong key={key}>{part.slice(2, -2)}</strong>
      ) : (
        <em key={key}>{part.slice(1, -1)}</em>
      );
    });
}

/** Tiny safe markdown: paragraphs, headings, rules, bold, italic, lists. Output is React nodes only. */
export function renderMarkdown(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  let para: string[] = [];
  let bullets: string[] = [];
  let start: number | null = null; // first number of an ordered list, null for bullets
  const flushPara = () => {
    if (para.length) out.push(<p key={`p${out.length}`}>{inline(para.join(" "), `p${out.length}`)}</p>);
    para = [];
  };
  const flushList = () => {
    if (bullets.length) {
      const key = `u${out.length}`;
      const items = bullets.map((b, i) => <li key={i}>{inline(b, `l${out.length}-${i}`)}</li>);
      out.push(
        start === null ? (
          <ul key={key}>{items}</ul>
        ) : (
          <ol key={key} start={start}>
            {items}
          </ol>
        ),
      );
    }
    bullets = [];
    start = null;
  };
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    const heading = /^#{1,6}\s+(.*?)\s*#*$/.exec(line);
    const m = /^(?:[-*]|(\d{1,3})\.)\s+(.*)$/.exec(line);
    if (/^([-*_])(?:\s*\1){2,}$/.test(line)) {
      flushPara();
      flushList();
      out.push(<hr key={`r${out.length}`} />);
    } else if (heading) {
      flushPara();
      flushList();
      out.push(<h3 key={`h${out.length}`}>{inline(heading[1], `h${out.length}`)}</h3>);
    } else if (m) {
      flushPara();
      const number = m[1] === undefined ? null : Number(m[1]);
      if (bullets.length && (number === null) !== (start === null)) flushList();
      if (!bullets.length) start = number;
      bullets.push(m[2]);
    } else if (line === "") {
      flushPara();
      flushList();
    } else {
      flushList();
      para.push(line);
    }
  }
  flushPara();
  flushList();
  return out;
}

export function Markdown({ text }: { text: string }) {
  return <div className="md">{renderMarkdown(text)}</div>;
}
