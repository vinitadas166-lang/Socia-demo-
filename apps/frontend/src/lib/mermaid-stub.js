// Lightweight fallback stub for mermaid used only by CopilotKit's streamdown markdown renderer.
// Prevents webpack from compiling 57 MB of diagram parsers into the dashboard client bundle.
const mermaidStub = {
  initialize: () => {},
  render: async (_id, chart) => {
    const escaped = String(chart || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="40"><text x="8" y="24" font-family="monospace" font-size="12">${escaped.slice(0, 80)}</text></svg>`,
    };
  },
};

export const initialize = mermaidStub.initialize;
export const render = mermaidStub.render;
export default mermaidStub;
