import React from 'react';
import { Composition } from 'remotion';
import { Tutorial } from './Tutorial';
import { Scenes } from './Scenes';
import type { Props } from './theme';

// Một bản bundle dùng cho mọi phim: dữ liệu phim (timeline, thông tin form) truyền qua inputProps,
// file (video nguồn, lời đọc, intro/outro) đọc qua máy chủ file tạm của tools/steps/render.mjs (props.base).
const EMPTY = { fps: 30, frames: 30 } as unknown as Props['tl'];
const meta = ({ props }: { props: Record<string, unknown> }) => {
  const p = props as unknown as Props;
  return { durationInFrames: Math.max(1, p.tl.frames), fps: p.tl.fps };
};
const common = { width: 1920, height: 1080, fps: 30, durationInFrames: 30, defaultProps: { tl: EMPTY, film: { product: '', title: '' }, base: '' } as unknown as Record<string, unknown>, calculateMetadata: meta };
// Tutorial: phim HDSD, giới thiệu tính năng (theo video quay màn hình); Scenes: phim Sự kiện, PR (theo bảng phân cảnh)
export const Root: React.FC = () => (
  <>
    <Composition id="Tutorial" component={Tutorial as unknown as React.FC<Record<string, unknown>>} {...common} />
    <Composition id="Scenes" component={Scenes as unknown as React.FC<Record<string, unknown>>} {...common} />
  </>
);
