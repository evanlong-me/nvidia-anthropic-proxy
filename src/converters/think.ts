export const THINK_OPEN_TAG = '<think>';
export const THINK_CLOSE_TAG = '</think>';

export interface ThinkSegment {
  type: 'thinking' | 'text';
  text: string;
}

export function extractThinkFromText(text: string): { thinking: string | null; text: string } {
  if (!text.startsWith(THINK_OPEN_TAG)) {
    return { thinking: null, text };
  }

  const closeIndex = text.indexOf(THINK_CLOSE_TAG, THINK_OPEN_TAG.length);
  if (closeIndex === -1) {
    return {
      thinking: text.slice(THINK_OPEN_TAG.length),
      text: '',
    };
  }

  return {
    thinking: text.slice(THINK_OPEN_TAG.length, closeIndex),
    text: text.slice(closeIndex + THINK_CLOSE_TAG.length),
  };
}

type ParserState = 'detecting' | 'thinking' | 'text';

const CLOSE_GUARD_LENGTH = THINK_CLOSE_TAG.length - 1;

export class ThinkTagParser {
  private state: ParserState = 'detecting';
  private buffer = '';

  push(chunk: string): ThinkSegment[] {
    if (!chunk) {
      return [];
    }

    if (this.state === 'text') {
      return [{ type: 'text', text: chunk }];
    }

    this.buffer += chunk;
    const segments: ThinkSegment[] = [];

    if (this.state === 'detecting') {
      if (this.buffer.startsWith(THINK_OPEN_TAG)) {
        this.buffer = this.buffer.slice(THINK_OPEN_TAG.length);
        this.state = 'thinking';
      } else if (THINK_OPEN_TAG.startsWith(this.buffer)) {
        return segments;
      } else {
        this.state = 'text';
        segments.push({ type: 'text', text: this.buffer });
        this.buffer = '';
        return segments;
      }
    }

    if (this.state === 'thinking') {
      const closeIndex = this.buffer.indexOf(THINK_CLOSE_TAG);
      if (closeIndex !== -1) {
        const thinkingPart = this.buffer.slice(0, closeIndex);
        const textPart = this.buffer.slice(closeIndex + THINK_CLOSE_TAG.length);
        this.buffer = '';
        this.state = 'text';

        if (thinkingPart) {
          segments.push({ type: 'thinking', text: thinkingPart });
        }
        if (textPart) {
          segments.push({ type: 'text', text: textPart });
        }
      } else if (this.buffer.length > CLOSE_GUARD_LENGTH) {
        const emitLength = this.buffer.length - CLOSE_GUARD_LENGTH;
        const thinkingPart = this.buffer.slice(0, emitLength);
        this.buffer = this.buffer.slice(emitLength);
        if (thinkingPart) {
          segments.push({ type: 'thinking', text: thinkingPart });
        }
      }
    }

    return segments;
  }

  flush(): ThinkSegment[] {
    if (!this.buffer) {
      return [];
    }

    const type: ThinkSegment['type'] = this.state === 'thinking' ? 'thinking' : 'text';
    const text = this.buffer;
    this.buffer = '';
    if (this.state === 'detecting') {
      this.state = 'text';
    }
    return [{ type, text }];
  }
}
