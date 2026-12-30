import { MediaLayoutComponent } from '@gitroom/frontend/components/new-layout/layout.media.component';
import { Metadata } from 'next';
import { isGeneralServerSide } from '@gitroom/helpers/utils/is.general.server.side';

export const metadata: Metadata = {
  title: "SOCIA — Media Library",
  description: "Upload, organize, and reuse images and videos across all social channels on SOCIA.",
};

export default async function Page() {
  return <MediaLayoutComponent />
}
