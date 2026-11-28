export interface ChatMsg {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface Usage {
  inTokens: number;
  outTokens: number;
  /** true when the provider reported the numbers; false when we estimated them */
  measured: boolean;
}

export interface ChatStream {
  /** Visible answer text, piece by piece. */
  chunks: AsyncIterable<string>;
  /** Resolves after the stream ends. */
  usage(): Usage | null;
}

export interface AiClient {
  embed(model: string, texts: string[]): Promise<number[][]>;
  chatStream(model: string, messages: ChatMsg[], maxTokens: number): Promise<ChatStream>;
  chat(model: string, messages: ChatMsg[], maxTokens: number): Promise<{ text: string; usage: Usage | null }>;
  /** Speech to text. audio = base64 of a short recording. */
  transcribe(model: string, audioBase64: string, opts: { language?: string; prompt?: string }): Promise<{ text: string; language?: string }>;
}
