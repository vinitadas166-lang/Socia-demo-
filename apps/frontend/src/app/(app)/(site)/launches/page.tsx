export const dynamic = 'force-dynamic';
import { LaunchesComponent } from '@gitroom/frontend/components/launches/launches.component';
import { Metadata } from 'next';
import { isGeneralServerSide } from '@gitroom/helpers/utils/is.general.server.side';
export const metadata: Metadata = {
  title: "SOCIA — Calendar",
  description: "Schedule, organize, and publish your social posts in one place with SOCIA.",
};
export default async function Index() {
  return <LaunchesComponent />;
}
