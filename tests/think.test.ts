import { describe, expect, it } from 'vitest';
import { extractThinkFromText, ThinkTagParser } from '../src/converters/think.ts';

describe('extractThinkFromText', () => {
  it('returns plain text when no think tag is present', () => {
    expect(extractThinkFromText('Hello world')).toEqual({
      thinking: null,
      text: 'Hello world',
    });
  });

  it('extracts closed think block and trailing text', () => {
    expect(extractThinkFromText('<think>step 1</think>Final answer')).toEqual({
      thinking: 'step 1',
      text: 'Final answer',
    });
  });

  it('extracts closed think block without trailing text', () => {
    expect(extractThinkFromText('<think>only thinking</think>')).toEqual({
      thinking: 'only thinking',
      text: '',
    });
  });

  it('handles unclosed think tag cleanly', () => {
    expect(extractThinkFromText('<think>unfinished thought')).toEqual({
      thinking: 'unfinished thought',
      text: '',
    });
  });

  it('ignores think tags that do not start at index 0', () => {
    expect(extractThinkFromText('Prefix <think>ignored</think>')).toEqual({
      thinking: null,
      text: 'Prefix <think>ignored</think>',
    });
  });
});

describe('ThinkTagParser', () => {
  it('emits non-think content immediately with zero latency', () => {
    const parser = new ThinkTagParser();
    expect(parser.push('H')).toEqual([{ type: 'text', text: 'H' }]);
    expect(parser.push('ello')).toEqual([{ type: 'text', text: 'ello' }]);
    expect(parser.flush()).toEqual([]);
  });

  it('flushes ambiguous partial prefix as text when diverged', () => {
    const parser = new ThinkTagParser();
    expect(parser.push('<')).toEqual([]);
    expect(parser.push('div>hello</div>')).toEqual([{ type: 'text', text: '<div>hello</div>' }]);
    expect(parser.flush()).toEqual([]);
  });

  it('handles short replies smaller than <think> tag length', () => {
    const parser = new ThinkTagParser();
    expect(parser.push('OK')).toEqual([{ type: 'text', text: 'OK' }]);
    expect(parser.flush()).toEqual([]);

    const prefixParser = new ThinkTagParser();
    expect(prefixParser.push('<th')).toEqual([]);
    expect(prefixParser.flush()).toEqual([{ type: 'text', text: '<th' }]);
  });

  it('parses <think>...</think> streamed one character at a time', () => {
    const parser = new ThinkTagParser();
    const input = '<think>reason 1\nreason 2</think>Final text!';
    const collected = { thinking: '', text: '' };

    for (const ch of input) {
      for (const seg of parser.push(ch)) {
        collected[seg.type] += seg.text;
      }
    }
    for (const seg of parser.flush()) {
      collected[seg.type] += seg.text;
    }

    expect(collected).toEqual({
      thinking: 'reason 1\nreason 2',
      text: 'Final text!',
    });
  });

  it('handles split closing tag across chunks', () => {
    const parser = new ThinkTagParser();
    const segments = [
      ...parser.push('<think>abc</thi'),
      ...parser.push('nk>done'),
      ...parser.flush(),
    ];

    expect(
      segments
        .filter((s) => s.type === 'thinking')
        .map((s) => s.text)
        .join(''),
    ).toBe('abc');
    expect(
      segments
        .filter((s) => s.type === 'text')
        .map((s) => s.text)
        .join(''),
    ).toBe('done');
  });

  it('flushes unclosed thinking buffer as thinking', () => {
    const parser = new ThinkTagParser();
    const segments = [...parser.push('<think>still thinking'), ...parser.flush()];
    expect(segments.length).toBeGreaterThan(0);
    expect(segments.every((s) => s.type === 'thinking')).toBe(true);
    expect(segments.map((s) => s.text).join('')).toBe('still thinking');
  });
});
