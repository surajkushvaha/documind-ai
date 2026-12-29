'use client';

import { useChat } from "@ai-sdk/react";
import { useState } from "react";

// The API answers errors with a JSON body, which useChat puts in error.message.
function errorText(error: Error): string {
  try {
    return JSON.parse(error.message).error;
  } catch {
    return 'Something went wrong. Please try again.';
  }
}

export default function Home() {
  const [input, setInput] = useState('');
  const { messages, status, error, sendMessage, setMessages } = useChat({
    // Drop the message that failed; otherwise it is resent, and blocked again,
    // with every later message.
    onError: () => setMessages((all) => all.slice(0, all.findLastIndex((m) => m.role === 'user'))),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    sendMessage({ text: input }); 
    setInput('');
  };

  return (
    <main style={{ padding: 20 }}>
      <div style={{ marginBottom: 20 }}>
        {messages.map((m) => {
          const textPart = m.parts.find(part => part.type === 'text');
          const messageContent = textPart && 'text' in textPart ? textPart.text : '';

          return (
            <p key={m.id}>
              <strong>{m.role}:</strong> {messageContent}
            </p>
          );
        })}
        {(status === 'streaming' || status === 'submitted') && (
          <p>Assistant is typing...</p>
        )}
        {error && <p role="alert">{errorText(error)}</p>}
      </div>

      <form onSubmit={handleSubmit}>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Type your message..."
          style={{ width: "80%" }}
        />
        <button type="submit" disabled={status === 'submitted'}>
          Send
        </button>
      </form>
    </main>
  );
}
