export const dynamic = 'force-dynamic';
import { Metadata } from 'next';
import { PlatformAnalytics } from '@gitroom/frontend/components/platform-analytics/platform.analytics';
import { isGeneralServerSide } from '@gitroom/helpers/utils/is.general.server.side';
export const metadata: Metadata = {
  title: "SOCIA — Analytics",
  description: "Track reach, engagement, and audience growth across every social channel on SOCIA.",
};
export default async function Index() {
  return <PlatformAnalytics />;
}
