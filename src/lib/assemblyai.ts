import { AssemblyAI } from 'assemblyai';
import type { CaptionLanguage } from '@/types';

/**
 * Cloud transcription via AssemblyAI.
 *
 * Unlike the local whisper.cpp path, this runs entirely over HTTP, so it works
 * on serverless platforms (Vercel) where you cannot compile/run whisper.cpp.
 * It also has solid Hindi / code-switched ("Hinglish") support.
 *
 * Requires ASSEMBLYAI_API_KEY in the environment.
 */

const toAssemblyLanguage = (language: CaptionLanguage): string | undefined =>
    // 'auto' -> undefined so we enable language_detection instead.
    language === 'auto' ? undefined : language;

const formatTimestamp = (ms: number) => {
    const date = new Date(ms);
    const hh = String(date.getUTCHours()).padStart(2, '0');
    const mm = String(date.getUTCMinutes()).padStart(2, '0');
    const ss = String(date.getUTCSeconds()).padStart(2, '0');
    const mmm = String(date.getUTCMilliseconds()).padStart(3, '0');
    return `${hh}:${mm}:${ss},${mmm}`;
};

export interface AssemblyTranscriptionResult {
    srt: string;
    detectedLanguage?: string;
}

export const transcribeAudioBufferToSrtWithAssemblyAI = async (
    buffer: Buffer,
    language: CaptionLanguage = 'en',
): Promise<AssemblyTranscriptionResult> => {
    const apiKey = process.env.ASSEMBLYAI_API_KEY;
    if (!apiKey) {
        throw new Error('ASSEMBLYAI_API_KEY is not configured.');
    }

    const client = new AssemblyAI({ apiKey });
    const languageCode = toAssemblyLanguage(language);

    const transcript = await client.transcripts.transcribe({
        audio: buffer,
        // Word-level timing drives the karaoke highlight.
        ...(languageCode
            ? { language_code: languageCode }
            : { language_detection: true }),
    });

    if (transcript.status === 'error') {
        throw new Error(`AssemblyAI transcription failed: ${transcript.error}`);
    }

    const words = transcript.words ?? [];
    if (words.length === 0) {
        throw new Error('AssemblyAI returned no words for this audio.');
    }

    // One SRT cue per word so the downstream TikTok-style grouping can animate
    // each token individually.
    const srt = words
        .map((w, i) => {
            const start = formatTimestamp(w.start);
            const end = formatTimestamp(w.end);
            return `${i + 1}\n${start} --> ${end}\n${w.text.trim()}\n`;
        })
        .join('\n');

    return { srt, detectedLanguage: transcript.language_code ?? languageCode };
};
