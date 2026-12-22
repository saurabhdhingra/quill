export type TikTokCaptionPages = ReturnType<
    typeof import('@remotion/captions')['createTikTokStyleCaptions']
>['pages'];

export type TikTokCaptionPage = TikTokCaptionPages[number];

export type Caption = import('@remotion/captions').Caption;

export interface TranscriptionResponse {
    srt: string;
    detectedLanguage?: string;
}

/**
 * Language mode for transcription.
 * - `en`     : English only (fastest, uses the English Whisper model).
 * - `hi`     : Hindi / Hinglish — mixed Hindi-English speech, multilingual model.
 * - `auto`   : Let the model detect the spoken language.
 */
export type CaptionLanguage = 'en' | 'hi' | 'auto';

/** Where captions sit vertically over the video. */
export type CaptionPosition = 'top' | 'middle' | 'bottom';

export const CAPTION_LANGUAGES: { value: CaptionLanguage; label: string }[] = [
    { value: 'en', label: 'English' },
    { value: 'hi', label: 'Hindi / Hinglish' },
    { value: 'auto', label: 'Auto-detect' },
];

export const CAPTION_POSITIONS: { value: CaptionPosition; label: string }[] = [
    { value: 'top', label: 'Top' },
    { value: 'middle', label: 'Middle' },
    { value: 'bottom', label: 'Bottom' },
];

export const isCaptionLanguage = (value: unknown): value is CaptionLanguage =>
    value === 'en' || value === 'hi' || value === 'auto';

export const isCaptionPosition = (value: unknown): value is CaptionPosition =>
    value === 'top' || value === 'middle' || value === 'bottom';
