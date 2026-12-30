export const dynamic = 'force-dynamic';
import { Login } from '@gitroom/frontend/components/auth/login';
import { Metadata } from 'next';
import { isGeneralServerSide } from '@gitroom/helpers/utils/is.general.server.side';
export const metadata: Metadata = {
  title: "SOCIA — Sign In | All Your Socials. One Place.",
  description: "Sign in to your SOCIA workspace. All Your Socials. One Place.",
};
export default async function Auth() {
  return <Login />;
}
