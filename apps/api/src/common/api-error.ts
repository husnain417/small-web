import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';

/** The one JSON shape every error response has. */
export interface ApiErrorBody {
  statusCode: number;
  /** Stable, machine readable. */
  code: string;
  /** For people. */
  message: string;
  /** One line per problem, on validation errors. */
  details?: string[];
  /** The normalised address, on `no_such_address`. */
  address?: string;
}

/** An error with a stable `code`, thrown by services. */
export class ApiError extends HttpException {
  constructor(
    statusCode: number,
    code: string,
    message: string,
    extra: Pick<ApiErrorBody, 'details' | 'address'> = {},
  ) {
    super({ statusCode, code, message, ...extra }, statusCode);
  }
}

const CODE_BY_STATUS: Record<number, string> = {
  400: 'bad_request',
  404: 'not_found',
  413: 'payload_too_large',
  // Unknown charset or content encoding: the body cannot be read as JSON.
  415: 'bad_request',
};

/** Turns everything thrown during a request into an `ApiErrorBody`. */
@Catch()
export class ApiErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiErrorFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const body = this.toBody(exception);
    if (body.statusCode >= 500) this.logger.error(exception);
    response.status(body.statusCode).json(body);
  }

  private toBody(exception: unknown): ApiErrorBody {
    if (exception instanceof ApiError) {
      return exception.getResponse() as ApiErrorBody;
    }
    // Nest's own errors (unknown route, unreadable JSON, body too large).
    if (exception instanceof HttpException) {
      const statusCode = exception.getStatus();
      return {
        statusCode,
        code: CODE_BY_STATUS[statusCode] ?? 'error',
        message: exception.message,
      };
    }
    return {
      statusCode: 500,
      code: 'internal_error',
      message: 'Something went wrong.',
    };
  }
}
