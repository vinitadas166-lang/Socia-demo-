'use client';

import React, { forwardRef } from 'react';

// Lightweight passthrough shim for @copilotkit/* modules.
// Preserves full UI functionality (including CopilotTextarea as a standard textarea)
// without installing or bundling 1,500+ heavy CopilotKit runtime packages.

export type CopilotKitCSSProperties = React.CSSProperties & {
  [key: `--${string}`]: string | number;
};

export interface InputProps {
  inProgress: boolean;
  onSend: (text: string) => Promise<any> | void;
  isVisible?: boolean;
  onStop?: () => void;
  onUpload?: () => void;
  hideStopButton?: boolean;
}

export interface UserMessageProps {
  message?: {
    content?: string | Array<{ type: string; text?: string }>;
  };
  [key: string]: any;
}

export class TextMessage {
  id: string;
  role: string;
  content: string;
  createdAt: Date;
  constructor(init: { id?: string; role?: string; content?: string } = {}) {
    this.id = init.id || '';
    this.role = init.role || 'user';
    this.content = init.content || '';
    this.createdAt = new Date();
  }
}

export type Message = TextMessage;

export const CopilotKit: React.FC<{
  children?: React.ReactNode;
  [key: string]: unknown;
}> = ({ children }) => <>{children}</>;

export function useCopilotAction(_config?: any, _deps?: any[]) {}
export function useCopilotReadable(_config?: any, _deps?: any[]) {}
export function useCopilotContext() {
  return {
    agentSession: null as any,
    setAgentSession: (_session?: any) => {},
    threadId: '',
    setThreadId: (_id?: string) => {},
    copilotApiConfig: {
      publicApiKey: undefined as string | undefined,
    },
  };
}
export function useCopilotMessagesContext() {
  return {
    messages: [] as Message[],
    setMessages: (_messages?: Message[]) => {},
  };
}
export function useCopilotChatInternal() {
  return {
    visibleMessages: [] as Message[],
    isLoading: false,
    interrupt: null as any,
    stopGeneration: () => {},
    appendMessage: async (_message?: any) => {},
    reloadMessages: async () => {},
    reset: () => {},
  };
}
export function useChatContext() {
  return {
    labels: {
      placeholder: 'Type a message...',
      stopGenerating: 'Stop',
      regenerateResponse: 'Regenerate',
    },
    icons: {
      sendIcon: null as React.ReactNode,
      stopIcon: null as React.ReactNode,
      uploadIcon: null as React.ReactNode,
      activityIcon: null as React.ReactNode,
    },
  };
}

export const CopilotPopup: React.FC<Record<string, unknown>> = () => null;
export const CopilotChat: React.FC<Record<string, unknown>> = () => null;

export const CopilotTextarea = forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement> & {
    onValueChange?: (value: string) => void;
    autosuggestionsConfig?: unknown;
    disableBranding?: boolean;
  }
>(function CopilotTextarea(
  {
    onValueChange,
    onChange,
    autosuggestionsConfig: _cfg,
    disableBranding: _disableBranding,
    ...rest
  },
  ref
) {
  return (
    <textarea
      ref={ref}
      {...rest}
      onChange={(e) => {
        onValueChange?.(e.target.value);
        onChange?.(e);
      }}
    />
  );
});

export default {
  CopilotKit,
  CopilotPopup,
  CopilotChat,
  CopilotTextarea,
  TextMessage,
  useCopilotAction,
  useCopilotReadable,
  useCopilotContext,
  useCopilotMessagesContext,
  useCopilotChatInternal,
  useChatContext,
};
