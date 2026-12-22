import { NextResponse } from 'next/server';
import { transcribeAudioBufferToSrt } from '@/lib/whisper';
import { transcribeAudioBufferToSrtWithAssemblyAI } from '@/lib/assemblyai';
import { isCaptionLanguage, type CaptionLanguage } from '@/types';

export const runtime = 'nodejs';

// Which transcription engine to use:
// - 'whisper'    : local whisper.cpp (great for local dev / a dedicated box).
// - 'assemblyai' : cloud API (works on serverless / Vercel, strong Hindi support).
// Defaults to whisper locally; set TRANSCRIPTION_PROVIDER=assemblyai in production.
const PROVIDER = (process.env.TRANSCRIPTION_PROVIDER ?? 'whisper').toLowerCase();

export async function POST(request: Request) {
    try {
        const formData = await request.formData();
        const audioFile = formData.get('audio');

        if (!(audioFile instanceof File)) {
            return NextResponse.json({ error: 'Audio file is required.' }, { status: 400 });
        }

        const rawLanguage = formData.get('language');
        const language: CaptionLanguage = isCaptionLanguage(rawLanguage) ? rawLanguage : 'en';

        const arrayBuffer = await audioFile.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);

        if (PROVIDER === 'assemblyai') {
            const { srt, detectedLanguage } = await transcribeAudioBufferToSrtWithAssemblyAI(
                buffer,
                language,
            );
            return NextResponse.json({ srt, detectedLanguage });
        }

        const srt = await transcribeAudioBufferToSrt(buffer, language);
        return NextResponse.json({ srt });
    } catch (error) {
        console.error('Transcription failed:', error);
        const message = error instanceof Error ? error.message : 'Transcription failed';
        return NextResponse.json({ error: message }, { status: 500 });
    }
}
