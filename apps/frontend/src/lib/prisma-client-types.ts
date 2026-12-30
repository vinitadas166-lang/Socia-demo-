// Lightweight TypeScript types and enums mirroring libraries/nestjs-libraries/src/database/prisma/schema.prisma
// Used by apps/frontend so bun install does not need to download 176 MB of native Prisma engine binaries
// or execute postinstall codegen in the browser preview container.

export const OrderStatus = {
  PENDING: 'PENDING',
  ACCEPTED: 'ACCEPTED',
  CANCELED: 'CANCELED',
  COMPLETED: 'COMPLETED',
} as const;
export type OrderStatus = (typeof OrderStatus)[keyof typeof OrderStatus];

export const From = {
  BUYER: 'BUYER',
  SELLER: 'SELLER',
} as const;
export type From = (typeof From)[keyof typeof From];

export const State = {
  QUEUE: 'QUEUE',
  PUBLISHED: 'PUBLISHED',
  ERROR: 'ERROR',
  DRAFT: 'DRAFT',
} as const;
export type State = (typeof State)[keyof typeof State];

export const SubscriptionTier = {
  STANDARD: 'STANDARD',
  PRO: 'PRO',
  TEAM: 'TEAM',
  ULTIMATE: 'ULTIMATE',
} as const;
export type SubscriptionTier =
  (typeof SubscriptionTier)[keyof typeof SubscriptionTier];

export const Period = {
  MONTHLY: 'MONTHLY',
  YEARLY: 'YEARLY',
} as const;
export type Period = (typeof Period)[keyof typeof Period];

export const Provider = {
  LOCAL: 'LOCAL',
  GITHUB: 'GITHUB',
  GOOGLE: 'GOOGLE',
  APPLE: 'APPLE',
  FARCASTER: 'FARCASTER',
  WALLET: 'WALLET',
  GENERIC: 'GENERIC',
} as const;
export type Provider = (typeof Provider)[keyof typeof Provider];

export const Role = {
  SUPERADMIN: 'SUPERADMIN',
  ADMIN: 'ADMIN',
  USER: 'USER',
} as const;
export type Role = (typeof Role)[keyof typeof Role];

export const APPROVED_SUBMIT_FOR_ORDER = {
  NO: 'NO',
  WAITING_CONFIRMATION: 'WAITING_CONFIRMATION',
  YES: 'YES',
} as const;
export type APPROVED_SUBMIT_FOR_ORDER =
  (typeof APPROVED_SUBMIT_FOR_ORDER)[keyof typeof APPROVED_SUBMIT_FOR_ORDER];

export const CreationMethod = {
  UNKNOWN: 'UNKNOWN',
  WEB: 'WEB',
  MCP: 'MCP',
  API: 'API',
  AUTOPOST: 'AUTOPOST',
  CLI: 'CLI',
} as const;
export type CreationMethod =
  (typeof CreationMethod)[keyof typeof CreationMethod];

export const AutomationRunStatus = {
  QUEUED: 'QUEUED',
  SENT: 'SENT',
  SKIPPED: 'SKIPPED',
  FAILED: 'FAILED',
} as const;
export type AutomationRunStatus =
  (typeof AutomationRunStatus)[keyof typeof AutomationRunStatus];

export const ShortLinkPreference = {
  ASK: 'ASK',
  YES: 'YES',
  NO: 'NO',
} as const;
export type ShortLinkPreference =
  (typeof ShortLinkPreference)[keyof typeof ShortLinkPreference];

export const AnnouncementColor = {
  INFO: 'INFO',
  WARNING: 'WARNING',
  ERROR: 'ERROR',
} as const;
export type AnnouncementColor =
  (typeof AnnouncementColor)[keyof typeof AnnouncementColor];

export interface Tags {
  id: string;
  name: string;
  color: string;
  orgId: string;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface User {
  id: string;
  email: string;
  password: string | null;
  providerName: Provider;
  name: string | null;
  lastName: string | null;
  isSuperAdmin: boolean;
  bio: string | null;
  audience: number;
  pictureId: string | null;
  providerId: string | null;
  timezone: number;
  timezoneName: string | null;
  createdAt: Date;
  updatedAt: Date;
  lastReadNotifications: Date;
  inviteId: string | null;
  activated: boolean;
  account: string | null;
  connectedAccount: boolean;
  lastOnline: Date;
  ip: string | null;
  agent: string | null;
  deletedAt: Date | null;
  sendSuccessEmails: boolean;
  sendFailureEmails: boolean;
  sendStreakEmails: boolean;
}

export interface Media {
  id: string;
  name: string;
  originalName: string | null;
  path: string;
  organizationId: string;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
  fileSize: number;
  type: string;
  thumbnail: string | null;
  alt: string | null;
  thumbnailTimestamp: number | null;
  status: string;
  processingError: string | null;
}

export interface Subscription {
  id: string;
  organizationId: string;
  subscriptionTier: SubscriptionTier;
  provider: string;
  identifier: string | null;
  cancelAt: Date | null;
  period: Period;
  totalChannels: number;
  isLifetime: boolean;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

export interface Customer {
  id: string;
  name: string;
  orgId: string;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

export interface Integration {
  id: string;
  internalId: string;
  organizationId: string;
  name: string;
  customName: string | null;
  picture: string | null;
  providerIdentifier: string;
  type: string;
  token: string;
  disabled: boolean;
  tokenExpiration: Date | null;
  refreshToken: string | null;
  profile: string | null;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date | null;
  inBetweenSteps: boolean;
  refreshNeeded: boolean;
  postingTimes: string;
  customInstanceDetails: string | null;
  customerId: string | null;
  rootInternalId: string | null;
  additionalSettings: string | null;
  scopes: string | null;
}

export interface Post {
  id: string;
  state: State;
  publishDate: Date;
  organizationId: string;
  integrationId: string;
  content: string;
  delay: number;
  group: string;
  batchId: string | null;
  title: string | null;
  description: string | null;
  parentPostId: string | null;
  releaseId: string | null;
  releaseURL: string | null;
  publishedAt: Date | null;
  automationId: string | null;
  settings: string | null;
  image: string | null;
  submittedForOrderId: string | null;
  submittedForOrganizationId: string | null;
  approvedSubmitForOrder: APPROVED_SUBMIT_FOR_ORDER;
  creationMethod: CreationMethod;
  lastMessageId: string | null;
  intervalInDays: number | null;
  error: string | null;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

export class PrismaClient {
  [key: string]: any;
}
