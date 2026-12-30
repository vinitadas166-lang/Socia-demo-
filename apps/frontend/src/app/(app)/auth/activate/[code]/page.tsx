export const dynamic = 'force-dynamic';
import { Metadata } from 'next';
import { AfterActivate } from '@gitroom/frontend/components/auth/after.activate';
import { isGeneralServerSide } from '@gitroom/helpers/utils/is.general.server.side';
export const metadata: Metadata = {
  title: "SOCIA — Verify Your Email",
  description: "Confirming your email address for SOCIA.",
};
export default async function Auth() {
  return <AfterActivate />;
}
