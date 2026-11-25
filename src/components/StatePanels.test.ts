import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { STATE_KINDS, StatePanels } from "./StatePanels";

describe("designed state panels", () => {
  it("renders every state with an official title and tone", () => {
    for (const kind of STATE_KINDS) {
      const html = renderToStaticMarkup(createElement(StatePanels, { kind }));
      expect(html).toContain("panel-title");
      expect(html).toContain("state-");
      expect(html).not.toContain("undefined");
    }
  });

  it("renders a next action when supplied", () => {
    const html = renderToStaticMarkup(
      createElement(StatePanels, { kind: "er-unavailable", actionLabel: "Practice instead", onAction: () => undefined }),
    );
    expect(html).toContain("Practice instead");
  });
});
