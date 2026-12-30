// Lightweight fallback stub for shiki used only by CopilotKit's streamdown markdown code blocks.
// Prevents webpack from compiling 12 MB of 300+ syntax grammars into the dashboard client bundle.
export const bundledLanguages = {};
export const bundledThemes = {};

export function createJavaScriptRegexEngine() {
  return {};
}

export async function createHighlighter() {
  return {
    codeToTokens(code) {
      return {
        bg: 'transparent',
        fg: 'inherit',
        tokens: String(code || '')
          .split('\n')
          .map((line) => [
            {
              content: line,
              color: 'inherit',
              bgColor: 'transparent',
              htmlStyle: {},
              offset: 0,
            },
          ]),
      };
    },
  };
}

export default {
  bundledLanguages,
  bundledThemes,
  createHighlighter,
  createJavaScriptRegexEngine,
};
