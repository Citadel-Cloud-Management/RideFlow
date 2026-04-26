import {
  BedrockRuntimeClient,
  InvokeModelCommand,
  InvokeModelCommandInput,
} from '@aws-sdk/client-bedrock-runtime';
import logger from '../utils/logger';
import { BedrockError } from '../middleware/errorHandler';

export interface BedrockConfig {
  region: string;
  modelId: string;
  maxTokens: number;
  temperature: number;
  topP: number;
}

export interface GenerationParams {
  prompt: string;
  maxTokens?: number;
  temperature?: number;
  topP?: number;
  stopSequences?: string[];
}

export interface GenerationResult {
  content: string;
  usage: {
    inputTokens: number;
    outputTokens: number;
  };
  modelId: string;
}

const defaultConfig: BedrockConfig = {
  region: process.env.AWS_REGION || 'us-east-1',
  modelId: process.env.BEDROCK_MODEL_ID || 'anthropic.claude-3-sonnet-20240229-v1:0',
  maxTokens: 4096,
  temperature: 0.7,
  topP: 0.9,
};

class BedrockService {
  private client: BedrockRuntimeClient;
  private config: BedrockConfig;

  constructor(config: Partial<BedrockConfig> = {}) {
    this.config = { ...defaultConfig, ...config };

    this.client = new BedrockRuntimeClient({
      region: this.config.region,
    });

    logger.info('BedrockService initialized', {
      region: this.config.region,
      modelId: this.config.modelId,
    });
  }

  async generate(params: GenerationParams): Promise<GenerationResult> {
    const { prompt, maxTokens, temperature, topP, stopSequences } = params;

    const requestBody = this.buildRequestBody({
      prompt,
      maxTokens: maxTokens || this.config.maxTokens,
      temperature: temperature ?? this.config.temperature,
      topP: topP ?? this.config.topP,
      stopSequences,
    });

    const input: InvokeModelCommandInput = {
      modelId: this.config.modelId,
      contentType: 'application/json',
      accept: 'application/json',
      body: JSON.stringify(requestBody),
    };

    try {
      logger.debug('Invoking Bedrock model', {
        modelId: this.config.modelId,
        promptLength: prompt.length,
      });

      const command = new InvokeModelCommand(input);
      const response = await this.client.send(command);

      const responseBody = JSON.parse(new TextDecoder().decode(response.body));

      return this.parseResponse(responseBody);
    } catch (error) {
      logger.error('Bedrock invocation failed', { error });
      throw this.handleError(error);
    }
  }

  private buildRequestBody(params: {
    prompt: string;
    maxTokens: number;
    temperature: number;
    topP: number;
    stopSequences?: string[];
  }): Record<string, unknown> {
    const { prompt, maxTokens, temperature, topP, stopSequences } = params;

    // Claude 3 message format for Bedrock
    if (this.config.modelId.includes('anthropic.claude-3')) {
      return {
        anthropic_version: 'bedrock-2023-05-31',
        max_tokens: maxTokens,
        temperature,
        top_p: topP,
        messages: [
          {
            role: 'user',
            content: prompt,
          },
        ],
        ...(stopSequences && { stop_sequences: stopSequences }),
      };
    }

    // Claude 2 / Instant format (legacy)
    if (this.config.modelId.includes('anthropic.claude')) {
      return {
        prompt: `\n\nHuman: ${prompt}\n\nAssistant:`,
        max_tokens_to_sample: maxTokens,
        temperature,
        top_p: topP,
        ...(stopSequences && { stop_sequences: stopSequences }),
      };
    }

    // Amazon Titan format
    if (this.config.modelId.includes('amazon.titan')) {
      return {
        inputText: prompt,
        textGenerationConfig: {
          maxTokenCount: maxTokens,
          temperature,
          topP,
          ...(stopSequences && { stopSequences }),
        },
      };
    }

    // Meta Llama format
    if (this.config.modelId.includes('meta.llama')) {
      return {
        prompt,
        max_gen_len: maxTokens,
        temperature,
        top_p: topP,
      };
    }

    // Default to Claude 3 format
    return {
      anthropic_version: 'bedrock-2023-05-31',
      max_tokens: maxTokens,
      temperature,
      top_p: topP,
      messages: [
        {
          role: 'user',
          content: prompt,
        },
      ],
    };
  }

  private parseResponse(responseBody: Record<string, unknown>): GenerationResult {
    let content = '';
    let inputTokens = 0;
    let outputTokens = 0;

    // Claude 3 response format
    if (responseBody.content && Array.isArray(responseBody.content)) {
      const textContent = responseBody.content.find(
        (c: Record<string, unknown>) => c.type === 'text'
      );
      content = textContent?.text || '';

      const usage = responseBody.usage as Record<string, number> | undefined;
      inputTokens = usage?.input_tokens || 0;
      outputTokens = usage?.output_tokens || 0;
    }
    // Claude 2 response format
    else if (responseBody.completion) {
      content = responseBody.completion as string;
    }
    // Amazon Titan response format
    else if (responseBody.results && Array.isArray(responseBody.results)) {
      content = responseBody.results[0]?.outputText || '';
      const tokenCount = responseBody.inputTextTokenCount as number | undefined;
      inputTokens = tokenCount || 0;
      const firstResult = responseBody.results[0] as Record<string, number> | undefined;
      outputTokens = firstResult?.tokenCount || 0;
    }
    // Meta Llama response format
    else if (responseBody.generation) {
      content = responseBody.generation as string;
    }

    return {
      content: content.trim(),
      usage: {
        inputTokens,
        outputTokens,
      },
      modelId: this.config.modelId,
    };
  }

  private handleError(error: unknown): Error {
    const err = error as Error & { name?: string; message?: string };

    if (err.name === 'ThrottlingException') {
      return new BedrockError('Rate limit exceeded. Please try again later.');
    }

    if (err.name === 'ModelTimeoutException') {
      return new BedrockError('Model request timed out. Please try again.');
    }

    if (err.name === 'ValidationException') {
      return new BedrockError(`Invalid request: ${err.message}`);
    }

    if (err.name === 'AccessDeniedException') {
      return new BedrockError('Access denied to Bedrock model. Check IAM permissions.');
    }

    if (err.name === 'ResourceNotFoundException') {
      return new BedrockError('Model not found. Check model ID configuration.');
    }

    return new BedrockError(err.message || 'Unknown Bedrock error');
  }

  getModelId(): string {
    return this.config.modelId;
  }

  updateConfig(config: Partial<BedrockConfig>): void {
    this.config = { ...this.config, ...config };
    logger.info('BedrockService config updated', { config: this.config });
  }
}

// Export singleton instance
export const bedrockService = new BedrockService();

// Export class for custom instances
export { BedrockService };
