'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { Button } from '@gitroom/react/form/button';
import { useToaster } from '@gitroom/react/toaster/toaster';
import clsx from 'clsx';
import copy from 'copy-to-clipboard';
import dayjs from 'dayjs';

interface ThreadItem {
  id: string;
  text: string;
}

interface XPost {
  id: string;
  text: string;
  status: 'Draft' | 'Ready to Publish' | 'Opened in X' | 'Published' | 'Scheduled Reminder' | 'Failed';
  scheduledAt?: string;
  createdAt: string;
  isThread?: boolean;
  threadItems?: string[];
  mediaUrl?: string;
  mediaType?: 'image' | 'video' | 'gif';
  mediaName?: string;
  mediaSize?: string;
  hashtags?: boolean;
  emojis?: boolean;
}

const WRITING_STYLES = [
  { id: 'Viral', label: 'Viral', icon: '🔥', desc: 'Hook-driven & high engagement' },
  { id: 'Professional', label: 'Professional', icon: '💼', desc: 'Clean, authoritative & expert' },
  { id: 'Casual', label: 'Casual', icon: '☕', desc: 'Friendly & conversational' },
  { id: 'Informative', label: 'Informative', icon: '📚', desc: 'Educational breakdown' },
  { id: 'Conversational', label: 'Conversational', icon: '💬', desc: 'Interactive & engaging' },
  { id: 'Educational', label: 'Educational', icon: '🎓', desc: 'Step-by-step insights' },
  { id: 'Promotional', label: 'Promotional', icon: '🚀', desc: 'Launch & product spotlight' },
  { id: 'Storytelling', label: 'Storytelling', icon: '📖', desc: 'Narrative & personal growth' },
  { id: 'Thought Leadership', label: 'Thought Leadership', icon: '👑', desc: 'Visionary industry perspective' },
] as const;

