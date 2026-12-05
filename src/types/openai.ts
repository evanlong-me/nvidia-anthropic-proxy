export type OpenAIContentPart =
  | {
      type: 'text';
      text: string;
    }
  | {
      type: 'image_url';
      image_url: {
        url: string;
      };
    };

export interface OpenAIToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string;
  };
}

export type OpenAIMessage =
  | {
      role: 'system';
      content: string;
    }
  | {
      role: 'user';
      content: string | OpenAIContentPart[];
    }
  | {
      role: 'assistant';
      content: string | OpenAIContentPart[] | null;
      tool_calls?: OpenAIToolCall[];
    }
  | {
      role: 'tool';
      tool_call_id: string;
      content: string;
    };

export interface OpenAITool {
  type: 'function';
  function: {
    name: string;
    description?: string;
    parameters: Record<string, unknown>;
  };
}

export type OpenAIToolChoice =
  | 'auto'
  | 'required'
  | 'none'
  | {
      type: 'function';
      function: {
        name: string;
      };
    };

export interface OpenAIChatCompletionRequest {
  model: string;
  messages: OpenAIMessage[];
  max_tokens?: number;
  stream: boolean;
  temperature?: number;
  top_p?: number;
  stop?: string[];
  tools?: OpenAITool[];
  tool_choice?: OpenAIToolChoice;
}

export interface OpenAIUsage {
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
}

export interface OpenAIChatCompletionChoice {
  index?: number;
  message?: {
    role?: string;
    content?: string | null;
    reasoning_content?: string | null;
    tool_calls?: OpenAIToolCall[];
  };
  finish_reason?: string | null;
}

export interface OpenAIChatCompletionResponse {
  id?: string;
  choices?: OpenAIChatCompletionChoice[];
  usage?: OpenAIUsage;
}

export interface OpenAIStreamToolCallDelta {
  index?: number;
  id?: string;
  type?: string;
  function?: {
    name?: string;
    arguments?: string;
  };
}

export interface OpenAIStreamDelta {
  role?: string;
  content?: string | null;
  reasoning_content?: string | null;
  tool_calls?: OpenAIStreamToolCallDelta[];
}

export interface OpenAIStreamChoice {
  index?: number;
  delta?: OpenAIStreamDelta;
  finish_reason?: string | null;
}

export interface OpenAIStreamChunk {
  id?: string;
  choices?: OpenAIStreamChoice[];
  usage?: OpenAIUsage | null;
}

export interface OpenAIModel {
  id: string;
  created?: number;
  object?: string;
  owned_by?: string;
}

export interface OpenAIModelsResponse {
  data?: OpenAIModel[];
  object?: string;
}
