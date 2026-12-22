import React from 'react';
import { AbsoluteFill, OffthreadVideo, useVideoConfig } from 'remotion';
import { CaptionDisplay } from '../components/captions/CaptionDisplay';
import type { TikTokCaptionPages, CaptionPosition } from '../types';

interface CaptionCompositionProps {
    staticSrc: string; // The S3 URL
    pages: TikTokCaptionPages;
    position?: CaptionPosition;
    useStaticFile?: boolean;
}

// Map a caption position to the flex alignment + vertical padding used to place
// the caption block over the video.
const positionLayout = (
    position: CaptionPosition,
    height: number,
): { justify: string; style: React.CSSProperties } => {
    switch (position) {
        case 'top':
            return { justify: 'justify-start', style: { paddingTop: height * 0.08 } };
        case 'middle':
            return { justify: 'justify-center', style: {} };
        case 'bottom':
        default:
            return { justify: 'justify-end', style: { paddingBottom: height * 0.1 } };
    }
};

export const CaptionComposition: React.FC<CaptionCompositionProps> = ({
    staticSrc,
    pages,
    position = 'bottom',
}) => {
    // useVideoConfig gives the dimensions calculated/overridden in the API route.
    const { height } = useVideoConfig();
    const { justify, style } = positionLayout(position, height);

    return (
        <AbsoluteFill className="bg-black relative">
            {staticSrc ? (
                <AbsoluteFill className="z-10">
                    <OffthreadVideo src={staticSrc} className="w-full h-full object-cover" />
                </AbsoluteFill>
            ) : (
                <AbsoluteFill className="z-10 flex items-center justify-center text-gray-500 text-3xl font-bold">
                    No Video Loaded
                </AbsoluteFill>
            )}
            <AbsoluteFill
                className={`flex flex-col items-center ${justify} z-20 pointer-events-none`}
                style={style}
            >
                <CaptionDisplay pages={pages} />
            </AbsoluteFill>
        </AbsoluteFill>
    );
};
