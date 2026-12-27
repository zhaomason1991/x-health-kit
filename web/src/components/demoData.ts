/**
 * Realistic localized demo datasets (Chinese creator scenario for ZH, English creator scenario for EN)
 * so ordinary creators immediately understand the report in their own everyday context.
 */

import { Lang } from '../engine/preflight';

export const DEMO_UTH_JSON = JSON.stringify(
  {
    notes: 'Official Under the Hood sample',
    period: {
      startDate: '2026-11-01',
      endDate: '2026-11-30',
      timezone: 'UTC',
    },
    generatedAt: '2026-12-12T00:00:00Z',
    postCount: 38,
    postLabels: [
      {
        label: 'SPAM_HIGH_RECALL',
        about: 'Post detected by automated systems as one that may contain spam.',
        effect: 'Post hidden from recommendations to non-followers.',
        posts: 2,
        totalPostsInMonth: 38,
        percentageOfPosts: '5.26%',
        postIds: ['900108', '900105'],
      },
      {
        label: 'PROMOTES_REPLIES',
        about: 'Post detected by automated systems as one that may be intended to artificially drive replies.',
        effect: 'Predicted replies are not counted when ranking this post in the Home timeline.',
        posts: 1,
        totalPostsInMonth: 38,
        percentageOfPosts: '2.63%',
        postIds: ['900108'],
      },
    ],
    accountLabels: [],
  },
  null,
  2
);

const DEMO_ANALYTICS_CSV_ZH = [
  'Post id,Date,Post text,Post Link,Impressions,Likes,Engagements,Bookmarks,Shares,Replies,Reposts,Profile visits,Detail expands,URL clicks',
  '900109,2026-12-25 07:30:00,"刚发 4 小时的周复盘随笔（系统会自动排除未满 2 天的新帖，防止拉低平时平均水平）",https://x.com/lin_creator/status/900109,140,5,18,2,0,1,0,2,11,0',
  '900108,2026-12-22 11:15:00,"整理了一份超全副业工具包，点赞并在评论区扣 1 免费领完整网盘资料！https://example-shop.org/deal #AI #副业 #干货 #搞钱",https://x.com/lin_creator/status/900108,215,3,13,0,0,2,0,1,10,4',
  '900107,2026-12-22 10:25:00,"整理了一份超全副业工具清单，评论区留言免费领完整网盘资料！https://example-shop.org/deal #AI #副业 #干货",https://x.com/lin_creator/status/900107,235,4,14,0,0,1,0,1,11,5',
  '900106,2026-12-20 11:05:00,"今天更新了我的个人作品集网站，大家直接点链接进去看吧 https://example-shop.org/portfolio",https://x.com/lin_creator/status/900106,260,4,15,1,0,0,0,1,12,6',
  '900105,2026-12-20 09:50:00,"限时特惠活动上线了，直接戳这个外部链接下单 https://example-shop.org/pricing",https://x.com/lin_creator/status/900105,228,3,12,0,0,1,0,1,10,5',
  '900104,2026-12-18 11:10:00,"把最新写好的长文发在站外博客了，点击阅读全文 https://example-shop.org/blog-post",https://x.com/lin_creator/status/900104,250,4,14,1,0,0,0,1,11,4',
  '900103,2026-12-18 09:40:00,"周末福利活动直达入口 https://example-shop.org/weekend",https://x.com/lin_creator/status/900103,218,3,11,0,0,0,0,0,9,3',
  '900102,2026-12-04 16:00:00,"实测了 4 款免费录屏软件：其实最稳的不用装插件，调对帧率就能把体积压小一半，附我的设置截图。",https://x.com/lin_creator/status/900102,1920,48,168,34,8,14,9,25,152,0',
  '900101,2026-12-02 10:00:00,"做内容半年踩过的 3 个坑：一上来就猛贴站外推广链接，真的会让原本愿意互动的读者直接划走。",https://x.com/lin_creator/status/900101,2150,54,190,40,10,16,11,30,174,0',
  '900100,2026-11-29 15:00:00,"把手机桌面按使用频率重新排了一遍，每天少刷 50 分钟碎片信息，分享一下我的极简分屏法。",https://x.com/lin_creator/status/900100,1980,50,175,36,9,15,10,27,158,0',
  '900099,2026-11-26 09:00:00,"对比了三种常见配图排版：单张竖版重点信息图的收藏率比九宫格散图高了将近一倍。",https://x.com/lin_creator/status/900099,1810,43,154,30,7,12,8,22,140,0',
  '900098,2026-11-23 14:00:00,"周末花两小时把书桌线材彻底理顺了，只用了二十块钱的理线槽，前后对比图放在下面。",https://x.com/lin_creator/status/900098,2080,51,182,37,9,15,10,28,165,0',
  '900097,2026-11-20 08:00:00,"写短帖怎么让人愿意点收藏？我总结了一个最笨但最好用的办法：第一句直接给结果，别绕弯子。",https://x.com/lin_creator/status/900097,1890,47,165,33,8,13,9,25,149,0',
  '900096,2026-11-17 14:00:00,"记录一下独立接单第三个月的真实收入构成和作息表，给同样想尝试自由职业的朋友做个参考。",https://x.com/lin_creator/status/900096,2010,49,172,35,9,14,10,26,160,0',
].join('\n');

