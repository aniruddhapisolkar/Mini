import { describe, it, expect } from "vitest";
import { parseDiagram, renderSVG, layout } from "../MiniDiagram/index.js";

describe("MiniDiagram", () => {
  it("parses simple flowchart", () => {
    const m = parseDiagram("graph TD\nA[Start] --> B[End]");
    expect(m.nodes.length).toBe(2);
    expect(m.edges.length).toBe(1);
    expect(m.edges[0].from).toBe("A");
    expect(m.edges[0].to).toBe("B");
  });
  it("renders SVG", () => {
    const m = parseDiagram("graph LR\nA --> B\nB --> C");
    const svg = renderSVG(m);
    expect(svg).toContain("<svg");
    expect(svg).toContain("A");
    expect(svg).toContain("C");
  });
  it("handles subgraph", () => {
    const m = parseDiagram("graph TD\nsubgraph Group\nA --> B\nend");
    expect(m.subgraphs.length).toBe(1);
  });
  it("handles edge labels", () => {
    const m = parseDiagram("graph TD\nA -->|yes| B");
    expect(m.edges[0].label).toBe("yes");
  });
  it("splits semicolon-separated statements and skips styling directives", () => {
    const m = parseDiagram("graph TD; A[Start] --> B[End]; style A fill:#f00; %% note;");
    expect(m.nodes.map(n => n.label)).toEqual(["Start", "End"]);
    expect(m.edges).toHaveLength(1);
  });
});

describe("MiniDiagram correctness regressions", () => {
  it("preserves explicitly defined labels and shapes when a node is reused", () => {
    const m = parseDiagram("graph TD\nA((Start)) --> B[[Middle]]\nB --> A");
    expect(m.nodes.find(n => n.id === "A")).toMatchObject({ label: "Start", shape: "circle" });
    expect(m.nodes.find(n => n.id === "B")).toMatchObject({ label: "Middle" });
  });
  it("lays out reverse directions without overlapping wide nodes", () => {
    const m = parseDiagram("graph RL\nA[Very Long Node Label] --> B[Another Longer Node Label]");
    layout(m);
    const [a, b] = m.nodes;
    expect(a!.x).toBeGreaterThan(b!.x + b!.w);
    const vertical = parseDiagram("graph BT\nA --> B");
    layout(vertical);
    expect(vertical.nodes[0]!.y).toBeGreaterThan(vertical.nodes[1]!.y + vertical.nodes[1]!.h);
  });
  it("defines arrowheads in sequence and entity-relationship SVGs", () => {
    expect(renderSVG(parseDiagram("sequenceDiagram\nA->>B: hi"))).toContain('<marker id="arrow"');
    expect(renderSVG(parseDiagram("erDiagram\nA ||--o{ B : has"))).toContain('<marker id="arrow"');
  });
  it("renders a single positive slice as a full circle and preserves inline titles", () => {
    const m = parseDiagram('pie title Pets\n"Dog" : 1\n"Cat" : 0');
    expect(m.pie?.title).toBe("Pets");
    const svg = renderSVG(m);
    expect(svg.match(/ A 90 90 /g)).toHaveLength(2);
    expect(renderSVG(parseDiagram('pie\n"Empty" : 0'))).not.toContain("<path");
  });
});

describe("MiniDiagram sequence", () => {
  it("parses sequence diagram", () => {
    const m = parseDiagram("sequenceDiagram\nAlice->>Bob: Hello\nBob-->Alice: Hi");
    expect(m.diagramType).toBe("sequence");
    expect(m.sequence!.participants).toContain("Alice");
    expect(m.sequence!.messages.length).toBe(2);
  });
  it("renders sequence SVG", () => {
    const m = parseDiagram("sequenceDiagram\nA->>B: hi");
    const svg = renderSVG(m);
    expect(svg).toContain("<svg");
    expect(svg).toContain("A");
    expect(svg).toContain("hi");
  });
});

describe("MiniDiagram mindmap", () => {
  it("parses mindmap", () => {
    const m = parseDiagram("mindmap\n  root((central))\n    A\n    B\n      B1");
    expect(m.diagramType).toBe("mindmap");
    expect(m.nodes.length).toBe(4);
    expect(m.edges.length).toBe(3);
  });
  it("renders mindmap SVG", () => {
    const m = parseDiagram("mindmap\n  root\n    child");
    const svg = renderSVG(m);
    expect(svg).toContain("<svg");
  });
});

describe("MiniDiagram pie", () => {
  it("parses pie", () => {
    const m = parseDiagram('pie title Pets\n  "Dogs" : 386\n  "Cats" : 85');
    expect(m.diagramType).toBe("pie");
    expect(m.pie!.slices.length).toBe(2);
  });
  it("renders pie SVG", () => {
    const m = parseDiagram('pie\n  "A" : 10\n  "B" : 20');
    const svg = renderSVG(m);
    expect(svg).toContain("<svg");
    expect(svg).toContain("<path");
  });
});

