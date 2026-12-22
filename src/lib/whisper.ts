import path from 'node:path';
import os from 'node:os';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import {
    downloadWhisperModel,
    installWhisperCpp,
    toCaptions,
    transcribe,
    type Language,
    type WhisperModel,
} from '@remotion/install-whisper-cpp';
import type { CaptionLanguage } from '@/types';

const WHISPER_CPP_VERSION = process.env.WHISPER_CPP_VERSION ?? '1.5.5';
const whisperInstallDir = path.join(process.cwd(), '.whisper');

// English-only audio can use the lighter `.en` model; anything else (Hindi /
// Hinglish / auto-detect) needs a multilingual model. Override via env if you
// want higher accuracy at the cost of speed (e.g. `medium`).
const ENGLISH_MODEL = (process.env.WHISPER_MODEL_EN ?? 'small.en') as WhisperModel;
const MULTILINGUAL_MODEL = (process.env.WHISPER_MODEL_MULTI ?? 'small') as WhisperModel;

// whisper.cpp language codes: 'en', 'hi', or 'auto' to detect.
const toWhisperLanguage = (language: CaptionLanguage): Language =>
    (language === 'auto' ? 'auto' : language) as Language;

const modelForLanguage = (language: CaptionLanguage): WhisperModel =>
    language === 'en' ? ENGLISH_MODEL : MULTILINGUAL_MODEL;

// Install whisper.cpp once, and download each model at most once.
let installPromise: Promise<unknown> | null = null;
const modelPromises = new Map<WhisperModel, Promise<void>>();

const ensureWhisperReady = (model: WhisperModel) => {
    const install =
        installPromise ??
        (installPromise = installWhisperCpp({
            version: WHISPER_CPP_VERSION,
            to: whisperInstallDir,
        }));

    if (!modelPromises.has(model)) {
        modelPromises.set(
            model,
            install.then(() =>
                downloadWhisperModel({ model, folder: whisperInstallDir }).then(() => undefined),
            ),
        );
    }

    return modelPromises.get(model)!;
};

export const transcribeAudioBufferToSrt = async (
    buffer: Buffer,
    language: CaptionLanguage = 'en',
): Promise<string> => {
    const model = modelForLanguage(language);
    await ensureWhisperReady(model);

    const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'quill-whisper-'));
    const audioPath = path.join(tmpDir, 'input.wav');

    await writeFile(audioPath, buffer);

    try {
        const whisperOutput = await transcribe({
            model,
            whisperPath: whisperInstallDir,
            whisperCppVersion: WHISPER_CPP_VERSION,
            inputPath: audioPath,
            tokenLevelTimestamps: true,
            language: toWhisperLanguage(language),
        });

        const normalizedTranscription = Array.isArray(whisperOutput.transcription)
            ? whisperOutput.transcription
            : typeof whisperOutput.transcription === 'object' && whisperOutput.transcription !== null
                ? Object.values(whisperOutput.transcription)
                : null;

        if (!normalizedTranscription || normalizedTranscription.length === 0) {
            console.error('Unexpected Whisper output shape', {
                keys: Object.keys(whisperOutput),
                transcriptionType: typeof whisperOutput.transcription,
                preview: JSON.stringify(whisperOutput).slice(0, 500),
            });
            throw new Error('Unexpected transcription format returned by Whisper.');
        }

        const { captions } = toCaptions({
            whisperCppOutput: {
                ...whisperOutput,
                transcription: normalizedTranscription as any,
            },
        });
        return captionsToSrt(captions);
    } finally {
        await rm(tmpDir, { recursive: true, force: true });
    }
};

interface CaptionChunk {
    text: string;
    startMs: number;
    endMs: number;
}

const formatTimestamp = (ms: number) => {
    const date = new Date(ms);
    const hours = String(date.getUTCHours()).padStart(2, '0');
    const minutes = String(date.getUTCMinutes()).padStart(2, '0');
    const seconds = String(date.getUTCSeconds()).padStart(2, '0');
    const milliseconds = String(date.getUTCMilliseconds()).padStart(3, '0');
    return `${hours}:${minutes}:${seconds},${milliseconds}`;
};

const captionsToSrt = (captions: CaptionChunk[]) =>
    captions
        .map((caption, index) => {
            const start = formatTimestamp(caption.startMs);
            const end = formatTimestamp(caption.endMs);
            const safeText = caption.text.trim();
            return `${index + 1}\n${start} --> ${end}\n${safeText}\n`;
        })
        .join('\n');
