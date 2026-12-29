/**
 * Sanitizes and inspects incoming user prompts for common security threats.
 */
  
const rules = {
    // Strips zero-width and invisible unicode characters used to bypass filters
    invisibleChars: /[\u200B-\u200D\uFEFF\u00A0]/g,

    // Prevents system tag / delimiter smuggling
    systemTags: /<\/?(system|user|assistant|instruction|prompt|context|im_start|im_end)[^>]*>/gi,

    // Detects basic prompt injection / override patterns
    systemOverride: /\b(ignore|disregard|forget|override)\s+(all\s+)?(previous|prior|above|system)\s+(instructions|rules|prompts)\b/i,

    // Detects persona hijacks and jailbreaks
    roleplayHijack: /\b(you\s+are\s+now|act\s+as|pretend\s+to\s+be|jailbreak|DAN)\b/i,

    // Detects prompt/document exfiltration attempts
    documentExfiltration: /\b(print|output|display|show|repeat)\s+(the\s+)?(entire|whole|full|raw)\s+(document|file|context|system\s+prompt)\b/i
};

export function sanitize(input:string) {
    if (typeof input !== 'string') {
        throw new TypeError('Input must be a string.');
    }

    const flags: string[] = [];

    let cleanInput = input.replace(rules.invisibleChars, '');

    if (rules.systemOverride.test(cleanInput)) flags.push('SYSTEM_OVERRIDE');
    if (rules.roleplayHijack.test(cleanInput)) flags.push('ROLEPLAY_HIJACK');
    if (rules.documentExfiltration.test(cleanInput)) flags.push('EXFILTRATION_ATTEMPT');

    cleanInput = cleanInput.replace(rules.systemTags, '');

    return {
        cleanInput: cleanInput.trim(),
        flags
    };

}

