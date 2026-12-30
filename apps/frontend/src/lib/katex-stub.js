// Lightweight fallback stub for katex used only for optional LaTeX math inside CopilotKit markdown.
const escapeHtml = (str) =>
  String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

export function renderToString(tex) {
  return `<span class="katex-fallback">${escapeHtml(tex)}</span>`;
}

export function render(tex, element) {
  if (element) {
    element.textContent = String(tex || '');
  }
}

export default {
  render,
  renderToString,
};
