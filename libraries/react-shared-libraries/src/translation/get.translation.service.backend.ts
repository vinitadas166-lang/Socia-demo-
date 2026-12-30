function interpolate(str: string, params?: Record<string, any>): string {
  if (!params || typeof str !== 'string') return str;
  return str.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) =>
    params[k] !== undefined ? String(params[k]) : ''
  );
}

export const getT = async () => {
  return (
    key: string,
    defaultValueOrOptions?: string | Record<string, any>,
    options?: Record<string, any>
  ): string => {
    if (typeof defaultValueOrOptions === 'string') {
      return interpolate(defaultValueOrOptions, options);
    }
    if (defaultValueOrOptions && typeof defaultValueOrOptions === 'object') {
      if (typeof defaultValueOrOptions.defaultValue === 'string') {
        return interpolate(defaultValueOrOptions.defaultValue, defaultValueOrOptions);
      }
      return interpolate(key.replace(/_/g, ' '), defaultValueOrOptions);
    }
    return key.replace(/_/g, ' ');
  };
};
