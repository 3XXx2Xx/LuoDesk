import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { SafeMarkdown } from "../components/SafeMarkdown";

describe("SafeMarkdown XSS sanitization", () => {
  it("strips script tags, inline event handlers, and javascript: links while rendering safe markdown", () => {
    const malicious = [
      "# Security Report",
      "",
      "<script>window.__xss = true;</script>",
      "",
      '<img src="x" onerror="window.__xssImg = true" alt="evil" />',
      "",
      "[Click Me](javascript:alert(1)) and [Safe Link](https://example.com)",
      "",
      "```ts",
      "const safe = 42;",
      "```",
    ].join("\n");

    const { container } = render(<SafeMarkdown content={malicious} />);

    expect(screen.getByText("Security Report")).toBeInTheDocument();
    expect(container.querySelector("script")).toBeNull();

    const img = container.querySelector("img");
    if (img) {
      expect(img.getAttribute("onerror")).toBeNull();
    }

    const links = Array.from(container.querySelectorAll("a"));
    for (const link of links) {
      const href = link.getAttribute("href") ?? "";
      expect(href.toLowerCase()).not.toContain("javascript:");
    }

    const safeLink = screen.getByText("Safe Link").closest("a");
    expect(safeLink).toHaveAttribute("href", "https://example.com");
    expect(container.querySelector("code.hljs")).not.toBeNull();
  });
});
