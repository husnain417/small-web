import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { ApiError } from './api-error.js';

/**
 * Refuses a POST or PUT whose body is not `application/json`. A form post
 * from another origin needs no CORS preflight, so reading one would let any
 * web page write here. One without a body passes on to validation, and a GET
 * or DELETE (neither takes a body) is never refused for a stray body or
 * content type.
 */
@Injectable()
export class JsonBodyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    if (
      (request.method === 'POST' || request.method === 'PUT') &&
      request.is('application/json') === false
    ) {
      throw new ApiError(
        400,
        'bad_request',
        'The body must be JSON, sent as Content-Type: application/json.',
      );
    }
    return true;
  }
}
