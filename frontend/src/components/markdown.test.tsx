import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Markdown } from "./markdown";

describe("Markdown", () => {
  it("renders paragraphs, bold and bullets", () => {
    const { container } = render(<Markdown text={"Hello **world**\n\n- one\n- two **b**"} />);
    expect(container.querySelectorAll("p")).toHaveLength(1);
    expect(container.querySelector("strong")?.textContent).toBe("world");
    expect(container.querySelectorAll("li")).toHaveLength(2);
  });

  it("renders headings, rules, italics and numbered lists without raw marks", () => {
    const text = "### Unit **A**\n---\n*Note:* _some figures_\n\n1. one\n2. two\n- three";
    const { container } = render(<Markdown text={text} />);
    expect(container.querySelector("h3")?.textContent).toBe("Unit A");
    expect(container.querySelectorAll("hr")).toHaveLength(1);
    expect([...container.querySelectorAll("em")].map((e) => e.textContent)).toEqual(["Note:", "some figures"]);
    expect(container.querySelectorAll("ol li")).toHaveLength(2);
    expect(container.querySelectorAll("ul li")).toHaveLength(1);
    expect(container.textContent).not.toMatch(/[#*_]|---/);
  });

  it("keeps plain asterisks and underscores", () => {
    const { container } = render(<Markdown text={"5 * 3 * 2 and unit_code_x"} />);
    expect(container.textContent).toBe("5 * 3 * 2 and unit_code_x");
    expect(container.querySelector("em")).toBeNull();
  });

  it("never injects raw html", () => {
    const { container } = render(<Markdown text={"<img src=x onerror=alert(1)> **ok**"} />);
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toContain("<img");
  });
});
