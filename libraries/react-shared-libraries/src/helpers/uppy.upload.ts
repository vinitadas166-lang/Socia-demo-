import { BasePlugin } from '@uppy/core';
import XHRUpload from '@uppy/xhr-upload';

export function getUppyUploadPlugin(
  _storageProvider: string,
  _fetch: any,
  backendUrl: string
) {
  return {
    plugin: XHRUpload,
    options: {
      endpoint: `${backendUrl || '/api'}/media/upload-simple`,
      fieldName: 'file',
      withCredentials: true,
    },
  };
}

export class WaitForMediaProcessing extends BasePlugin<any, any, any> {
  constructor(uppy: any, opts?: any) {
    super(uppy, opts);
    this.id = opts?.id || 'WaitForMediaProcessing';
    this.type = 'modifier';
  }
}