const DEMO_ANALYTICS_CSV_EN = [
  'Post id,Date,Post text,Post Link,Impressions,Likes,Engagements,Bookmarks,Shares,Replies,Reposts,Profile visits,Detail expands,URL clicks',
  '900109,2026-12-25 07:30:00,"Fresh note posted 4 hours ago (auto-excluded under 48h so brand-new posts do not skew your normal baseline)",https://x.com/alex_creates/status/900109,140,5,18,2,0,1,0,2,11,0',
  '900108,2026-12-22 11:15:00,"Grab my complete creator toolkit now — reply 1 below to get the download link! https://example-shop.org/deal #AI #Creator #Growth #SideHustle",https://x.com/alex_creates/status/900108,215,3,13,0,0,2,0,1,10,4',
  '900107,2026-12-22 10:25:00,"Grab my complete creator checklist today — comment below to get the download link! https://example-shop.org/deal #AI #Creator #Growth",https://x.com/alex_creates/status/900107,235,4,14,0,0,1,0,1,11,5',
  '900106,2026-12-20 11:05:00,"Just refreshed my portfolio site, click through to see the new templates https://example-shop.org/portfolio",https://x.com/alex_creates/status/900106,260,4,15,1,0,0,0,1,12,6',
  '900105,2026-12-20 09:50:00,"Weekend discount is live now at our external store https://example-shop.org/pricing",https://x.com/alex_creates/status/900105,228,3,12,0,0,1,0,1,10,5',
  '900104,2026-12-18 11:10:00,"Published a new blog post off-platform, read the full article here https://example-shop.org/blog-post",https://x.com/alex_creates/status/900104,250,4,14,1,0,0,0,1,11,4',
  '900103,2026-12-18 09:40:00,"Quick promo link for today https://example-shop.org/weekend",https://x.com/alex_creates/status/900103,218,3,11,0,0,0,0,0,9,3',
  '900102,2026-12-04 16:00:00,"Tested 4 free screen recorders this week: turning off 60fps when recording static slides cut file size in half.",https://x.com/alex_creates/status/900102,1920,48,168,34,8,14,9,25,152,0',
  '900101,2026-12-02 10:00:00,"Three lessons from 6 months of posting daily: leading with a concrete example beats generic advice every single time.",https://x.com/alex_creates/status/900101,2150,54,190,40,10,16,11,30,174,0',
  '900100,2026-11-29 15:00:00,"Rearranged my phone home screen to remove infinite-scroll triggers and saved 50 minutes a day.",https://x.com/alex_creates/status/900100,1980,50,175,36,9,15,10,27,158,0',
  '900099,2026-11-26 09:00:00,"Compared 3 image layouts across 20 posts: one clean annotated screenshot earned nearly 2x more bookmarks than a 4-image collage.",https://x.com/alex_creates/status/900099,1810,43,154,30,7,12,8,22,140,0',
  '900098,2026-11-23 14:00:00,"Spent two hours fixing desk cable clutter with a $15 tray—here is the before and after photo.",https://x.com/alex_creates/status/900098,2080,51,182,37,9,15,10,28,165,0',
  '900097,2026-11-20 08:00:00,"Easiest way to write posts people actually bookmark: state the practical takeaway in line one instead of teasing it.",https://x.com/alex_creates/status/900097,1890,47,165,33,8,13,9,25,149,0',
  '900096,2026-11-17 14:00:00,"Honest breakdown of my third month freelancing full-time: what worked, what flopped, and how I schedule client work.",https://x.com/alex_creates/status/900096,2010,49,172,35,9,14,10,26,160,0',
].join('\n');

export function getDemoDataset(lang: Lang): { handle: string; csv: string; uth: string } {
  return lang === 'en'
    ? { handle: 'alex_creates', csv: DEMO_ANALYTICS_CSV_EN, uth: DEMO_UTH_JSON }
    : { handle: 'lin_creator', csv: DEMO_ANALYTICS_CSV_ZH, uth: DEMO_UTH_JSON };
}

export const DEMO_RISKY_DRAFT = {
  zh: '不仅如此，这篇深度赋能指南将彻底颠覆你的认知！干货满满，点赞转发并在评论区扣 1 领取完整资料：https://example.com/guide #AI #副业 #增长 #干货 #运营',
  en: 'In today’s fast-paced landscape, let’s delve into this game-changing thread! Like, retweet, and reply "YES" below to unlock my full guide: https://example.com/guide #AI #Growth #Marketing #Tech #Startup',
} as const;