describe("MiniDiagram gantt", () => {
  it("parses gantt", () => {
    const m = parseDiagram("gantt\ntitle Plan\n  A :a1, 0, 5d\n  B :a2, after a1, 3d");
    expect(m.diagramType).toBe("gantt");
    expect(m.gantt!.tasks.length).toBe(2);
  });
  it("renders gantt SVG", () => {
    const m = parseDiagram("gantt\n  T :t1, 0, 4d");
    const svg = renderSVG(m);
    expect(svg).toContain("<svg");
    expect(svg).toContain("<rect");
  });
});

describe("MiniDiagram state", () => {
  it("parses state diagram", () => {
    const m = parseDiagram("stateDiagram-v2\n[*] --> Still\nStill --> Moving");
    expect(m.diagramType).toBe("state");
    expect(m.edges.length).toBe(2);
  });
  it("renders state SVG", () => {
    const m = parseDiagram("stateDiagram-v2\n[*] --> A\nA --> [*]");
    const svg = renderSVG(m);
    expect(svg).toContain("<svg");
  });
});

describe("MiniDiagram er", () => {
  it("parses er diagram", () => {
    const m = parseDiagram("erDiagram\nCUSTOMER ||--o{ ORDER : places");
    expect(m.diagramType).toBe("er");
    expect(m.nodes.length).toBe(2);
    expect(m.edges.length).toBe(1);
  });
  it("renders er SVG", () => {
    const m = parseDiagram("erDiagram\nA ||--o{ B : has");
    const svg = renderSVG(m);
    expect(svg).toContain("<svg");
  });
});

describe("MiniDiagram additional diagram types", () => {
  const cases: Record<string, string> = {
    gitGraph: "gitGraph\n  commit\n  branch dev\n  commit id:\"a1\" tag:\"v1\"\n  merge dev\n  checkout main\n  commit",
    journey: "journey\n  title My day\n  section Work\n    Tea: 5: Me\n    Code: 3: Me, Pair",
    timeline: "timeline\n  title History\n  2002 : LinkedIn\n  2004 : Facebook : Google",
    kanban: "kanban\n  Todo\n    [Task A]\n    [Task B]\n  Doing\n    [Task C]",
    quadrantChart: "quadrantChart\n  title Reach\n  x-axis Low --> High\n  y-axis Low --> High\n  quadrant-1 Expand\n  quadrant-2 Promote\n  quadrant-3 Re-evaluate\n  quadrant-4 Improve\n  Campaign A: [0.3, 0.6]",
    sankey: "sankey-beta\n  A,B,10\n  B,C,5",
    treemap: "treemap-beta\n  \"A\": 30\n  \"B\": 20",
    xyChart: "xychart-beta\n  title Sales\n  x-axis [jan, feb, mar]\n  y-axis Revenue 0 --> 100\n  bar [10, 20, 30]\n  line [15, 25, 35]",
    block: "block-beta\n  columns 2\n  A[\"Start\"] B\n  A --> B",
    c4: "C4Context\n  title C\n  Person(user, \"User\", \"A person\")\n  System(sys, \"System\", \"Does things\")\n  Rel(user, sys, \"Uses\")",
    requirement: "requirementDiagram\n  requirement r1 {\n    id: 1\n    text: must work\n    risk: high\n  }\n  element e1 {\n    type: simulation\n  }\n  e1 - satisfies -> r1",
    activity: "activityDiagram\n  lane Customer\n    Order\n    Pay\n  lane Kitchen\n    Cook",
    useCase: "useCaseDiagram\n  actor User\n  (Login)\n  User --> (Login)",
    network: "network\n  router[Router] -- sw[Switch]\n  sw -- pc[PC]",
    venn: "venn\n  A \"Set A\"\n  B \"Set B\"\n  A&B \"Both\"",
    wardley: "wardley\n  title Map\n  anchor User\n  component A [0.2, 0.8]\n  User -> A",
    architecture: "architecture-beta\n  group api(cloud)[API]\n  service db(database)[DB] in api\n  service srv(server)[Server] in api\n  db:R -- L:srv",
    dependency: "dependencyGraph\n  A --> B\n  B --> C",
  };

  for (const [name, source] of Object.entries(cases)) {
    it(`parses and renders ${name}`, () => {
      const model = parseDiagram(source);
      const svg = renderSVG(model);
      expect(svg.startsWith("<svg")).toBe(true);
      expect(svg.endsWith("</svg>")).toBe(true);
      expect(svg).not.toContain("NaN");
      expect(svg).not.toContain("undefined");
    });
  }

  it("draws declared links between Wardley map components", () => {
    const svg = renderSVG(parseDiagram(cases.wardley!));
    expect(svg).toContain('<line x1="230" y1="40" x2="116" y2="88"');
  });

  it("keeps flowchart parsing unchanged", () => {
    const model = parseDiagram("graph TD\n  A[Start] --> B[End]");
    expect(model.diagramType).toBe("flowchart");
    expect(model.nodes.length).toBe(2);
  });
});