export const XManualComponent: React.FC = () => {
  const toaster = useToaster();
  
  // Storage persistence
  const [posts, setPosts] = useState<XPost[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const saved = localStorage.getItem('socia_x_manual_posts_v3');
      return saved ? JSON.parse(saved) : [
        {
          id: 'post-1',
          text: 'Building in public is the best way to accelerate growth and connect with amazing founders. What are you shipping today? 🚀 #buildinpublic #founders',
          status: 'Ready to Publish',
          createdAt: new Date().toISOString(),
          scheduledAt: new Date(Date.now() + 3600000).toISOString(),
          hashtags: true,
          emojis: true,
        }
      ];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('socia_x_manual_posts_v3', JSON.stringify(posts));
    } catch {}
  }, [posts]);

  // Composer State
  const [prompt, setPrompt] = useState('');
  const [style, setStyle] = useState<typeof WRITING_STYLES[number]['id']>('Viral');
  const [includeHashtags, setIncludeHashtags] = useState(true);
  const [includeEmojis, setIncludeEmojis] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);

  const [currentText, setCurrentText] = useState('');
  const [isThreadMode, setIsThreadMode] = useState(false);
  const [threadPosts, setThreadPosts] = useState<ThreadItem[]>([
    { id: 't-1', text: '' },
    { id: 't-2', text: '' },
  ]);

  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const [mediaUrl, setMediaUrl] = useState<string>('');
  const [mediaType, setMediaType] = useState<'image' | 'video' | 'gif' | undefined>(undefined);
  const [mediaName, setMediaName] = useState<string>('');
  const [mediaSize, setMediaSize] = useState<string>('');
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [showAdvancedUrl, setShowAdvancedUrl] = useState(false);

  const handleFileSelected = (file: File) => {
    if (file.size > 50 * 1024 * 1024) {
      toaster.show('File size exceeds 50MB limit.', 'error');
      return;
    }

    setIsUploading(true);
    setUploadProgress(0);

    const interval = setInterval(() => {
      setUploadProgress((prev) => {
        if (prev >= 95) {
          clearInterval(interval);
          return 100;
        }
        return prev + 25;
      });
    }, 100);

    setTimeout(() => {
      const url = URL.createObjectURL(file);
      const isVideo = file.type.startsWith('video/');
      setMediaUrl(url);
      setMediaType(isVideo ? 'video' : 'image');
      setMediaName(file.name);
      setMediaSize((file.size / (1024 * 1024)).toFixed(1) + ' MB');
      setIsUploading(false);
      toaster.show('Media uploaded successfully!', 'success');
    }, 500);
  };

  const [scheduledTime, setScheduledTime] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);

  // Tab management for Queue & Drafts
  const [activeTab, setActiveTab] = useState<'All' | 'Drafts' | 'Ready to Publish' | 'Published' | 'Scheduled Reminder'>('All');

  // AI Assistant Action handler
  const handleAIGeneration = (type: 'generate' | 'improve' | 'rewrite' | 'shorter' | 'engaging' | 'grammar') => {
    if (type === 'generate' && !prompt.trim()) {
      toaster.show('Please enter a topic or prompt for AI generation.', 'warning');
      return;
    }
    if (type !== 'generate' && !currentText.trim()) {
      toaster.show('Please write or generate text in the editor first.', 'warning');
      return;
    }

    setIsGenerating(true);
    setTimeout(() => {
      let result = currentText;
      const baseTopic = prompt || currentText.slice(0, 40);

      if (type === 'generate') {
        if (style === 'Viral') {
          result = `Unpopular opinion: ${baseTopic}. Most people miss this completely, but top founders understand it deeply. Here is why it matters more than ever today 👇`;
        } else if (style === 'Professional') {
          result = `Strategic overview on ${baseTopic}: Industry standards are evolving rapidly. Organizations adapting these frameworks early are seeing significant performance gains.`;
        } else if (style === 'Storytelling') {
          result = `Three years ago, we struggled with ${baseTopic}. Here is the exact playbook we used to turn things around completely 🧵`;
        } else {
          result = `A complete breakdown of ${baseTopic}: Here is everything you need to know to master this concept today.`;
        }
      } else if (type === 'improve' || type === 'engaging') {
        result = `🔥 Hot take: ${currentText.trim()} — Thoughts?`;
      } else if (type === 'rewrite') {
        result = `Reimagining this perspective: ${currentText.trim()} (Key takeaway: Execution beats planning every single time).`;
      } else if (type === 'shorter') {
        result = currentText.slice(0, 140) + '... Short & impactful. ⚡';
      } else if (type === 'grammar') {
        result = currentText.trim().replace(/\s+/g, ' ');
      }

      if (includeEmojis && !result.includes('🚀') && !result.includes('👇') && !result.includes('🔥') && !result.includes('⚡')) {
        result += ' ✨';
      }
      if (includeHashtags && !result.includes('#')) {
        result += ' #buildinpublic #tech';
      }

      setCurrentText(result);
      setIsGenerating(false);
      toaster.show('AI assistant updated your post successfully!', 'success');
    }, 600);
  };

  const handleSaveDraft = () => {
    if (!currentText.trim() && (!isThreadMode || threadPosts.every(p => !p.text.trim()))) {
      toaster.show('Post content cannot be empty.', 'warning');
      return;
    }

    const postText = isThreadMode 
      ? threadPosts.map((tp, idx) => `${idx + 1}/ ${tp.text}`).join('\n\n')
      : currentText;

    if (editingId) {
      setPosts(posts.map(p => p.id === editingId ? {
        ...p,
        text: postText,
        scheduledAt: scheduledTime || p.scheduledAt,
        status: scheduledTime ? 'Scheduled Reminder' : p.status,
        mediaUrl,
        mediaType,
        mediaName,
        mediaSize,
        hashtags: includeHashtags,
        emojis: includeEmojis,
      } : p));
      toaster.show('Post updated successfully.', 'success');
      setEditingId(null);
    } else {
      const newPost: XPost = {
        id: `post-${Date.now()}`,
        text: postText,
        status: scheduledTime ? 'Scheduled Reminder' : 'Ready to Publish',
        scheduledAt: scheduledTime || undefined,
        createdAt: new Date().toISOString(),
        isThread: isThreadMode,
        mediaUrl: mediaUrl || undefined,
        mediaType: mediaType || undefined,
        mediaName: mediaName || undefined,
        mediaSize: mediaSize || undefined,
        hashtags: includeHashtags,
        emojis: includeEmojis,
      };
      setPosts([newPost, ...posts]);
      toaster.show('Post saved to queue!', 'success');
    }

    setCurrentText('');
    setScheduledTime('');
    setPrompt('');
    setMediaUrl('');
    setMediaType(undefined);
    setMediaName('');
    setMediaSize('');
    setIsThreadMode(false);
  };

  const handlePublishOnX = (post: XPost) => {
    copy(post.text);
    toaster.show('Post text copied to clipboard! Opening X composer...', 'success');
    setPosts(posts.map(p => p.id === post.id ? { ...p, status: 'Opened in X' } : p));
    const intentUrl = `https://x.com/intent/post?text=${encodeURIComponent(post.text)}`;
    window.open(intentUrl, '_blank');
  };

  const handleMarkPublished = (postId: string) => {
    setPosts(posts.map(p => p.id === postId ? { ...p, status: 'Published' } : p));
    toaster.show('Post marked as Published!', 'success');
  };

  const handleDelete = (postId: string) => {
    if (window.confirm('Are you sure you want to delete this post?')) {
      setPosts(posts.filter(p => p.id !== postId));
      toaster.show('Post deleted.', 'success');
    }
  };

  const handleDuplicate = (post: XPost) => {
    const dup: XPost = {
      ...post,
      id: `post-${Date.now()}`,
      createdAt: new Date().toISOString(),
      status: 'Draft',
    };
    setPosts([dup, ...posts]);
    toaster.show('Post duplicated as draft.', 'success');
  };

  const handleEdit = (post: XPost) => {
    setCurrentText(post.text);
    setScheduledTime(post.scheduledAt ? dayjs(post.scheduledAt).format('YYYY-MM-DDTHH:mm') : '');
    setEditingId(post.id);
    setMediaUrl(post.mediaUrl || '');
    setMediaType(post.mediaType);
    setMediaName(post.mediaName || '');
    setMediaSize(post.mediaSize || '');
    setIncludeHashtags(post.hashtags ?? true);
    setIncludeEmojis(post.emojis ?? true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Counts for tabs
  const counts = useMemo(() => {
    return {
      All: posts.length,
      Drafts: posts.filter(p => p.status === 'Draft' || p.status === 'Ready to Publish').length,
      'Ready to Publish': posts.filter(p => p.status === 'Ready to Publish' || p.status === 'Opened in X').length,
      Published: posts.filter(p => p.status === 'Published').length,
      'Scheduled Reminder': posts.filter(p => p.status === 'Scheduled Reminder').length,
    };
  }, [posts]);

  const filteredPosts = useMemo(() => {
    if (activeTab === 'All') return posts;
    if (activeTab === 'Drafts') return posts.filter(p => p.status === 'Draft' || p.status === 'Ready to Publish');
    if (activeTab === 'Ready to Publish') return posts.filter(p => p.status === 'Ready to Publish' || p.status === 'Opened in X');
    if (activeTab === 'Published') return posts.filter(p => p.status === 'Published');
    if (activeTab === 'Scheduled Reminder') return posts.filter(p => p.status === 'Scheduled Reminder');
    return posts;
  }, [posts, activeTab]);

  const dueRemindersCount = useMemo(() => {
    const now = dayjs();
    return posts.filter(p => p.status === 'Scheduled Reminder' && p.scheduledAt && dayjs(p.scheduledAt).isBefore(now)).length;
  }, [posts]);

  return (
    <div className="w-full max-w-[1280px] mx-auto p-[16px] tablet:p-[32px] flex flex-col gap-[32px] text-textColor overflow-x-hidden box-border">
      
      {/* Header Section */}
      <div className="flex flex-col tablet:flex-row justify-between items-start tablet:items-center gap-[16px] border-b border-fifth pb-[20px]">
        <div className="flex flex-col gap-[6px] min-w-0">
          <div className="flex items-center gap-[10px]">
            <span className="w-[10px] h-[10px] rounded-full bg-blue-500 animate-pulse flex-shrink-0"></span>
            <h1 className="text-[26px] tablet:text-[32px] font-[800] tracking-tight truncate">X (Twitter) Post Studio</h1>
          </div>
          <p className="text-[14px] text-textColor/70 leading-relaxed">
            Professional AI writing assistant, thread composer, live preview, and secure manual publishing workspace.
          </p>
        </div>
        <div className="flex items-center gap-[10px] bg-newTableHeader px-[14px] py-[8px] rounded-[10px] border border-fifth shadow-sm flex-shrink-0">
          <span className="text-[16px]">🐦</span>
          <span className="text-[13px] font-[600]">Manual Publisher Mode</span>
        </div>
      </div>

      {/* Due Reminder Alert */}
      {dueRemindersCount > 0 && (
        <div className="bg-amber-500/10 border border-amber-500/30 text-amber-400 p-[16px] rounded-[14px] flex flex-col tablet:flex-row items-start tablet:items-center justify-between gap-[12px] shadow-sm">
          <div className="flex items-center gap-[12px] min-w-0">
            <span className="text-[22px] flex-shrink-0">⏰</span>
            <div className="flex flex-col min-w-0">
              <span className="text-[14px] font-[600]">Publishing Reminder Due!</span>
              <span className="text-[12px] text-amber-400/80 truncate">You have {dueRemindersCount} scheduled reminder(s) ready to publish on X.</span>
            </div>
          </div>
          <button 
            type="button" 
            className="px-[12px] py-[6px] bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 rounded-[8px] text-[12px] font-[600] transition-all cursor-pointer flex-shrink-0"
            onClick={() => {
              setActiveTab('Scheduled Reminder');
              document.getElementById('queue-section')?.scrollIntoView({ behavior: 'smooth' });
            }}
          >
            Review Reminders
          </button>
        </div>
      )}

      {/* Main Studio Grid: Composer on Left, Live Preview on Right */}
      <div className="grid grid-cols-1 desktop:grid-cols-12 gap-[24px] w-full items-start">
        
        {/* Left Column: Composer & AI (7 cols) */}
        <div className="desktop:col-span-7 flex flex-col gap-[20px] min-w-0">
          
          {/* AI Writing Assistant Panel */}
          <div className="bg-newTableHeader border border-fifth p-[20px] tablet:p-[24px] rounded-[18px] flex flex-col gap-[18px] shadow-sm min-w-0">
            <div className="flex justify-between items-center">
              <h2 className="text-[16px] font-[700] flex items-center gap-[8px]">
                <span className="text-blue-400">✨</span> AI Writing Assistant
              </h2>
              <span className="text-[11px] text-textColor/50 bg-newBgColor px-[8px] py-[4px] rounded-[6px] font-[600]">AI Power</span>
            </div>

            <div className="flex flex-col gap-[8px] min-w-0">
              <label className="text-[12px] font-[700] text-textColor/80 uppercase tracking-wider">What is this post about?</label>
              <div className="flex flex-col tablet:flex-row gap-[10px] items-stretch min-w-0">
                <input
                  type="text"
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="e.g., Key takeaways from our recent product launch..."
                  className="w-full min-w-0 flex-1 p-[12px] rounded-[10px] bg-newBgColor border border-fifth text-[14px] outline-none focus:border-btnText text-textColor placeholder:text-textColor/40 box-border"
                />
                <Button
                  type="button"
                  disabled={isGenerating}
                  onClick={() => handleAIGeneration('generate')}
                  className="!px-[24px] !h-[46px] !rounded-[10px] !font-[700] whitespace-nowrap flex-shrink-0"
                >
                  {isGenerating ? 'Generating...' : '✨ Generate'}
                </Button>
              </div>
            </div>

            {/* Writing Styles */}
            <div className="flex flex-col gap-[10px] min-w-0">
              <div className="flex justify-between items-center">
                <label className="text-[12px] font-[700] text-textColor/80 uppercase tracking-wider">Select Writing Style</label>
                <span className="text-[11px] text-blue-400 font-[600]">{style} Selected</span>
              </div>
              <div className="grid grid-cols-2 tablet:grid-cols-3 gap-[8px]">
                {WRITING_STYLES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setStyle(s.id)}
                    className={clsx(
                      'flex items-center gap-[8px] p-[10px] rounded-[10px] text-left cursor-pointer transition-all border min-w-0 overflow-hidden',
                      style === s.id
                        ? 'bg-btnText/15 border-btnText text-textColor shadow-sm font-[700]'
                        : 'bg-newBgColor border-fifth/60 text-textColor/80 hover:bg-boxFocused hover:border-fifth'
                    )}
                  >
                    <span className="text-[16px] flex-shrink-0">{s.icon}</span>
                    <div className="flex flex-col overflow-hidden min-w-0 flex-1">
                      <span className="text-[12px] font-[700] truncate">{s.label}</span>
                      <span className="text-[10px] text-textColor/50 truncate">{s.desc}</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Quick AI Refinement Actions */}
            <div className="flex flex-col gap-[8px] pt-[2px]">
              <label className="text-[12px] font-[700] text-textColor/80 uppercase tracking-wider">Quick AI Refinement</label>
              <div className="flex flex-wrap gap-[8px]">
                {[
                  { label: '⚡ Improve', type: 'improve' },
                  { label: '🔄 Rewrite', type: 'rewrite' },
                  { label: '✂️ Shorter', type: 'shorter' },
                  { label: '🔥 Engaging', type: 'engaging' },
                  { label: '✍️ Fix Grammar', type: 'grammar' },
                ].map((action) => (
                  <button
                    key={action.type}
                    type="button"
                    onClick={() => handleAIGeneration(action.type as any)}
                    className="px-[12px] py-[8px] bg-newBgColor hover:bg-boxFocused border border-fifth rounded-[8px] text-[12px] font-[600] text-textColor/90 cursor-pointer transition-all shadow-sm flex-shrink-0"
                  >
                    {action.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Post Content & Thread Editor */}
          <div className="bg-newTableHeader border border-fifth p-[20px] tablet:p-[24px] rounded-[18px] flex flex-col gap-[18px] shadow-sm min-w-0">
            <div className="flex justify-between items-center">
              <h2 className="text-[16px] font-[700] flex items-center gap-[8px]">
                <span>📝</span> Post Editor
              </h2>
              <div className="flex items-center gap-[10px]">
                <label className="flex items-center gap-[6px] text-[12px] font-[600] cursor-pointer bg-newBgColor px-[10px] py-[5px] rounded-[8px] border border-fifth">
                  <input
                    type="checkbox"
                    checked={isThreadMode}
                    onChange={(e) => setIsThreadMode(e.target.checked)}
                    className="accent-btnText w-[14px] h-[14px] rounded cursor-pointer"
                  />
                  Thread Mode 🧵
                </label>
              </div>
            </div>

            {!isThreadMode ? (
              <div className="flex flex-col gap-[12px] min-w-0">
                <textarea
                  rows={6}
                  value={currentText}
                  onChange={(e) => setCurrentText(e.target.value)}
                  placeholder="What's happening? Write your post or ask AI to create one..."
                  className="w-full p-[14px] rounded-[12px] bg-newBgColor border border-fifth text-[14px] outline-none focus:border-btnText text-textColor placeholder:text-textColor/40 resize-none leading-relaxed box-border min-w-0"
                />
                <div className="flex flex-col tablet:flex-row justify-between items-start tablet:items-center gap-[8px] text-[12px]">
                  <div className="flex items-center gap-[12px] flex-wrap text-textColor/80 font-[600]">
                    <label className="flex items-center gap-[6px] cursor-pointer bg-newBgColor px-[10px] py-[5px] rounded-[8px] border border-fifth">
                      <input 
                        type="checkbox" 
                        checked={includeHashtags} 
                        onChange={(e) => setIncludeHashtags(e.target.checked)}
                        className="accent-btnText rounded w-[14px] h-[14px]" 
                      />
                      Include Hashtags (#)
                    </label>
                    <label className="flex items-center gap-[6px] cursor-pointer bg-newBgColor px-[10px] py-[5px] rounded-[8px] border border-fifth">
                      <input 
                        type="checkbox" 
                        checked={includeEmojis} 
                        onChange={(e) => setIncludeEmojis(e.target.checked)}
                        className="accent-btnText rounded w-[14px] h-[14px]" 
                      />
                      Include Emojis (✨)
                    </label>
                  </div>
                  <span className={clsx(
                    'font-[700] px-[8px] py-[4px] rounded-[6px] bg-newBgColor border border-fifth flex-shrink-0',
                    currentText.length > 280 ? 'text-red-400' : 'text-textColor/70'
                  )}>
                    {currentText.length} / 280 chars
                  </span>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-[12px] min-w-0">
                <p className="text-[12px] text-textColor/70">Create a connected thread. Each part is published as a separate connected post.</p>
                {threadPosts.map((tp, idx) => (
                  <div key={tp.id} className="flex gap-[8px] items-start bg-newBgColor p-[12px] rounded-[10px] border border-fifth min-w-0">
                    <span className="text-[13px] font-[700] text-blue-400 mt-[4px] flex-shrink-0">{idx + 1}/</span>
                    <textarea
                      rows={3}
                      value={tp.text}
                      onChange={(e) => {
                        const updated = [...threadPosts];
                        updated[idx].text = e.target.value;
                        setThreadPosts(updated);
                        setCurrentText(updated.map((u, i) => `${i + 1}/ ${u.text}`).join('\n\n'));
                      }}
                      placeholder={`Thread part ${idx + 1}...`}
                      className="w-full bg-transparent text-[13px] outline-none text-textColor resize-none min-w-0 box-border"
                    />
                    {threadPosts.length > 2 && (
                      <button
                        type="button"
                        onClick={() => setThreadPosts(threadPosts.filter(item => item.id !== tp.id))}
                        className="text-red-400 hover:text-red-500 text-[14px] p-[4px] flex-shrink-0"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => setThreadPosts([...threadPosts, { id: `t-${Date.now()}`, text: '' }])}
                  className="self-start text-[12px] font-[700] text-blue-400 hover:underline pt-[4px]"
                >
                  + Add another thread post
                </button>
              </div>
            )}

            {/* Professional Media Uploader */}
            <div className="flex flex-col gap-[10px] pt-[4px] min-w-0">
              <div className="flex justify-between items-center">
                <label className="text-[12px] font-[700] text-textColor/80 uppercase tracking-wider">Attach Media (Image, GIF, Video)</label>
                <button
                  type="button"
                  onClick={() => setShowAdvancedUrl(!showAdvancedUrl)}
                  className="text-[11px] text-blue-400 font-[600] hover:underline flex-shrink-0"
                >
                  {showAdvancedUrl ? 'Hide Advanced URL' : 'Advanced: Paste URL'}
                </button>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,video/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFileSelected(file);
                }}
              />

              {showAdvancedUrl && (
                <div className="flex gap-[8px] pb-[6px] min-w-0">
                  <input
                    type="text"
                    value={mediaUrl}
                    onChange={(e) => {
                      setMediaUrl(e.target.value);
                      if (e.target.value) {
                        setMediaType('image');
                        setMediaName('Direct URL Media');
                        setMediaSize('External');
                      }
                    }}
                    placeholder="https://images.unsplash.com/photo-..."
                    className="w-full min-w-0 p-[10px] rounded-[10px] bg-newBgColor border border-fifth text-[13px] outline-none text-textColor placeholder:text-textColor/40 box-border"
                  />
                </div>
              )}

              {!mediaUrl ? (
                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const file = e.dataTransfer.files?.[0];
                    if (file) handleFileSelected(file);
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  className="border-2 border-dashed border-fifth hover:border-btnText rounded-[14px] p-[24px] bg-newBgColor flex flex-col items-center justify-center gap-[10px] cursor-pointer transition-all text-center group shadow-sm"
                >
                  <div className="w-[46px] h-[46px] rounded-full bg-btnText/15 flex items-center justify-center text-btnText text-[22px] group-hover:scale-110 transition-transform">
                    📁
                  </div>
                  <div className="flex flex-col gap-[2px]">
                    <span className="text-[14px] font-[700] text-textColor">Drag files here or choose from device</span>
                    <span className="text-[12px] text-textColor/60">Supports PNG, JPG, GIF, MP4 (Max 50MB)</span>
                  </div>
                  <Button
                    type="button"
                    className="!bg-btnText !text-sixth !text-[12px] !py-[8px] !px-[16px] !rounded-[8px] !font-[700] mt-[4px]"
                  >
                    Select from Device
                  </Button>
                </div>
              ) : (
                <div className="flex flex-col gap-[12px] bg-newBgColor border border-fifth p-[16px] rounded-[14px] shadow-sm min-w-0">
                  {isUploading ? (
                    <div className="flex flex-col gap-[8px] py-[10px]">
                      <div className="flex justify-between text-[12px] font-[600]">
                        <span>Uploading media...</span>
                        <span>{uploadProgress}%</span>
                      </div>
                      <div className="w-full bg-fifth h-[8px] rounded-full overflow-hidden">
                        <div className="bg-btnText h-full transition-all duration-300" style={{ width: `${uploadProgress}%` }}></div>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col tablet:flex-row items-start tablet:items-center justify-between gap-[16px] min-w-0">
                      <div className="flex items-center gap-[12px] min-w-0 flex-1">
                        <div className="w-[60px] h-[60px] rounded-[10px] overflow-hidden border border-fifth bg-black flex items-center justify-center flex-shrink-0">
                          {mediaType === 'video' ? (
                            <video src={mediaUrl} className="w-full h-full object-cover" />
                          ) : (
                            <img src={mediaUrl} alt="Media preview" className="w-full h-full object-cover" />
                          )}
                        </div>
                        <div className="flex flex-col min-w-0 flex-1">
                          <span className="text-[13px] font-[700] truncate">{mediaName || 'Attached Media'}</span>
                          <span className="text-[11px] text-textColor/60">{mediaSize || 'Ready'} • {mediaType?.toUpperCase() || 'IMAGE'}</span>
                          <span className="text-[10px] text-amber-400 pt-[2px] truncate">💡 Download required for manual X posting</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-[8px] w-full tablet:w-auto justify-end flex-shrink-0">
                        <a
                          href={mediaUrl}
                          download={mediaName || 'socia-media-file'}
                          className="px-[12px] py-[8px] bg-emerald-600 hover:bg-emerald-700 text-white rounded-[8px] text-[12px] font-[700] flex items-center gap-[6px] shadow-sm transition-all whitespace-nowrap"
                        >
                          📥 Download
                        </a>
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="px-[10px] py-[8px] bg-newTableHeader hover:bg-boxFocused border border-fifth rounded-[8px] text-[12px] font-[600] text-textColor whitespace-nowrap"
                        >
                          Replace
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMediaUrl('');
                            setMediaType(undefined);
                            setMediaName('');
                            setMediaSize('');
                          }}
                          className="px-[10px] py-[8px] bg-red-500/20 hover:bg-red-500/30 text-red-400 rounded-[8px] text-[12px] font-[600] whitespace-nowrap"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Schedule Reminder & Save Actions */}
            <div className="flex flex-col tablet:flex-row gap-[16px] items-stretch tablet:items-center pt-[12px] border-t border-fifth min-w-0">
              <div className="w-full flex-1 flex flex-col gap-[6px] min-w-0">
                <label className="text-[11px] text-textColor/70 uppercase font-[700]">Schedule Reminder Time (Optional)</label>
                <input
                  type="datetime-local"
                  value={scheduledTime}
                  onChange={(e) => setScheduledTime(e.target.value)}
                  className="w-full min-w-0 p-[11px] rounded-[10px] bg-newBgColor border border-fifth text-[13px] text-textColor outline-none box-border"
                />
              </div>
              <div className="w-full tablet:w-auto flex flex-col justify-end flex-shrink-0">
                <Button
                  type="button"
                  onClick={handleSaveDraft}
                  className="w-full tablet:w-[200px] h-[46px] !rounded-[10px] !font-[700] !text-[14px] shadow-sm whitespace-nowrap"
                >
                  {editingId ? 'Update Post' : scheduledTime ? 'Save Reminder' : 'Save to Queue'}
                </Button>
              </div>
            </div>
          </div>

        </div>

        {/* Right Column: Live X Post Preview (5 cols) */}
        <div className="desktop:col-span-5 flex flex-col gap-[16px] min-w-0">
          <div className="sticky top-[24px] flex flex-col gap-[16px]">
            <h2 className="text-[16px] font-[700] flex items-center gap-[8px]">
              <span>👁️</span> Live X Post Preview
            </h2>

            <div className="bg-newTableHeader border border-fifth p-[20px] rounded-[18px] flex flex-col gap-[14px] shadow-sm overflow-hidden">
              <div className="flex items-center gap-[12px] min-w-0">
                <div className="w-[46px] h-[46px] rounded-full bg-blue-500 flex items-center justify-center text-white font-[800] text-[20px] shadow flex-shrink-0">
                  𝕏
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="text-[14px] font-[700] truncate">SOCIA Creator</span>
                  <span className="text-[12px] text-textColor/50 truncate">@sociacreator</span>
                </div>
              </div>

              <div className="text-[14px] whitespace-pre-wrap leading-relaxed text-textColor/95 pt-[4px] break-words overflow-hidden">
                {currentText.trim() || (
                  <span className="text-textColor/30 italic">Your post preview will update instantly as you type...</span>
                )}
                {includeHashtags && currentText && !currentText.includes('#') && (
                  <span className="text-blue-400 block pt-[8px] break-words">#buildinpublic #tech #growth</span>
                )}
              </div>

              {mediaUrl && (
                <div className="mt-[8px] rounded-[14px] overflow-hidden border border-fifth max-h-[240px] bg-black shadow-sm">
                  <img src={mediaUrl} alt="Preview media" className="w-full h-full object-cover" onError={(e) => { (e.target as HTMLElement).style.display = 'none'; }} />
                </div>
              )}

              <div className="flex justify-between items-center pt-[14px] border-t border-fifth text-textColor/50 text-[13px]">
                <span>💬 12</span>
                <span>🔄 48</span>
                <span>❤️ 328</span>
                <span>📊 14.2K</span>
              </div>
            </div>

            {/* Quick Action Box */}
            <div className="bg-newTableHeader border border-fifth p-[18px] rounded-[18px] flex flex-col gap-[12px] shadow-sm min-w-0">
              <span className="text-[13px] font-[700] uppercase tracking-wider text-textColor/80">Quick Actions</span>
              <div className="grid grid-cols-2 gap-[10px] min-w-0">
                <Button
                  type="button"
                  className="!bg-emerald-600 hover:!bg-emerald-700 !text-white !text-[13px] !py-[12px] !rounded-[10px] !font-[700] truncate"
                  onClick={() => {
                    if (!currentText.trim()) {
                      toaster.show('Editor is empty.', 'warning');
                      return;
                    }
                    copy(currentText);
                    toaster.show('Post copied! Opening X composer...', 'success');
                    window.open(`https://x.com/intent/post?text=${encodeURIComponent(currentText)}`, '_blank');
                  }}
                >
                  🐦 Publish on X
                </Button>
                <Button
                  type="button"
                  className="!bg-transparent border border-tableBorder hover:bg-boxFocused !text-textColor !text-[13px] !py-[12px] !rounded-[10px] !font-[700] truncate"
                  onClick={() => {
                    if (!currentText.trim()) {
                      toaster.show('Nothing to copy.', 'warning');
                      return;
                    }
                    copy(currentText);
                    toaster.show('Copied to clipboard!', 'success');
                  }}
                >
                  Copy Text
                </Button>
              </div>
            </div>

          </div>
        </div>

      </div>

      {/* Queue & Drafts Management Section */}
      <div id="queue-section" className="flex flex-col gap-[16px] pt-[24px] border-t border-fifth w-full max-w-full min-w-0 box-border">
        
        {/* Section Heading & Description */}
        <div className="flex flex-col gap-[6px] bg-newTableHeader p-[16px] tablet:p-[24px] rounded-[20px] border border-fifth shadow-sm w-full max-w-full box-border">
          <div className="flex items-center gap-[10px]">
            <span className="text-[20px] flex-shrink-0">📋</span>
            <h2 className="text-[18px] tablet:text-[22px] font-[800] tracking-tight">Scheduled & Draft Posts Queue</h2>
          </div>
          <p className="text-[13px] text-textColor/75 leading-relaxed">Manage your drafts, ready-to-publish posts, and scheduled publishing reminders in one centralized hub.</p>
        </div>

        {/* Separate Navigation Tabs Container below Heading & Description */}
        <div className="w-full max-w-full overflow-x-auto scrollbar-none py-[2px]">
          <div className="flex items-center gap-[6px] bg-newTableHeader p-[8px] rounded-[14px] border border-fifth shadow-sm min-w-max w-full">
            {(['All', 'Drafts', 'Ready to Publish', 'Published', 'Scheduled Reminder'] as const).map((tab) => {
              const count = counts[tab];
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveTab(tab)}
                  className={clsx(
                    'px-[14px] py-[9px] rounded-[10px] text-[12px] font-[700] cursor-pointer transition-all whitespace-nowrap flex items-center gap-[6px]',
                    activeTab === tab
                      ? 'bg-btnText text-sixth shadow-md'
                      : 'text-textColor/75 hover:text-textColor hover:bg-boxFocused'
                  )}
                >
                  <span>{tab}</span>
                  <span className={clsx(
                    'px-[6px] py-[2px] rounded-[6px] text-[10px] font-[800]',
                    activeTab === tab ? 'bg-sixth/25 text-sixth' : 'bg-fifth text-textColor/90'
                  )}>
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Post Cards List */}
        {filteredPosts.length === 0 ? (
          <div className="text-center py-[70px] px-[20px] bg-newTableHeader rounded-[20px] border border-fifth flex flex-col items-center gap-[12px] shadow-sm w-full max-w-full box-border">
            <span className="text-[36px]">📭</span>
            <div className="flex flex-col gap-[4px]">
              <h3 className="text-[16px] font-[700]">No posts found in this queue view</h3>
              <p className="text-[13px] text-textColor/60 max-w-[400px]">Create a new post above in the AI Post Studio or switch to another tab to view your saved items.</p>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-[16px] w-full max-w-full min-w-0 box-border">
            {filteredPosts.map((post) => {
              const statusBorderColor = 
                post.status === 'Published' ? 'border-l-emerald-500' :
                post.status === 'Ready to Publish' ? 'border-l-blue-500' :
                post.status === 'Opened in X' ? 'border-l-purple-500' :
                post.status === 'Scheduled Reminder' ? 'border-l-amber-500' : 'border-l-gray-500';

              return (
                <div 
                  key={post.id} 
                  className={clsx(
                    'bg-newTableHeader border border-fifth p-[16px] tablet:p-[24px] rounded-[20px] flex flex-col gap-[16px] hover:border-fifth/90 transition-all shadow-sm border-l-[6px] w-full max-w-full min-w-0 box-border',
                    statusBorderColor
                  )}
                >
                  <div className="flex flex-col tablet:flex-row justify-between items-start tablet:items-center gap-[10px] w-full min-w-0">
                    <div className="flex items-center gap-[8px] flex-wrap w-full min-w-0">
                      <span className={clsx(
                        'px-[10px] py-[4px] rounded-[8px] text-[11px] font-[800] uppercase tracking-wider shadow-sm flex-shrink-0',
                        post.status === 'Published' && 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30',
                        post.status === 'Ready to Publish' && 'bg-blue-500/20 text-blue-400 border border-blue-500/30',
                        post.status === 'Opened in X' && 'bg-purple-500/20 text-purple-400 border border-purple-500/30',
                        post.status === 'Scheduled Reminder' && 'bg-amber-500/20 text-amber-400 border border-amber-500/30',
                        post.status === 'Draft' && 'bg-gray-500/20 text-gray-400 border border-gray-500/30'
                      )}>
                        {post.status}
                      </span>
                      {post.scheduledAt && (
                        <span className="text-[12px] text-textColor/80 font-[700] inline-flex items-center gap-[4px] bg-newBgColor px-[8px] py-[3px] rounded-[8px] border border-fifth shadow-sm max-w-full truncate">
                          <span>⏰</span> <span className="truncate">{dayjs(post.scheduledAt).format('MMM D, YYYY h:mm A')}</span>
                        </span>
                      )}
                      <span className="text-[11px] text-textColor/50 flex-shrink-0 ml-auto tablet:ml-0">
                        {dayjs(post.createdAt).format('MMM D, h:mm A')}
                      </span>
                    </div>

                    <div className="text-[12px] text-textColor/60 font-[600] flex-shrink-0">
                      {post.text.length} / 280 chars
                    </div>
                  </div>

                  <div className="flex flex-col gap-[14px] w-full min-w-0">
                    <div className="w-full min-w-0">
                      <p className="text-[14px] tablet:text-[15px] whitespace-pre-wrap leading-relaxed font-[500] w-full max-w-full break-words">{post.text}</p>
                    </div>
                    {post.mediaUrl && (
                      <div className="rounded-[12px] overflow-hidden border border-fifth max-w-[280px] max-h-[160px] bg-black shadow-sm">
                        <img src={post.mediaUrl} alt="Queue item media" className="w-full h-full object-cover" onError={(e) => { (e.target as HTMLElement).style.display = 'none'; }} />
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-[8px] w-full justify-start tablet:justify-end pt-[8px] border-t border-fifth/60">
                      <Button
                        type="button"
                        className="!bg-emerald-600 hover:!bg-emerald-700 !text-white !text-[12px] !py-[8px] !px-[12px] !rounded-[8px] !font-[700] shadow-sm whitespace-nowrap"
                        onClick={() => handlePublishOnX(post)}
                      >
                        🐦 Publish on X
                      </Button>
                      <Button
                        type="button"
                        className="!bg-transparent border border-tableBorder hover:bg-boxFocused !text-textColor !text-[12px] !py-[8px] !px-[10px] !rounded-[8px] !font-[600] whitespace-nowrap"
                        onClick={() => {
                          copy(post.text);
                          toaster.show('Post text copied to clipboard!', 'success');
                        }}
                      >
                        📋 Copy
                      </Button>
                      {post.status !== 'Published' && (
                        <Button
                          type="button"
                          className="!bg-blue-600 hover:!bg-blue-700 !text-white !text-[12px] !py-[8px] !px-[10px] !rounded-[8px] !font-[600] whitespace-nowrap"
                          onClick={() => handleMarkPublished(post.id)}
                        >
                          ✅ Mark Published
                        </Button>
                      )}
                      <Button
                        type="button"
                        className="!bg-transparent hover:bg-boxFocused !text-textColor/80 !text-[12px] !py-[8px] !px-[10px] !rounded-[8px] !font-[600] whitespace-nowrap"
                        onClick={() => handleEdit(post)}
                      >
                        ✏️ Edit
                      </Button>
                      <Button
                        type="button"
                        className="!bg-transparent hover:bg-boxFocused !text-blue-400 !text-[12px] !py-[8px] !px-[10px] !rounded-[8px] !font-[600] whitespace-nowrap"
                        onClick={() => handleDuplicate(post)}
                      >
                        🔄 Duplicate
                      </Button>
                      <Button
                        type="button"
                        className="!bg-transparent hover:bg-boxFocused !text-red-400 !text-[12px] !py-[8px] !px-[10px] !rounded-[8px] !font-[600] whitespace-nowrap"
                        onClick={() => handleDelete(post.id)}
                      >
                        🗑️ Delete
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

    </div>
  );
};

