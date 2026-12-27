import { InvalidModelOutputError } from "./contracts";
import {
  ExtractionProviderError,
  ProviderConfigurationError,
} from "./provider";

export type PublicAnalysisError = {
  status: number;
  code: string;
  message: string;
  retryAfterSeconds?: number;
};

export function toPublicAnalysisError(error: unknown): PublicAnalysisError {
  if (error instanceof ProviderConfigurationError) {
    return {
      status: 503,
      code: "AI_NOT_CONFIGURED",
      message: "AI analysis is not configured. Set GEMINI_API_KEY on the server.",
    };
  }
  if (error instanceof InvalidModelOutputError) {
    return {
      status: 502,
      code: "INVALID_AI_RESPONSE",
      message: "The AI returned a response that could not be safely validated. Please try again.",
    };
  }
  if (error instanceof ExtractionProviderError) {
    switch (error.category) {
      case "authentication":
        return {
          status: 503,
          code: "AI_CONFIGURATION_ERROR",
          message: "The AI service rejected its server credentials. Check the server configuration.",
        };
      case "rate_limit":
        return {
          status: 429,
          code: "AI_RATE_LIMITED",
          message: error.retryAfterSeconds
            ? `AI analysis is temporarily unavailable because the provider is limiting requests. Please try again in about ${error.retryAfterSeconds} seconds.`
            : "AI analysis is temporarily unavailable because the provider's usage limit has been reached. Please try again later.",
          retryAfterSeconds: error.retryAfterSeconds,
        };
      case "timeout":
        return {
          status: 504,
          code: "AI_TIMEOUT",
          message: "AI analysis took too long. Please try again.",
        };
      case "network":
        return {
          status: 502,
          code: "AI_NETWORK_ERROR",
          message: "Could not reach the AI service. Check the connection and try again.",
        };
      case "empty_response":
        return {
          status: 502,
          code: "AI_EMPTY_RESPONSE",
          message: "The AI returned no usable text. Please retry the analysis.",
        };
      case "provider":
        return {
          status: 502,
          code: "AI_PROVIDER_ERROR",
          message: "The AI service could not complete the request. Please try again.",
        };
    }
  }
  return {
    status: 500,
    code: "ANALYSIS_FAILED",
    message: "Analysis could not be completed. Please try again.",
  };
}
