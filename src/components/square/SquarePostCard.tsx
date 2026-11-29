import React, { useState } from 'react';
import {
  BadgeCheck,
  Expand,
  Heart,
  MessageSquare,
  Minus,
  Repeat2,
  Send,
  Share2,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { resolveSquareAssetUrl } from './squareAssets';
import { formatRelativeTimeAr, SquarePost } from './squareTypes';

interface SquarePostCardProps {
  post: SquarePost;
  isFollowing: boolean;
  onToggleFollow: (handle: string) => void;
  onToggleLike: (postId: string) => void;
  onToggleRepost: (postId: string) => void;
  onSubmitComment: (postId: string, body: string) => Promise<boolean>;
  onSelectCashtag: (tag: string) => void;
  onExpandImage: (url: string, alt: string) => void;
  onSharePost: (post: SquarePost) => void;
}

export const SquarePostCard: React.FC<SquarePostCardProps> = ({
  post,
  isFollowing,
  onToggleFollow,
  onToggleLike,
  onToggleRepost,
  onSubmitComment,
  onSelectCashtag,
  onExpandImage,
  onSharePost,
}) => {
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [replyBusy, setReplyBusy] = useState(false);

  const avatarSrc = resolveSquareAssetUrl(post.authorAvatar);
  const chartImageSrc = resolveSquareAssetUrl(post.imageUrl);

  const renderHighlightedBody = (text: string) => {
    const tokens = text.split(/(\$[A-Za-z][A-Za-z0-9]{1,14})/g);
    return tokens.map((part, idx) => {
      if (/^\$[A-Za-z][A-Za-z0-9]{1,14}$/.test(part)) {
        const normalized = part.toUpperCase();
        return (
          <button
            key={`${part}-${idx}`}
            type="button"
            dir="ltr"
            onClick={() => onSelectCashtag(normalized)}
            className="text-[#0055FF] dark:text-[#60A5FA] hover:underline font-semibold font-mono cursor-pointer inline-block"
          >
            {normalized}
          </button>
        );
      }
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
  };

  const handleReplySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyText.trim() || replyBusy) return;
    setReplyBusy(true);
    const ok = await onSubmitComment(post.id, replyText.trim());
    setReplyBusy(false);
    if (ok) {
      setReplyText('');
      setCommentsOpen(true);
    }
  };

  return (
    <article className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200/90 dark:border-white/[0.09] hover:border-[#0055FF]/40 shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)] dark:shadow-none transition-colors p-4 sm:p-5 space-y-3.5">
      {/* Author Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {avatarSrc ? (
            <img
              src={avatarSrc}
              alt={post.authorName}
              referrerPolicy="no-referrer"
              className="w-10 h-10 rounded-full object-cover border border-slate-200 dark:border-white/15 shrink-0"
            />
          ) : (
            <div className="w-10 h-10 rounded-full bg-[#0055FF]/12 border border-[#0055FF]/30 text-[#0055FF] font-bold text-xs flex items-center justify-center shrink-0">
              {post.authorName.slice(0, 2).toUpperCase()}
            </div>
          )}

          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-sm font-bold text-[#0F172A] dark:text-white truncate">{post.authorName}</span>
              {post.authorVerified && (
                <BadgeCheck className="w-4 h-4 text-[#0055FF] shrink-0" aria-label="محلل موثّق" />
              )}
              <span dir="ltr" className="text-xs text-slate-500 dark:text-[#94A3B8] truncate">
                {post.authorHandle}
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-[#94A3B8]">
              <span>{post.authorBadge}</span>
              <span aria-hidden="true">·</span>
              <time dateTime={new Date(post.createdAt).toISOString()}>
                {formatRelativeTimeAr(post.createdAt)}
              </time>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Sentiment Badge with Icon */}
          {post.sentiment === 'BULLISH' && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/12 text-emerald-700 dark:text-[#10B981] border border-emerald-500/30 text-[11px] font-bold whitespace-nowrap">
              <TrendingUp className="w-3 h-3" />
              <span>صاعد</span>
            </span>
          )}
          {post.sentiment === 'BEARISH' && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/12 text-rose-700 dark:text-[#F43F5E] border border-rose-500/30 text-[11px] font-bold whitespace-nowrap">
              <TrendingDown className="w-3 h-3" />
              <span>هابط</span>
            </span>
          )}
          {post.sentiment === 'NEUTRAL' && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/15 text-[11px] font-semibold whitespace-nowrap">
              <Minus className="w-3 h-3" />
              <span>محايد</span>
            </span>
          )}

          <button
            type="button"
            onClick={() => onToggleFollow(post.authorHandle)}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
              isFollowing
                ? 'bg-slate-100 dark:bg-white/[0.06] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 hover:border-rose-500/40 hover:text-rose-600 dark:hover:text-[#F43F5E]'
                : 'bg-[#0055FF]/10 text-[#0055FF] dark:text-[#60A5FA] border border-[#0055FF]/30 hover:bg-[#0055FF] hover:text-white'
            }`}
          >
            {isFollowing ? 'متابَع' : '+ متابعة'}
          </button>
        </div>
      </div>

      {/* Analysis Body with Highlighted Cashtags */}
      <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200 whitespace-pre-wrap break-words">
        {renderHighlightedBody(post.body)}
      </p>

      {/* Attached Signal Setup */}
      {post.signal && (
        <div className="rounded-xl bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-white/10 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span
              className={`px-2 py-0.5 rounded text-[10px] font-bold tracking-wide ${
                post.signal.direction === 'LONG'
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-[#10B981]'
                  : 'bg-rose-500/15 text-rose-700 dark:text-[#F43F5E]'
              }`}
            >
              {post.signal.direction === 'LONG' ? 'شراء LONG' : 'بيع SHORT'}
            </span>
            <button
              type="button"
              dir="ltr"
              onClick={() => onSelectCashtag(`$${post.signal?.pair}`)}
              className="text-xs font-bold font-mono text-[#0055FF] dark:text-[#60A5FA] hover:underline cursor-pointer"
            >
              ${post.signal.pair}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums">
            <div>
              <span className="text-slate-500 dark:text-[#94A3B8] ml-1">الدخول:</span>
              <span dir="ltr" className="text-[#0F172A] dark:text-white font-semibold inline-block">
                {post.signal.entry}
              </span>
            </div>
            <div>
              <span className="text-slate-500 dark:text-[#94A3B8] ml-1">الهدف:</span>
              <span dir="ltr" className="text-emerald-600 dark:text-[#10B981] font-semibold inline-block">
                {post.signal.tp}
              </span>
            </div>
            <div>
              <span className="text-slate-500 dark:text-[#94A3B8] ml-1">الوقف:</span>
              <span dir="ltr" className="text-rose-600 dark:text-[#F43F5E] font-semibold inline-block">
                {post.signal.sl}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Expandable Chart Image */}
      {chartImageSrc && (
        <div className="relative group rounded-xl overflow-hidden border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#09090B]">
          <button
            type="button"
            onClick={() => onExpandImage(chartImageSrc, `تحليل شارت ${post.authorName}`)}
            className="block w-full text-right cursor-zoom-in relative"
          >
            <img
              src={chartImageSrc}
              alt={`تحليل شارت ${post.authorName}`}
              className="w-full max-h-80 object-cover transition-transform duration-200 group-hover:scale-[1.01]"
            />
            <span className="absolute bottom-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-slate-900/80 border border-white/15 text-[11px] font-medium text-white flex items-center gap-1 opacity-90 group-hover:opacity-100">
              <Expand className="w-3 h-3 text-[#F59E0B]" />
              <span>تكبير الشارت</span>
            </span>
          </button>
        </div>
      )}

      {/* Engagement Bar */}
      <div className="pt-2 border-t border-slate-200 dark:border-white/10 flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-[#94A3B8]">
        <div className="flex items-center gap-1 sm:gap-3">
          <button
            type="button"
            onClick={() => onToggleLike(post.id)}
            className={`px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 tabular-nums transition-colors cursor-pointer ${
              post.likedByMe
                ? 'text-rose-600 dark:text-[#F43F5E] bg-rose-500/10'
                : 'hover:text-[#0F172A] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5'
            }`}
          >
            <Heart className={`w-4 h-4 ${post.likedByMe ? 'fill-current' : ''}`} />
            <span>{post.likesCount}</span>
          </button>

          <button
            type="button"
            onClick={() => setCommentsOpen((prev) => !prev)}
            className={`px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 tabular-nums transition-colors cursor-pointer ${
              commentsOpen
                ? 'text-[#0055FF] dark:text-[#60A5FA] bg-[#0055FF]/10'
                : 'hover:text-[#0F172A] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5'
            }`}
          >
            <MessageSquare className="w-4 h-4" />
            <span>{post.commentsCount}</span>
          </button>

          <button
            type="button"
            onClick={() => onToggleRepost(post.id)}
            className={`px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 tabular-nums transition-colors cursor-pointer ${
              post.repostedByMe
                ? 'text-emerald-600 dark:text-[#10B981] bg-emerald-500/10'
                : 'hover:text-[#0F172A] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5'
            }`}
          >
            <Repeat2 className="w-4 h-4" />
            <span>{post.repostsCount}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => onSharePost(post)}
          className="px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 hover:text-[#0055FF] dark:hover:text-[#60A5FA] hover:bg-slate-100 dark:hover:bg-white/5 transition-colors cursor-pointer"
        >
          <Share2 className="w-3.5 h-3.5" />
          <span>مشاركة</span>
        </button>
      </div>

      {/* Collapsible Comment Thread */}
      {commentsOpen && (
        <div className="pt-2 space-y-2.5 border-t border-slate-200 dark:border-white/10">
          {post.comments.length === 0 ? (
            <div className="text-xs text-slate-500 dark:text-[#94A3B8] py-1">
              لا توجد تعليقات بعد. ابدأ النقاش حول هذه الفرصة أدناه.
            </div>
          ) : (
            <div className="space-y-2 max-h-52 overflow-y-auto pl-1">
              {post.comments.map((cmt) => {
                const cmtAvatar = resolveSquareAssetUrl(cmt.authorAvatar);
                return (
                  <div
                    key={cmt.id}
                    className="rounded-xl bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-white/10 px-3 py-2 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {cmtAvatar ? (
                          <img
                            src={cmtAvatar}
                            alt={cmt.authorName}
                            className="w-5 h-5 rounded-full object-cover border border-slate-200 dark:border-white/15 shrink-0"
                          />
                        ) : (
                          <div className="w-5 h-5 rounded-full bg-[#0055FF]/12 text-[#0055FF] text-[9px] font-bold flex items-center justify-center shrink-0">
                            {cmt.authorName.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <span className="font-semibold text-[#0F172A] dark:text-white truncate">{cmt.authorName}</span>
                        <span dir="ltr" className="text-slate-500 dark:text-[#94A3B8] truncate">
                          {cmt.authorHandle}
                        </span>
                      </div>
                      <span className="text-[10px] text-slate-400 dark:text-slate-500 shrink-0">
                        {formatRelativeTimeAr(cmt.createdAt)}
                      </span>
                    </div>
                    <p className="text-slate-700 dark:text-slate-200 leading-relaxed">{cmt.body}</p>
                  </div>
                );
              })}
            </div>
          )}

          <form onSubmit={handleReplySubmit} className="flex items-center gap-2">
            <input
              type="text"
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              maxLength={500}
              placeholder="اكتب تعليقك على هذا التحليل..."
              className="flex-1 rounded-xl bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-white/10 focus:border-[#0055FF] focus:outline-none px-3 py-2 text-xs text-[#0F172A] dark:text-white placeholder-slate-400 dark:placeholder-slate-500"
            />
            <button
              type="submit"
              disabled={replyBusy || !replyText.trim()}
              className="px-3 py-2 rounded-xl bg-[#0055FF] hover:bg-[#0044CC] disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>رد</span>
            </button>
          </form>
        </div>
      )}
    </article>
  );
};
