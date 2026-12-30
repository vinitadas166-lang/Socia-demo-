import { Metadata } from 'next';
import { AgentChat } from '@gitroom/frontend/components/agents/agent.chat';

export const metadata: Metadata = {
  title: 'SOCIA — Agent',
  description: 'Automate content workflows with your SOCIA workspace agent.',
};

export default async function Page() {
  return <AgentChat />;
}
