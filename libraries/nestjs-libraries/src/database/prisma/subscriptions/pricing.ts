export interface PricingInnerInterface {
  id: string;
  name: string;
  price: number;
  current?: boolean | string;
  channel?: number;
  posts_per_month?: number;
  team_members?: number;
  ai?: boolean;
  public_api?: boolean;
  webhooks?: boolean;
  autoPost?: boolean;
  automation_runs?: number;
  image_generation_count?: number;
  generate_videos?: number;
  clipping_minutes?: number;
  features?: string[];
  year_price?: number;
  month_price?: number;
  [key: string]: any;
}

export const pricing: Record<string, PricingInnerInterface> = {
  free: {
    id: 'free',
    name: 'Free',
    price: 0,
    current: false,
    channel: 3,
    posts_per_month: 30,
    team_members: 1,
    ai: true,
    public_api: false,
    webhooks: false,
    autoPost: false,
    automation_runs: 100,
    image_generation_count: 10,
    generate_videos: 2,
    clipping_minutes: 5,
    features: ['1 User', '3 Social Accounts', 'Basic Analytics'],
    year_price: 0,
    month_price: 0,
  },
  FREE: {
    id: 'free',
    name: 'Free',
    price: 0,
    current: false,
    channel: 3,
    posts_per_month: 30,
    team_members: 1,
    ai: true,
    public_api: false,
    webhooks: false,
    autoPost: false,
    automation_runs: 100,
    image_generation_count: 10,
    generate_videos: 2,
    clipping_minutes: 5,
    features: ['1 User', '3 Social Accounts', 'Basic Analytics'],
    year_price: 0,
    month_price: 0,
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    price: 29,
    current: false,
    channel: 15,
    posts_per_month: 300,
    team_members: 5,
    ai: true,
    public_api: true,
    webhooks: true,
    autoPost: true,
    automation_runs: 1000,
    image_generation_count: 100,
    generate_videos: 20,
    clipping_minutes: 50,
    features: ['Unlimited Users', '15 Social Accounts', 'Advanced Analytics'],
    year_price: 290,
    month_price: 29,
  },
  PRO: {
    id: 'pro',
    name: 'Pro',
    price: 29,
    current: false,
    channel: 15,
    posts_per_month: 300,
    team_members: 5,
    ai: true,
    public_api: true,
    webhooks: true,
    autoPost: true,
    automation_runs: 1000,
    image_generation_count: 100,
    generate_videos: 20,
    clipping_minutes: 50,
    features: ['Unlimited Users', '15 Social Accounts', 'Advanced Analytics'],
    year_price: 290,
    month_price: 29,
  },
  ultimate: {
    id: 'ultimate',
    name: 'Ultimate',
    price: 79,
    current: false,
    channel: 999,
    posts_per_month: 9999,
    team_members: 99,
    ai: true,
    public_api: true,
    webhooks: true,
    autoPost: true,
    automation_runs: 9999,
    image_generation_count: 500,
    generate_videos: 100,
    clipping_minutes: 200,
    features: ['Unlimited Users', 'Unlimited Social Accounts', 'Priority Support'],
    year_price: 790,
    month_price: 79,
  },
  ULTIMATE: {
    id: 'ultimate',
    name: 'Ultimate',
    price: 79,
    current: false,
    channel: 999,
    posts_per_month: 9999,
    team_members: 99,
    ai: true,
    public_api: true,
    webhooks: true,
    autoPost: true,
    automation_runs: 9999,
    image_generation_count: 500,
    generate_videos: 100,
    clipping_minutes: 200,
    features: ['Unlimited Users', 'Unlimited Social Accounts', 'Priority Support'],
    year_price: 790,
    month_price: 79,
  },
};
