import { ollamaCloud } from "@/app/utils/ollama";
import { buildSystemPrompt } from "@/app/prompts/personas";
import { evaluatePromptIntent } from "@/app/utils/prompt_evalutor";
import { sanitize } from "@/app/utils/prompt_sanatizer";
import { createUIMessageStreamResponse, toUIMessageStream, streamText, convertToModelMessages, UIMessage } from "ai";
import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
    const body = await req.json();
    const messages = Array.isArray(body.messages) ? body.messages : [];
    const recentMessages: UIMessage[] = messages.slice(-6);

    const securityCheck = await evaluateMessage(recentMessages);
    console.log(securityCheck)
    if (!securityCheck.allowed) {
        return NextResponse.json(
            { error: securityCheck.reason },
            { status: 400 }
        );
    }

    const processedMessages = recentMessages.map((msg: any) => {
        if (msg.role !== 'user' || !msg.parts) return msg;

        const parts = Array.isArray(msg.parts) ? [...msg.parts] : [msg.parts];
        const textPartIndex = parts.findIndex(
            (part: any) => part?.type === 'text' && typeof part.text === 'string'
        );

        if (textPartIndex !== -1) {
            let rawText = parts[textPartIndex].text;
            rawText = rawText.replace(/<\/?user_input>/g, '').trim();
            const { cleanInput } = sanitize(rawText);
            parts[textPartIndex] = {
                ...parts[textPartIndex],
                text: `<user_input>\n${cleanInput}\n</user_input>`
            };
        }

        return { ...msg, parts };
    });

    const result = streamText({
        model: ollamaCloud('gpt-oss:120b'),
        messages: await convertToModelMessages(processedMessages),
        system: buildSystemPrompt()
    });

    return createUIMessageStreamResponse({
        stream: toUIMessageStream({ stream: result.stream })
    });
}


async function evaluateMessage(messages: UIMessage[]) {
    const lastMessage = messages[messages.length - 1];
    if (!lastMessage || lastMessage.role !== 'user') {
        return { allowed: true };
    }

    const parts = Array.isArray(lastMessage.parts) ? lastMessage.parts : [lastMessage.parts];
    const textPart: any = parts.find(
        (part: any) => part?.type === 'text' && typeof part.text === 'string'
    );

    if (!textPart) return { allowed: true };

    // 1. Regex check
    const { cleanInput, flags } = sanitize(textPart.text);
    if (flags.length > 0) {
        return {
            allowed: false,
            reason: `Prompt blocked by security filter: [${flags.join(', ')}]`
        };
    }

    const evaluation = await evaluatePromptIntent(textPart.text);
    if (evaluation.is_malicious) {
        return {
            allowed: false,
            reason: `Security Violation: ${evaluation.reason}`
        };
    }

    return { allowed: true, cleanInput };
}