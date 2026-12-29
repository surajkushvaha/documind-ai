import { ollamaCloud } from "@/app/utils/ollama";
import { buildSystemPrompt } from "@/app/prompts/personas";
import { evaluatePromptIntent } from "@/app/utils/prompt_evalutor";
import { isRateLimited } from "@/app/utils/rate_limit";
import { sanitize } from "@/app/utils/prompt_sanatizer";
import { createUIMessageStreamResponse, toUIMessageStream, streamText, convertToModelMessages, UIMessage } from "ai";
import { NextRequest, NextResponse } from "next/server";

const MAX_MESSAGE_CHARS = 8000;

type ChatMessage = { id: string; role: 'user' | 'assistant'; text: string };

/**
 * Reduces the request to plain user/assistant text. The browser controls this
 * history, so system messages, tool calls and files are dropped.
 */
function parseMessages(body: unknown): ChatMessage[] {
    const messages = (body as { messages?: unknown } | null)?.messages;
    if (!Array.isArray(messages)) return [];

    return messages.slice(-6).flatMap((msg, index) => {
        if (msg?.role !== 'user' && msg?.role !== 'assistant') return [];
        const parts: { type?: unknown; text?: unknown }[] = Array.isArray(msg.parts) ? msg.parts : [];
        const text = parts
            .filter((part) => part?.type === 'text' && typeof part.text === 'string')
            .map((part) => part.text)
            .join('\n')
            .trim();
        // A forged "assistant" message could carry an injection past the checks below.
        if (msg.role === 'assistant' && sanitize(text).flags.includes('SYSTEM_OVERRIDE')) return [];
        return text ? [{ id: String(msg.id ?? index), role: msg.role, text }] : [];
    });
}

export async function POST(req: NextRequest) {
    if (isRateLimited(req)) {
        return NextResponse.json({ error: 'Too many requests. Try again in a minute.' }, { status: 429 });
    }

    const messages = parseMessages(await req.json().catch(() => null));
    if (messages.at(-1)?.role !== 'user') {
        return NextResponse.json({ error: 'The last message must be a user message with text.' }, { status: 400 });
    }
    if (messages.some((msg) => msg.text.length > MAX_MESSAGE_CHARS)) {
        return NextResponse.json({ error: 'Message is too long.' }, { status: 413 });
    }

    const securityCheck = await evaluateMessages(messages);
    if (!securityCheck.allowed) {
        return NextResponse.json({ error: securityCheck.reason }, { status: 400 });
    }

    const processedMessages: UIMessage[] = messages.map(({ id, role, text }) => ({
        id,
        role,
        parts: [{
            type: 'text',
            text: role === 'user' ? `<user_input>\n${sanitize(text).cleanInput}\n</user_input>` : text,
        }],
    }));

    const result = streamText({
        model: ollamaCloud('gpt-oss:120b'),
        messages: await convertToModelMessages(processedMessages),
        system: buildSystemPrompt()
    });

    return createUIMessageStreamResponse({
        stream: toUIMessageStream({ stream: result.stream })
    });
}

async function evaluateMessages(messages: ChatMessage[]): Promise<{ allowed: boolean; reason?: string }> {
    const userTexts = messages.filter((msg) => msg.role === 'user').map((msg) => msg.text);

    // 1. Regex check on every user message, because the history can be forged too.
    for (const text of userTexts) {
        const { flags } = sanitize(text);
        if (flags.length > 0) {
            return { allowed: false, reason: `Prompt blocked by security filter: [${flags.join(', ')}]` };
        }
    }

    // 2. LLM check on everything the user wrote in this request
    const evaluation = await evaluatePromptIntent(userTexts.join('\n\n'));
    if (evaluation.is_malicious) {
        return { allowed: false, reason: `Security Violation: ${evaluation.reason}` };
    }
    return { allowed: true };
}
