// Lightweight no-op stub for @copilotkit/web-inspector (development inspector widget).
// Avoids bundling 7.5 MB of inspector UI and the entire lucide@0.525.0 icon library into SOCIA routes.
export const WEB_INSPECTOR_TAG = 'div';
export function defineWebInspector() {}
export function configureWebInspectorElement() {}
export default {
  WEB_INSPECTOR_TAG,
  defineWebInspector,
  configureWebInspectorElement,
};
